const byId = (id) => document.getElementById(id);
const editor = byId('editor');
const reader = byId('reader');
const script = byId('script');
const speed = byId('speed');
const readerSpeed = byId('reader-speed');
const delay = byId('delay');
const start = byId('start');
const openRecorder = byId('open-recorder');
const fullscreen = byId('fullscreen');
const clear = byId('clear');
const saveStatus = byId('save-status');
const viewport = byId('viewport');
const readingText = byId('reading-text');
const countdown = byId('countdown');
const playback = byId('playback');
const toggle = byId('toggle');
const scriptKey = 'teleprompter.script';
const settingsKey = 'teleprompter.settings';
const textSize = byId('text-size');
const textWidth = byId('text-width');
const showGuide = byId('show-guide');
const mirror = byId('mirror');
const progress = byId('progress');
const timeLeft = byId('time-left');
const rewind = byId('rewind');
const focusMode = byId('focus-mode');
const displaySettings = document.querySelector('.display-settings');
const readerControls = document.querySelector('.reader-controls');
const textFile = byId('text-file');

let mode = 'editor';
let frame = 0;
let remaining = 0;
let lastTime = null;
let position = 0;
let lastScrollTop = 0;
let wakeLock;
let wakeRequestPending = false;
let beforeScroll;

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function syncEditor() {
  start.disabled = !script.value.trim();
  openRecorder.disabled = start.disabled;
  clear.disabled = !script.value;
  byId('export').disabled = !script.value;
}

function updateSpeed(value) {
  speed.value = value;
  readerSpeed.value = speed.value;
  byId('speed-value').value = speed.value + ' px/s';
  byId('reader-speed-value').value = speed.value + ' px/s';
}

function saveSettings() {
  try {
    localStorage.setItem(settingsKey, JSON.stringify({
      speed: speed.value,
      delay: delay.value,
      textSize: textSize.value,
      textWidth: textWidth.value,
      showGuide: showGuide.checked,
      mirror: mirror.checked,
    }));
  } catch {
    // Playback remains available when the browser blocks storage.
  }
}

script.value = readStorage(scriptKey) ?? '';
try {
  const saved = JSON.parse(readStorage(settingsKey));
  if (saved && [...delay.options].some((option) => option.value === saved.delay)) {
    delay.value = saved.delay;
  }
  if (saved && Number.isFinite(Number(saved.speed))) {
    speed.value = saved.speed;
  }
  for (const [select, value] of [[textSize, saved?.textSize], [textWidth, saved?.textWidth]]) {
    if ([...select.options].some((option) => option.value === value)) select.value = value;
  }
  showGuide.checked = saved?.showGuide === true;
  mirror.checked = saved?.mirror === true;
} catch {
  // Keep the defaults if settings are unreadable.
}
updateSpeed(speed.value);
syncEditor();

function saveScript() {
  syncEditor();
  try {
    if (script.value) localStorage.setItem(scriptKey, script.value);
    else localStorage.removeItem(scriptKey);
    saveStatus.textContent = script.value ? 'Saved in this browser' : 'No saved text';
  } catch {
    saveStatus.textContent = 'Browser storage unavailable';
  }
}

script.addEventListener('input', saveScript);

byId('import').addEventListener('click', () => textFile.click());
textFile.addEventListener('change', async () => {
  const [file] = textFile.files;
  textFile.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    if (editor.hidden) return;
    if (script.value && script.value !== text && !window.confirm('Replace the current text with this file?')) return;
    script.value = text;
    saveScript();
    script.focus();
  } catch {
    saveStatus.textContent = 'Could not open the text file';
  }
});

byId('export').addEventListener('click', () => {
  const blob = new Blob([script.value], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'prompterdroid.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

clear.addEventListener('click', () => {
  try {
    localStorage.removeItem(scriptKey);
  } catch {
    saveStatus.textContent = 'Could not clear browser storage';
    return;
  }
  script.value = '';
  readingText.textContent = '';
  syncEditor();
  saveStatus.textContent = 'Saved text cleared';
  script.focus();
});

window.addEventListener('storage', (event) => {
  if (event.key !== scriptKey && event.key !== null) return;
  script.value = readStorage(scriptKey) ?? '';
  syncEditor();
  saveStatus.textContent = script.value ? 'Saved in this browser' : 'No saved text';
});

saveStatus.textContent = script.value ? 'Saved in this browser' : 'No saved text';

for (const control of [speed, readerSpeed]) {
  control.addEventListener('input', () => {
    updateSpeed(control.value);
    updateProgress();
    saveSettings();
  });
}
delay.addEventListener('change', saveSettings);

function updateDisplay() {
  readingText.dataset.size = textSize.value;
  readingText.dataset.width = textWidth.value;
  readingText.classList.toggle('mirrored', mirror.checked);
  byId('reading-guide').hidden = !showGuide.checked;
}

for (const control of [textSize, textWidth, showGuide, mirror]) {
  control.addEventListener('change', () => {
    updateDisplay();
    position = viewport.scrollTop;
    lastScrollTop = position;
    if (mode === 'finished' && position < scrollEnd()) setMode('paused');
    updateProgress();
    saveSettings();
  });
}
updateDisplay();

function scrollEnd() {
  return Math.max(0, viewport.scrollHeight - viewport.clientHeight);
}

function updateProgress() {
  if (reader.hidden) return;
  const end = scrollEnd();
  const top = viewport.scrollTop;
  const seconds = Math.ceil(Math.max(0, end - top) / Number(speed.value));
  const formatted = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' left';
  progress.value = end ? Math.min(1, top / end) : 1;
  if (timeLeft.textContent !== formatted) timeLeft.textContent = formatted;
  rewind.disabled = top === 0 || reader.classList.contains('text-hidden');
}

viewport.addEventListener('scroll', updateProgress);
const readerResize = new ResizeObserver(() => {
  reader.style.setProperty('--reader-footer-height', readerControls.offsetHeight + 8 + 'px');
  updateProgress();
});
readerResize.observe(viewport);
readerResize.observe(readerControls);

function rewindPlayback() {
  if (rewind.disabled) return;
  viewport.scrollTop = Math.max(0, viewport.scrollTop - 5 * Number(speed.value));
  position = viewport.scrollTop;
  lastScrollTop = position;
  if (mode === 'finished') setMode('paused');
  updateProgress();
  if (rewind.disabled && document.activeElement === rewind) viewport.focus();
}

function setFocusMode(enabled) {
  displaySettings.open = false;
  reader.classList.toggle('focus-mode', enabled);
  if (enabled) viewport.focus();
  else if (!reader.hidden) focusMode.focus();
}

focusMode.addEventListener('click', () => setFocusMode(true));
viewport.addEventListener('click', () => {
  if (reader.classList.contains('focus-mode')) setFocusMode(false);
});
rewind.addEventListener('click', rewindPlayback);

function setMode(next) {
  mode = next;
  countdown.hidden = next !== 'countdown';
  playback.textContent = {
    countdown: 'Starting soon', playing: 'Scrolling', paused: 'Paused', finished: 'End of script',
  }[next] ?? '';
  toggle.textContent = next === 'finished' ? 'Replay' : next === 'paused' ? 'Resume' : 'Pause';
}

function playFrame(time) {
  const elapsed = lastTime === null ? 0 : time - lastTime;
  lastTime = time;

  if (mode === 'countdown') {
    remaining = Math.max(0, remaining - elapsed);
    countdown.textContent = Math.ceil(remaining / 1000);
    if (remaining === 0) {
      if (!beginScrolling()) return;
      setMode('playing');
    }
  } else {
    if (viewport.scrollTop !== lastScrollTop) position = viewport.scrollTop;
    const end = scrollEnd();
    position = Math.min(end, position + Number(speed.value) * Math.min(elapsed, 50) / 1000);
    viewport.scrollTop = position;
    lastScrollTop = viewport.scrollTop;
    if (position >= end) {
      setMode('finished');
      if (!recordingKeepsAwake()) releaseWakeLock();
      return;
    }
  }

  frame = requestAnimationFrame(playFrame);
}

function play(next) {
  setMode(next);
  lastTime = null;
  frame = requestAnimationFrame(playFrame);
  keepAwake();
}

function beginScrolling() {
  const callback = beforeScroll;
  beforeScroll = undefined;
  return callback ? callback() : true;
}

function stopPlayback() {
  cancelAnimationFrame(frame);
  beforeScroll = undefined;
  remaining = 0;
  setMode('ready');
  releaseWakeLock();
}

function restart(onStart) {
  beforeScroll = onStart;
  cancelAnimationFrame(frame);
  position = 0;
  viewport.scrollTop = 0;
  lastScrollTop = 0;
  remaining = Number(delay.value) * 1000;
  countdown.textContent = Math.ceil(remaining / 1000);
  updateProgress();
  if (remaining) play('countdown');
  else if (beginScrolling()) play('playing');
}

function togglePlayback() {
  if (toggle.disabled) return;
  if (mode === 'finished') {
    restart();
  } else if (mode === 'paused') {
    play(remaining ? 'countdown' : 'playing');
  } else {
    cancelAnimationFrame(frame);
    setMode('paused');
    if (!recordingKeepsAwake()) releaseWakeLock();
  }
}

function activePlayback() {
  return mode === 'playing' || mode === 'countdown' || recordingKeepsAwake();
}

async function keepAwake() {
  if (!navigator.wakeLock || document.hidden || !activePlayback() || wakeLock || wakeRequestPending) return;
  wakeRequestPending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!activePlayback() || document.hidden) {
      await lock.release();
      return;
    }
    wakeLock = lock;
    lock.addEventListener('release', () => {
      if (wakeLock === lock) wakeLock = undefined;
    });
  } catch {
    // Screen wake lock is optional.
  } finally {
    wakeRequestPending = false;
  }
}

function releaseWakeLock() {
  const lock = wakeLock;
  wakeLock = undefined;
  lock?.release().catch(() => {});
}

document.addEventListener('visibilitychange', keepAwake);

function openReader() {
  readingText.textContent = script.value.trim();
  editor.hidden = true;
  reader.hidden = false;
  viewport.focus();
}

start.addEventListener('click', () => {
  openReader();
  restart();
});

function returnToEditor() {
  if (!closeRecordingMode()) return;
  if (document.fullscreenElement === reader) document.exitFullscreen().catch(() => {});
  stopPlayback();
  setMode('editor');
  reader.hidden = true;
  setFocusMode(false);
  editor.hidden = false;
  (start.disabled ? script : start).focus();
}

byId('back').addEventListener('click', returnToEditor);
byId('restart').addEventListener('click', () => restart());
toggle.addEventListener('click', togglePlayback);
document.addEventListener('keydown', (event) => {
  if (reader.hidden) return;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape') {
    if (reader.classList.contains('focus-mode')) setFocusMode(false);
    else if (displaySettings.open) {
      displaySettings.open = false;
      displaySettings.querySelector('summary').focus();
    } else returnToEditor();
    return;
  }
  if (event.key === 'ArrowLeft' && !event.target.closest('input, select')) {
    event.preventDefault();
    rewindPlayback();
  }
  if (event.code === 'Space' && !event.target.closest('button, input, select, summary')) {
    event.preventDefault();
    if (!event.repeat) togglePlayback();
  }
});

fullscreen.hidden = !document.fullscreenEnabled || !reader.requestFullscreen;
fullscreen.addEventListener('click', async () => {
  const status = byId('fullscreen-status');
  status.hidden = true;
  try {
    if (document.fullscreenElement === reader) await document.exitFullscreen();
    else await reader.requestFullscreen();
  } catch {
    status.textContent = 'Fullscreen is unavailable in this browser window.';
    status.hidden = false;
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement === reader ? 'Exit fullscreen' : 'Fullscreen';
});

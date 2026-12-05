const selfie = byId('selfie');
const recordControls = byId('record-controls');
const recordButton = byId('record');
const recordStatus = byId('record-status');
const cameraText = byId('toggle-camera-text');
const recordDownloads = [byId('reader-download'), byId('editor-download')];

let recordingState = 'idle';
let cameraStream;
let cameraAttempt = 0;
let recorder;
let videoUrl;
let resumeTextAfterReveal = false;

const recordButtonLabels = {
  idle: 'Open camera',
  opening: 'Opening camera…',
  ready: 'Start recording',
  countdown: 'Cancel recording',
  recording: 'Stop recording',
  saving: 'Saving video…',
};

function updateRecordingState(state, message = '') {
  recordingState = state;
  recordButton.textContent = recordButtonLabels[state];
  recordButton.disabled = state === 'opening' || state === 'saving';
  recordButton.dataset.active = String(state === 'recording');
  toggle.disabled = state !== 'recording' || reader.classList.contains('text-hidden');
  cameraText.disabled = state === 'countdown';
  byId('back').disabled = state === 'recording' || state === 'saving';
  recordStatus.textContent = message;
}

function setCameraTextHidden(hidden) {
  reader.classList.toggle('text-hidden', hidden);
  cameraText.textContent = hidden ? 'Show text' : 'Hide text';
  toggle.disabled = hidden || recordingState !== 'recording';
  updateProgress();
}

cameraText.addEventListener('click', () => {
  const hidden = reader.classList.contains('text-hidden');
  if (hidden) {
    setCameraTextHidden(false);
    if (resumeTextAfterReveal && recordingState === 'recording') play('playing');
    resumeTextAfterReveal = false;
  } else {
    resumeTextAfterReveal = recordingState === 'recording' && mode === 'playing';
    if (resumeTextAfterReveal) togglePlayback();
    setCameraTextHidden(true);
  }
});

document.querySelector('.reading-stage').addEventListener('click', () => {
  if (reader.classList.contains('text-hidden') && reader.classList.contains('focus-mode')) {
    setFocusMode(false);
  }
});

function recordingKeepsAwake() {
  return recordingState === 'recording';
}

function releaseCamera() {
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = undefined;
  selfie.srcObject = null;
  selfie.hidden = true;
}

function closeRecordingMode() {
  if (recordingState === 'recording' || recordingState === 'saving') return false;
  cameraAttempt++;
  releaseCamera();
  updateRecordingState('idle');
  reader.classList.remove('camera-mode');
  resumeTextAfterReveal = false;
  setCameraTextHidden(false);
  recordControls.hidden = true;
  toggle.disabled = false;
  byId('restart').hidden = false;
  byId('restart').disabled = false;
  return true;
}

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    updateRecordingState('idle', 'This browser cannot record video. You can still use Start prompting.');
    return;
  }

  updateRecordingState('opening', 'Allow access to your camera and microphone.');
  const attempt = ++cameraAttempt;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    if (attempt !== cameraAttempt) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    cameraStream = stream;
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => {
        if (cameraStream !== stream) return;
        if (recordingState === 'saving') return;
        if (recordingState === 'recording') {
          stopRecording('Camera or microphone disconnected.');
        } else {
          stopPlayback();
          releaseCamera();
          updateRecordingState('idle', 'Camera or microphone disconnected.');
        }
      }, { once: true });
    }
    selfie.srcObject = stream;
    selfie.hidden = false;
    updateRecordingState('ready');
    recordButton.focus();
  } catch (error) {
    if (attempt !== cameraAttempt) return;
    const message = error.name === 'NotAllowedError'
      ? 'Allow camera and microphone access in your browser, then try again.'
      : 'Could not open the camera and microphone. Check whether another app is using them.';
    updateRecordingState('idle', message);
    recordButton.focus();
  }
}

function offerDownload(chunks, mimeType) {
  const blob = new Blob(chunks, { type: mimeType });
  if (!blob.size) return false;
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = URL.createObjectURL(blob);
  const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
  const date = new Date().toISOString().replaceAll(':', '-').slice(0, 19);
  for (const link of recordDownloads) {
    link.href = videoUrl;
    link.download = 'prompterdroid-' + date + '.' + extension;
    link.hidden = false;
  }
  return true;
}

function startRecording() {
  const chunks = [];
  let interruption = '';
  try {
    const types = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mimeType = types.find((type) => MediaRecorder.isTypeSupported?.(type));
    const take = new MediaRecorder(cameraStream, mimeType ? { mimeType } : undefined);
    const status = () => interruption || recordStatus.textContent;
    take.addEventListener('dataavailable', (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    take.addEventListener('error', () => {
      interruption = 'Recording was interrupted.';
      stopPlayback();
      updateRecordingState('saving', interruption);
    });
    take.addEventListener('stop', () => {
      const wasSaving = recordingState === 'saving';
      const reason = wasSaving ? status() : 'Recording was interrupted.';
      const saved = offerDownload(chunks, chunks[0]?.type || take.mimeType);
      recorder = undefined;
      releaseCamera();
      stopPlayback();
      updateRecordingState('idle', saved
        ? (reason || 'Video ready to download.')
        : (reason ? reason + ' No video was captured.' : 'No video was captured.'));
      if (reader.classList.contains('focus-mode')) setFocusMode(false);
      (saved ? recordDownloads[0] : recordButton).focus();
    }, { once: true });
    take.start(1000);
    recorder = take;
    updateRecordingState('recording', 'Recording video and audio');
    return true;
  } catch {
    releaseCamera();
    stopPlayback();
    updateRecordingState('idle', 'Could not start recording. Open the camera to try again.');
    return false;
  }
}

function stopRecording(message = '') {
  stopPlayback();
  updateRecordingState('saving', message);
  if (recorder?.state !== 'inactive') recorder?.stop();
}

openRecorder.addEventListener('click', () => {
  reader.classList.add('camera-mode');
  recordControls.hidden = false;
  byId('restart').hidden = true;
  byId('restart').disabled = true;
  setMode('ready');
  openReader();
  openCamera();
});

recordButton.addEventListener('click', () => {
  if (recordingState === 'idle') {
    openCamera();
  } else if (recordingState === 'ready') {
    resumeTextAfterReveal = false;
    setCameraTextHidden(false);
    updateRecordingState('countdown', 'Recording starts after the countdown.');
    restart(startRecording);
  } else if (recordingState === 'countdown') {
    stopPlayback();
    updateRecordingState('ready');
  } else if (recordingState === 'recording') {
    stopRecording();
  }
});

window.addEventListener('beforeunload', (event) => {
  if (recordingState === 'recording' || recordingState === 'saving') {
    event.preventDefault();
    event.returnValue = '';
  }
});

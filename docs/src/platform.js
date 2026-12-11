let audio = null;
let wakeLock = null;

// WebKit can retain a zoomed visual viewport after rotating an unzoomed iPhone.
export function repairIPhoneRotationZoom() {
  const viewport = window.visualViewport;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!viewport || !meta || !/iPhone|iPod/i.test(navigator.userAgent)) return;

  const settings = meta.content;
  const normalScale = scale => Math.abs(scale - 1) <= 0.03;
  const editing = () => document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
  let lastScale = viewport.scale, rotating = false, pinching = false;
  let scaleTimer, rotationTimer, restoreTimer;

  function restore() {
    clearTimeout(restoreTimer);
    if (meta.content !== settings) meta.content = settings;
    rotating = false;
    lastScale = viewport.scale;
  }

  viewport.addEventListener('resize', () => {
    if (rotating) return;
    clearTimeout(scaleTimer);
    scaleTimer = setTimeout(() => { lastScale = viewport.scale; }, 200);
  });
  window.addEventListener('touchstart', event => {
    if (event.touches.length < 2) return;
    pinching = true;
    if (rotating) {
      clearTimeout(rotationTimer);
      restore();
    }
  }, { passive: true });
  function endPinch(event) {
    if (!pinching || event.touches.length >= 2) return;
    pinching = false;
    lastScale = viewport.scale;
  }
  window.addEventListener('touchend', endPinch, { passive: true });
  window.addEventListener('touchcancel', endPinch, { passive: true });

  function onRotation() {
    clearTimeout(scaleTimer);
    clearTimeout(rotationTimer);
    if (meta.content !== settings) restore();
    const shouldRepair = normalScale(lastScale) && !pinching && !editing();
    rotating = true;
    rotationTimer = setTimeout(() => {
      if (!shouldRepair || pinching || editing() || viewport.scale <= 1.03) {
        restore();
        return;
      }
      // Reapply the initial scale once, then restore unrestricted user zoom.
      meta.content = `${settings}, maximum-scale=1`;
      restoreTimer = setTimeout(restore, 100);
    }, 450);
  }
  if ('onorientationchange' in window) window.addEventListener('orientationchange', onRotation);
  else window.screen.orientation?.addEventListener('change', onRotation);
}

export async function enableAudio(preview = true, recover = false) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) throw new Error('Sound is unavailable in this browser. Use a native timer.');
  if (!audio || audio.state === 'closed' || (recover && audio.state === 'interrupted')) {
    const previous = audio;
    audio = new Audio();
    if (previous && previous.state !== 'closed') previous.close().catch(() => {});
  }
  await audio.resume();
  if (audio.state !== 'running') throw new Error('Tap Enable sound again, or use a native timer.');
  if (preview) playChime();
}

export function audioReady() { return audio?.state === 'running'; }

export function playChime(destination = audio?.destination) {
  if (!audioReady() || document.hidden) return false;
  [0, 0.22, 0.44].forEach((delay, index) => {
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    const start = audio.currentTime + delay;
    oscillator.frequency.value = [660, 880, 990][index];
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.15, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    oscillator.connect(gain); gain.connect(destination);
    oscillator.start(start); oscillator.stop(start + 0.2);
  });
  return true;
}

function setAmbientAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch { /* Safari's default Web Audio behavior also uses ambient audio. */ }
}

export async function enableActivityAlarmAudio(preview = false) {
  setAmbientAudio();
  await enableAudio(preview, true);
}

export function resumeActivityAlarmAudio() {
  if (!audio || audioReady() || document.hidden) return;
  setAmbientAudio();
  audio.resume().catch(() => {});
}

export function playActivityAlarm() {
  if (!audioReady() || document.hidden) return null;
  setAmbientAudio();
  const output = audio.createGain();
  output.connect(audio.destination);
  const pulse = () => playChime(output);
  let playing = true;
  function stop() {
    if (!playing) return;
    playing = false;
    clearInterval(interval);
    clearTimeout(expiration);
    output.disconnect();
  }
  pulse();
  const interval = setInterval(pulse, 2200);
  const expiration = setTimeout(stop, 14000);
  return stop;
}

export async function setKeepAwake(enabled, onRelease = () => {}) {
  if (!enabled) { await wakeLock?.release(); wakeLock = null; return false; }
  if (wakeLock && !wakeLock.released) return true;
  if (!navigator.wakeLock?.request) throw new Error('Keep awake is unavailable. See iPhone setup for Auto-Lock settings.');
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; onRelease(); }, { once: true });
    return true;
  } catch {
    throw new Error('Keep awake was not granted. On iOS 16 Home Screen apps, use the manual Auto-Lock setting.');
  }
}

export function shortcutURL(name, input) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(input)}`;
}

export function downloadText(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function getApproximateLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is unavailable on this device.')); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      resolve({ latitude: Number(coords.latitude.toFixed(2)), longitude: Number(coords.longitude.toFixed(2)) });
    }, () => reject(new Error('Location was not available. Enter it in Weather settings.')),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 3600000 });
  });
}

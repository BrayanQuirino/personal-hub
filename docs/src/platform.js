let audio = null;
let wakeLock = null;

export async function enableAudio(preview = true) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) throw new Error('Sound is unavailable in this browser. Use a native timer.');
  audio ??= new Audio();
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

export function useSilentAwareAudio() {
  try {
    if (!navigator.audioSession) return false;
    navigator.audioSession.type = 'ambient';
    return navigator.audioSession.type === 'ambient';
  } catch { return false; }
}

export function playActivityAlarm() {
  if (!audioReady() || document.hidden || !useSilentAwareAudio()) return () => {};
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

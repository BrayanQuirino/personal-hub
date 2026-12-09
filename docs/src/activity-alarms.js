import { addDays, dayKey, dueActivityAlarms } from './domain.js';
import { playActivityAlarm, resumeActivityAlarmAudio } from './platform.js';

const STORAGE_KEY = 'personal-hub:activity-alarms:v1';
const readTime = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit', hour12: false });

export function createActivityAlarms({ $, store, readCompletions, storage, canOpen }) {
  const dialog = $('activity-alarm');
  const postpone = $('alarm-postpone');
  const stop = $('alarm-stop');
  const decisions = new Map();
  let current = null, scan = '', closeSound = null, ringUntil = 0;

  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]');
    if (Array.isArray(saved)) {
      for (const [key, value] of saved) {
        if (typeof key === 'string' && [-1, 0, 1, 2].includes(value)) decisions.set(key, value);
      }
    }
  } catch { /* Visual alarms remain available for this session. */ }

  function remember(alarm, decision) {
    const oldest = addDays(dayKey(), -1);
    for (const key of decisions.keys()) {
      if (key.slice(0, 10) < oldest) decisions.delete(key);
    }
    decisions.set(alarm.key, decision);
    try { storage.setItem(STORAGE_KEY, JSON.stringify([...decisions])); } catch { /* Use in-memory decisions. */ }
  }

  function dismiss() {
    closeSound?.();
    closeSound = null;
    ringUntil = 0;
    current = null;
    if (dialog.open) dialog.close();
  }

  function respond(turnOff) {
    if (!current) return;
    if (turnOff) remember(current, -1);
    dismiss();
    scan = '';
  }
  postpone.addEventListener('click', () => respond(false));
  stop.addEventListener('click', () => respond(true));
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    respond(true);
  });

  function trySound() {
    if (!current || closeSound || !ringUntil || document.hidden || Date.now() >= ringUntil || store.state.settings.alarmSound === false) return;
    closeSound = playActivityAlarm();
    $('alarm-audio-status').hidden = Boolean(closeSound);
  }

  function show(alarm) {
    current = alarm;
    remember(alarm, alarm.attempt);
    $('alarm-title').textContent = alarm.title;
    $('alarm-start').textContent = readTime.format(alarm.startsAt);
    $('alarm-status').textContent = alarm.nextAt === null ? 'Final alert' : `Next alert at ${readTime.format(alarm.nextAt)}`;
    postpone.hidden = alarm.nextAt === null;
    if (!dialog.open) dialog.showModal();
    (postpone.hidden ? stop : postpone).focus({ preventScroll: true });
    closeSound?.();
    closeSound = null;
    ringUntil = store.state.settings.alarmSound === false ? 0 : Math.min(Date.now() + 15000, alarm.startsAt);
    $('alarm-audio-status').hidden = true;
    if (ringUntil) resumeActivityAlarmAudio();
    trySound();
  }

  return {
    get isOpen() { return dialog.open; },
    pauseSound() { closeSound?.(); closeSound = null; ringUntil = 0; },
    trySound,
    invalidate() { scan = ''; },
    async tick() {
      if (document.hidden || store.fault || !canOpen()) return;
      const now = new Date(), state = store.state;
      if (current && now.getTime() >= current.startsAt) dismiss();
      trySound();
      const key = `${Math.floor(now.getTime() / 60000)}/${state.revision}`;
      if (scan === key) return;
      scan = key;
      const candidates = dueActivityAlarms(state.activities, now);
      if (!candidates.length) { if (current) dismiss(); return; }
      const today = dayKey(now), tomorrow = addDays(today, 1);
      try {
        const completed = await readCompletions(state, today, candidates.some(alarm => alarm.date === tomorrow) ? tomorrow : today);
        if (scan !== key || state !== store.state || document.hidden || !canOpen()) { if (scan === key) scan = ''; return; }
        const done = new Set(completed.map(item => `${item.date}/${item.activityId}`));
        const upcoming = candidates.filter(alarm => !done.has(`${alarm.date}/${alarm.completionId}`));
        if (current && !upcoming.some(alarm => alarm.key === current.key)) dismiss();
        const next = upcoming.find(alarm => (!current || current.key === alarm.key) &&
          decisions.get(alarm.key) !== -1 && (decisions.get(alarm.key) ?? -1) < alarm.attempt);
        if (next && Date.now() < next.startsAt) show(next);
      } catch { /* Retry on the next minute or when the history changes. */ }
    }
  };
}

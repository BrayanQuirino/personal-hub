import { dayKey, receiptKey, saveReceipt, validDay, CATEGORIES, addBirthdays, birthdayKey, MAX_BIRTHDAYS } from './domain.js';
import { validateReceipt } from './schema.js';

// Public, append-only receipt feed. Local stock and other device data stay local.
export function createReceiptSync({ store, commit, notice }) {
  let running = false;
  return async function syncReceipts() {
    if (running || store.fault || navigator.onLine === false) return;
    running = true;
    try {
      try {
        const response = await fetch(new URL('../data/calendar.json', import.meta.url), { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) throw new Error('Calendar feed unavailable.');
        const raw = await response.text();
        if (raw.length > 2500000) throw new Error('Calendar feed too large.');
        const feed = JSON.parse(raw);
        if (feed?.format !== 'personal-hub-shared-calendar' || feed.version !== 1 ||
            !Array.isArray(feed.birthdays) || feed.birthdays.length > MAX_BIRTHDAYS ||
            !Array.isArray(feed.events) || feed.events.length > 1000) throw new Error('Invalid calendar feed.');
        const birthdays = feed.birthdays.map(item => {
          if (!item || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 120 ||
              typeof item.monthDay !== 'string' || !validDay(`2000-${item.monthDay}`)) throw new Error('Invalid birthday.');
          return { name: item.name.trim(), monthDay: item.monthDay };
        });
        const ids = new Set();
        const events = feed.events.map(item => {
          if (!item || typeof item.id !== 'string' || !/^chat-[a-zA-Z0-9-]{1,150}$/.test(item.id) || ids.has(item.id) ||
              !validDay(item.date) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 120)
            throw new Error('Invalid calendar event.');
          ids.add(item.id);
          return { id: item.id, date: item.date, title: item.title.trim() };
        });
        const missingBirthdays = state => {
          const keys = new Set((state.birthdays ?? []).map(birthdayKey));
          return birthdays.filter(item => !keys.has(birthdayKey(item)));
        };
        const missingEvents = state => events.filter(item => !(state.calendarEvents ?? []).some(existing => existing.id === item.id));
        if (missingBirthdays(store.state).length || missingEvents(store.state).length) commit(next => {
          addBirthdays(next, missingBirthdays(next));
          (next.calendarEvents ??= []).push(...missingEvents(next));
        }, 'Shared calendar synced.');
      } catch {
        notice('Shared calendar could not sync. Local data is unchanged.', true);
      }
      // Stable IDs preserve completion and edits across repeated imports.
      try {
        const response = await fetch(new URL('../data/activities.json', import.meta.url), { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) throw new Error('Activity feed unavailable.');
        const raw = await response.text();
        if (raw.length > 2500000) throw new Error('Activity feed too large.');
        const feed = JSON.parse(raw);
        if (feed?.format !== 'personal-hub-shared-activities' || feed.version !== 1 ||
            !Array.isArray(feed.activities) || feed.activities.length > 1000) throw new Error('Invalid activity feed.');
        const ids = new Set();
        for (const item of feed.activities) {
          if (!item || typeof item.id !== 'string' || !/^chat-[a-zA-Z0-9-]{1,150}$/.test(item.id) ||
              ids.has(item.id) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 120 ||
              !CATEGORIES.includes(item.category) || !validDay(item.date) ||
              !Number.isInteger(item.minutes) || item.minutes < 1 || item.minutes > 1440) throw new Error('Invalid shared activity.');
          ids.add(item.id);
        }
        const missing = state => feed.activities.filter(item => !state.activities.some(activity => activity.id === item.id));
        if (missing(store.state).length) commit(next => {
          for (const item of missing(next)) next.activities.push({
            id: item.id, title: item.title.trim(), details: '', category: item.category,
            createdAt: Date.now(), archivedOn: null, archives: [],
            schedules: [{ from: item.date, startDate: item.date, frequency: 'once', minutes: item.minutes }]
          });
        }, 'Shared activities synced.');
      } catch {
        notice('Shared activities could not sync. Local data is unchanged.', true);
      }
      const response = await fetch(new URL('../data/receipts.json', import.meta.url), { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Receipt feed unavailable.');
      const raw = await response.text();
      if (raw.length > 2500000) throw new Error('Receipt feed too large.');
      const feed = JSON.parse(raw);
      if (feed?.format !== 'personal-hub-shared-receipts' || feed.version !== 1 || feed.currency !== 'MXN' ||
          !Array.isArray(feed.receipts) || feed.receipts.length > 10000) throw new Error('Invalid receipt feed.');
      const today = dayKey();
      const incoming = feed.receipts.map(validateReceipt).filter(item => item.date <= today);
      const keys = new Set();
      for (const item of incoming) {
        const key = receiptKey(item);
        if (keys.has(key)) throw new Error('Duplicate receipt in feed.');
        keys.add(key);
      }
      const missing = state => {
        const existing = new Set((state.spending?.receipts ?? []).map(receiptKey));
        return incoming.filter(item => !existing.has(receiptKey(item)));
      };
      if (missing(store.state).length) commit(next => {
        for (const receipt of missing(next)) saveReceipt(next, receipt, today);
      }, 'Shared receipts synced.');
    } catch (error) {
      // Network failure must not replace or clear local data.
      if (navigator.onLine !== false) notice('Shared receipts could not sync. Local data is unchanged.', true);
    } finally { running = false; }
  };
}

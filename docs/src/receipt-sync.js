import { applyTimedRoutinePlan, toggleArchive, dayKey, receiptKey, saveReceipt, setStock, findStockProduct, hasSharedActivity,
  STOCK_UNITS, validDay, CATEGORIES, validStartTime, scheduleOn, saveActivity, parseDay, addBirthdays, birthdayKey, MAX_BIRTHDAYS, initializeChecklists } from './domain.js';
import { validateReceipt, parseRoutinePlan } from './schema.js';

// The feed is append-only: price corrections retain the original receipt fingerprint
// so previously imported receipts can be updated without re-adding inventory.
export function sharedReceiptEntries(feed, today) {
  const original = feed.receipts.map(validateReceipt);
  const corrections = feed.priceCorrections ?? [];
  if (!Array.isArray(corrections) || corrections.length > 10000) throw new Error('Invalid price corrections.');
  const replacements = new Map();
  for (const correction of corrections) {
    const matches = original.filter(receipt => receipt.merchant === correction.merchant &&
      receipt.date === correction.date && receipt.totalCents === correction.totalCents);
    if (matches.length !== 1 || !Array.isArray(correction.lines) || !correction.lines.length)
      throw new Error('Invalid price correction receipt.');
    const receipt = matches[0], key = receiptKey(receipt);
    if (replacements.has(key)) throw new Error('Duplicate price correction.');
    let reduction = 0;
    const updated = receipt.lines.map(line => {
      const edits = correction.lines.filter(edit => edit.name === line.name && edit.cents === line.cents);
      if (!edits.length) return line;
      if (edits.length !== 1 || !Number.isInteger(edits[0].correctedCents) ||
          edits[0].correctedCents < 0 || edits[0].correctedCents > line.cents)
        throw new Error('Invalid price correction amount.');
      reduction += line.cents - edits[0].correctedCents;
      return { ...line, cents: edits[0].correctedCents };
    });
    for (const edit of correction.lines) {
      if (receipt.lines.filter(line => line.name === edit.name && line.cents === edit.cents).length !== 1)
        throw new Error('Invalid price correction item.');
    }
    replacements.set(key, validateReceipt({ ...receipt, totalCents: receipt.totalCents - reduction, lines: updated }));
  }
  const keys = new Set();
  return original.filter(receipt => receipt.date <= today).map(receipt => {
    const originalKey = receiptKey(receipt), corrected = replacements.get(originalKey) ?? receipt;
    const key = receiptKey(corrected);
    if (keys.has(key)) throw new Error('Duplicate receipt in feed.');
    keys.add(key);
    return { originalKey, key, receipt: corrected };
  });
}

export function sharedReceiptsNeedSync(state, entries) {
  const existing = new Set((state.spending?.receipts ?? []).map(receiptKey));
  return entries.some(entry => !existing.has(entry.key));
}

export function syncSharedReceiptEntries(state, entries, today) {
  for (const entry of entries) {
    const saved = state.spending?.receipts ?? [];
    if (saved.some(receipt => receiptKey(receipt) === entry.key)) continue;
    const previous = saved.find(receipt => receiptKey(receipt) === entry.originalKey);
    if (previous) Object.assign(previous, entry.receipt);
    else saveReceipt(state, entry.receipt, today);
  }
}

// Public, append-only receipt feed. Local stock and other device data stay local.
export function createReceiptSync({ store, commit, notice }) {
  let running = false;
  return async function syncReceipts() {
    if (running || store.fault || navigator.onLine === false) return;
    running = true;
    let scheduleIssue = '';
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
        const sharedEvents = state => (state.calendarEvents ?? []).filter(item => item.id.startsWith('chat-'));
        const saved = new Map(sharedEvents(store.state).map(item => [item.id, item]));
        const eventsChanged = saved.size !== events.length || events.some(item =>
          saved.get(item.id)?.date !== item.date || saved.get(item.id)?.title !== item.title);
        if (missingBirthdays(store.state).length || eventsChanged) commit(next => {
          addBirthdays(next, missingBirthdays(next));
          if (eventsChanged) next.calendarEvents = [
            ...(next.calendarEvents ?? []).filter(item => !item.id.startsWith('chat-')), ...events
          ];
        }, 'Shared calendar synced.');
      } catch {
        notice('Shared calendar could not sync. Local data is unchanged.', true);
      }
      try {
        const response = await fetch(new URL('../data/lists.json', import.meta.url), { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) throw new Error('Lists feed unavailable.');
        const raw = await response.text();
        if (raw.length > 2500000) throw new Error('Lists feed too large.');
        const feed = JSON.parse(raw);
        const validId = id => typeof id === 'string' && /^chat-[a-zA-Z0-9-]{1,150}$/.test(id);
        if (feed?.format !== 'personal-hub-shared-lists' || feed.version !== 1 ||
            !Array.isArray(feed.lists) || feed.lists.length > 100) throw new Error('Invalid lists feed.');
        const ids = new Set();
        for (const list of feed.lists) {
          if (!list || !validId(list.id) || ids.has(list.id) || typeof list.title !== 'string' ||
              !list.title.trim() || list.title.length > 80 || !Array.isArray(list.items) || list.items.length > 200)
            throw new Error('Invalid shared list.');
          ids.add(list.id);
          const itemIds = new Set();
          for (const item of list.items) {
            if (!item || !validId(item.id) || itemIds.has(item.id) || typeof item.text !== 'string' ||
                !item.text.trim() || item.text.length > 240) throw new Error('Invalid shared list item.');
            itemIds.add(item.id);
          }
          const removed = list.removedItemIds;
          if (removed !== undefined && (!Array.isArray(removed) || removed.length > 200 ||
              new Set(removed).size !== removed.length || removed.some(id => !validId(id) || itemIds.has(id)))) {
            throw new Error('Invalid removed shared list items.');
          }
        }
        const findList = (state, list) => (state.lists ?? []).find(existing => existing.id === list.id) ??
          (state.lists ?? []).find(existing => existing.title.trim().toLowerCase() === list.title.trim().toLowerCase());
        const hasItem = (list, id) => list.purchasedIds?.includes(id) || list.items.some(saved => saved.id === id);
        const needsSync = state => feed.lists.some(list => {
          const existing = findList(state, list);
          return !existing || list.items.some(item => !hasItem(existing, item.id)) ||
            existing.items.some(item => list.removedItemIds?.includes(item.id));
        });
        if (needsSync(store.state)) commit(next => {
          initializeChecklists(next);
          for (const list of feed.lists) {
            let existing = findList(next, list);
            if (!existing) {
              existing = { id: list.id, title: list.title.trim(), items: [] };
              next.lists.push(existing);
            }
            if (list.removedItemIds?.length) existing.items = existing.items.filter(item => !list.removedItemIds.includes(item.id));
            for (const item of list.items) {
              if (!hasItem(existing, item.id))
                existing.items.push({ id: item.id, text: item.text.trim(), checked: false });
            }
          }
        }, 'Shared lists synced.');
      } catch {
        notice('Shared lists could not sync. Local data is unchanged.', true);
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
              !Number.isInteger(item.minutes) || item.minutes < 1 || item.minutes > 1440 ||
              (item.frequency !== undefined && !['once', 'daily', 'weekly', 'monthly'].includes(item.frequency)) ||
              (item.startTime !== undefined && !validStartTime(item.startTime))) throw new Error('Invalid shared activity.');
          ids.add(item.id);
        }
        const missing = state => feed.activities.filter(item => !hasSharedActivity(state.activities, item));
        if (missing(store.state).length) commit(next => {
          for (const item of missing(next)) {
            if (hasSharedActivity(next.activities, item)) continue;
            // Allocate the weekly Banti check-in from the existing Thursday focus block.
            // Only adjust an unchanged two-hour block; leave customized schedules intact.
            if (!feed.weeklyPlan && item.id === 'chat-20261209-banti-weekly-checkin') {
              const today = dayKey();
              const matches = next.activities.filter(activity => {
                const schedule = scheduleOn(activity, today);
                return !activity.archivedOn && activity.category === 'Projects' &&
                  activity.title === 'Betting focus block' && schedule?.frequency === 'weekly' &&
                  schedule.minutes === 120 && parseDay(schedule.startDate).getDay() === 4;
              });
              if (matches.length === 1 && next.timer?.activityId !== matches[0].id) {
                const activity = matches[0], schedule = scheduleOn(activity, today);
                saveActivity(next, { ...activity, ...schedule, minutes: 90 }, activity.id, today);
              }
            }
            next.activities.push({
            id: item.id, title: item.title.trim(), details: '', category: item.category,
            createdAt: Date.now(), archivedOn: null, archives: [],
            schedules: [{ from: item.date, startDate: item.date, frequency: item.frequency ?? 'once', minutes: item.minutes,
              ...(item.startTime === undefined ? {} : { startTime: item.startTime }) }]
            });
          }
        }, 'Shared activities synced.');
        const routine = feed.weeklyPlan;
        if (routine !== undefined) {
          if (!Number.isInteger(routine.revision) || routine.revision < 1 || !validDay(routine.effectiveFrom) ||
              !Array.isArray(routine.lines) || routine.lines.some(line => typeof line !== 'string')) throw new Error('Invalid shared routine.');
          const plan = parseRoutinePlan(routine.lines.join('\n'), 100);
          const today = dayKey();
          const effective = today < routine.effectiveFrom ? routine.effectiveFrom : today;
          if ((store.state.sharedRoutineRevision ?? 0) < routine.revision) {
            if (store.state.timer && store.state.timer.occurrenceDate >= effective) {
              scheduleIssue = 'Weekly schedule pending: finish the current timer to apply the new routine.';
            } else {
            const applied = commit(next => {
              // Restore the explicitly requested daily reminder if the local copy was archived.
              const lights = next.activities.filter(a => a.category === 'Home' && a.title.trim().toLowerCase() === 'turn off christmas lights');
              const existing = lights.find(a => !a.archivedOn) ?? lights.find(a => a.id === 'chat-20261209-christmas-lights') ?? lights[0];
              if (existing) {
                if (existing.archivedOn) toggleArchive(next, existing.id, today);
                existing.title = 'Turn off Christmas lights';
              }
              if (routine.revision >= 9 && (next.sharedRoutineRevision ?? 0) < 9) {
                for (const title of ['Cook breakfast', 'Cook dinner']) {
                  const candidates = next.activities.filter(a => a.category === 'Home' && a.title === title);
                  if (candidates.some(a => !a.archivedOn)) continue;
                  const archived = candidates.find(a => a.archivedOn === routine.effectiveFrom);
                  if (archived) toggleArchive(next, archived.id, effective);
                }
              }
              applyTimedRoutinePlan(next, plan, effective);
              next.sharedRoutineRevision = routine.revision;
            }, 'Weekly schedule updated.');
            if (!applied) scheduleIssue = 'Weekly schedule could not be saved. Your local data is unchanged.';
            }
          }
        }
      } catch (error) {
        scheduleIssue = `Shared activities: ${error.message || 'sync unavailable'}`;
      }
      const response = await fetch(new URL('../data/receipts.json', import.meta.url), { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('Receipt feed unavailable.');
      const raw = await response.text();
      if (raw.length > 2500000) throw new Error('Receipt feed too large.');
      const feed = JSON.parse(raw);
      if (feed?.format !== 'personal-hub-shared-receipts' || feed.version !== 1 || feed.currency !== 'MXN' ||
          !Array.isArray(feed.receipts) || feed.receipts.length > 10000) throw new Error('Invalid receipt feed.');
      const today = dayKey();
      const entries = sharedReceiptEntries(feed, today);
      if (sharedReceiptsNeedSync(store.state, entries)) commit(next => {
        syncSharedReceiptEntries(next, entries, today);
      }, 'Shared receipts synced.');
      // Stock counts are separate from purchases and are applied once per backup.
      try {
        const response = await fetch(new URL('../data/stock-adjustments.json', import.meta.url), { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) throw new Error('Stock adjustments unavailable.');
        const raw = await response.text();
        if (raw.length > 2500000) throw new Error('Stock adjustments too large.');
        const adjustments = JSON.parse(raw);
        if (adjustments?.format !== 'personal-hub-stock-adjustments' || adjustments.version !== 1 ||
            !Array.isArray(adjustments.adjustments) || adjustments.adjustments.length > 10000) throw new Error('Invalid stock adjustments.');
        const ids = new Set();
        const quantity = n => Number.isFinite(n) && n >= 0 && n <= 1000000 && Math.round(n * 1000) === n * 1000;
        for (const item of adjustments.adjustments) {
          if (!item || typeof item.id !== 'string' || !/^chat-[a-zA-Z0-9-]{1,150}$/.test(item.id) || ids.has(item.id) ||
              !validDay(item.date) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 100 ||
              !STOCK_UNITS.includes(item.unit) || !quantity(item.before) || !quantity(item.remaining) || item.remaining >= item.before)
            throw new Error('Invalid stock adjustment.');
          ids.add(item.id);
        }
        const pending = state => adjustments.adjustments.filter(item => item.date <= today && !(state.stockAdjustmentIds ?? []).includes(item.id));
        const actionable = (state, item) => {
          const match = findStockProduct(state.spending?.products ?? [], item.name, item.unit);
          if (!match || match.product.availableWithoutCount) return;
          const { product, factor } = match;
          const before = Math.round(item.before * factor * 1000) / 1000;
          const remaining = Math.round(item.remaining * factor * 1000) / 1000;
          if (before > remaining && (product.quantity === remaining ||
              (product.updated <= item.date && product.quantity === before))) return { product, remaining };
        };
        if (pending(store.state).some(item => actionable(store.state, item))) commit(next => {
          for (const item of pending(next)) {
            const match = actionable(next, item);
            if (!match) continue;
            const { product, remaining } = match;
            if (product.quantity !== remaining) setStock(next, { name: product.name, unit: product.unit, quantity: remaining }, item.date, 'consume');
            (next.stockAdjustmentIds ??= []).push(item.id);
          }
        }, 'Shared inventory updated.');
        if (pending(store.state).length) notice('Some stock adjustments need review because local counts differ.', true);
      } catch {
        notice('Stock adjustments could not sync. Existing stock is unchanged by this adjustment.', true);
      }
    } catch (error) {
      // Network failure must not replace or clear local data.
      if (navigator.onLine !== false) notice('Shared receipts could not sync. Local data is unchanged.', true);
    } finally {
      if (scheduleIssue) notice(scheduleIssue, true);
      running = false;
    }
  };
}

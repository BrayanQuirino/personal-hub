import { birthdayKey, CATEGORIES, MAX_BIRTHDAYS, MAX_REPEAT_DAYS, MAX_PACKAGE_UNITS, MAX_STOCK_QUANTITY, validDay, validStartTime,
  productKey, receiptKey, stockIdentities, SPENDING_CATEGORIES, STOCK_PACKAGING_TYPES, STOCK_UNITS, STOCK_GROUPS } from './domain.js';

export const MAX_BACKUP_BYTES = 2500000;
export function emptyState() {
  return { app: 'personal-hub', version: 1, revision: 0, activities: [], completions: [], sessions: [], notes: [],
    timer: null, settings: { idleMinutes: 3, keepAwake: false, sound: false,
      timerShortcut: '', reminderShortcut: '', weather: null } };
}

function requireValue(condition, message) { if (!condition) throw new Error(`Invalid backup: ${message}`); }
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function text(value, max, empty = false) { return typeof value === 'string' && value.length <= max && (empty || value.trim().length > 0); }
function number(value, min, max) { return Number.isFinite(value) && value >= min && value <= max; }
function timestamp(value) { return Number.isInteger(value) && number(value, 946684800000, 4133980800000); }
function id(value) { return typeof value === 'string' && /^[a-zA-Z0-9-]{1,160}$/.test(value); }
function list(value, limit) { return Array.isArray(value) && value.length <= limit; }
function unique(items, key) { return new Set(items.map(key)).size === items.length; }
function category(value) { return CATEGORIES.includes(value); }

export const MAX_RECEIPT_BYTES = 100000;
const cents = (value, min = 0) => Number.isInteger(value) && number(value, min, 100000000);
const stockQuantity = (value, min = 0) => number(value, min, MAX_STOCK_QUANTITY) && Math.round(value * 1000) / 1000 === value;

export function validateReceipt(receipt) {
  if (!object(receipt) || !text(receipt.merchant, 120) || !validDay(receipt.date) || !cents(receipt.totalCents, 1) ||
      !SPENDING_CATEGORIES.includes(receipt.category) || !list(receipt.lines, 120)) {
    throw new Error('Check the store, date, category and total (MXN). The limit is 120 items per receipt.');
  }
  const lines = receipt.lines.map(line => {
    if (!object(line) || !text(line.name, 100) || !SPENDING_CATEGORIES.includes(line.category) ||
        !cents(line.cents) || !stockQuantity(line.quantity, 0.001) || !STOCK_UNITS.includes(line.unit) ||
        typeof line.stock !== 'boolean' || (line.note !== undefined && !text(line.note, 200, true))) {
      throw new Error('Check the name, amount, quantity and unit of each item.');
    }
    const clean = { name: line.name.trim(), category: line.category, cents: line.cents,
      quantity: line.quantity, unit: line.unit, stock: line.stock };
    if (line.note?.trim()) clean.note = line.note.trim();
    return clean;
  });
  if (lines.reduce((sum, line) => sum + line.cents, 0) > receipt.totalCents) {
    throw new Error('Item amounts exceed the receipt total. Apply any discounts before saving.');
  }
  return { merchant: receipt.merchant.trim(), date: receipt.date, totalCents: receipt.totalCents,
    category: receipt.category, lines };
}

export function decodeReceipt(raw) {
  if (new TextEncoder().encode(raw).length > MAX_RECEIPT_BYTES) throw new Error('The receipt file is too large.');
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('Choose a valid receipt JSON file.'); }
  if (data?.format !== 'personal-hub-receipt' || data.version !== 1 || data.currency !== 'MXN') {
    throw new Error('Choose a Personal Hub receipt JSON file in MXN.');
  }
  return validateReceipt(data.receipt);
}

function validateSpending(spending) {
  requireValue(object(spending) && list(spending.receipts, 10000) && list(spending.products, 3000), 'spending collections.');
  const receipts = spending.receipts.map(receipt => {
    requireValue(id(receipt?.id), 'receipt ID.');
    return { ...validateReceipt(receipt), id: receipt.id };
  });
  requireValue(unique(receipts, receipt => receipt.id) && unique(receipts, receiptKey), 'duplicate receipts.');
  const products = spending.products.map(product => {
    requireValue(object(product) && id(product.id) && text(product.name, 100) && STOCK_UNITS.includes(product.unit) &&
      stockQuantity(product.quantity) && validDay(product.updated) &&
      (product.started === null || (product.quantity > 0 && validDay(product.started) && product.started <= product.updated)) &&
      list(product.cycles, 120), 'inventory product.');
    function validateCycle(cycle, updated) {
      requireValue(object(cycle) && validDay(cycle.date) && cycle.date <= updated &&
        Number.isInteger(cycle.days) && number(cycle.days, 0, 40000), 'inventory cycle.');
      return { date: cycle.date, days: cycle.days };
    }
    const cycles = product.cycles.map(cycle => validateCycle(cycle, product.updated));
    let beforeDepletion;
    if (product.beforeDepletion !== undefined) {
      const previous = product.beforeDepletion;
      requireValue(product.quantity === 0 && object(previous) && stockQuantity(previous.quantity, 0.001) &&
        validDay(previous.updated) && previous.updated <= product.updated &&
        (previous.started === null || (validDay(previous.started) && previous.started <= previous.updated)) &&
        typeof previous.addedCycle === 'boolean' &&
        (!previous.addedCycle || (previous.started && cycles.length)) &&
        cycles.every((cycle, index) => (previous.addedCycle && index === cycles.length - 1)
          ? cycle.date >= previous.updated : cycle.date <= previous.updated) &&
        (previous.droppedCycle === undefined || (previous.addedCycle && cycles.length === 120)), 'previous inventory quantity.');
      beforeDepletion = { quantity: previous.quantity, updated: previous.updated, started: previous.started, addedCycle: previous.addedCycle };
      if (previous.droppedCycle !== undefined) beforeDepletion.droppedCycle = validateCycle(previous.droppedCycle, previous.updated);
    }
    requireValue(product.group === undefined || STOCK_GROUPS.includes(product.group), 'inventory group.');
    requireValue(product.availableWithoutCount === undefined ||
      (product.availableWithoutCount === true && product.quantity === 0 && !beforeDepletion), 'inventory availability without count.');
    let packaging, aliases;
    if (product.packaging !== undefined) {
      const item = product.packaging;
      requireValue(product.unit === 'unit' && object(item) && STOCK_PACKAGING_TYPES.includes(item.type) &&
        Number.isInteger(item.unitsPerPackage) && number(item.unitsPerPackage, 1, MAX_PACKAGE_UNITS), 'inventory packaging.');
      packaging = { type: item.type, unitsPerPackage: item.unitsPerPackage };
    }
    if (product.aliases !== undefined) {
      requireValue(list(product.aliases, 50), 'inventory names and units.');
      aliases = product.aliases.map(alias => {
        requireValue(object(alias) && text(alias.name, 100) && STOCK_UNITS.includes(alias.unit) &&
          number(alias.factor, 0.000001, MAX_STOCK_QUANTITY), 'inventory name or unit conversion.');
        return { name: alias.name.trim(), unit: alias.unit, factor: alias.factor };
      });
      requireValue(unique([...aliases, { name: product.name, unit: product.unit },
        ...(packaging ? [{ name: product.name, unit: packaging.type }] : [])], item => productKey(item.name, item.unit)),
      'duplicate inventory names or units.');
    }
    return { id: product.id, name: product.name.trim(), unit: product.unit, quantity: product.quantity,
      ...(product.group === undefined ? {} : { group: product.group }),
      updated: product.updated, started: product.started, cycles, ...(beforeDepletion ? { beforeDepletion } : {}),
      ...(product.availableWithoutCount ? { availableWithoutCount: true } : {}),
      ...(packaging ? { packaging } : {}), ...(aliases?.length ? { aliases } : {}) };
  });
  requireValue(unique(products, product => product.id) &&
    unique(products.flatMap(product => [...stockIdentities(product).keys()]), key => key), 'duplicate inventory products.');
  return { receipts, products };
}

export function parseBirthdayList(input) {
  if (typeof input !== 'string' || input.length > 70000) throw new Error('The birthday list is too long.');
  const lines = input.trim().split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 1 || lines.length > MAX_BIRTHDAYS) throw new Error('Paste between 1 and 500 birthday lines.');
  return lines.map((line, index) => {
    const match = /^\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(.*?)\s*$/.exec(line);
    if (!match || !validDay(match[1]) || !text(match[2], 120)) throw new Error(`Line ${index + 1}: use YYYY-MM-DD | Name.`);
    return { name: match[2], monthDay: match[1].slice(5) };
  });
}

/** Read the name and birthday from an Apple Contacts vCard export. */
export function parseContactBirthdays(input) {
  if (typeof input !== 'string' || input.length > 5000000) throw new Error('Choose a contacts file under 5 MB.');
  const lines = input.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const entries = [];
  let card = null;
  for (const line of lines) {
    if (/^BEGIN:VCARD\s*$/i.test(line)) { card = {}; continue; }
    if (!card) continue;
    if (/^END:VCARD\s*$/i.test(line)) {
      if (text(card.name, 120) && card.monthDay) entries.push({ name: card.name, monthDay: card.monthDay });
      card = null;
      continue;
    }
    const property = /^(?:[\w-]+\.)?(FN|BDAY)(?:;[^:]*)?:(.*)$/i.exec(line);
    if (!property) continue;
    const [, field, value] = property;
    if (field.toUpperCase() === 'FN') {
      card.name = value.replace(/\\([nN,;\\])/g, (_, char) => /^[nN]$/.test(char) ? ' ' : char).trim();
    } else {
      const date = /^(?:\d{4}-?|--)(\d{2})-?(\d{2})$/.exec(value.trim());
      if (date && validDay(`2000-${date[1]}-${date[2]}`)) card.monthDay = `${date[1]}-${date[2]}`;
    }
  }
  if (!entries.length) throw new Error('No birthdays found. Export contacts that have a Birthday field.');
  if (entries.length > MAX_BIRTHDAYS) throw new Error('Choose a list with no more than 500 birthdays.');
  return entries;
}

export function parseRoutinePlan(input, maxLines = 50) {
  if (typeof input !== 'string' || input.length > 12000) throw new Error('The routine plan is too long.');
  const lines = input.trim().split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 1 || lines.length > maxLines) throw new Error(`Paste between 1 and ${maxLines} routine lines.`);
  const plan = lines.map((line, index) => {
    const [when, duration, group, ...titleParts] = line.split('|').map(part => part.trim());
    const title = titleParts.join(' | '), minutes = Number(duration);
    if (/^retire$/i.test(when) && duration === '0' && category(group) && text(title, 120)) return { day: 'retire', category: group, title };
    const slot = /^(daily|sun|mon|tue|wed|thu|fri|sat|every (\d{1,3}) days)(?: (\S+))?$/i.exec(when);
    if (!slot || !/^\d+$/.test(duration ?? '') || !number(minutes, 1, 1440) || !category(group) || !text(title, 120) ||
        (slot[2] && (!slot[3] || !number(Number(slot[2]), 2, MAX_REPEAT_DAYS))) || (slot[3] && !validStartTime(slot[3]))) {
      throw new Error(`Line ${index + 1}: check the day, minutes, category and name.`);
    }
    return { day: slot[2] ? 'interval' : slot[1].toLowerCase(), minutes, category: group, title,
      ...(slot[2] ? { intervalDays: Number(slot[2]) } : {}), ...(slot[3] ? { startTime: slot[3] } : {}) };
  });
  const timed = plan.some(item => item.startTime || item.day === 'retire');
  if (timed && plan.some(item => !item.startTime && item.day !== 'retire')) {
    throw new Error('Give every scheduled activity a start time when updating the timetable.');
  }
  const slots = plan.map(item => JSON.stringify([item.category, item.title, item.day, item.intervalDays, item.startTime]));
  if (timed && new Set(slots).size !== plan.length) throw new Error('The plan contains a duplicate time slot.');
  const retired = new Set(plan.filter(item => item.day === 'retire').map(item => JSON.stringify([item.category, item.title])));
  if (plan.some(item => item.startTime && retired.has(JSON.stringify([item.category, item.title])))) {
    throw new Error('A plan cannot schedule and retire the same activity.');
  }
  return plan;
}

export function parseAppleWeatherReading(input, now = Date.now()) {
  if (typeof input !== 'string' || input.length > 350) throw new Error('Paste the three lines from your weather shortcut.');
  const lines = input.trim().split(/\r?\n/).map(line => line.trim());
  const [degrees, condition, date] = lines;
  if (lines.length !== 3 || !/^[−-]?\d+(?:[.,]\d+)?$/.test(degrees) || !text(condition, 80) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(date)) {
    throw new Error('Use temperature in Celsius without units, condition, and ISO 8601 date on separate lines.');
  }
  const temperature = Number(degrees.replace('−', '-').replace(',', '.'));
  const observedAt = Date.parse(date);
  if (!number(temperature, -100, 70) || !timestamp(observedAt) || observedAt > now + 300000) {
    throw new Error('Check the temperature and date in your weather shortcut.');
  }
  return { temperature, condition, observedAt };
}

/** Reconstruct known fields only. Never merge imported objects into live state. */
export function validateState(input) {
  requireValue(object(input) && input.app === 'personal-hub' && input.version === 1, 'unsupported format or version.');
  requireValue(Number.isSafeInteger(input.revision) && input.revision >= 0, 'revision.');
  requireValue(list(input.activities, 1000) && list(input.completions, 20000) &&
    list(input.sessions, 20000) && list(input.notes, 1000), 'collection limits.');
  const activities = input.activities.map(activity => {
    requireValue(object(activity) && id(activity.id) && text(activity.title, 120) && text(activity.details, 4000, true) &&
      category(activity.category) && timestamp(activity.createdAt) && (activity.archivedOn === null || validDay(activity.archivedOn)), 'activity.');
    requireValue(list(activity.schedules, 1000) && activity.schedules.length > 0, 'schedule history.');
    const schedules = activity.schedules.map(schedule => {
      requireValue(object(schedule) && validDay(schedule.from) && validDay(schedule.startDate) &&
        ['once', 'daily', 'weekly', 'monthly', 'interval'].includes(schedule.frequency) && Number.isInteger(schedule.minutes) && number(schedule.minutes, 1, 1440), 'schedule.');
      const result = { from: schedule.from, startDate: schedule.startDate, frequency: schedule.frequency, minutes: schedule.minutes };
      if (schedule.startTime !== undefined) {
        requireValue(validStartTime(schedule.startTime), 'activity start time.');
        result.startTime = schedule.startTime;
      }
      if (schedule.protected !== undefined) {
        requireValue(typeof schedule.protected === 'boolean' && (!schedule.protected || validStartTime(schedule.startTime)), 'protected time.');
        if (schedule.protected) result.protected = true;
      }
      if (schedule.mealCompletion !== undefined) {
        requireValue(typeof schedule.mealCompletion === 'boolean' && (!schedule.mealCompletion || result.protected), 'meal completion.');
        if (schedule.mealCompletion) result.mealCompletion = true;
      }
      if (schedule.frequency === 'interval') {
        requireValue(Number.isInteger(schedule.intervalDays) && number(schedule.intervalDays, 2, MAX_REPEAT_DAYS), 'repeat interval.');
        result.intervalDays = schedule.intervalDays;
      }
      if (schedule.endDate !== undefined) {
        requireValue(schedule.frequency !== 'once' && validDay(schedule.endDate) && schedule.endDate >= schedule.startDate, 'schedule end date.');
        result.endDate = schedule.endDate;
      }
      return result;
    });
    requireValue(unique(schedules, schedule => schedule.from) && schedules.every((schedule, index) => !index || schedule.from > schedules[index - 1].from), 'schedule ordering.');
    requireValue(list(activity.archives, 1000), 'archive history.');
    const archives = activity.archives.map(range => {
      requireValue(object(range) && validDay(range.from) && (range.until === null || (validDay(range.until) && range.until >= range.from)), 'archive interval.');
      return { from: range.from, until: range.until };
    });
    requireValue(archives.every((range, index) => (!index || (archives[index - 1].until !== null && range.from >= archives[index - 1].until)) &&
      (range.until !== null || index === archives.length - 1)), 'archive ordering.');
    requireValue((archives.at(-1)?.until === null ? archives.at(-1).from : null) === activity.archivedOn, 'archive status.');
    return { id: activity.id, title: activity.title.trim(), details: activity.details, category: activity.category,
      createdAt: activity.createdAt, archivedOn: activity.archivedOn, archives, schedules };
  });
  requireValue(unique(activities, item => item.id), 'duplicate activities.');
  const activityIds = new Set(activities.map(item => item.id));
  function record(item) {
    requireValue(object(item) && id(item.id) && activityIds.has(item.activityId) && text(item.title, 120) && category(item.category), 'history reference.');
    return { id: item.id, activityId: item.activityId, title: item.title, category: item.category };
  }
  const completions = input.completions.map(item => {
    const base = record(item);
    requireValue(validDay(item.date) && timestamp(item.completedAt), 'completion.');
    requireValue(item.plannedMinutes === undefined ||
      (Number.isInteger(item.plannedMinutes) && number(item.plannedMinutes, 1, 1440)), 'completion duration.');
    requireValue(item.timerUsed === undefined || item.timerUsed === true, 'completion timer.');
    return { ...base, date: item.date, completedAt: item.completedAt,
      ...(item.plannedMinutes === undefined ? {} : { plannedMinutes: item.plannedMinutes }),
      ...(item.timerUsed ? { timerUsed: true } : {}) };
  });
  requireValue(unique(completions, item => item.id) && unique(completions, item => `${item.activityId}/${item.date}`), 'duplicate completions.');
  const sessions = input.sessions.map(item => {
    const base = record(item);
    requireValue(validDay(item.date) && validDay(item.occurrenceDate) && timestamp(item.startedAt) && timestamp(item.endedAt) &&
      item.endedAt >= item.startedAt && number(item.durationMs, 1, 93600000) && item.durationMs <= item.endedAt - item.startedAt, 'time session.');
    return { ...base, date: item.date, occurrenceDate: item.occurrenceDate,
      startedAt: item.startedAt, endedAt: item.endedAt, durationMs: item.durationMs };
  });
  requireValue(unique(sessions, item => item.id), 'duplicate sessions.');
  const notes = input.notes.map(note => {
    requireValue(object(note) && id(note.id) && text(note.text, 10000) && timestamp(note.createdAt) && timestamp(note.updatedAt), 'note.');
    return { id: note.id, text: note.text, createdAt: note.createdAt, updatedAt: note.updatedAt };
  });
  requireValue(unique(notes, item => item.id), 'duplicate notes.');
  let timer = null;
  if (input.timer !== null) {
    const item = input.timer, base = record(item);
    requireValue(validDay(item.occurrenceDate) && timestamp(item.createdAt) &&
      (item.runningSince === null || timestamp(item.runningSince)) && Number.isInteger(item.targetMs) &&
      number(item.targetMs, 60000, 86400000) && typeof item.alerted === 'boolean' && list(item.intervals, 5000), 'timer.');
    const intervals = item.intervals.map(interval => {
      requireValue(object(interval) && timestamp(interval.start) && timestamp(interval.end) && interval.end > interval.start, 'timer interval.');
      return { start: interval.start, end: interval.end };
    });
    requireValue(intervals.every((interval, index) => interval.start >= item.createdAt && (!index || interval.start >= intervals[index - 1].end)), 'overlapping timer intervals.');
    requireValue(intervals.reduce((sum, interval) => sum + interval.end - interval.start, 0) <= item.targetMs &&
      (item.runningSince === null || item.runningSince >= (intervals.at(-1)?.end ?? item.createdAt)), 'timer duration.');
    timer = { ...base, occurrenceDate: item.occurrenceDate, createdAt: item.createdAt,
      runningSince: item.runningSince, targetMs: item.targetMs, alerted: item.alerted, intervals };
  }
  const settings = input.settings;
  requireValue(object(settings) && Number.isInteger(settings.idleMinutes) && number(settings.idleMinutes, 0, 60) &&
    typeof settings.keepAwake === 'boolean' && typeof settings.sound === 'boolean' &&
    (settings.alarmSound === undefined || typeof settings.alarmSound === 'boolean') &&
    text(settings.timerShortcut, 100, true) && text(settings.reminderShortcut, 100, true), 'settings.');
  let weather = null;
  if (settings.weather !== null) {
    const value = settings.weather;
    requireValue(object(value) && text(value.label, 80) && number(value.latitude, -90, 90) && number(value.longitude, -180, 180), 'weather location.');
    weather = { label: value.label, latitude: value.latitude, longitude: value.longitude };
  }
  const clean = { app: 'personal-hub', version: 1, revision: input.revision, activities, completions, sessions, notes, timer,
    settings: { idleMinutes: settings.idleMinutes, keepAwake: settings.keepAwake, sound: settings.sound,
      timerShortcut: settings.timerShortcut.trim(), reminderShortcut: settings.reminderShortcut.trim(), weather } };
  if (settings.alarmSound !== undefined) clean.settings.alarmSound = settings.alarmSound;
  if (input.lists !== undefined) {
    requireValue(list(input.lists, 100), 'checklists.');
    clean.lists = input.lists.map(checklist => {
      requireValue(object(checklist) && id(checklist.id) && text(checklist.title, 80) && list(checklist.items, 200), 'checklist.');
      const items = checklist.items.map(item => {
        requireValue(object(item) && id(item.id) && text(item.text, 240) && typeof item.checked === 'boolean', 'checklist item.');
        return { id: item.id, text: item.text.trim(), checked: item.checked };
      });
      requireValue(unique(items, item => item.id), 'duplicate checklist items.');
      const purchasedIds = checklist.purchasedIds;
      requireValue(purchasedIds === undefined || (list(purchasedIds, 20000) &&
        purchasedIds.every(value => id(value) && value.startsWith('chat-')) &&
        new Set(purchasedIds).size === purchasedIds.length), 'purchased checklist items.');
      return { id: checklist.id, title: checklist.title.trim(), items, ...(purchasedIds ? { purchasedIds: [...purchasedIds] } : {}) };
    });
    requireValue(unique(clean.lists, item => item.id), 'duplicate checklists.');
  }
  if (settings.weatherDisabled !== undefined) {
    requireValue(typeof settings.weatherDisabled === 'boolean', 'weather visibility.');
    clean.settings.weatherDisabled = settings.weatherDisabled;
  }
  if (input.calendarEvents !== undefined) {
    requireValue(list(input.calendarEvents, 1000), 'calendar events.');
    clean.calendarEvents = input.calendarEvents.map(item => {
      requireValue(object(item) && id(item.id) && validDay(item.date) && text(item.title, 120), 'calendar event.');
      return { id: item.id, date: item.date, title: item.title.trim() };
    });
    requireValue(unique(clean.calendarEvents, item => item.id), 'duplicate calendar events.');
  }
  if (input.birthdays !== undefined) {
    requireValue(list(input.birthdays, MAX_BIRTHDAYS), 'birthday list.');
    clean.birthdays = input.birthdays.map(item => {
      requireValue(object(item) && id(item.id) && text(item.name, 120) && typeof item.monthDay === 'string' &&
        validDay(`2000-${item.monthDay}`) && validDay(item.trackingFrom) &&
        (item.dismissedThrough === null || (validDay(item.dismissedThrough) && item.dismissedThrough >= item.trackingFrom)), 'birthday.');
      return { id: item.id, name: item.name.trim(), monthDay: item.monthDay, trackingFrom: item.trackingFrom, dismissedThrough: item.dismissedThrough };
    });
    requireValue(unique(clean.birthdays, item => item.id) && unique(clean.birthdays, birthdayKey), 'duplicate birthdays.');
  }
  for (const marker of ['weeklyRoutineInstalled', 'dailyBasicsInstalled', 'mealRoutineInstalled', 'mealCompletionInstalled', 'mealPrepInstalled', 'academyRoutineInstalled', 'studyAndJobRoutineInstalled', 'dailyLearningInstalled', 'dailyAcademiesInstalled']) {
    if (input[marker] === undefined) continue;
    requireValue(typeof input[marker] === 'boolean', 'routine installation marker.');
    clean[marker] = input[marker];
  }
  if (input.sharedRoutineRevision !== undefined) {
    requireValue(Number.isInteger(input.sharedRoutineRevision) && input.sharedRoutineRevision >= 0, 'shared routine revision.');
    clean.sharedRoutineRevision = input.sharedRoutineRevision;
  }
  if (input.spending !== undefined) clean.spending = validateSpending(input.spending);
  if (input.stockAdjustmentIds !== undefined) {
    requireValue(list(input.stockAdjustmentIds, 10000) && input.stockAdjustmentIds.every(id) &&
      new Set(input.stockAdjustmentIds).size === input.stockAdjustmentIds.length, 'stock adjustment IDs.');
    clean.stockAdjustmentIds = [...input.stockAdjustmentIds];
  }
  return clean;
}

export function encodeBackup(state, now = new Date()) {
  const raw = JSON.stringify({ format: 'personal-hub-backup', version: 1, exportedAt: now.toISOString(), data: validateState(state) });
  if (new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the 2.5 MB limit. No data was changed.');
  return raw;
}

export function decodeBackup(raw) {
  requireValue(typeof raw === 'string' && new TextEncoder().encode(raw).byteLength <= MAX_BACKUP_BYTES, 'file exceeds 2.5 MB.');
  let wrapper;
  try { wrapper = JSON.parse(raw); } catch { throw new Error('Invalid backup: malformed JSON.'); }
  requireValue(object(wrapper) && wrapper.format === 'personal-hub-backup' && wrapper.version === 1 &&
    typeof wrapper.exportedAt === 'string' && Number.isFinite(Date.parse(wrapper.exportedAt)), 'backup envelope.');
  return validateState(wrapper.data);
}

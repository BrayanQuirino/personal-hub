/** Pure domain logic. Dates are local calendar days, never UTC date slices. */
export const CATEGORIES = ['Personal', 'Learning', 'Work', 'Health', 'Home', 'Projects'];
export const MAX_REPEAT_DAYS = 365;
export const MAX_BIRTHDAYS = 500;
export const BIRTHDAY_NOTICE_DAYS = 5;

export function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseDay(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDays(key, count) {
  const date = parseDay(key);
  date.setDate(date.getDate() + count);
  return dayKey(date);
}

export function validDay(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    key >= '2000-01-01' && key <= '2100-12-31' && dayKey(parseDay(key)) === key;
}

export function validStartTime(time) {
  return typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function addBirthdays(state, entries, today = dayKey()) {
  const birthdays = state.birthdays ??= [];
  const keys = new Set(birthdays.map(item => birthdayKey(item)));
  for (const entry of entries) {
    const key = birthdayKey(entry);
    if (keys.has(key)) continue;
    birthdays.push({ ...entry, id: uid(), trackingFrom: today, dismissedThrough: null });
    keys.add(key);
  }
}

export function birthdayKey(item) {
  return `${item.monthDay}/${item.name.normalize('NFC').toLowerCase()}`;
}

export function birthdayDate(birthday, year) {
  const date = `${year}-${birthday.monthDay}`;
  return birthday.monthDay === '02-29' && !validDay(date) ? `${year}-02-28` : date;
}

export function birthdayMessages(birthdays, today = dayKey()) {
  const messages = [];
  const horizon = addDays(today, BIRTHDAY_NOTICE_DAYS);
  for (const birthday of birthdays ?? []) {
    const first = Math.max(Number(birthday.trackingFrom.slice(0, 4)), Number(birthday.dismissedThrough?.slice(0, 4) ?? 0));
    const last = Math.min(2100, Number(horizon.slice(0, 4)));
    for (let year = first; year <= last; year++) {
      const date = birthdayDate(birthday, year);
      if (date < birthday.trackingFrom || (birthday.dismissedThrough && date <= birthday.dismissedThrough) || date > horizon) continue;
      messages.push({ ...birthday, date });
      break;
    }
  }
  return messages.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export function calendarMonthDays(month) {
  const first = `${month}-01`;
  const weekday = (parseDay(first).getDay() + 6) % 7;
  const days = [];
  for (let date = first; date.slice(0, 7) === month; date = addDays(date, 1)) days.push(date);
  return [...Array(weekday).fill(null), ...days];
}

export function nextCalendarEvent(state, today = dayKey()) {
  const upcoming = (state.calendarEvents ?? []).filter(event => event.date >= today);
  for (const activity of state.activities ?? []) {
    if (!isFamilyPayment(activity)) continue;
    const startingPoints = [today, ...activity.schedules.flatMap(schedule => [schedule.from, schedule.startDate]),
      ...activity.archives.map(range => range.until).filter(Boolean)];
    for (const start of new Set(startingPoints.filter(date => date >= today))) {
      for (let offset = 0; offset <= 31; offset++) {
        const date = addDays(start, offset);
        if (validDay(date) && familyPaymentDue(activity, date)) {
          upcoming.push({ date, title: activity.title, activity: true });
          break;
        }
      }
    }
  }
  for (const birthday of state.birthdays ?? []) {
    const from = birthday.trackingFrom > today ? birthday.trackingFrom : today;
    const after = birthday.dismissedThrough;
    const year = Math.max(Number(from.slice(0, 4)), Number(after?.slice(0, 4) ?? 0));
    let date = birthdayDate(birthday, year);
    if (date < from || (after && date <= after)) date = birthdayDate(birthday, year + 1);
    if (validDay(date)) upcoming.push({ date, title: birthday.name, birthday: true });
  }
  return upcoming.sort((a, b) => a.date.localeCompare(b.date) ||
    Number(Boolean(a.birthday)) - Number(Boolean(b.birthday)) || a.title.localeCompare(b.title))[0];
}

const activityTitleKey = title => title.trim().toLowerCase().replace(/\s+/g, ' ');
const isFamilyPayment = activity => activityTitleKey(activity.title) === 'give gasto';
const familyPaymentDay = schedule => schedule?.frequency === 'monthly' && ['15', '30'].includes(schedule.startDate.slice(-2));

function familyPaymentDue(activity, date) {
  return familyPaymentDay(scheduleOn(activity, date)) && isDue(activity, date);
}

export function calendarFamilyPayments(activities, date) {
  return activities.find(activity => isFamilyPayment(activity) && familyPaymentDue(activity, date));
}

export function hasSharedActivity(activities, item) {
  return activities.some(activity => {
    if (activity.id === item.id) return true;
    if (activityTitleKey(activity.title) !== activityTitleKey(item.title)) return false;
    const schedule = activity.schedules.at(-1);
    if (item.frequency === 'daily') return activity.category === item.category && schedule?.frequency === 'daily';
    return item.frequency === 'monthly' && isFamilyPayment(activity) && familyPaymentDay(schedule) &&
      schedule.startDate.slice(-2) === item.date.slice(-2);
  });
}

export function uid() {
  return globalThis.crypto?.randomUUID?.() ??
    `hub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function initializeChecklists(state) {
  state.lists ??= ['Groceries', 'To-do'].map(title => ({ id: uid(), title, items: [] }));
}

export function isGroceryList(title) {
  return /grocer|shopping|compra/i.test(title);
}

export function saveChecklist(state, title, id) {
  initializeChecklists(state);
  if (!id) {
    const created = { id: uid(), title, items: [] };
    state.lists.push(created);
    return created.id;
  }
  const list = state.lists.find(item => item.id === id);
  if (!list) throw new Error('This list is no longer available.');
  list.title = title;
  return list.id;
}

export function saveChecklistItem(state, listId, patch, id) {
  const list = state.lists?.find(item => item.id === listId);
  if (!list) throw new Error('This list is no longer available.');
  if (!id) {
    list.items.push({ id: uid(), text: patch.text, checked: false });
    return;
  }
  const item = list.items.find(entry => entry.id === id);
  if (!item) throw new Error('This item is no longer available.');
  if (patch.checked === true && isGroceryList(list.title)) {
    list.items = list.items.filter(entry => entry.id !== id);
    // Shared items are imported repeatedly. Remember purchases without keeping them in the list.
    if (id.startsWith('chat-') && !list.purchasedIds?.includes(id)) (list.purchasedIds ??= []).push(id);
    return;
  }
  if (patch.text !== undefined) item.text = patch.text;
  if (patch.checked !== undefined) item.checked = patch.checked;
}

export function scheduleOn(activity, date) {
  for (let index = activity.schedules.length - 1; index >= 0; index--) {
    if (activity.schedules[index].from <= date) return activity.schedules[index];
  }
  return undefined;
}

export const SPENDING_CATEGORIES = ['Groceries', 'Household', 'Eating out', 'Transport', 'Health', 'Other'];
export const STOCK_UNITS = ['unit', 'pack', 'carton', 'bottle', 'bag', 'kg', 'g', 'L', 'mL'];
export const COUNTABLE_STOCK_UNITS = ['unit', 'pack', 'carton', 'bottle', 'bag'];
export const STOCK_PACKAGING_TYPES = COUNTABLE_STOCK_UNITS.slice(1);
export const MAX_PACKAGE_UNITS = 10000;
export const MAX_STOCK_QUANTITY = 1000000;
export const STOCK_GROUPS = ['Fridge', 'Pantry', 'Produce', 'Household'];

export function stockGroup(name, category) {
  const label = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (category === 'Household' || /\b(soap|detergent|dish soap|cleaner|bleach|shampoo|jabon|detergente|cloro|papel higienico|limpiador)\b/.test(label)) return 'Household';
  if (/\b(milk|eggs?|cheese|yogur\w*|cream|butter|leche|huevos?|queso|crema|mantequilla|carne|pollo|chicken|beef)\b/.test(label)) return 'Fridge';
  if (/\b(tomato\w*|jitomate\w*|tomate\w*|apple\w*|manzana\w*|avocado\w*|aguacate\w*|banana\w*|platano\w*|lettuce|lechuga\w*|onion\w*|cebolla\w*|potato\w*|papa\w*|limon\w*|lemon\w*|carrot\w*|zanahoria\w*)\b/.test(label)) return 'Produce';
  return 'Pantry';
}

export function productKey(name, unit) {
  return JSON.stringify([name.trim().normalize('NFC').toLowerCase().replace(/\s+/g, ' '), unit]);
}

export function stockIdentities(product) {
  const identities = new Map((product.aliases ?? []).map(alias => [productKey(alias.name, alias.unit), alias]));
  if (product.packaging) {
    const { type, unitsPerPackage } = product.packaging;
    identities.set(productKey(product.name, type), { name: product.name, unit: type, factor: unitsPerPackage });
  }
  identities.set(productKey(product.name, product.unit), { name: product.name, unit: product.unit, factor: 1 });
  return identities;
}

export function stockIndex(products) {
  const index = new Map();
  for (const product of products) {
    for (const [key, { factor }] of stockIdentities(product)) index.set(key, { product, factor });
  }
  return index;
}

export function findStockProduct(products, name, unit) {
  const key = productKey(name, unit);
  for (const product of products) {
    const identity = stockIdentities(product).get(key);
    if (identity) return { product, factor: identity.factor };
  }
}

const metricUnits = { kg: ['mass', 1000], g: ['mass', 1], L: ['volume', 1000], mL: ['volume', 1] };

export function stockConversionFactor(from, to, packaging) {
  if (from === to) return 1;
  if (packaging && from === packaging.type && to === 'unit') return packaging.unitsPerPackage;
  if (packaging && from === 'unit' && to === packaging.type) return 1 / packaging.unitsPerPackage;
  const a = metricUnits[from], b = metricUnits[to];
  if (a && b && a[0] === b[0]) return a[1] / b[1];
}

function convertStockQuantity(quantity, factor) {
  const exact = quantity * factor;
  const rounded = Math.round(exact * 1000) / 1000;
  if (!Number.isFinite(exact) || exact < 0 || rounded > MAX_STOCK_QUANTITY ||
      Math.abs(exact - rounded) > 1e-7) throw new Error('This conversion exceeds the inventory limit or requires more than three decimal places.');
  return rounded;
}

export function editStockProduct(state, product, fields, date) {
  const { name, unit, quantity, packaging } = fields;
  if (!name.trim() || !STOCK_UNITS.includes(unit) || (packaging &&
      (!STOCK_PACKAGING_TYPES.includes(packaging.type) || !Number.isInteger(packaging.unitsPerPackage) ||
      packaging.unitsPerPackage < 1 || packaging.unitsPerPackage > MAX_PACKAGE_UNITS ||
      !['unit', packaging.type].includes(unit)))) throw new Error('Check the product name, unit and package size.');
  const nextUnit = packaging ? 'unit' : unit;
  const inputFactor = stockConversionFactor(unit, nextUnit, packaging);
  const oldFactor = stockConversionFactor(product.unit, nextUnit, packaging ?? product.packaging);
  if (oldFactor === undefined) throw new Error('Choose a compatible measurement or specify the original packaging type and its unit count.');
  const nextQuantity = convertStockQuantity(quantity, inputFactor);
  const previousQuantity = convertStockQuantity(product.quantity, oldFactor);
  if (nextQuantity < previousQuantity && date < product.updated) throw new Error('Stock changed. Review the current quantity.');
  const previous = product.beforeDepletion;
  const depletedQuantity = previous && convertStockQuantity(previous.quantity, oldFactor);
  const updated = { ...product, name: name.trim(), unit: nextUnit, quantity: previousQuantity, packaging };
  const identities = stockIdentities(updated);
  const original = stockIdentities(product);
  const aliases = new Map();
  const canonical = productKey(updated.name, updated.unit);
  const packageKey = packaging && productKey(updated.name, packaging.type);
  for (const [key, alias] of original) {
    if (key !== canonical && key !== packageKey) aliases.set(key, { ...alias, factor: alias.factor * oldFactor });
  }
  updated.aliases = [...aliases.values()];
  if (updated.aliases.length > 50) throw new Error('This product has reached the limit for saved names and units.');
  for (const key of new Set([...identities.keys(), ...aliases.keys()])) {
    if (state.spending.products.some(other => other.id !== product.id && stockIdentities(other).has(key))) {
      throw new Error('This name and unit already link to another inventory product.');
    }
  }
  if (previous) updated.beforeDepletion = { ...previous, quantity: depletedQuantity };
  Object.assign(product, updated);
  if (!packaging) delete product.packaging;
  if (!updated.aliases.length) delete product.aliases;
  if (nextQuantity !== previousQuantity || product.availableWithoutCount) {
    setStock(state, { ...product, quantity: nextQuantity }, date, nextQuantity < previousQuantity ? 'consume' : 'count');
  }
  return product;
}

export function receiptKey({ merchant, date, totalCents, lines }) {
  return JSON.stringify([merchant.trim().toLowerCase().replace(/\s+/g, ' '), date, totalCents,
    lines.map(line => JSON.stringify([line.name.trim().toLowerCase(), line.quantity, line.unit, line.cents])).sort()]);
}

export function setStock(state, { name, unit, quantity, group, category }, date, kind = 'count') {
  state.spending ??= { receipts: [], products: [] };
  const match = findStockProduct(state.spending.products, name, unit);
  let product = match?.product;
  const converted = convertStockQuantity(quantity, match?.factor ?? 1);
  if (!product) {
    product = { id: uid(), name, unit, group: group ?? stockGroup(name, category), quantity: 0, updated: date, started: null, cycles: [] };
    state.spending.products.push(product);
  }
  const next = kind === 'purchase' ? convertStockQuantity(product.quantity + converted, 1) : converted;
  if (kind === 'consume' && (next >= product.quantity || date < product.updated)) throw new Error('Stock changed. Review the current quantity.');
  if (!next) {
    if (product.quantity > 0) {
      const addedCycle = kind === 'consume' && Boolean(product.started);
      product.beforeDepletion = { quantity: product.quantity, updated: product.updated, started: product.started, addedCycle };
      if (addedCycle) {
        if (product.cycles.length === 120) product.beforeDepletion.droppedCycle = product.cycles.shift();
        const days = Math.round((Date.parse(date) - Date.parse(product.started)) / 86400000);
        product.cycles.push({ date, days });
      }
    }
    product.started = null;
  } else if (!product.quantity && kind === 'purchase') {
    product.started = date;
  } else if (kind === 'purchase' && product.started && date < product.started) {
    product.started = date;
  } else if (kind === 'count' && next !== product.quantity) {
    product.started = null;
  }
  if (next) delete product.beforeDepletion;
  delete product.availableWithoutCount;
  product.quantity = next;
  if (group) product.group = group;
  if (date > product.updated) product.updated = date;
  return product;
}

export function returnToStock(product) {
  const previous = product.beforeDepletion;
  if (product.quantity !== 0 || !previous) throw new Error('The previous stock quantity is unavailable.');
  if (previous.addedCycle) product.cycles.pop();
  if (previous.droppedCycle) product.cycles.unshift(previous.droppedCycle);
  Object.assign(product, { quantity: previous.quantity, updated: previous.updated, started: previous.started });
  delete product.beforeDepletion;
}

export function isInStock(product) {
  return product.quantity > 0 || product.availableWithoutCount === true;
}

export function adjustStockUnit(state, product, delta, date) {
  if (!COUNTABLE_STOCK_UNITS.includes(product.unit) || (delta !== -1 && delta !== 1)) {
    throw new Error('Only counted products can be adjusted one unit at a time.');
  }
  const quantity = Math.round(Math.max(0, product.quantity + delta) * 1000) / 1000;
  if (quantity > MAX_STOCK_QUANTITY) throw new Error('Quantity is above the inventory limit.');
  if (quantity === product.quantity) return product;
  return delta < 0 ? setStock(state, { ...product, quantity }, date, 'consume') :
    setStock(state, { ...product, quantity: 1 }, date, 'purchase');
}

export function toggleStockAvailability(state, product, date) {
  if (product.quantity > 0) {
    setStock(state, { ...product, quantity: 0 }, date, 'consume');
  } else if (product.availableWithoutCount) {
    delete product.availableWithoutCount;
  } else if (product.beforeDepletion) {
    returnToStock(product);
  } else {
    product.availableWithoutCount = true;
  }
}

export function saveReceipt(state, receipt, today = dayKey()) {
  if (receipt.date > today) throw new Error('Choose a receipt date on or before today.');
  state.spending ??= { receipts: [], products: [] };
  const key = receiptKey(receipt);
  if (state.spending.receipts.some(item => receiptKey(item) === key)) throw new Error('This receipt is already recorded.');
  state.spending.receipts.push({ ...receipt, id: uid() });
  for (const line of receipt.lines) {
    if (line.stock) setStock(state, line, receipt.date, 'purchase');
  }
}

function visitReceiptSpending(receipt, visit) {
  let remainder = receipt.totalCents;
  for (const line of receipt.lines) {
    visit(line.category, line.cents);
    remainder -= line.cents;
  }
  visit(receipt.category, remainder);
}

export function spendingSummary(receipts, start, end) {
  const entries = receipts.filter(item => item.date >= start && item.date <= end).reverse().sort((a, b) => b.date.localeCompare(a.date));
  const categories = new Map(SPENDING_CATEGORIES.map(category => [category, 0]));
  let total = 0;
  for (const receipt of entries) {
    total += receipt.totalCents;
    visitReceiptSpending(receipt, (category, cents) => categories.set(category, categories.get(category) + cents));
  }
  return { entries, total, categories: [...categories].filter(([, cents]) => cents > 0).sort((a, b) => b[1] - a[1]) };
}

export function weeklySpending(receipts, today = dayKey()) {
  const { buckets, total } = expenseChart(receipts, 'week', today, today);
  return { daily: buckets, total };
}

export function shiftSpendingPeriod(period, date, direction) {
  if (period === 'day' || period === 'week') return addDays(date, direction * (period === 'week' ? 7 : 1));
  const selected = parseDay(date);
  selected.setDate(1);
  if (period === 'month') selected.setMonth(selected.getMonth() + direction);
  else selected.setFullYear(selected.getFullYear() + direction);
  return dayKey(selected);
}

export function expenseChart(receipts, period, date, today = dayKey()) {
  const { start, end } = periodBounds(period, date, today);
  const last = addDays(shiftSpendingPeriod(period, start, 1), -1);
  const yearly = period === 'year';
  const buckets = new Map();
  for (let bucket = start; bucket <= last;
    bucket = yearly ? shiftSpendingPeriod('month', bucket, 1) : addDays(bucket, 1)) buckets.set(bucket, 0);
  let total = 0;
  const entries = [];
  for (const receipt of receipts) {
    if (receipt.date < start || receipt.date > end) continue;
    const bucket = yearly ? `${receipt.date.slice(0, 7)}-01` : receipt.date;
    buckets.set(bucket, buckets.get(bucket) + receipt.totalCents);
    total += receipt.totalCents;
    if (period === 'day') entries.push(receipt);
  }
  return { start, end, buckets, total, entries: entries.reverse() };
}

export function expenseAxis(maximum) {
  const target = Math.max(1, maximum / 4);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].find(unit => unit * magnitude >= target) * magnitude;
  return Array.from({ length: 5 }, (_, index) => step * index);
}

const sumValues = values => values.reduce((sum, value) => sum + value, 0);
const average = values => sumValues(values) / values.length;
const monthStart = date => `${date.slice(0, 7)}-01`;
const daysInMonth = start => Number(addDays(shiftSpendingPeriod('month', start, 1), -1).slice(-2));
const merchantKey = merchant => merchant.trim().toLowerCase().replace(/\s+/g, ' ');

function quantile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * share;
  const below = Math.floor(at);
  return sorted[below] + (sorted[Math.ceil(at)] - sorted[below]) * (at - below);
}

function spendingCeiling(values) {
  const median = quantile(values, 0.5);
  if (!median || values.length < 4) return Infinity;
  const deviation = quantile(values.map(value => Math.abs(value - median)), 0.5);
  return median + Math.max(3 * deviation, median * 0.75);
}

function monthlyRecurringGroups(months, recentMonths, twiceMonthly = false) {
  const byPayee = new Map();
  for (const month of months) {
    for (const receipt of month.entries) {
      const payee = merchantKey(receipt.merchant);
      const key = JSON.stringify([payee, receipt.category]);
      if (!byPayee.has(key)) byPayee.set(key, new Map());
      const history = byPayee.get(key);
      if (!history.has(month.date)) history.set(month.date, []);
      history.get(month.date).push(receipt);
    }
  }
  const groups = [];
  const streams = [];
  for (const history of byPayee.values()) {
    if (twiceMonthly && recentMonths.every(date => history.get(date)?.length === 2)) {
      const ordered = [...history].filter(([, entries]) => entries.length === 2)
        .map(([date, entries]) => [date, [...entries].sort((a, b) => a.date.localeCompare(b.date))]);
      if (ordered.every(([, entries]) => elapsedDays(entries[0].date, entries[1].date) >= 7)) {
        streams.push(...[0, 1].map(index => new Map(ordered.map(([date, entries]) => [date, [entries[index]]]))));
        continue;
      }
    }
    streams.push(history);
  }
  for (const history of streams) {
    const recent = recentMonths.map(date => history.get(date) ?? []);
    if (!recent.every(entries => entries.length === 1)) continue;
    const typical = quantile(recent.map(([receipt]) => receipt.totalCents), 0.5);
    const day = quantile(recent.map(([receipt]) => Number(receipt.date.slice(-2))), 0.5);
    const matches = receipt => Math.abs(receipt.totalCents - typical) <= typical * 0.15 &&
      Math.abs(Number(receipt.date.slice(-2)) - day) <= 4;
    if (!recent.every(([receipt]) => matches(receipt))) continue;
    const historical = [...history.values()].filter(entries => entries.length === 1 && matches(entries[0]));
    groups.push({ recent: recent.flat(), historical: historical.flat() });
  }
  return groups;
}

export function monthlySpendingForecast(receipts, today = dayKey()) {
  const current = monthStart(today);
  const nextMonth = shiftSpendingPeriod('month', current, 1);
  const eligible = receipts.filter(receipt => receipt.date <= today);
  const first = eligible.reduce((earliest, receipt) => receipt.date < earliest ? receipt.date : earliest, today);
  const firstComplete = first.endsWith('-01') ? first : shiftSpendingPeriod('month', first, 1);
  const latest = eligible.reduce((date, receipt) => receipt.date > date ? receipt.date : date, '');
  const byMonth = new Map();
  for (let date = shiftSpendingPeriod('month', current, -12); date < current; date = shiftSpendingPeriod('month', date, 1)) {
    if (date >= firstComplete) byMonth.set(date, { date, days: daysInMonth(date), entries: [], total: 0, rates: new Map() });
  }
  const activeWeeks = new Set();
  for (const receipt of eligible) {
    const month = byMonth.get(monthStart(receipt.date));
    if (!month) continue;
    month.entries.push(receipt);
    month.total += receipt.totalCents;
    activeWeeks.add(periodBounds('week', receipt.date, today).start);
  }
  const months = [...byMonth.values()];
  const observed = months.filter(month => month.entries.length);
  if (observed.length < 3 || activeWeeks.size < 8 || latest < addDays(today, -45)) return { nextMonth, observedMonths: observed.length };

  const recentMonths = [...byMonth.keys()].slice(-3);
  const weekStart = periodBounds('week', today, today).start;
  const weeks = new Map(Array.from({ length: 8 }, (_, index) => [addDays(weekStart, (index - 8) * 7), 0]));
  const currentRecords = eligible.filter(receipt => monthStart(receipt.date) === current);
  const recurring = monthlyRecurringGroups([...months, { date: current, entries: currentRecords }], recentMonths);
  const recurringReceipts = new Set(recurring.flatMap(group => group.historical));
  const recurringCategories = new Map();
  for (const group of recurring) {
    for (const receipt of group.recent) visitReceiptSpending(receipt, (category, cents) =>
      recurringCategories.set(category, (recurringCategories.get(category) ?? 0) + cents / group.recent.length));
  }
  for (const receipt of eligible) {
    if (recurringReceipts.has(receipt)) continue;
    const month = byMonth.get(monthStart(receipt.date));
    if (month) visitReceiptSpending(receipt, (category, cents) =>
      month.rates.set(category, (month.rates.get(category) ?? 0) + cents / month.days));
    const week = periodBounds('week', receipt.date, today).start;
    if (weeks.has(week)) weeks.set(week, weeks.get(week) + receipt.totalCents);
  }

  const weekly = [...weeks.values()];
  const limit = spendingCeiling(weekly);
  const compareWeeks = weekly.map(value => Math.min(value, limit));
  const previousWeekly = average(compareWeeks.slice(0, 4));
  const recentWeekly = average(compareWeeks.slice(4));
  const activeIn = values => values.filter(Boolean).length;
  const trend = previousWeekly && activeIn(weekly.slice(0, 4)) >= 3 && activeIn(weekly.slice(4)) >= 3 ?
    Math.min(1.15, Math.max(0.85, 1 + (recentWeekly / previousWeekly - 1) * 0.35)) : 1;
  const weights = months.map((_, index) => 0.78 ** (months.length - 1 - index));
  const weighted = sumValues(weights), days = daysInMonth(nextMonth);
  const adjustedMonthly = months.map(() => 0);
  const variableSizes = months.flatMap(month => month.entries.filter(receipt => !recurringReceipts.has(receipt))
    .map(receipt => receipt.totalCents));
  const unusualPurchase = variableSizes.length >= 8 ? quantile(variableSizes, 0.75) * 3 : Infinity;
  const categories = SPENDING_CATEGORIES.map(category => {
    const rates = months.map(month => month.rates.get(category) ?? 0);
    // A category seen in just one month has no comparable history of its own.
    const isolated = rates.filter(Boolean).length === 1;
    const ceiling = spendingCeiling(rates);
    const adjusted = rates.map((rate, index) =>
      Math.min(rate, isolated ? unusualPurchase / months[index].days : ceiling));
    const recurringCents = recurringCategories.get(category) ?? 0;
    for (const [index, rate] of adjusted.entries()) adjustedMonthly[index] += rate * days + recurringCents;
    const projected = sumValues(adjusted.map((rate, index) => rate * weights[index])) / weighted * days * trend;
    return [category, Math.round(projected + recurringCents)];
  }).filter(([, cents]) => cents > 0).sort((a, b) => b[1] - a[1]);
  const total = sumValues(categories.map(([, cents]) => cents));
  const historicalAverage = average(months.map(month => month.total));
  const range = observed.length < 6 ? undefined : [
    Math.min(total, Math.round(quantile(adjustedMonthly, 0.2))),
    Math.max(total, Math.round(quantile(adjustedMonthly, 0.8)))
  ];
  return { nextMonth, observedMonths: observed.length, total, categories, historicalAverage, range };
}

export function stockPurchaseHistory(receipts, products) {
  const index = stockIndex(products), history = new Map();
  for (const receipt of receipts) {
    const transaction = new Map();
    for (const line of receipt.lines) {
      const match = index.get(productKey(line.name, line.unit));
      if (!match) continue;
      const entry = transaction.get(match.product.id) ?? { date: receipt.date, quantity: 0, cents: 0 };
      entry.quantity += line.quantity * match.factor;
      entry.cents += line.cents;
      transaction.set(match.product.id, entry);
    }
    for (const [id, entry] of transaction) {
      if (!history.has(id)) history.set(id, []);
      history.get(id).push(entry);
    }
  }
  for (const entries of history.values()) entries.sort((a, b) => a.date.localeCompare(b.date));
  return history;
}

const elapsedDays = (start, end) => (Date.parse(end) - Date.parse(start)) / 86400000;

export function shortSpendingForecast(receipts, products, today = dayKey()) {
  const start = addDays(today, 1), end = addDays(today, 14);
  const ledger = receipts.filter(receipt => receipt.date <= today && receipt.date >= addDays(today, -150));
  const stock = stockIndex(products);
  const purchases = stockPurchaseHistory(ledger, products);
  const items = [];
  const countNeeded = [], unpriced = [];
  const record = (label, date, cents, reason) => items.push({ label, date, cents: Math.round(cents), reason });
  for (const product of products) {
    if (product.availableWithoutCount) { countNeeded.push(product.name); continue; }
    const entries = purchases.get(product.id) ?? [];
    const priced = entries.filter(entry => entry.cents > 0);
    if (!priced.length) {
      if (!product.quantity) unpriced.push(product.name);
      continue;
    }
    const dates = [...new Set(entries.map(entry => entry.date))];
    const intervals = dates.slice(1).map((date, index) => elapsedDays(dates[index], date));
    const cycleDays = product.cycles.slice(-5).map(cycle => cycle.days).filter(days => days > 0);
    const lot = quantile(priced.slice(-5).map(entry => entry.quantity), 0.5);
    const price = quantile(priced.slice(-5).map(entry => entry.cents / entry.quantity), 0.5);
    const cadence = intervals.length ? quantile(intervals.slice(-6), 0.5) : 0;
    const duration = cycleDays.length ? quantile(cycleDays, 0.5) : cadence;
    const daysLeft = product.quantity && duration ? Math.ceil(product.quantity / lot * duration) : 0;
    if (product.quantity && (!duration || daysLeft > 14)) continue;
    const date = addDays(today, Math.max(1, daysLeft));
    const basis = product.quantity
      ? `${product.quantity} ${product.unit} on hand · about ${daysLeft} days of stock left`
      : 'Out of stock';
    record(product.name, date, lot * price,
      `${basis} · typical purchase: ${Number(lot.toFixed(3))} ${product.unit} at recent prices`);
  }

  // Product lines have already informed replenishment. Use only the unallocated
  // portion of each receipt for the recurring and historical components.
  const remainder = new Map(ledger.map(receipt => [receipt, receipt.totalCents - sumValues(receipt.lines
    .filter(line => stock.has(productKey(line.name, line.unit))).map(line => line.cents))]));
  const current = monthStart(today);
  const recentMonths = [-3, -2, -1].map(offset => shiftSpendingPeriod('month', current, offset));
  const byMonth = new Map([...recentMonths, current].map(date => [date, []]));
  for (const receipt of ledger) byMonth.get(monthStart(receipt.date))?.push(receipt);
  const recurring = monthlyRecurringGroups([...byMonth].map(([date, entries]) => ({ date, entries })), recentMonths, true);
  const recurringEntries = new Set(recurring.flatMap(group => group.historical));
  for (const group of recurring) {
    const cents = quantile(group.recent.map(receipt => remainder.get(receipt)), 0.5);
    if (!cents) continue;
    const sample = group.recent[0];
    const day = Math.round(quantile(group.recent.map(receipt => Number(receipt.date.slice(-2))), 0.5));
    const matches = (receipt, date) => merchantKey(receipt.merchant) === merchantKey(sample.merchant) &&
      receipt.category === sample.category && Math.abs(elapsedDays(date, receipt.date)) <= 3 &&
      Math.abs(remainder.get(receipt) - cents) <= cents * 0.15;
    for (const [month, entries] of byMonth) {
      const expected = addDays(month, Math.min(day, daysInMonth(month)) - 1);
      for (const receipt of entries) if (matches(receipt, expected)) recurringEntries.add(receipt);
    }
    for (let month = monthStart(start); month <= end; month = shiftSpendingPeriod('month', month, 1)) {
      const date = addDays(month, Math.min(day, daysInMonth(month)) - 1);
      const paid = byMonth.get(month)?.some(receipt => matches(receipt, date));
      if (date < start || date > end || paid) continue;
      record(group.recent.at(-1).merchant, date, cents, 'Recurring monthly purchase · typical recorded amount');
    }
  }

  const weekStart = periodBounds('week', today, today).start;
  const firstWeek = addDays(weekStart, -56);
  const earliest = ledger.reduce((first, receipt) => receipt.date < first ? receipt.date : first, today);
  const latest = ledger.reduce((last, receipt) => receipt.date > last ? receipt.date : last, '');
  const weeks = new Map();
  for (let week = firstWeek; week < weekStart; week = addDays(week, 7)) {
    if (week >= earliest) weeks.set(week, { recorded: false, cents: 0 });
  }
  for (const receipt of ledger) {
    const week = weeks.get(periodBounds('week', receipt.date, today).start);
    if (!week) continue;
    week.recorded = true;
    if (!recurringEntries.has(receipt)) week.cents += remainder.get(receipt);
  }
  const historyReady = [...weeks.values()].filter(week => week.recorded).length >= 4 && latest >= addDays(today, -21);
  if (historyReady) {
    const amounts = [...weeks.values()].map(week => week.cents);
    const ceiling = spendingCeiling(amounts);
    const baseline = average(amounts.map(cents => Math.min(cents, ceiling))) * 2;
    if (baseline >= 1) record('Other spending', null, baseline, 'Average of recent complete weeks, after removing inventory and recurring purchases');
  }
  items.sort((a, b) => (a.date ?? end).localeCompare(b.date ?? end) || a.label.localeCompare(b.label));
  return { start, end, items, historyReady, countNeeded, unpriced,
    total: items.length || historyReady ? sumValues(items.map(item => item.cents)) : undefined };
}

export function isDue(activity, date) {
  if (activity.archives.some(range => date >= range.from && (range.until === null || date < range.until))) return false;
  const schedule = scheduleOn(activity, date);
  if (!schedule || date < schedule.startDate || (schedule.endDate && date > schedule.endDate)) return false;
  if (schedule.frequency === 'once') return date === schedule.startDate;
  if (schedule.frequency === 'daily') return true;
  if (schedule.frequency === 'monthly') {
    const occurrence = parseDay(date);
    const lastDay = new Date(occurrence.getFullYear(), occurrence.getMonth() + 1, 0, 12).getDate();
    return occurrence.getDate() === Math.min(parseDay(schedule.startDate).getDate(), lastDay);
  }
  if (schedule.frequency === 'interval') {
    // Map local calendar labels onto a fixed-length day grid so DST cannot shift the cadence.
    const dayNumber = key => Date.parse(`${key}T00:00:00Z`) / 86400000;
    return (dayNumber(date) - dayNumber(schedule.startDate)) % schedule.intervalDays === 0;
  }
  return parseDay(date).getDay() === parseDay(schedule.startDate).getDay();
}

export function completed(state, activityId, date) {
  return state.completions.find(item => item.activityId === activityId && item.date === date);
}

/** Past unfinished one-off activities carry into Today, retaining their original occurrence date. */
export function rowsForDate(state, date, carryOver = false, completionIndex = null) {
  const lookup = completionIndex ?? new Map(state.completions.map(item => [`${item.activityId}/${item.date}`, item]));
  const rows = [];
  for (const activity of state.activities) {
    const schedule = scheduleOn(activity, date);
    const doneToday = lookup.get(`${activity.id}/${date}`);
    if (isDue(activity, date) || doneToday) {
      rows.push({ activity, date, schedule, done: Boolean(doneToday), overdue: false });
    } else if (carryOver && !activity.archivedOn && schedule?.frequency === 'once' &&
      schedule.startDate < date && isDue(activity, schedule.startDate) &&
      !lookup.has(`${activity.id}/${schedule.startDate}`)) {
      rows.push({ activity, date: schedule.startDate, schedule, done: false, overdue: true });
    }
  }
  return rows.sort((a, b) => (a.schedule?.startTime ?? '99:99').localeCompare(b.schedule?.startTime ?? '99:99'));
}

export function saveActivity(state, fields, id, today = dayKey(), now = Date.now()) {
  const existing = state.activities.find(activity => activity.id === id);
  const schedule = { from: today, startDate: fields.startDate, frequency: fields.frequency, minutes: fields.minutes };
  if (fields.startTime) schedule.startTime = fields.startTime;
  if (fields.protected) schedule.protected = true;
  if (fields.protected && fields.mealCompletion) schedule.mealCompletion = true;
  if (fields.frequency === 'interval') schedule.intervalDays = fields.intervalDays;
  if (fields.frequency !== 'once' && fields.endDate) schedule.endDate = fields.endDate;
  if (!existing) {
    state.activities.push({ id: uid(), title: fields.title, details: fields.details,
      category: fields.category, createdAt: now, archivedOn: null, archives: [], schedules: [schedule] });
    return;
  }
  // Preserve old calendar expectations. Only schedule changes create a new revision.
  const prior = scheduleOn(existing, today);
  const changed = !prior || ['startDate', 'startTime', 'frequency', 'minutes', 'intervalDays', 'endDate', 'protected', 'mealCompletion'].some(key => prior[key] !== schedule[key]);
  if (changed) {
    existing.schedules = existing.schedules.filter(item => item.from < today);
    existing.schedules.push(schedule);
  }
  Object.assign(existing, { title: fields.title, details: fields.details, category: fields.category });
}

export function applyTimedRoutinePlan(state, plan, today = dayKey()) {
  const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const groups = new Map();
  for (const item of plan) {
    const key = JSON.stringify([item.category, item.title]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const entries of groups.values()) {
    const { category, title } = entries[0];
    const available = state.activities.filter(item => item.category === category && item.title === title && !item.archivedOn);
    const slots = entries.filter(item => item.day !== 'retire').map(item => {
      const weekday = weekdays.indexOf(item.day);
      const frequency = item.day === 'daily' ? 'daily' : item.day === 'interval' ? 'interval' : 'weekly';
      return { ...item, frequency, weekday };
    });
    const sameCadence = (schedule, slot) => schedule?.frequency === slot.frequency &&
      (slot.frequency !== 'weekly' || parseDay(schedule.startDate).getDay() === slot.weekday) &&
      (slot.frequency !== 'interval' || schedule.intervalDays === slot.intervalDays);
    // Reserve exact matches before using another occurrence of the same activity.
    const matches = slots.map(slot => {
      const index = available.findIndex(item => {
        const schedule = scheduleOn(item, today);
        return sameCadence(schedule, slot) && schedule.startTime === slot.startTime;
      });
      return index < 0 ? null : available.splice(index, 1)[0];
    });
    for (const [index, slot] of slots.entries()) {
      const existing = matches[index] ?? available.shift();
      const schedule = existing && scheduleOn(existing, today);
      const startDate = sameCadence(schedule, slot) ? schedule.startDate :
        slot.frequency === 'weekly' ? addDays(today, (slot.weekday - parseDay(today).getDay() + 7) % 7) : today;
      const meal = category === 'Home' && ['Breakfast', 'Lunch', 'Dinner'].includes(title);
      saveActivity(state, { ...slot, startDate, details: existing?.details ?? (title === 'Dinner' ? 'Optional meal window' : ''),
        protected: meal || schedule?.protected, mealCompletion: meal || schedule?.mealCompletion }, existing?.id, today);
    }
    for (const leftover of available) {
      if (state.timer?.activityId === leftover.id && state.timer.occurrenceDate >= today) throw new Error('Save the active timer before replacing its scheduled activity.');
      toggleArchive(state, leftover.id, today);
    }
  }
}

export function addRoutinePlan(state, plan, today = dayKey()) {
  const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  let added = 0;
  for (const { day, title, category, minutes, previousTitle } of plan) {
    const frequency = day === 'daily' ? 'daily' : 'weekly';
    const weekday = weekdays.indexOf(day);
    const exists = state.activities.some(activity => {
      const schedule = scheduleOn(activity, today);
      return (activity.title === title || activity.title === previousTitle) && activity.category === category && schedule?.frequency === frequency &&
        (frequency === 'daily' || parseDay(schedule.startDate).getDay() === weekday);
    });
    if (exists) continue;
    const startDate = frequency === 'daily' ? today : addDays(today, (weekday - parseDay(today).getDay() + 7) % 7);
    saveActivity(state, { title, category, minutes, details: '', frequency, startDate }, undefined, today);
    added++;
  }
  return added;
}

export function installWeeklyRoutine(state, today = dayKey()) {
  let added = 0;
  if (!state.weeklyRoutineInstalled) {
    added += addRoutinePlan(state, [
      { day: 'daily', minutes: 30, category: 'Learning', title: 'Practice Japanese' },
      { day: 'sat', minutes: 45, category: 'Home', title: 'Buy groceries' },
      ...['mon', 'tue', 'thu', 'sat'].map(day => ({
        day, minutes: 120, category: 'Projects', title: 'Betting focus block', previousTitle: 'Project focus block'
      }))
    ], today);
    state.weeklyRoutineInstalled = true;
  }
  if (!state.dailyBasicsInstalled) {
    added += addRoutinePlan(state, [
      { day: 'daily', minutes: 25, category: 'Health', title: 'Go for a walk' },
      { day: 'daily', minutes: 15, category: 'Learning', title: 'Read' }
    ], today);
    state.dailyBasicsInstalled = true;
  }
  return added;
}

export function installDailyLearning(state, today = dayKey()) {
  if (state.dailyLearningInstalled) return 0;
  const isDailyLearning = activity => activity.category === 'Learning' && !activity.archivedOn &&
    scheduleOn(activity, today)?.frequency === 'daily';
  const english = state.activities.find(activity => isDailyLearning(activity) &&
    /^(practice|practique) english$/i.test(activity.title.trim()));
  const japanese = state.activities.find(activity => isDailyLearning(activity) &&
    /^practice japanese$/i.test(activity.title.trim()));
  if (english && !japanese) english.title = 'Practice Japanese';
  else if (english && japanese) toggleArchive(state, english.id, today);
  const added = addRoutinePlan(state, [
    { day: 'daily', title: 'Listen to audiobook', category: 'Learning', minutes: 15 }
  ], today);
  state.dailyLearningInstalled = true;
  return added;
}

export function installAcademyRoutine(state, today = dayKey()) {
  if (state.dailyAcademiesInstalled) return 0;
  let added = 0;
  for (const title of ['Claude Academy', 'OpenAI Academy']) {
    const existing = state.activities.filter(activity => activity.title === title && activity.category === 'Learning' && !activity.archivedOn);
    const keep = existing.find(activity => scheduleOn(activity, today)?.frequency === 'daily') ?? existing[0];
    const prior = keep && scheduleOn(keep, today);
    for (const activity of existing) {
      if (activity !== keep && scheduleOn(activity, today)?.frequency === 'weekly') toggleArchive(state, activity.id, today);
    }
    saveActivity(state, { title, category: 'Learning', details: keep?.details ?? '', frequency: 'daily',
      startDate: prior?.frequency === 'daily' ? prior.startDate : today, minutes: 30,
      startTime: prior?.frequency === 'daily' ? prior.startTime : undefined }, keep?.id, today);
    if (!keep) added++;
  }
  added += addRoutinePlan(state, [{ day: 'daily', title: 'Look for a job', category: 'Work', minutes: 60 }], today);
  state.academyRoutineInstalled = true;
  state.studyAndJobRoutineInstalled = true;
  state.dailyAcademiesInstalled = true;
  return added;
}

export function installMealRoutine(state, today = dayKey()) {
  if (state.mealRoutineInstalled) return 0;
  let added = 0;
  const defaults = [
    { title: 'Breakfast', startTime: '11:00', minutes: 60, protected: true },
    { title: 'Cook', startTime: '13:05', minutes: 35 },
    { title: 'Lunch', startTime: '14:00', minutes: 60, protected: true },
    { title: 'Dinner', startTime: '19:00', minutes: 60, protected: true, details: 'Optional meal window' }
  ];
  for (const item of defaults) {
    const existing = state.activities.find(activity => activity.category === 'Home' &&
      activity.title.toLowerCase() === item.title.toLowerCase());
    const prior = existing && scheduleOn(existing, today);
    if (existing && (!prior || prior.startTime || existing.archivedOn)) continue;
    saveActivity(state, { frequency: 'daily', startDate: today, ...prior,
      title: existing?.title ?? item.title, category: 'Home', details: existing?.details ?? item.details ?? '',
      minutes: prior?.minutes ?? item.minutes, startTime: item.startTime, protected: prior?.protected ?? item.protected }, existing?.id, today);
    if (!existing) added++;
  }
  state.mealRoutineInstalled = true;
  return added;
}

export function timeAtEnd(startTime, minutes) {
  const [hours, mins] = startTime.split(':').map(Number);
  const end = ((hours * 60 + mins + minutes) % 1440 + 1440) % 1440;
  return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
}

const ALARM_LEAD_MINUTES = [15, 10, 5];

export function activityCards(rows) {
  const pairs = new Map();
  for (const [meal, titles] of [['Breakfast', ['cook breakfast']], ['Lunch', ['cook', 'cook lunch']], ['Dinner', ['cook dinner']]]) {
    const eat = rows.find(row => row.activity.category === 'Home' && row.activity.title.toLowerCase() === meal.toLowerCase());
    const cook = rows.find(row => row.activity.category === 'Home' && titles.includes(row.activity.title.toLowerCase()));
    if (!eat || !cook || eat.date !== cook.date) continue;
    const pair = { meal, cook, eat };
    pairs.set(eat, pair);
    pairs.set(cook, pair);
  }
  const seen = new Set();
  const cards = [];
  for (const row of rows) {
    const pair = pairs.get(row);
    if (pair && seen.has(pair)) continue;
    if (pair) seen.add(pair);
    const steps = pair ? [pair.cook, pair.eat] : [row];
    const completionStep = pair && tracksCompletion(pair.eat) ? pair.eat : steps.find(tracksCompletion);
    cards.push({ ...pair, row, steps, completionStep, category: row.activity.category,
      key: `${row.date}/${pair?.cook.activity.id ?? row.activity.id}`,
      done: Boolean(completionStep?.done) });
  }
  return cards;
}

export function dueActivityAlarms(activities, now) {
  const today = dayKey(now);
  const dates = [today, addDays(today, 1)].filter(validDay);
  const time = now.getTime();
  const alarms = [];
  for (const date of dates) {
    for (const card of activityCards(rowsForDate({ activities, completions: [] }, date))) {
      const first = card.steps.filter(row => row.schedule?.startTime).sort((a, b) => a.schedule.startTime.localeCompare(b.schedule.startTime))[0];
      if (!first) continue;
      const { activity, schedule } = first;
      const scheduled = new Date(`${date}T${schedule.startTime}:00`);
      // A wall-clock time skipped by a daylight-saving transition has no real occurrence.
      if (scheduled.getHours() !== Number(schedule.startTime.slice(0, 2)) ||
          scheduled.getMinutes() !== Number(schedule.startTime.slice(3))) continue;
      const startsAt = scheduled.getTime();
      if (time >= startsAt) continue;
      const attempts = ALARM_LEAD_MINUTES.map(minutes => startsAt - minutes * 60000);
      const attempt = attempts.findLastIndex(at => at <= time);
      if (attempt < 0) continue;
      alarms.push({
        key: `${date}/${activity.id}/${schedule.startTime}`,
        completionId: card.completionStep?.activity.id, title: card.meal ?? activity.title, date, startsAt, attempt, nextAt: attempts[attempt + 1] ?? null
      });
    }
  }
  return alarms.sort((a, b) => a.startsAt - b.startsAt || a.title.localeCompare(b.title));
}

export function installMealPrep(state, today = dayKey()) {
  if (state.mealPrepInstalled) return 0;
  let added = 0;
  const minutes = 25;
  for (const [meal, defaultTime] of [['Breakfast', '11:00'], ['Dinner', '19:00']]) {
    const title = `Cook ${meal.toLowerCase()}`;
    const home = state.activities.filter(activity => activity.category === 'Home');
    if (home.some(activity => activity.title.toLowerCase() === title.toLowerCase())) continue;
    const mealActivity = home.find(activity => activity.title.toLowerCase() === meal.toLowerCase() && isDue(activity, today));
    const mealTime = mealActivity && scheduleOn(mealActivity, today)?.startTime;
    const startTime = timeAtEnd(mealTime ?? defaultTime, -(minutes + 5));
    saveActivity(state, { title, category: 'Home', details: '', frequency: 'daily', startDate: today,
      startTime, minutes }, undefined, today);
    added++;
  }
  state.mealPrepInstalled = true;
  return added;
}

export function enableMealCompletion(state, today = dayKey()) {
  if (state.mealCompletionInstalled) return;
  for (const activity of state.activities) {
    const prior = scheduleOn(activity, today);
    if (activity.category !== 'Home' || !['Breakfast', 'Lunch', 'Dinner'].includes(activity.title) || !prior?.protected) continue;
    saveActivity(state, { ...activity, ...prior, mealCompletion: true }, activity.id, today);
  }
  state.mealCompletionInstalled = true;
}

export function tracksCompletion(row) {
  return !row.schedule?.protected || Boolean(row.schedule.mealCompletion);
}

export function toggleArchive(state, id, today = dayKey()) {
  const activity = state.activities.find(item => item.id === id);
  if (!activity) throw new Error('Activity no longer exists.');
  if (activity.archivedOn) {
    activity.archives.at(-1).until = today;
    activity.archivedOn = null;
    const schedule = scheduleOn(activity, today);
    // A one-off whose original date was skipped while archived becomes due on restoration.
    if (schedule?.frequency === 'once' && schedule.startDate < today &&
      !completed(state, id, schedule.startDate) && !isDue(activity, schedule.startDate)) {
      activity.schedules = activity.schedules.filter(item => item.from < today);
      activity.schedules.push({ ...schedule, from: today, startDate: today });
    }
  } else {
    activity.archives.push({ from: today, until: null });
    activity.archivedOn = today;
  }
}

export function toggleCompletion(state, activityId, date, now = Date.now()) {
  const activity = state.activities.find(item => item.id === activityId);
  if (!activity) throw new Error('Activity no longer exists.');
  saveCompletion(state, makeCompletion(activity, date, now));
}

export function saveCompletion(state, record, checked) {
  const index = state.completions.findIndex(item => item.activityId === record.activityId && item.date === record.date);
  if (checked ?? (index < 0)) {
    if (index < 0) state.completions.push(record);
  } else if (index >= 0) {
    state.completions.splice(index, 1);
  }
}

export function makeCompletion(activity, date, now = Date.now(), timerUsed = false) {
  const plannedMinutes = scheduleOn(activity, date)?.minutes;
  return { id: uid(), activityId: activity.id, date, completedAt: now, title: activity.title, category: activity.category,
    ...(plannedMinutes === undefined ? {} : { plannedMinutes }), ...(timerUsed ? { timerUsed: true } : {}) };
}

export function createTimer(activity, occurrenceDate, minutes, now = Date.now()) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('Choose 1–1440 whole minutes.');
  return { id: uid(), activityId: activity.id, occurrenceDate, title: activity.title,
    category: activity.category, targetMs: minutes * 60000, createdAt: now,
    intervals: [], runningSince: now, alerted: false };
}

export function startActivityTimer(state, activityId, date, today = dayKey(), now = Date.now()) {
  const row = rowsForDate(state, today, true).find(item => item.activity.id === activityId && item.date === date);
  if (!row?.schedule?.minutes || row.schedule.protected || row.done) throw new Error('This activity is no longer available to start.');
  const timer = state.timer;
  if (timer?.activityId === activityId && timer.occurrenceDate === date && elapsedMs(timer, now) < timer.targetMs) {
    resumeTimer(timer, now);
    return;
  }
  if (timer) finishTimer(state, now);
  state.timer = createTimer(row.activity, date, row.schedule.minutes, now);
}

export function elapsedMs(timer, now = Date.now()) {
  const recorded = timer.intervals.reduce((total, interval) => total + interval.end - interval.start, 0);
  const active = timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince);
  return Math.min(timer.targetMs, Math.max(0, recorded + active));
}

export function pauseTimer(timer, now = Date.now()) {
  if (timer.runningSince === null) return;
  const recorded = timer.intervals.reduce((sum, interval) => sum + interval.end - interval.start, 0);
  const end = Math.min(Math.max(timer.runningSince, now), timer.runningSince + timer.targetMs - recorded);
  if (end > timer.runningSince) timer.intervals.push({ start: timer.runningSince, end });
  timer.runningSince = null;
}

export function resumeTimer(timer, now = Date.now()) {
  if (timer.runningSince === null && elapsedMs(timer, now) < timer.targetMs) {
    const lastEnd = timer.intervals.at(-1)?.end ?? timer.createdAt;
    if (now < lastEnd) throw new Error('The device clock moved backwards. Correct it before resuming.');
    timer.runningSince = now;
  }
}

/** Log only measured intervals, cap at the target, and split across local midnights (including DST). */
export function finishTimer(state, now = Date.now()) {
  const timer = state.timer;
  if (!timer) return;
  pauseTimer(timer, now);
  const groups = new Map();
  for (const interval of timer.intervals) {
    let start = interval.start;
    while (start < interval.end) {
      const date = new Date(start);
      const nextMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
      const end = Math.min(interval.end, nextMidnight);
      const key = dayKey(date);
      const group = groups.get(key) ?? { durationMs: 0, startedAt: start, endedAt: end };
      group.durationMs += end - start;
      group.endedAt = end;
      groups.set(key, group);
      start = end;
    }
  }
  for (const [date, group] of groups) {
    const id = `${timer.id}-${date}`;
    if (!state.sessions.some(session => session.id === id)) {
      state.sessions.push({ id, activityId: timer.activityId, occurrenceDate: timer.occurrenceDate,
        title: timer.title, category: timer.category, date, ...group });
    }
  }
  state.timer = null;
}

export function periodBounds(period, selectedDate, today = dayKey()) {
  if (period === 'day') return { start: selectedDate, end: selectedDate <= today ? selectedDate : today };
  if (period === 'week') {
    const start = addDays(selectedDate, -((parseDay(selectedDate).getDay() + 6) % 7));
    const last = addDays(start, 6);
    return { start, end: last < today ? last : today };
  }
  const [year, month] = selectedDate.split('-').map(Number);
  const start = period === 'year' ? `${year}-01-01` : `${year}-${String(month).padStart(2, '0')}-01`;
  const last = dayKey(new Date(year, period === 'year' ? 12 : month, 0, 12));
  const end = last < today ? last : today;
  return { start, end };
}

function visitActivityTime(state, start, end, visit) {
  const measured = new Set();
  for (const session of state.sessions) {
    measured.add(`${session.activityId}/${session.occurrenceDate ?? session.date}`);
    if (session.date >= start && session.date <= end) visit(session, session.date, session.durationMs);
  }
  const activities = new Map(state.activities.map(activity => [activity.id, activity]));
  for (const completion of state.timeCompletions ?? state.completions ?? []) {
    const date = dayKey(new Date(completion.completedAt));
    if (date < start || date > end || completion.timerUsed || measured.has(`${completion.activityId}/${completion.date}`)) continue;
    const activity = activities.get(completion.activityId);
    const minutes = completion.plannedMinutes ?? (activity && scheduleOn(activity, completion.date)?.minutes);
    if (minutes) visit(completion, date, minutes * 60000);
  }
}

export function activityTimeTotals(state, period, date = dayKey()) {
  const { start, end } = periodBounds(period, date, date);
  const activities = new Map(state.activities.map(activity => [activity.id, activity]));
  const totals = new Map();
  visitActivityTime(state, start, end, (record, _date, durationMs) => {
    const { title, category } = activities.get(record.activityId) ?? record;
    const total = totals.get(record.activityId) ?? { title, category, durationMs: 0 };
    total.durationMs += durationMs;
    totals.set(record.activityId, total);
  });
  return [...totals.values()].sort((a, b) => b.durationMs - a.durationMs || a.title.localeCompare(b.title));
}

export function monthlyCompletionCounts(completions, month) {
  const counts = calendarMonthDays(month).filter(Boolean).map(date => ({ date, done: 0 }));
  for (const completion of completions) {
    const date = dayKey(new Date(completion.completedAt));
    if (date.startsWith(month)) counts[Number(date.slice(8)) - 1].done++;
  }
  return counts;
}

export function periodStats(state, period, selectedDate, today = dayKey()) {
  const [year, month] = selectedDate.split('-').map(Number);
  const { start, end } = periodBounds(period, selectedDate, today);
  const bucketCount = period === 'day' ? 1 : period === 'week' ? 7 : period === 'year' ? 12 : new Date(year, month, 0).getDate();
  const buckets = Array.from({ length: bucketCount }, (_, index) =>
    ({ label: period === 'week' ? String(Number(addDays(start, index).slice(8))) : period === 'day' ? String(Number(start.slice(8))) : period === 'year'
      ? new Date(year, index, 1).toLocaleString('en', { month: 'short' }) : String(index + 1), due: 0, done: 0, minutes: 0 }));
  const bucketIndex = date => {
    if (period === 'day') return 0;
    if (period === 'week') return (parseDay(date).getDay() + 6) % 7;
    return Number(period === 'year' ? date.slice(5, 7) : date.slice(8)) - 1;
  };
  const categories = CATEGORIES.map(category => ({ category, due: 0, done: 0 }));
  const categoryStats = new Map(categories.map(item => [item.category, item]));
  let due = 0, done = 0;
  const completionIndex = new Map(state.completions.map(item => [`${item.activityId}/${item.date}`, item]));
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const cards = activityCards(rowsForDate(state, date, false, completionIndex)).filter(card => card.completionStep);
    const completedCount = cards.filter(card => card.done).length;
    const index = bucketIndex(date);
    for (const card of cards) {
      const item = categoryStats.get(card.category);
      item.due++;
      if (card.done) item.done++;
    }
    buckets[index].due += cards.length;
    buckets[index].done += completedCount;
    due += cards.length;
    done += completedCount;
  }
  let durationMs = 0;
  visitActivityTime(state, start, end, (_record, date, duration) => {
    buckets[bucketIndex(date)].minutes += duration / 60000;
    durationMs += duration;
  });
  return { start, end, due, done, minutes: durationMs / 60000, buckets, categories };
}

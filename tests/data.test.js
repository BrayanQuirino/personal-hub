import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, validateState, encodeBackup, decodeBackup, MAX_BACKUP_BYTES } from '../docs/src/schema.js';
import { createStore, INDEXED_STATE_KEY, STORAGE_KEY } from '../docs/src/storage.js';
import { initializeChecklists, saveActivity, createTimer, saveChecklist, saveChecklistItem } from '../docs/src/domain.js';

const now = new Date('2026-12-07T12:00:00').getTime();
function populated() {
  const state = emptyState();
  saveActivity(state, { title: '<script>never execute</script>', details: '', category: 'Work', frequency: 'daily', startDate: '2026-12-07', minutes: 10 }, undefined, '2026-12-07', now);
  state.notes.push({ id: 'note-1', text: 'A private note', createdAt: now, updatedAt: now });
  state.timer = createTimer(state.activities[0], '2026-12-07', 10, now);
  return state;
}
function memoryStorage(raw = null) {
  let value = raw, fail = false;
  return { getItem: () => value, setItem: (_key, next) => { if (fail) throw new Error('Quota'); value = next; },
    set fail(next) { fail = next; }, get value() { return value; } };
}

test('backup round-trip preserves activities, notes and a running timer as data', () => {
  const state = populated();
  assert.deepEqual(decodeBackup(encodeBackup(state)), state);
});

test('the indexed snapshot keeps its history pointer through unrelated edits', () => {
  const storage = memoryStorage();
  const indexed = createStore(storage, INDEXED_STATE_KEY);
  indexed.replace(populated(), 'generation-1');
  indexed.update(next => { next.settings.idleMinutes = 7; });
  const restored = createStore(storage, INDEXED_STATE_KEY);
  assert.equal(restored.generation, 'generation-1');
  assert.equal(restored.state.settings.idleMinutes, 7);
  assert.deepEqual(restored.state.completions, []);
  assert.equal(Object.hasOwn(decodeBackup(encodeBackup(restored.state)), 'completionGeneration'), false);
});

test('checked lists survive a backup alongside notes from the previous version', () => {
  const state = populated();
  initializeChecklists(state);
  const id = saveChecklist(state, 'Book list');
  saveChecklistItem(state, id, { text: 'Find the guide' });
  const checklist = state.lists.find(list => list.id === id);
  saveChecklistItem(state, id, { checked: true }, checklist.items[0].id);
  const restored = decodeBackup(encodeBackup(state));
  assert.deepEqual(restored.lists, state.lists);
  assert.deepEqual(restored.notes, state.notes);
});

test('bought groceries are removed and shared purchase IDs survive a v1 backup', () => {
  const state = populated();
  initializeChecklists(state);
  const [list] = state.lists;
  list.items.push({ id: 'chat-apples', text: 'Apples', checked: false });
  saveChecklistItem(state, list.id, { text: 'Milk' });
  saveChecklistItem(state, list.id, { checked: true }, list.items[1].id);
  saveChecklistItem(state, list.id, { checked: true }, 'chat-apples');
  const [restored] = decodeBackup(encodeBackup(state)).lists;
  assert.deepEqual(restored.items, []);
  assert.deepEqual(restored.purchasedIds, ['chat-apples']);
});

test('version 1 backups preserve custom recurrence and reject invalid intervals or dates', () => {
  const state = populated();
  const [schedule] = state.activities[0].schedules;
  Object.assign(schedule, { frequency: 'interval', intervalDays: 3, endDate: '2026-12-31' });
  assert.deepEqual(decodeBackup(encodeBackup(state)), state);
  schedule.intervalDays = 1;
  assert.throws(() => validateState(state), /repeat interval/);
  schedule.intervalDays = 3;
  schedule.endDate = '2026-12-06';
  assert.throws(() => validateState(state), /schedule end date/);
});
test('malformed, unsupported and oversized imports are rejected', () => {
  assert.throws(() => decodeBackup('{'), /malformed JSON/);
  assert.throws(() => decodeBackup(JSON.stringify({ format: 'other', version: 1 })), /envelope/);
  assert.throws(() => decodeBackup(' '.repeat(MAX_BACKUP_BYTES + 1)), /2.5 MB/);
  const wrapper = JSON.parse(encodeBackup(populated())); wrapper.data.version = 2;
  assert.throws(() => decodeBackup(JSON.stringify(wrapper)), /unsupported/);
});
test('invalid nested types and orphan references cannot become live state', () => {
  const state = populated(); state.timer.runningSince = 'yesterday';
  assert.throws(() => validateState(state), /timer/);
  state.timer = null;
  state.completions.push({ id: 'bad', activityId: 'missing', date: '2026-12-07', completedAt: now, title: 'Orphan', category: 'Work' });
  assert.throws(() => validateState(state), /reference/);
});
test('unknown fields and prototype properties are discarded', () => {
  const state = populated(); state.extra = 'discard'; state.settings.unknown = true;
  const raw = JSON.stringify(state).replace('"app":', '"__proto__":{"polluted":true},"app":');
  const clean = validateState(JSON.parse(raw));
  assert.equal(clean.extra, undefined); assert.equal(clean.settings.unknown, undefined);
  assert.equal(Object.hasOwn(clean, '__proto__'), false); assert.equal({}.polluted, undefined);
});
test('duplicate completions and overlapping timer intervals are rejected', () => {
  const state = populated(), activity = state.activities[0];
  const completion = { id: 'done-1', activityId: activity.id, date: '2026-12-07', completedAt: now, title: activity.title, category: activity.category };
  state.completions = [completion, { ...completion, id: 'done-2' }];
  assert.throws(() => validateState(state), /duplicate completions/);
  state.completions = [];
  state.timer.intervals = [{ start: now, end: now + 60000 }, { start: now + 30000, end: now + 120000 }];
  state.timer.runningSince = null;
  assert.throws(() => validateState(state), /overlapping/);
});
test('quota failure leaves the last durable and visible state unchanged', () => {
  const storage = memoryStorage(), store = createStore(storage);
  store.update(next => { next.settings.idleMinutes = 5; });
  const before = storage.value;
  storage.fail = true;
  assert.throws(() => store.update(next => { next.settings.idleMinutes = 10; }), /Could not save/);
  assert.equal(store.state.settings.idleMinutes, 5); assert.equal(storage.value, before);
});
test('corrupted storage is preserved and ordinary saves are blocked', () => {
  const storage = memoryStorage('{broken'), store = createStore(storage);
  assert.ok(store.fault); assert.equal(store.raw, '{broken');
  assert.throws(() => store.update(next => { next.settings.idleMinutes = 5; }), /could not be opened/);
  assert.equal(storage.value, '{broken');
  store.replace(emptyState()); assert.equal(store.fault, null);
});
test('a stale window detects a newer snapshot rather than overwriting it', () => {
  const storage = memoryStorage(), first = createStore(storage), second = createStore(storage);
  first.update(next => { next.settings.idleMinutes = 8; });
  assert.throws(() => second.update(next => { next.settings.idleMinutes = 12; }), /another window/);
  assert.equal(second.state.settings.idleMinutes, 8);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).settings.idleMinutes, 8);
});

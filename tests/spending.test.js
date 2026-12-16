import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustStockUnit, isInStock, returnToStock, saveReceipt, setStock, spendingSummary, toggleStockAvailability, weeklySpending } from '../docs/src/domain.js';
import { decodeReceipt, decodeBackup, emptyState, encodeBackup } from '../docs/src/schema.js';

function receipt() {
  return decodeReceipt(JSON.stringify({ format: 'personal-hub-receipt', version: 1, currency: 'MXN', receipt: {
    merchant: 'Shop', date: '2026-12-02', totalCents: 9400, category: 'Household', lines: [
      { name: 'Milk', quantity: 2, unit: 'carton', cents: 5400, category: 'Groceries', stock: true },
      { name: 'Coffee', quantity: 1, unit: 'unit', cents: 3000, category: 'Eating out', stock: false }
    ]
  } }));
}

test('weekly spending groups current receipt totals by local day across a month boundary', () => {
  const today = '2026-12-02';
  const entries = [
    { date: '2026-11-29', totalCents: 8000 }, { date: '2026-11-30', totalCents: 150 },
    { date: '2026-11-30', totalCents: 250 }, { date: today, totalCents: 1000 },
    { date: '2026-12-06', totalCents: 5000 }
  ];
  const { daily, total } = weeklySpending(entries, today);
  assert.deepEqual([...daily], [
    ['2026-11-30', 400], ['2026-12-01', 0], ['2026-12-02', 1000], ['2026-12-03', 0],
    ['2026-12-04', 0], ['2026-12-05', 0], ['2026-12-06', 0]
  ]);
  assert.equal(total, 1400);
  entries[3].totalCents = 2000;
  entries.splice(1, 1);
  assert.equal(weeklySpending(entries, today).total, 2250);
  assert.equal(weeklySpending([], today).total, 0);
});

test('unit adjustments preserve cycles, transfer availability and round-trip in v1', () => {
  const state = emptyState();
  const start = '2026-12-01', today = '2026-12-02';
  const product = setStock(state, { name: 'Avocado', unit: 'unit', quantity: 3 }, start, 'purchase');
  adjustStockUnit(state, product, -1, today);
  assert.equal(product.quantity, 2);
  assert.equal(product.started, start);
  adjustStockUnit(state, product, 1, today);
  assert.equal(product.quantity, 3);
  for (let index = 0; index < 4; index++) adjustStockUnit(state, product, -1, today);
  assert.equal(isInStock(product), false);
  assert.deepEqual(product.cycles, [{ date: today, days: 1 }]);
  assert.equal(product.beforeDepletion.quantity, 1);
  const restored = decodeBackup(encodeBackup(state));
  const [saved] = restored.spending.products;
  adjustStockUnit(restored, saved, 1, today);
  assert.equal(saved.quantity, 1);
  assert.equal(saved.started, today);
  assert.equal(saved.cycles.length, 1);
  assert.equal(saved.beforeDepletion, undefined);

  const weighed = setStock(state, { name: 'Beans', unit: 'kg', quantity: 2 }, today);
  assert.throws(() => adjustStockUnit(state, weighed, -1, today), /Only counted products/);
  assert.equal(weighed.quantity, 2);
  const legacy = setStock(state, { name: 'Bread', unit: 'pack', quantity: 0.25 }, today);
  adjustStockUnit(state, legacy, -1, today);
  assert.equal(legacy.quantity, 0);
  const full = setStock(state, { name: 'Paper', unit: 'unit', quantity: 1000000 }, today);
  assert.throws(() => adjustStockUnit(state, full, 1, today), /inventory limit/);
});

test('receipt import counts the total once, updates eligible stock, and round-trips through a v1 backup', () => {
  const state = emptyState();
  const entry = receipt();
  saveReceipt(state, entry, '2026-12-08');
  assert.throws(() => saveReceipt(state, { ...entry, lines: [...entry.lines].reverse() }, '2026-12-08'), /already recorded/);
  const restored = decodeBackup(encodeBackup(state));
  const summary = spendingSummary(restored.spending.receipts, '2026-12-01', '2026-12-08');
  assert.equal(summary.total, 9400);
  assert.deepEqual(summary.categories, [['Groceries', 5400], ['Eating out', 3000], ['Household', 1000]]);
  assert.deepEqual(restored.spending.products.map(product => [product.name, product.quantity]), [['Milk', 2]]);
  assert.equal(decodeBackup(encodeBackup(emptyState())).spending, undefined);
});

test('stock consumption measures a full cycle and corrected counts do not invent one', () => {
  const state = emptyState();
  saveReceipt(state, receipt(), '2026-12-08');
  const [milk] = state.spending.products;
  assert.equal(milk.group, 'Fridge');
  setStock(state, { ...milk, name: ' milk ', quantity: 1 }, '2026-12-06', 'consume');
  setStock(state, { ...milk, quantity: 0 }, '2026-12-08', 'consume');
  assert.deepEqual(milk.cycles, [{ date: '2026-12-08', days: 6 }]);
  setStock(state, { ...milk, quantity: 1 }, '2026-12-08');
  setStock(state, { ...milk, quantity: 0 }, '2026-12-09', 'consume');
  assert.equal(milk.cycles.length, 1);
  setStock(state, { ...milk, group: 'Pantry', quantity: milk.quantity }, '2026-12-09');
  assert.equal(decodeBackup(encodeBackup(state)).spending.products[0].group, 'Pantry');
});

test('returning a depleted product restores the exact count and undoes the cycle after backup and restore', () => {
  const state = emptyState();
  saveReceipt(state, receipt(), '2026-12-08');
  const [milk] = state.spending.products;
  const previous = JSON.parse(JSON.stringify(milk));
  setStock(state, { ...milk, quantity: 0 }, '2026-12-08', 'consume');
  const restored = decodeBackup(encodeBackup(state)).spending.products[0];
  assert.equal(restored.quantity, 0);
  returnToStock(restored);
  assert.deepEqual(restored, previous);
});

test('the stock toggle changes availability without inventing a count for an older zero-stock product', () => {
  const state = emptyState();
  const date = '2026-12-08';
  const product = setStock(state, { name: 'Milk', unit: 'carton', quantity: 0 }, date);
  assert.equal(isInStock(product), false);
  toggleStockAvailability(state, product, date);
  assert.equal(isInStock(product), true);
  assert.equal(product.quantity, 0);
  const restored = decodeBackup(encodeBackup(state));
  const [milk] = restored.spending.products;
  assert.equal(isInStock(milk), true);
  toggleStockAvailability(restored, milk, date);
  assert.equal(isInStock(milk), false);
  toggleStockAvailability(restored, milk, date);
  setStock(restored, { ...milk, quantity: 2 }, date, 'purchase');
  assert.equal(milk.quantity, 2);
  assert.equal(milk.availableWithoutCount, undefined);
  toggleStockAvailability(restored, milk, date);
  assert.equal(isInStock(milk), false);
  toggleStockAvailability(restored, milk, date);
  assert.equal(milk.quantity, 2);
  assert.deepEqual(milk.cycles, []);
});

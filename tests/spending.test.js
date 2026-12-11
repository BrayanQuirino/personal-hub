import test from 'node:test';
import assert from 'node:assert/strict';
import { isInStock, returnToStock, saveReceipt, setStock, spendingSummary, toggleStockAvailability } from '../docs/src/domain.js';
import { decodeReceipt, decodeBackup, emptyState, encodeBackup } from '../docs/src/schema.js';

function receipt() {
  return decodeReceipt(JSON.stringify({ format: 'personal-hub-receipt', version: 1, currency: 'MXN', receipt: {
    merchant: 'Shop', date: '2026-12-02', totalCents: 9400, category: 'Household', lines: [
      { name: 'Milk', quantity: 2, unit: 'carton', cents: 5400, category: 'Groceries', stock: true },
      { name: 'Coffee', quantity: 1, unit: 'unit', cents: 3000, category: 'Eating out', stock: false }
    ]
  } }));
}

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

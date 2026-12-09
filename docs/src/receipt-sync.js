import { dayKey, receiptKey, saveReceipt } from './domain.js';
import { validateReceipt } from './schema.js';

// Public, append-only receipt feed. Local stock and other device data stay local.
export function createReceiptSync({ store, commit, notice }) {
  let running = false;
  return async function syncReceipts() {
    if (running || store.fault || navigator.onLine === false) return;
    running = true;
    try {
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

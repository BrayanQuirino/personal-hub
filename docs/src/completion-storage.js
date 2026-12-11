import { uid } from './domain.js';
import { createStore, INDEXED_STATE_KEY, STORAGE_KEY } from './storage.js';

export const COMPLETIONS_CHANGED_KEY = 'personal-hub:completions-changed';
const storeName = 'completions';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('personal-hub-history', 2);
    request.onupgradeneeded = event => {
      const records = event.oldVersion === 0
        ? request.result.createObjectStore(storeName, { keyPath: ['generation', 'activityId', 'date'] })
        : request.transaction.objectStore(storeName);
      if (event.oldVersion === 0) records.createIndex('byDate', ['generation', 'date']);
      records.createIndex('byCompletedAt', ['generation', 'completedAt']);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = request.onblocked = () => reject(new Error('Activity history could not be opened.'));
  });
}

function transact(db, mode, run) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    let value, failure;
    transaction.oncomplete = () => resolve(value);
    transaction.onabort = () => reject(failure ?? new Error('Activity history could not be saved or read.'));
    run(transaction.objectStore(storeName), result => { value = result; }, error => {
      failure = error;
      transaction.abort();
    });
  });
}

function useGeneration(records, generation, proceed, fail) {
  const marker = records.get([generation, '', '']);
  marker.onsuccess = () => {
    if (marker.result) proceed();
    else fail(new Error('The saved activity history is unavailable. Restore a JSON backup to recover it.'));
  };
}

function completionHistory(db) {
  return {
    async stage(entries) {
      const generation = uid();
      await transact(db, 'readwrite', records => {
        records.add({ generation, activityId: '', date: '' });
        for (const entry of entries) records.add({ ...entry, generation });
      });
      return generation;
    },
    read(generation, first, last = first, additional = []) {
      return transact(db, 'readonly', (records, set, fail) => {
        useGeneration(records, generation, () => {
          const range = IDBKeyRange.bound([generation, first], [generation, last]);
          const results = [];
          set(results);
          const dated = records.index('byDate').getAll(range);
          dated.onsuccess = () => {
            for (const { generation: _, ...entry } of dated.result) results.push(entry);
          };
          for (const [activityId, date] of additional) {
            if (date >= first && date <= last) continue;
            const request = records.get([generation, activityId, date]);
            request.onsuccess = () => {
              if (request.result) {
                const { generation: _, ...entry } = request.result;
                results.push(entry);
              }
            };
          }
        }, fail);
      });
    },
    readCompletedBetween(generation, first, endExclusive) {
      return transact(db, 'readonly', (records, set, fail) => {
        useGeneration(records, generation, () => {
          const range = IDBKeyRange.bound([generation, first], [generation, endExclusive], false, true);
          const request = records.index('byCompletedAt').getAll(range);
          request.onsuccess = () => set(request.result);
        }, fail);
      });
    },
    change(generation, record, checked) {
      return transact(db, 'readwrite', (records, _set, fail) => {
        useGeneration(records, generation, () => {
          const key = [generation, record.activityId, record.date];
          if (!checked) { records.delete(key); return; }
          const current = records.get(key);
          current.onsuccess = () => {
            if (!current.result) records.add({ ...record, generation });
          };
        }, fail);
      });
    }
  };
}

export async function openCompletionStorage(storage) {
  const indexed = createStore(storage, INDEXED_STATE_KEY);
  const legacy = indexed.raw === null ? createStore(storage) : null;
  let history = null;
  try {
    history = completionHistory(await openDatabase());
    if (legacy && !legacy.fault) {
      const snapshot = legacy.state, legacyRaw = legacy.raw;
      const generation = await history.stage(snapshot.completions);
      indexed.reload();
      if (indexed.raw === null) {
        if (storage.getItem(STORAGE_KEY) !== legacyRaw) {
          legacy.reload();
          return { store: legacy, history: null };
        }
        indexed.replace({ ...snapshot, completions: [] }, generation);
      }
    }
    if (indexed.generation || indexed.fault) return { store: indexed, history };
  } catch {
    if (legacy && indexed.raw === null) return { store: legacy, history: null };
    return { store: indexed, history };
  }
  return { store: legacy, history: null };
}

import { emptyState, validateState, MAX_BACKUP_BYTES } from './schema.js';

export const STORAGE_KEY = 'personal-hub:state:v1';
export const INDEXED_STATE_KEY = 'personal-hub:state-indexed:v1';
// Reserve space for the backup envelope so every snapshot we save can be exported and reimported.
const LIMIT_BYTES = MAX_BACKUP_BYTES - 1024;

/** One canonical snapshot. Failed writes never advance the visible application state. */
export function createStore(storage, key = STORAGE_KEY) {
  let state = emptyState(), expectedRaw = null, fault = null, generation = null;
  function load() {
    try {
      expectedRaw = storage.getItem(key);
      const input = expectedRaw === null ? emptyState() : JSON.parse(expectedRaw);
      if (key === INDEXED_STATE_KEY && expectedRaw !== null &&
          (typeof input.completionGeneration !== 'string' || !input.completionGeneration || input.completions?.length)) {
        throw new Error('Invalid indexed snapshot.');
      }
      state = validateState(input);
      generation = input.completionGeneration ?? null;
      fault = null;
    } catch (error) {
      fault = 'Your saved data could not be opened. Existing storage has not been changed. Export the recovery file before restoring a backup.';
    }
  }
  load();
  function write(next, allowRecovery = false, nextGeneration = generation) {
    if (fault && !allowRecovery) throw new Error(fault);
    const current = storage.getItem(key);
    if (current !== expectedRaw) {
      load();
      throw new Error('Data changed in another window. Review the latest data and try again.');
    }
    const clean = validateState(next);
    const revision = Math.max(state.revision, clean.revision) + 1;
    if (!Number.isSafeInteger(revision)) throw new Error('Backup revision limit exceeded. No data was replaced.');
    clean.revision = revision;
    const raw = JSON.stringify(nextGeneration ? { ...clean, completionGeneration: nextGeneration } : clean);
    if (new TextEncoder().encode(raw).byteLength > LIMIT_BYTES) throw new Error('Storage limit reached. Export a backup and remove unneeded notes.');
    try { storage.setItem(key, raw); }
    catch { throw new Error('Could not save on this device. Free browser storage or export a backup. Your previous saved data is unchanged.'); }
    state = clean;
    generation = nextGeneration;
    expectedRaw = raw;
    fault = null;
  }
  return {
    get state() { return state; },
    get fault() { return fault; },
    get raw() { return expectedRaw; },
    get generation() { return generation; },
    update(mutator) {
      const next = JSON.parse(JSON.stringify(state));
      mutator(next);
      write(next);
    },
    replace(next, nextGeneration = generation) { write(next, true, nextGeneration); },
    reload: load
  };
}

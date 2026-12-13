// Thin promise wrapper around IndexedDB.
//
// Two kinds of versioning protect your data across updates:
// 1. DB_VERSION (here): the *structure* (object stores / indexes). To add a store later,
//    raise DB_VERSION and add an `if (oldVersion < N)` block in onupgradeneeded.
//    Existing blocks must never be changed.
// 2. DATA_VERSION (store.js): the *shape of the records*. Data migrations there
//    transform old records step by step. Backups carry this number too.

const DB_NAME = 'liftlog';
const DB_VERSION = 1;

export const STORES = ['kv', 'exercises', 'workouts', 'routines', 'folders', 'body'];

let dbPromise = null;

// In-memory stand-in, used ONLY by the in-chat preview when IndexedDB is unavailable there.
function memoryDB() {
  const data = Object.fromEntries(STORES.map((n) => [n, new Map()]));
  const store = (name) => ({
    getAll() { return req([...data[name].values()]); },
    get(key) { return req(data[name].get(key)); },
    put(value, key) { data[name].set(key !== undefined ? key : value.id, JSON.parse(JSON.stringify(value))); },
    delete(key) { data[name].delete(key); },
    clear() { data[name].clear(); },
  });
  const req = (result) => { const r = { result }; setTimeout(() => r.onsuccess && r.onsuccess()); return r; };
  return {
    transaction() {
      const tx = { objectStore: store };
      setTimeout(() => tx.oncomplete && tx.oncomplete());
      return tx;
    },
  };
}

export function openDB() {
  if (dbPromise) return dbPromise;
  if (window.LIFTLOG_PREVIEW) {
    dbPromise = openRealDB().catch(() => memoryDB());
    return dbPromise;
  }
  dbPromise = openRealDB();
  return dbPromise;
}

function openRealDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('This browser does not support IndexedDB.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = event.oldVersion;
      if (oldVersion < 1) {
        db.createObjectStore('kv'); // key-value: settings, meta, active workout, …
        db.createObjectStore('exercises', { keyPath: 'id' }); // custom exercises only
        db.createObjectStore('workouts', { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
        db.createObjectStore('routines', { keyPath: 'id' });
        db.createObjectStore('folders', { keyPath: 'id' });
        db.createObjectStore('body', { keyPath: 'id' }).createIndex('date', 'date');
      }
      // Example for a future update:
      // if (oldVersion < 2) { db.createObjectStore('newStore', { keyPath: 'id' }); }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab opened a newer version: close so it can upgrade.
      db.onversionchange = () => { db.close(); location.reload(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('Could not open the database.'));
    req.onblocked = () => reject(new Error('Database is blocked. Close other tabs of this app and reload.'));
  });
}

function run(storeNames, mode, work) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('Database error'));
    tx.onabort = () => reject(tx.error || new Error('Database transaction aborted'));
    result = work(tx);
  }));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(store) {
  const db = await openDB();
  return reqToPromise(db.transaction(store, 'readonly').objectStore(store).getAll());
}

export async function get(store, key) {
  const db = await openDB();
  return reqToPromise(db.transaction(store, 'readonly').objectStore(store).get(key));
}

export function put(store, value, key) {
  return run(store, 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    if (key !== undefined) os.put(value, key); else os.put(value);
  });
}

export function del(store, key) {
  return run(store, 'readwrite', (tx) => { tx.objectStore(store).delete(key); });
}

export function bulkPut(store, values) {
  return run(store, 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
  });
}

// Replaces the entire database content in ONE transaction (all or nothing).
export function replaceAll(data) {
  return run(STORES, 'readwrite', (tx) => {
    for (const name of STORES) tx.objectStore(name).clear();
    const kv = tx.objectStore('kv');
    for (const [k, v] of Object.entries(data.kv || {})) kv.put(v, k);
    for (const name of ['exercises', 'workouts', 'routines', 'folders', 'body']) {
      const os = tx.objectStore(name);
      for (const rec of data[name] || []) os.put(rec);
    }
  });
}

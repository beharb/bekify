/**
 * Tiny promise-based IndexedDB wrapper (no dependency needed).
 *
 * Stores:
 *  - tracks    : library metadata for saved songs (YouTube + local)
 *  - audio     : raw audio Blobs for offline tracks, keyed by track id
 *  - playlists : user playlists, each holding an ordered array of tracks
 *  - lyrics    : lyrics fetched from LRCLIB, keyed by track id (works offline)
 */
// Internal name kept from the app's first version so existing libraries aren't lost.
const DB_NAME = 'tunebox';
const DB_VERSION = 2; // v2 adds the lyrics cache
export const STORES = ['tracks', 'audio', 'playlists', 'lyrics'];

let dbPromise;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked by another open tab.'));
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export const db = {
  async getAll(name) {
    return wrap((await store(name)).getAll());
  },
  async get(name, id) {
    return wrap((await store(name)).get(id));
  },
  async put(name, value) {
    return wrap((await store(name, 'readwrite')).put(value));
  },
  async delete(name, id) {
    return wrap((await store(name, 'readwrite')).delete(id));
  },
  async clear(name) {
    return wrap((await store(name, 'readwrite')).clear());
  },
};

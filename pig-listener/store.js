let db;

export function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('wheekwatch', 2);
    r.onupgradeneeded = () => {
      const d = r.result, has = n => d.objectStoreNames.contains(n);
      if (!has('events')) d.createObjectStore('events', { keyPath: 'id' }).createIndex('t', 't');
      if (!has('clips')) d.createObjectStore('clips', { keyPath: 'id' });
      if (!has('ledger')) d.createObjectStore('ledger', { keyPath: 'k' });
      // v2: continuous recordings. A session is one listening run or one analyzed file.
      if (!has('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!has('audio')) d.createObjectStore('audio', { keyPath: 'id' }).createIndex('sess', 'sess');
      if (!has('strips')) d.createObjectStore('strips', { keyPath: 'id' }).createIndex('sess', 'sess');
      if (!has('labels')) d.createObjectStore('labels', { keyPath: 'id' });
    };
    r.onsuccess = () => { db = r.result; res(db); };
    r.onerror = () => rej(r.error);
  });
}

const tx = (store, mode, fn) => new Promise((res, rej) => {
  const t = db.transaction(store, mode), s = t.objectStore(store);
  const out = fn(s);
  t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
  t.onerror = () => rej(t.error);
});

export const put = (store, v) => tx(store, 'readwrite', s => { s.put(v); });
export const putMany = (store, vs) => tx(store, 'readwrite', s => { vs.forEach(v => s.put(v)); });
export const get = (store, k) => tx(store, 'readonly', s => s.get(k));
export const all = store => tx(store, 'readonly', s => s.getAll());
export const allBy = (store, index, key) => tx(store, 'readonly', s => s.index(index).getAll(key));
export const del = (store, k) => tx(store, 'readwrite', s => { s.delete(k); });
export const delMany = (store, ks) => tx(store, 'readwrite', s => { ks.forEach(k => s.delete(k)); });
export const clear = store => tx(store, 'readwrite', s => { s.clear(); });
export const keys = store => tx(store, 'readonly', s => s.getAllKeys());

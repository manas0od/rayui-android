/* UIForge storage: tiny IndexedDB wrapper. Exposes window.UIStore.
 * Records: { id, name, updated, data: { objects, zoom, panX, panY } }
 */
(() => {
  "use strict";
  const DB = "uiforge", STORE = "projects", BLOBS = "blobs", META = "meta";
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 3);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(BLOBS)) db.createObjectStore(BLOBS);
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "id" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn, store = STORE) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && req.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  window.UIStore = {
    // list() reads only the small meta store (name, updated, thumbnail), never the full projects.
    list: () => tx("readonly", (s) => s.getAll(), META).then((a) => (a || []).sort((x, y) => y.updated - x.updated)),
    keys: () => tx("readonly", (s) => s.getAllKeys(), STORE),
    metaKeys: () => tx("readonly", (s) => s.getAllKeys(), META),
    get: (id) => tx("readonly", (s) => s.get(id)),
    put: async (p, opt) => {
      const { thumb, ...rec } = p;
      rec.updated = opt && opt.keepUpdated && p.updated ? p.updated : Date.now();
      const db = await open();
      return new Promise((res, rej) => {
        const t2 = db.transaction([STORE, META], "readwrite");
        t2.objectStore(STORE).put(rec);
        t2.objectStore(META).put({ id: rec.id, name: rec.name, updated: rec.updated, thumb: thumb == null ? null : thumb });
        t2.oncomplete = () => res(rec);
        t2.onerror = t2.onabort = () => rej(t2.error);
      });
    },
    remove: async (id) => {
      const db = await open();
      await new Promise((res, rej) => {
        const t2 = db.transaction([STORE, META], "readwrite");
        t2.objectStore(STORE).delete(id); t2.objectStore(META).delete(id);
        t2.oncomplete = res; t2.onerror = t2.onabort = () => rej(t2.error);
      });
      return UIStore.removeBlobs(id + "/");
    },
    // Large binaries (3D models) live apart from project records so the home list stays light.
    putBlob: (key, val) => tx("readwrite", (s) => s.put(val, key), BLOBS),
    getBlob: (key) => tx("readonly", (s) => s.get(key), BLOBS),
    blobKeys: (prefix) => tx("readonly", (s) => s.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff")), BLOBS),
    delBlob: (key) => tx("readwrite", (s) => s.delete(key), BLOBS),
    removeBlobs: (prefix) => tx("readwrite", (s) => s.delete(IDBKeyRange.bound(prefix, prefix + "\uffff")), BLOBS)
  };
})();

/* 녹음 저장소 — 브라우저 IndexedDB (새로고침해도 남아요) */
(function () {
  'use strict';

  const DB_NAME = 'insideout-dubbing';
  const DB_VERSION = 1;
  const STORE = 'recordings';
  const memory = new Map(); // IndexedDB를 못 쓸 때의 임시 보관
  const supported = (function () {
    try { return !!window.indexedDB; } catch (e) { return false; }
  })();

  let dbPromise = null;

  function open() {
    if (!supported) return Promise.reject(new Error('indexedDB 없음'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'lineId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('DB 열기 실패'));
      req.onblocked = () => reject(new Error('DB가 다른 탭에서 열려 있어요'));
    });
    return dbPromise;
  }

  function run(mode, fn) {
    if (!supported) return Promise.resolve(null);
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result = null;
      try { result = fn(store); } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(result && result.__value !== undefined ? result.__value : result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('저장 취소'));
    }));
  }

  async function put(rec) {
    memory.set(rec.lineId, rec);
    if (!supported) return rec;
    await run('readwrite', (store) => { store.put(rec); });
    return rec;
  }

  async function remove(lineId) {
    memory.delete(lineId);
    if (!supported) return;
    await run('readwrite', (store) => { store.delete(lineId); });
  }

  async function all() {
    if (!supported) return Array.from(memory.values());
    const rows = await run('readonly', (store) => {
      const holder = {};
      store.getAll().onsuccess = (e) => { holder.__value = e.target.result || []; };
      return holder;
    });
    return Array.isArray(rows) ? rows : [];
  }

  async function clear() {
    memory.clear();
    if (!supported) return;
    await run('readwrite', (store) => { store.clear(); });
  }

  window.IO = window.IO || {};
  window.IO.Store = { put, remove, all, clear, supported };
})();

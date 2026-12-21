// Tiny IndexedDB key-value store. Used only for the saved signature (with consent) and files shared into the app.
const DB = 'pdftoolkit', ST = 'kv';
function db() {
 return new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST);
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
 });
}
async function tx(mode, fn) {
 const d = await db();
 return new Promise((res, rej) => {
  const t = d.transaction(ST, mode); const s = t.objectStore(ST); const r = fn(s);
  t.oncomplete = () => { d.close(); res(r && r.result); }; t.onerror = () => { d.close(); rej(t.error); };
 });
}
export const get = k => tx('readonly', s => s.get(k)).catch(() => undefined);
export const set = (k, v) => tx('readwrite', s => s.put(v, k));
export const del = k => tx('readwrite', s => s.delete(k)).catch(() => {});

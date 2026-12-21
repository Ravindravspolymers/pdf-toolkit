// Spreadsheet helpers: load the Excel libraries on demand, read/write CSV safely.
const V = new URL('../vendor/', import.meta.url).href;
const loaded = {};
function script(name, global) {
 return loaded[name] ||= new Promise((res, rej) => {
  if (self[global]) return res(self[global]);
  const s = document.createElement('script'); s.src = V + name; s.onload = () => res(self[global]); s.onerror = () => rej(new Error('load ' + name)); document.head.append(s);
 });
}
export const reader = () => script('read-excel-file.min.js', 'readXlsxFile');
export const writer = () => script('write-excel-file.min.js', 'writeXlsxFile');

/** Decode text: UTF-8 if valid, else Windows-1252 (old Excel CSVs) */
export async function decodeText(file) {
 const buf = new Uint8Array(await file.arrayBuffer());
 try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, ''); }
 catch (_) { return new TextDecoder('windows-1252').decode(buf); }
}
/** Find the delimiter used in the first lines (outside quotes) */
export function sniff(text) {
 const sample = text.slice(0, 20000); const cands = [',', ';', '\t', '|']; const counts = Object.fromEntries(cands.map(c => [c, 0]));
 let q = false, lines = 0;
 for (const ch of sample) { if (ch === '"') q = !q; else if (!q) { if (ch === '\n' && ++lines > 20) break; if (ch in counts) counts[ch]++; } }
 return cands.reduce((a, b) => counts[b] > counts[a] ? b : a, ',');
}
/** RFC 4180 CSV parser. Every value stays a string exactly as typed. */
export function parseCSV(text, d = sniff(text)) {
 const rows = []; let row = [], f = '', q = false, i = 0; const n = text.length;
 while (i < n) {
  const c = text[i];
  if (q) {
   if (c === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
   f += c; i++; continue;
  }
  if (c === '"' && f === '') { q = true; i++; continue; }
  if (c === d) { row.push(f); f = ''; i++; continue; }
  if (c === '\r') { i++; continue; }
  if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; i++; continue; }
  f += c; i++;
 }
 if (f !== '' || row.length) { row.push(f); rows.push(row); }
 return { rows, delimiter: d };
}
const needsQuote = /[",\r\n]/;
export function toCSV(rows) {
 return '\uFEFF' + rows.map(r => r.map(v => { const s = v == null ? '' : String(v); return needsQuote.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n') + '\r\n';
}
export function cellText(v) {
 if (v == null) return '';
 if (v instanceof Date) {
  if (isNaN(v)) return '';
  const p = n => String(n).padStart(2, '0');
  const d = `${p(v.getUTCDate())}/${p(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  const t = v.getUTCHours() || v.getUTCMinutes() || v.getUTCSeconds() ? ` ${p(v.getUTCHours())}:${p(v.getUTCMinutes())}` : '';
  return d + t;
 }
 if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
 return String(v);
}
export function previewTable(rows, maxR = 8, maxC = 6, esc) {
 const cols = Math.min(maxC, Math.max(0, ...rows.slice(0, maxR).map(r => r.length)));
 const letters = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
 return `<div class="tbl"><table><thead><tr><th></th>${Array.from({ length: cols }, (_, i) => `<th>${letters(i)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, maxR).map((r, i) => `<tr><th>${i + 1}</th>${Array.from({ length: cols }, (_, c) => `<td>${esc(cellText(r[c]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

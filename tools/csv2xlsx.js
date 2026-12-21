// CSV to Excel: every cell saved as text, so leading zeros, long numbers and dates stay exactly as typed.
import { screen, toast, esc, bytes, plural, baseName, pick } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { showResult } from '../js/result.js';
import { job } from './_common.js';
import { ACCEPT } from '../js/registry.js';
import { kindOf, unsupported } from '../js/detect.js';
import { writer, decodeText, parseCSV, previewTable } from '../js/sheets.js';

const DNAME = { ',': 'commas', ';': 'semicolons', '\t': 'tabs', '|': 'bars' };

export async function open({ id, tool, files = [] }) {
 const s = screen({ title: tool.name, accent: tool.accent });
 let cur = null, data = null;

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('c2x')}</div><h3>Add a CSV file</h3><p>Opens in Excel with every value exactly as typed, like 007 and 9876543210123.</p><button class="pri" data-add>${svg('plus')}Add a CSV file</button></div>`;
  s.setGo('Make Excel file', false);
 };
 const build = () => {
  const cols = Math.max(0, ...data.rows.map(r => r.length));
  s.body.innerHTML = `<div class="fchip"><span class="tile">${svg('c2x')}</span><div><b>${esc(cur.name)}</b><span>${plural(data.rows.length, 'row')} · ${plural(cols, 'column')} · split by ${DNAME[data.delimiter]}</span></div></div>
  ${previewTable(data.rows, 8, 6, esc)}${data.rows.length > 8 ? '<p class="help">Showing the first 8 rows.</p>' : ''}
  <div class="notebox">${svg('info')}<span>Every cell is saved as text, so leading zeros, long numbers and dates stay exactly as typed. Excel won’t do maths on them until you change the cell type.</span></div>
  <button class="txt" data-add style="margin-top:8px">${svg('file')}Choose a different file</button>`;
  s.setGo('Make Excel file', data.rows.length > 0, data.rows.length ? (data.rows.length > 1048576 ? 'Too many rows for Excel.' : '') : 'This file is empty.');
  if (data.rows.length > 1048576) s.go.disabled = true;
 };
 async function load(f) {
  if (!f) return;
  const k = await kindOf(f).catch(() => 'other');
  if (k !== 'csv') { toast(k === 'xlsx' ? 'This is already an Excel file. Use Excel to CSV for it.' : unsupported(k, f.name).title + '.'); return; }
  try { data = parseCSV(await decodeText(f)); } catch (_) { toast('This CSV couldn’t be read.'); return; }
  cur = f; build();
 }
 s.body.addEventListener('click', async e => { if (e.target.closest('[data-add]')) { const [f] = await pick({ accept: ACCEPT.csv }); load(f); } });
 s.go.addEventListener('click', async () => {
  const blob = await job('Making Excel file', async p => {
   p.indet('Writing cells…');
   const W = await writer(); const fn = typeof W === 'function' ? W : (W.default || W.writeExcelFile);
   const cols = Math.max(1, ...data.rows.map(r => r.length));
   const widths = Array.from({ length: cols }, (_, c) => ({ width: Math.min(50, Math.max(8, ...data.rows.slice(0, 500).map(r => (r[c] || '').length + 2))) }));
   const sheetData = data.rows.map(r => Array.from({ length: cols }, (_, c) => (r[c] == null || r[c] === '') ? null : { type: String, value: r[c], format: '@' }));
   const out = await fn(sheetData, { columns: widths, sheet: 'Sheet1' });
   return out && typeof out.toBlob === 'function' ? await out.toBlob() : out;
  });
  if (!blob) return;
  showResult({ toolId: id, blob, base: baseName(cur.name), ext: 'xlsx', lines: [`${plural(data.rows.length, 'row')} · ${bytes(blob.size)}`], note: 'All cells are text. Your CSV is unchanged.' });
 });
 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

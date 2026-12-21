// Excel to CSV: choose the sheet; values only (formatting and formulas are not kept).
import { screen, toast, esc, bytes, plural, baseName, pick } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { showResult } from '../js/result.js';
import { job } from './_common.js';
import { ACCEPT } from '../js/registry.js';
import { kindOf, unsupported } from '../js/detect.js';
import { reader, toCSV, cellText, previewTable } from '../js/sheets.js';

export async function open({ id, tool, files = [] }) {
 const s = screen({ title: tool.name, accent: tool.accent });
 let cur = null, sheets = [], pickI = 0;

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('x2c')}</div><h3>Add an Excel file</h3><p>Choose one sheet and save its values as a CSV file.</p><button class="pri" data-add>${svg('plus')}Add an Excel file</button></div>`;
  s.setGo('Make CSV', false);
 };
 const build = () => {
  const sh = sheets[pickI]; const rows = sh.data || [];
  s.body.innerHTML = `<div class="fchip"><span class="tile">${svg('x2c')}</span><div><b>${esc(cur.name)}</b><span>${plural(sheets.length, 'sheet')} · ${bytes(cur.size)}</span></div></div>
  <div class="opt" style="margin-top:4px"><b>Sheet</b><div class="chips">${sheets.map((x, i) => `<button class="chip" data-sh="${i}" aria-pressed="${i === pickI}">${esc(x.sheet)}</button>`).join('')}</div></div>
  <div class="warnbox">${svg('alert')}<span>Formatting, formulas, colours and the other sheets are not kept. Only the values on “${esc(sh.sheet)}” are saved.</span></div>
  ${rows.length ? previewTable(rows, 8, 6, esc) + `<p class="help">${plural(rows.length, 'row')} · ${plural(Math.max(0, ...rows.map(r => r.length)), 'column')}${rows.length > 8 ? '. Showing the first 8 rows.' : ''}</p>` : `<div class="notebox">${svg('info')}<span>This sheet is empty.</span></div>`}
  <button class="txt" data-add style="margin-top:8px">${svg('file')}Choose a different file</button>`;
  s.setGo(`Make CSV of “${esc(sh.sheet.length > 18 ? sh.sheet.slice(0, 17) + '…' : sh.sheet)}”`, rows.length > 0, rows.length ? '' : 'Pick a sheet that has data.');
 };
 async function load(f) {
  if (!f) return;
  const k = await kindOf(f).catch(() => 'other');
  if (k !== 'xlsx') { const u = k === 'csv' ? { title: 'This is already a CSV' } : unsupported(k, f.name); toast(u.title + (k === 'csv' ? '. Use CSV to Excel for it.' : '.')); return; }
  try {
   const R = await reader(); const fn = typeof R === 'function' ? R : (R.default || R.readExcelFile);
   const r = await fn(f, { trim: false, parseNumber: v => v });
   sheets = Array.isArray(r) && r[0] && 'sheet' in r[0] ? r : [{ sheet: 'Sheet1', data: r }];
  } catch (e) { console.error(e); toast('This Excel file couldn’t be read. Open it in Excel or Google Sheets, save it again as .xlsx, then try.'); return; }
  cur = f; pickI = Math.max(0, sheets.findIndex(x => x.data && x.data.length)); build();
 }
 s.body.addEventListener('click', async e => {
  if (e.target.closest('[data-add]')) { const [f] = await pick({ accept: ACCEPT.xlsx }); load(f); return; }
  const c = e.target.closest('[data-sh]'); if (c) { pickI = +c.dataset.sh; build(); }
 });
 s.go.addEventListener('click', async () => {
  const sh = sheets[pickI];
  const blob = await job('Making CSV', async p => { p.indet('Writing values…'); const csv = toCSV(sh.data.map(r => r.map(cellText))); return new Blob([csv], { type: 'text/csv' }); });
  if (!blob) return;
  const multi = sheets.length > 1;
  showResult({ toolId: id, blob, base: baseName(cur.name) + (multi ? '_' + baseName(sh.sheet) : ''), ext: 'csv', lines: [`${plural(sh.data.length, 'row')} · ${bytes(blob.size)}`], note: 'Dates are written as DD/MM/YYYY. Your Excel file is unchanged.' });
 });
 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

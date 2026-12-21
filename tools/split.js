// Split: pick pages by tapping thumbnails or typing a range; one PDF or each page separately (ZIP).
import { screen, esc, bytes, plural, baseName, choice, wireChoices, parseRange, rangeText } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { work, openDoc, thumbs } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { checkPdf, pickPdfs, job } from './_common.js';

export async function open({ id, tool, files = [] }) {
 let doc = null, th = null;
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => { th && th.stop(); doc && doc.destroy(); } });
 let cur = null, sel = new Set(), mode = 'one', rangeErr = '';

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('split')}</div><h3>Add a PDF to split</h3><p>Pick pages to keep in a new PDF, or save every page on its own.</p><button class="pri" data-add>${svg('plus')}Add a PDF</button></div>`;
  s.setGo('Split', false);
 };
 const build = () => {
  const n = cur.pages;
  s.body.innerHTML = `<div class="fchip"><span class="tile">${svg('file')}</span><div><b>${esc(cur.file.name)}</b><span>${plural(n, 'page')} · ${bytes(cur.file.size)}</span></div></div>
   <div class="field" style="margin-top:4px"><label for="srange">Pages to take out</label><div class="inp" id="srbox"><input id="srange" placeholder="e.g. 1-3, 7" autocomplete="off" inputmode="text" enterkeyhint="done"></div><p class="msg" id="srmsg">Type a range, or tap pages below.</p></div>
   <div class="opt" style="margin-top:12px">${choice('mode', [['one', 'One PDF'], ['each', 'Each page separately']], mode)}</div>
   <div class="selbar" style="margin-top:14px"><span id="scount"></span><span><button class="txt" data-all>Select all</button><button class="txt" data-none>Clear</button></span></div>
   <div class="pgrid" id="sgrid">${Array.from({ length: n }, (_, i) => `<button class="pg" data-p="${i + 1}" aria-pressed="false" aria-label="Page ${i + 1}"><span class="pv" data-page="${i + 1}"></span><span>${i + 1}</span><i class="tick">${svg('check')}</i></button>`).join('')}</div>`;
  th && th.stop(); th = thumbs(doc, s.body, 110);
  const inp = s.body.querySelector('#srange');
  let t = null;
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => fromText(inp.value), 250); });
  inp.addEventListener('blur', () => fromText(inp.value, true));
  sync(false);
 };
 function fromText(v, final) {
  const msg = s.body.querySelector('#srmsg'), box = s.body.querySelector('#srbox');
  if (!v.trim()) { rangeErr = ''; sel = new Set(); msg.className = 'msg'; msg.textContent = 'Type a range, or tap pages below.'; box.classList.remove('err'); sync(false); return; }
  const r = parseRange(v, cur.pages);
  if (r.error) { rangeErr = r.error; if (final || /[0-9]$/.test(v.trim())) { msg.className = 'msg err'; msg.textContent = r.error; box.classList.add('err'); } update(); return; }
  rangeErr = ''; box.classList.remove('err'); msg.className = 'msg'; msg.textContent = 'Type a range, or tap pages below.';
  sel = new Set(r.pages); sync(false);
 }
 function sync(writeText = true) {
  s.body.querySelectorAll('.pg').forEach(b => b.setAttribute('aria-pressed', sel.has(+b.dataset.p)));
  if (writeText) { const inp = s.body.querySelector('#srange'); inp.value = rangeText(sel); rangeErr = ''; s.body.querySelector('#srbox').classList.remove('err'); const m = s.body.querySelector('#srmsg'); m.className = 'msg'; m.textContent = 'Type a range, or tap pages below.'; }
  update();
 }
 function update() {
  const k = sel.size;
  s.body.querySelector('#scount').textContent = `${k} of ${cur.pages} selected`;
  if (rangeErr) { s.setGo('Split', false, 'Fix the page range first.'); return; }
  if (!k) { s.setGo('Split', false, 'Pick at least one page.'); return; }
  s.setGo(mode === 'one' ? `Make a PDF of ${plural(k, 'page')}` : `Save ${plural(k, 'page')} as ${k > 1 ? 'separate PDFs' : 'a PDF'}`, true, mode === 'each' && k > 1 ? 'They come in one ZIP file.' : '');
 }
 async function load(f) {
  if (!f) return;
  const r = await checkPdf(f, { onUnlocked: u => load(u) }); if (!r) return;
  th && th.stop(); doc && doc.destroy();
  try { doc = await openDoc(f); } catch (_) { return; }
  cur = r; sel = new Set(); build();
 }

 s.body.addEventListener('click', async e => {
  if (e.target.closest('[data-add]')) { const [f] = await pickPdfs(false); load(f); return; }
  const pg = e.target.closest('.pg'); if (pg) { const n = +pg.dataset.p; sel.has(n) ? sel.delete(n) : sel.add(n); sync(); return; }
  if (e.target.closest('[data-all]')) { sel = new Set(Array.from({ length: cur.pages }, (_, i) => i + 1)); sync(); return; }
  if (e.target.closest('[data-none]')) { sel = new Set(); sync(); }
 });
 wireChoices(s.body, (n, v) => { if (n === 'mode') { mode = v; update(); } });

 s.go.addEventListener('click', async () => {
  const pages = [...sel].sort((a, b) => a - b);
  const base = baseName(cur.file.name);
  const buf = await cur.file.arrayBuffer();
  if (mode === 'one' || pages.length === 1) {
   const res = await job('Taking out pages', async p => { p.indet(`Copying ${plural(pages.length, 'page')}…`); return work('extract', { file: buf, pages }, [buf]); });
   if (!res) return;
   const tag = pages.length === 1 ? `page_${pages[0]}` : 'pages_' + rangeText(pages).replace(/, /g, '_').replace(/-/g, 'to');
   showResult({ toolId: id, blob: new Blob([res], { type: 'application/pdf' }), base: `${base}_${tag}`.slice(0, 80), ext: 'pdf', lines: [`${plural(pages.length, 'page')} · ${bytes(res.byteLength)}`] });
   return;
  }
  const res = await job('Splitting', async p => {
   const parts = await work('splitEach', { file: buf, pages }, [buf], ({ i, total }) => p.set(i, total + 1, `Page ${i} of ${total}`));
   p.set(pages.length, pages.length + 1, 'Packing the ZIP…');
   const { zipSync } = await import('../vendor/fflate.mjs');
   const z = {}; parts.forEach((u, i) => { z[`${base}_page_${pages[i]}.pdf`] = [u, { level: 0 }]; });
   return zipSync(z);
  });
  if (!res) return;
  showResult({ toolId: id, blob: new Blob([res], { type: 'application/zip' }), base: `${base}_split`, ext: 'zip', lines: [`${plural(pages.length, 'PDF')} in one ZIP · ${bytes(res.byteLength)}`] });
 });

 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

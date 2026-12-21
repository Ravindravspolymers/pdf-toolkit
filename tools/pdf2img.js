// PDF to images: choose pages, JPG or PNG, quality. Several pages come as one ZIP.
import { screen, esc, bytes, plural, baseName, choice, wireChoices } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { openDoc, thumbs, renderToBlob } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { checkPdf, pickPdfs, job, throwIfCancelled } from './_common.js';

const DPI = { std: 150, high: 300 };

export async function open({ id, tool, files = [] }) {
 let doc = null, th = null;
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => { th && th.stop(); doc && doc.destroy(); } });
 let cur = null, sel = new Set(), fmt = 'jpg', res = 'std', q = 85;

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('p2i')}</div><h3>Add a PDF</h3><p>Turn its pages into JPG or PNG pictures.</p><button class="pri" data-add>${svg('plus')}Add a PDF</button></div>`;
  s.setGo('Make images', false);
 };
 const build = () => {
  s.body.innerHTML = `<div class="fchip"><span class="tile">${svg('file')}</span><div><b>${esc(cur.file.name)}</b><span>${plural(cur.pages, 'page')} · ${bytes(cur.file.size)}</span></div></div>
  <div class="opt" style="margin-top:4px"><b>Format</b>${choice('fmt', [['jpg', 'JPG'], ['png', 'PNG']], fmt)}<p id="p2fd"></p></div>
  <div class="opt"><b>Sharpness</b>${choice('res', [['std', 'Standard · 150 dpi'], ['high', 'High · 300 dpi']], res)}</div>
  <div class="slider" id="p2q"><div class="top"><b>JPG quality</b><output id="p2qo">${q}%</output></div><input type="range" id="p2qr" min="40" max="100" step="5" value="${q}" aria-label="JPG quality"></div>
  <div class="selbar" style="margin-top:16px"><span id="p2c"></span><span><button class="txt" data-all>Select all</button><button class="txt" data-none>Clear</button></span></div>
  <div class="pgrid">${Array.from({ length: cur.pages }, (_, i) => `<button class="pg" data-p="${i + 1}" aria-pressed="${sel.has(i + 1)}" aria-label="Page ${i + 1}"><span class="pv" data-page="${i + 1}"></span><span>${i + 1}</span><i class="tick">${svg('check')}</i></button>`).join('')}</div>`;
  th && th.stop(); th = thumbs(doc, s.body, 110);
  s.body.querySelector('#p2qr').addEventListener('input', e => { q = +e.target.value; s.body.querySelector('#p2qo').textContent = q + '%'; });
  paintFmt(); update();
 };
 function paintFmt() {
  s.body.querySelector('#p2q').hidden = fmt !== 'jpg';
  s.body.querySelector('#p2fd').textContent = fmt === 'jpg' ? 'Smaller files. Best for sharing and photos.' : 'Sharper text, bigger files. Best for documents and screenshots.';
 }
 function update() {
  s.body.querySelectorAll('.pg').forEach(b => b.setAttribute('aria-pressed', sel.has(+b.dataset.p)));
  const k = sel.size; s.body.querySelector('#p2c').textContent = `${k} of ${cur.pages} selected`;
  if (!k) return s.setGo('Make images', false, 'Pick at least one page.');
  s.setGo(`Make ${plural(k, 'image')}`, true, k > 1 ? 'They come in one ZIP file.' : '');
 }
 async function load(f) {
  if (!f) return;
  const r = await checkPdf(f, { onUnlocked: u => load(u) }); if (!r) return;
  th && th.stop(); doc && doc.destroy(); try { doc = await openDoc(f); } catch (_) { return; }
  cur = r; sel = new Set(Array.from({ length: r.pages }, (_, i) => i + 1)); build();
 }
 s.body.addEventListener('click', async e => {
  if (e.target.closest('[data-add]')) { const [f] = await pickPdfs(false); load(f); return; }
  const pg = e.target.closest('.pg'); if (pg) { const n = +pg.dataset.p; sel.has(n) ? sel.delete(n) : sel.add(n); update(); return; }
  if (e.target.closest('[data-all]')) { sel = new Set(Array.from({ length: cur.pages }, (_, i) => i + 1)); update(); return; }
  if (e.target.closest('[data-none]')) { sel = new Set(); update(); }
 });
 wireChoices(s.body, (n, v) => { if (n === 'fmt') { fmt = v; paintFmt(); } if (n === 'res') res = v; });

 s.go.addEventListener('click', async () => {
  const pages = [...sel].sort((a, b) => a - b), base = baseName(cur.file.name);
  const type = fmt === 'jpg' ? 'image/jpeg' : 'image/png';
  const out = await job('Making images', async p => {
   const blobs = [];
   for (let i = 0; i < pages.length; i++) {
    throwIfCancelled(p);
    p.set(i, pages.length + (pages.length > 1 ? 1 : 0), `Page ${pages[i]} (${i + 1} of ${pages.length})`);
    blobs.push((await renderToBlob(doc, pages[i], DPI[res], type, q / 100)).blob);
   }
   if (blobs.length === 1) return blobs[0];
   p.set(pages.length, pages.length + 1, 'Packing the ZIP…');
   const { zipSync } = await import('../vendor/fflate.mjs');
   const z = {};
   for (let i = 0; i < blobs.length; i++) z[`${base}_page_${String(pages[i]).padStart(String(cur.pages).length, '0')}.${fmt}`] = [new Uint8Array(await blobs[i].arrayBuffer()), { level: 0 }];
   return new Blob([zipSync(z)], { type: 'application/zip' });
  });
  if (!out) return;
  if (pages.length === 1) showResult({ toolId: id, blob: out, base: `${base}_page_${pages[0]}`, ext: fmt, lines: [`${fmt.toUpperCase()} · ${DPI[res]} dpi · ${bytes(out.size)}`] });
  else showResult({ toolId: id, blob: out, base: `${base}_images`, ext: 'zip', lines: [`${plural(pages.length, 'image')} in one ZIP · ${bytes(out.size)}`] });
 });

 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

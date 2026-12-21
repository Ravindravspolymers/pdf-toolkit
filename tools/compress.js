// Compress: Light keeps text selectable (re-encodes photos inside); Strong turns pages into images.
import { screen, alert, esc, bytes, plural, baseName, choice, wireChoices } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { work, openDoc, renderToBlob } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { checkPdf, pickPdfs, job, throwIfCancelled } from './_common.js';

const LIGHT = { dim: [1000, 1300, 1600, 2000, 2400], q: [0.45, 0.55, 0.65, 0.75, 0.82] };
const STRONG = { dpi: [72, 96, 120, 150, 200], q: [0.45, 0.55, 0.62, 0.70, 0.80] };
const LEVEL = ['Smallest', 'Small', 'Balanced', 'Sharp', 'Sharpest'];

export async function open({ id, tool, files = [] }) {
 let doc = null;
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => doc && doc.destroy() });
 let cur = null, mode = 'light', lv = { light: 3, strong: 4 }, est = null, estSeq = 0;

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('compress')}</div><h3>Add a PDF to compress</h3><p>See the new size before you save. Your original stays as it is.</p><button class="pri" data-add>${svg('plus')}Add a PDF</button></div>`;
  s.setGo('Compress', false);
 };
 const build = () => {
  s.body.innerHTML = `<div class="fchip"><span class="tile">${svg('file')}</span><div><b>${esc(cur.file.name)}</b><span>${plural(cur.pages, 'page')} · now ${bytes(cur.file.size)}</span></div></div>
  <div class="opt" style="margin-top:4px"><b>How</b>${choice('mode', [['light', 'Light'], ['strong', 'Strong']], mode)}<p id="cmdesc"></p></div>
  <div id="cmwarn"></div>
  <div class="slider"><div class="top"><b>Size or sharpness</b><output id="cmlv"></output></div><input type="range" id="cmrange" min="1" max="5" step="1" aria-label="Size or sharpness">
   <div class="top"><span class="help" style="margin:0">Smaller file</span><span class="help" style="margin:0">Sharper pages</span></div></div>
  <div class="cmp" style="margin-top:16px"><div><small>Now</small><b>${bytes(cur.file.size)}</b></div>${svg('arrow')}<div><small>Estimated</small><b id="cmest">…</b></div></div>
  <p class="help" id="cmnote" style="text-align:center"></p>`;
  const r = s.body.querySelector('#cmrange');
  r.addEventListener('input', () => { lv[mode] = +r.value; paintMode(false); estimate(); });
  paintMode(); estimate();
 };
 function paintMode(setRange = true) {
  const d = s.body.querySelector('#cmdesc');
  d.textContent = mode === 'light' ? 'Shrinks the photos inside. Text stays sharp, selectable and searchable.' : 'Turns every page into an image. Smallest files, best for scans.';
  s.body.querySelector('#cmwarn').innerHTML = mode === 'strong' ? `<div class="warnbox">${svg('alert')}<span>Text will no longer be selectable or searchable after Strong compression. Links and form fields go too.</span></div>` : '';
  if (setRange) s.body.querySelector('#cmrange').value = lv[mode];
  s.body.querySelector('#cmlv').textContent = mode === 'strong' ? `${LEVEL[lv[mode] - 1]} · ${STRONG.dpi[lv[mode] - 1]} dpi` : LEVEL[lv[mode] - 1];
 }
 async function estimate() {
  const my = ++estSeq; const out = s.body.querySelector('#cmest'), note = s.body.querySelector('#cmnote');
  out.textContent = '…'; note.textContent = 'Working out the new size…'; s.setGo(mode === 'light' ? 'Compress' : 'Compress pages to images', true);
  await new Promise(r => setTimeout(r, 350)); if (my !== estSeq) return;
  try {
   let v;
   if (mode === 'light') {
    const buf = await cur.file.arrayBuffer();
    const r = await work('compressLight', { file: buf, maxDim: LIGHT.dim[lv.light - 1], quality: LIGHT.q[lv.light - 1], estimate: true }, [buf]);
    v = r.estimate; if (!r.images) v = cur.file.size;
   } else {
    const pages = [...new Set([1, Math.ceil(cur.pages / 2)])];
    let sum = 0;
    for (const n of pages) sum += (await renderJpeg(doc, n, STRONG.dpi[lv.strong - 1], STRONG.q[lv.strong - 1])).bytes.length;
    v = Math.round(sum / pages.length * cur.pages + 600 * cur.pages + 2000);
   }
   if (my !== estSeq) return;
   est = v;
   const pct = Math.round((1 - v / cur.file.size) * 100);
   out.textContent = v < cur.file.size ? `about ${bytes(v)}` : 'no smaller';
   note.textContent = v < cur.file.size * 0.97 ? `About ${pct}% smaller.` : mode === 'light' ? 'This PDF has few photos to shrink. Try Strong, or keep the original.' : 'This PDF is already compact. Try a smaller setting.';
   s.setGo(mode === 'light' ? 'Compress' : 'Compress pages to images', true);
  } catch (e) { if (my === estSeq) { out.textContent = '?'; note.textContent = 'Couldn’t estimate. You can still try.'; s.setGo('Compress', true); } }
 }
 async function load(f) {
  if (!f) return;
  const r = await checkPdf(f, { onUnlocked: u => load(u) }); if (!r) return;
  doc && doc.destroy(); try { doc = await openDoc(f); } catch (_) { return; }
  cur = r; build();
 }
 s.body.addEventListener('click', async e => { if (e.target.closest('[data-add]')) { const [f] = await pickPdfs(false); load(f); } });
 wireChoices(s.body, (n, v) => { if (n === 'mode') { mode = v; paintMode(); estimate(); } });

 s.go.addEventListener('click', async () => {
  estSeq++;
  const before = cur.file.size;
  const res = await job(mode === 'light' ? 'Compressing' : 'Compressing pages', async p => {
   if (mode === 'light') {
    const buf = await cur.file.arrayBuffer();
    return work('compressLight', { file: buf, maxDim: LIGHT.dim[lv.light - 1], quality: LIGHT.q[lv.light - 1] }, [buf], ({ i, total }) => p.set(i, total, `Photo ${i} of ${total}`));
   }
   const images = [];
   for (let n = 1; n <= cur.pages; n++) {
    throwIfCancelled(p);
    p.set(n - 1, cur.pages + 1, `Page ${n} of ${cur.pages}`);
    images.push(await renderJpeg(doc, n, STRONG.dpi[lv.strong - 1], STRONG.q[lv.strong - 1]));
   }
   p.set(cur.pages, cur.pages + 1, 'Building the PDF…');
   return work('images', { images, size: 'exact' }, images.map(x => x.bytes.buffer));
  });
  if (!res) return;
  if (res.byteLength >= before * 0.98) {
   await alert({ icon: 'info', tone: 'warn', title: 'It didn’t get smaller', text: `The result was ${bytes(res.byteLength)}, about the same as the original ${bytes(before)}. Your original is kept as it is.${mode === 'light' ? ' Strong may work better for scans.' : ''}`,
    actions: mode === 'light' ? [{ label: 'Try Strong', primary: true, run: () => { mode = 'strong'; build(); } }, { label: 'Keep the original' }] : [{ label: 'OK', primary: true }] });
   return;
  }
  showResult({ toolId: id, blob: new Blob([res], { type: 'application/pdf' }), base: baseName(cur.file.name) + '_compressed', ext: 'pdf',
   compare: { before, after: res.byteLength }, lines: [`${plural(cur.pages, 'page')} · ${Math.round((1 - res.byteLength / before) * 100)}% smaller`],
   note: mode === 'strong' ? 'Text in this copy can’t be selected. Your original is unchanged.' : 'Your original is unchanged.' });
 });

 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

async function renderJpeg(doc, n, dpi, q) {
 const r = await renderToBlob(doc, n, dpi, 'image/jpeg', q);
 return { bytes: new Uint8Array(await r.blob.arrayBuffer()), pw: r.pw, ph: r.ph, w: r.w, h: r.h, type: 'jpg' };
}

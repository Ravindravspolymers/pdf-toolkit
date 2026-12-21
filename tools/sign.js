// Sign: draw or upload a signature, place and resize it on the page, choose pages. Visual signature only.
import { screen, sheet, closeSheet, toast, esc, bytes, plural, baseName, choice, wireChoices, parseRange, pick } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { work, openDoc, renderPage } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { checkPdf, pickPdfs, job } from './_common.js';
import { ACCEPT } from '../js/registry.js';
import * as store from '../js/store.js';

export async function open({ id, tool, files = [] }) {
 let doc = null;
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => doc && doc.destroy() });
 let cur = null, pageNo = 1, sig = null; // sig: {blob, url, ratio(h/w)}
 let box = { fx: 0.52, fy: 0.78, fw: 0.36 }; // position as fractions of the displayed page
 let which = 'this', range = '', saved = await store.get('signature');

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('sign')}</div><h3>Add a PDF to sign</h3><p>Draw your signature or use a photo of it, then place it on the page.</p><button class="pri" data-add>${svg('plus')}Add a PDF</button></div>`;
  s.setGo('Sign and save', false);
 };
 const build = () => {
  s.body.innerHTML = `<div class="stage" id="sgstage"><div style="aspect-ratio:3/4"></div></div>
  <div class="pnav"><button class="ib" data-prev aria-label="Previous page">${svg('back')}</button><span id="sgpn"></span><button class="ib" data-next aria-label="Next page">${svg('fwd')}</button></div>
  <div class="opt" style="margin-top:10px"><b>Your signature</b><div class="sigchips" id="sgchips"></div></div>
  <div class="opt"><b>Put it on</b>${choice('which', [['this', 'This page'], ['all', 'All pages'], ['pick', 'Pick pages']], which)}
   <div class="field" id="sgpick" ${which === 'pick' ? '' : 'hidden'} style="margin-top:10px"><label for="sgrange">Pages</label><div class="inp" id="sgrbox"><input id="sgrange" placeholder="e.g. 1, 3-4" autocomplete="off" value="${esc(range)}"></div><p class="msg" id="sgrmsg"></p></div></div>
  <div class="notebox">${svg('info')}<span>This is a visual signature, an image of your signature on the page. It is not a certificate-based digital signature.</span></div>`;
  s.body.querySelector('#sgrange').addEventListener('input', e => { range = e.target.value; validate(); });
  chips(); drawPage();
 };
 function chips() {
  const el = s.body.querySelector('#sgchips'); if (!el) return;
  el.innerHTML = `${sig ? `<button class="sigprev" aria-pressed="true" aria-label="Signature in use"><img src="${sig.url}" alt=""></button>` : ''}
   ${saved && !sig?.isSaved ? `<button class="sigprev" data-saved aria-pressed="false" aria-label="Use saved signature"><img src="${URL.createObjectURL(saved.blob)}" alt=""></button>` : ''}
   <button class="sec" data-draw style="width:auto;flex:1;min-width:120px">${svg('pen')}Draw</button>
   <button class="sec" data-upload style="width:auto;flex:1;min-width:120px">${svg('upload')}Upload</button>`;
 }
 async function drawPage() {
  const st = s.body.querySelector('#sgstage'); if (!st) return;
  s.body.querySelector('#sgpn').textContent = `Page ${pageNo} of ${cur.pages}`;
  s.body.querySelector('[data-prev]').disabled = pageNo <= 1; s.body.querySelector('[data-next]').disabled = pageNo >= cur.pages;
  const w = Math.min(st.parentElement.clientWidth, 560);
  const c = await renderPage(doc, pageNo, w);
  st.style.width = c.style.width; st.replaceChildren(c);
  placeBox(); validate();
 }
 function placeBox() {
  const st = s.body.querySelector('#sgstage'); if (!st || !sig) return;
  let b = st.querySelector('.sigbox');
  if (!b) {
   b = document.createElement('div'); b.className = 'sigbox'; b.setAttribute('role', 'img'); b.setAttribute('aria-label', 'Your signature. Drag to move, drag the corner to resize.');
   b.innerHTML = `<img alt=""><span class="rz" aria-hidden="true"><span></span></span>`; st.append(b); dragBox(b, st);
  }
  b.querySelector('img').src = sig.url;
  const W = st.clientWidth, H = st.clientHeight;
  const bw = box.fw * W, bh = bw * sig.ratio;
  box.fx = Math.min(Math.max(0, box.fx), 1 - box.fw); box.fy = Math.min(Math.max(0, box.fy), Math.max(0, 1 - bh / H));
  Object.assign(b.style, { left: box.fx * W + 'px', top: box.fy * H + 'px', width: bw + 'px', height: bh + 'px' });
 }
 function dragBox(b, st) {
  b.addEventListener('pointerdown', e => {
   e.preventDefault(); b.setPointerCapture(e.pointerId);
   const resize = !!e.target.closest('.rz'); const W = st.clientWidth, H = st.clientHeight;
   const start = { x: e.clientX, y: e.clientY, ...box };
   const mv = ev => {
    const dx = (ev.clientX - start.x) / W, dy = (ev.clientY - start.y) / H;
    if (resize) box.fw = Math.min(0.95, Math.max(0.08, start.fw + dx));
    else { box.fx = start.fx + dx; box.fy = start.fy + dy; }
    placeBox();
   };
   const up = () => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); };
   b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
 }
 function targets() {
  if (which === 'this') return { pages: [pageNo] };
  if (which === 'all') return { pages: Array.from({ length: cur.pages }, (_, i) => i + 1) };
  return parseRange(range, cur.pages);
 }
 function validate() {
  const t = targets(); const m = s.body.querySelector('#sgrmsg'), bx = s.body.querySelector('#sgrbox');
  if (which === 'pick' && m) { m.className = t.error && range.trim() ? 'msg err' : 'msg'; m.textContent = t.error && range.trim() ? t.error : 'Same spot on each page.'; bx.classList.toggle('err', !!(t.error && range.trim())); }
  if (!sig) { s.setGo('Sign and save', false, 'Draw or upload your signature first.'); return; }
  if (t.error) { s.setGo('Sign and save', false, which === 'pick' ? 'Type the pages to sign.' : ''); return; }
  s.setGo(t.pages.length > 1 ? `Sign ${plural(t.pages.length, 'page')} and save` : 'Sign and save', true, 'Drag the signature to move it. Drag its corner to resize.');
 }
 async function setSig(blob, isSaved = false) {
  const bmp = await createImageBitmap(blob);
  sig && sig.url && URL.revokeObjectURL(sig.url);
  sig = { blob, url: URL.createObjectURL(blob), ratio: bmp.height / bmp.width, isSaved }; bmp.close();
  chips(); placeBox(); validate();
 }
 async function load(f) {
  if (!f) return;
  const r = await checkPdf(f, { onUnlocked: u => load(u) }); if (!r) return;
  doc && doc.destroy(); try { doc = await openDoc(f); } catch (_) { return; }
  cur = r; pageNo = r.pages > 1 ? r.pages : 1; build();
 }

 s.body.addEventListener('click', async e => {
  if (e.target.closest('[data-add]')) { const [f] = await pickPdfs(false); load(f); return; }
  if (e.target.closest('[data-prev]')) { if (pageNo > 1) { pageNo--; drawPage(); } return; }
  if (e.target.closest('[data-next]')) { if (pageNo < cur.pages) { pageNo++; drawPage(); } return; }
  if (e.target.closest('[data-saved]')) { setSig(saved.blob, true); return; }
  if (e.target.closest('[data-draw]')) { drawSheet(); return; }
  if (e.target.closest('[data-upload]')) {
   const [f] = await pick({ accept: ACCEPT.image });
   if (!f) return;
   try { const png = await cleanUpload(f); confirmSheet(png); } catch (_) { toast('That image couldn’t be read. Try a JPG or PNG photo of your signature.'); }
  }
 });
 wireChoices(s.body, (n, v) => { if (n === 'which') { which = v; s.body.querySelector('#sgpick').hidden = v !== 'pick'; if (v === 'pick') s.body.querySelector('#sgrange').focus(); validate(); } });
 addEventListener('resize', () => s.alive && cur && placeBox());

 /* ---- draw pad ---- */
 function drawSheet() {
  let ink = '#1a1a1a';
  const b = sheet(`<h3>Draw your signature</h3><div class="padline"><canvas class="pad" id="pad" aria-label="Signature pad. Draw with your finger."></canvas></div>
   <div style="display:flex;align-items:center;justify-content:space-between"><div class="inks"><button style="background:#1a1a1a" data-ink="#1a1a1a" aria-pressed="true" aria-label="Black ink"></button><button style="background:#1F3F9A" data-ink="#1F3F9A" aria-pressed="false" aria-label="Blue ink"></button></div><button class="txt" data-clear style="color:var(--ink)">Clear</button></div>
   ${saveBox()}<div class="btns"><button class="pri" data-use disabled>Use signature</button></div>`, { label: 'Draw your signature', noFocus: true });
  const c = b.querySelector('#pad'); const dpr = Math.min(devicePixelRatio || 1, 3);
  const fit = () => { c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr; };
  requestAnimationFrame(fit);
  const g = () => { const x = c.getContext('2d'); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = ink; x.lineWidth = 2.6 * dpr; return x; };
  let pts = null, any = false;
  c.addEventListener('pointerdown', e => { e.preventDefault(); c.setPointerCapture(e.pointerId); pts = [[e.offsetX * dpr, e.offsetY * dpr]]; const x = g(); x.beginPath(); x.arc(pts[0][0], pts[0][1], 1.2 * dpr, 0, 7); x.fillStyle = ink; x.fill(); });
  c.addEventListener('pointermove', e => {
   if (!pts) return; e.preventDefault();
   const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
   const x = g();
   for (const ev of evs) {
    const p = [ev.offsetX * dpr, ev.offsetY * dpr]; const l = pts[pts.length - 1];
    const m = [(l[0] + p[0]) / 2, (l[1] + p[1]) / 2];
    x.beginPath(); x.moveTo(pts.mid ? pts.mid[0] : l[0], pts.mid ? pts.mid[1] : l[1]); x.quadraticCurveTo(l[0], l[1], m[0], m[1]); x.stroke();
    pts.mid = m; pts.push(p);
   }
   any = true; b.querySelector('[data-use]').disabled = false;
  });
  const up = () => { pts = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  b.addEventListener('click', async e => {
   const k = e.target.closest('[data-ink]');
   if (k) { ink = k.dataset.ink; b.querySelectorAll('[data-ink]').forEach(x => x.setAttribute('aria-pressed', x === k)); return; }
   if (e.target.closest('[data-clear]')) { c.getContext('2d').clearRect(0, 0, c.width, c.height); any = false; b.querySelector('[data-use]').disabled = true; return; }
   if (e.target.closest('[data-use]') && any) {
    const png = await trim(c); const keep = b.querySelector('#sgsave').checked;
    closeSheet(); await setSig(png); if (keep) await saveSig(png);
   }
  });
 }
 function confirmSheet(png) {
  const url = URL.createObjectURL(png);
  const b = sheet(`<h3>Use this signature?</h3><div style="background:#fff;border-radius:14px;padding:14px;display:grid;place-items:center;box-shadow:inset 0 0 0 1.5px var(--line)"><img src="${url}" alt="Your signature" style="max-width:100%;max-height:160px"></div>
   <p style="margin-top:10px">The white background was removed so the signature sits cleanly on the page.</p>${saveBox()}<div class="btns"><button class="pri" data-use>Use signature</button></div>`, { label: 'Use this signature' });
  b.querySelector('[data-use]').addEventListener('click', async () => { const keep = b.querySelector('#sgsave').checked; closeSheet(); await setSig(png); if (keep) await saveSig(png); });
 }
 const saveBox = () => `<label class="check"><input type="checkbox" id="sgsave"><span>Save it on this phone for next time<small>Kept only on this phone. Delete it any time in Settings.</small></span></label>`;
 async function saveSig(png) { saved = { blob: png, at: Date.now() }; await store.set('signature', saved); if (sig) sig.isSaved = true; chips(); toast('Signature saved on this phone. Delete it any time in Settings.'); }

 /* ---- apply ---- */
 s.go.addEventListener('click', async () => {
  const t = targets(); if (t.error || !sig) return;
  const buf = await cur.file.arrayBuffer();
  const png = await sig.blob.arrayBuffer();
  const res = await job('Signing', async p => {
   p.indet('Placing your signature…');
   const placements = [];
   for (const n of t.pages) {
    const page = await doc.getPage(n); const vp = page.getViewport({ scale: 1 });
    const w = box.fw * vp.width, h = w * sig.ratio, x = box.fx * vp.width, y = box.fy * vp.height;
    const [px, py] = vp.convertToPdfPoint(x, y + h);
    placements.push({ page: n, x: px, y: py, w, h, rotate: page.rotate || 0 });
   }
   return work('sign', { file: buf, png, placements }, [buf, png]);
  });
  if (!res) return;
  showResult({ toolId: id, blob: new Blob([res], { type: 'application/pdf' }), base: baseName(cur.file.name) + '_signed', ext: 'pdf',
   lines: [`Signed on ${t.pages.length === cur.pages && cur.pages > 1 ? 'all ' + cur.pages + ' pages' : plural(t.pages.length, 'page')} · ${bytes(res.byteLength)}`], note: 'Visual signature. Your original is unchanged.' });
 });

 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

/** Crop a canvas to its ink, keep transparency, return PNG blob */
async function trim(c) {
 const g = c.getContext('2d'); const { width: W, height: H } = c; const d = g.getImageData(0, 0, W, H).data;
 let x0 = W, y0 = H, x1 = -1, y1 = -1;
 for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
 if (x1 < 0) { x0 = y0 = 0; x1 = W - 1; y1 = H - 1; }
 const pad = 8; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
 const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
 o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
 return new Promise(r => o.toBlob(r, 'image/png'));
}
/** Photo of a signature: drop the paper background, crop, return PNG */
async function cleanUpload(file) {
 const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
 const s = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
 const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
 const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
 const im = g.getImageData(0, 0, c.width, c.height); const d = im.data;
 // estimate paper brightness from the image, then fade anything close to it
 let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97) { sum += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; n++; }
 const paper = Math.max(150, sum / n), lo = paper - 70, hi = paper - 18;
 for (let i = 0; i < d.length; i += 4) {
  if (d[i + 3] < 255) continue; // keep existing transparency
  const L = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11;
  const a = L >= hi ? 0 : L <= lo ? 255 : Math.round(255 * (hi - L) / (hi - lo));
  d[i + 3] = a;
 }
 g.putImageData(im, 0, 0);
 return trim(c);
}

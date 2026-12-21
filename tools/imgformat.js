// Image format: JPG / PNG / WebP, quality, resize by width or to a target file size.
import { screen, toast, esc, bytes, plural, baseName, choice, wireChoices, dateTag } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { showResult } from '../js/result.js';
import { pickImages, job, throwIfCancelled } from './_common.js';

const TYPE = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export async function open({ id, tool, files = [] }) {
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => list.forEach(x => URL.revokeObjectURL(x.url)) });
 const list = []; // {file, url, w, h}
 let fmt = 'jpg', q = 82, mode = 'keep', width = '', kb = '';

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('fmt')}</div><h3>Add images</h3><p>Change JPG, PNG or WebP, shrink the size, or hit a file-size limit.</p><button class="pri" data-add>${svg('plus')}Add images</button></div>`;
  s.setGo('Convert', false);
 };
 const build = () => {
  if (!list.length) return empty();
  s.body.innerHTML = `<div class="frows">${list.map((x, i) => `<div class="frow" data-i="${i}" style="padding-left:10px"><div class="thumb"><img src="${x.url}" alt=""></div><div class="t"><b>${esc(x.file.name)}</b><span>${x.w ? `${x.w} × ${x.h} px · ` : ''}${bytes(x.file.size)}</span></div><button class="rm" data-rm="${i}" aria-label="Remove ${esc(x.file.name)}">${svg('x')}</button></div>`).join('')}</div>
  <button class="addrow" data-add>${svg('plus')}Add more images</button>
  <div class="opt"><b>Change to</b>${choice('fmt', [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']], fmt)}<p id="ifd"></p></div>
  <div class="slider" id="ifq"><div class="top"><b>Quality</b><output id="ifqo">${q}%</output></div><input type="range" id="ifqr" min="30" max="100" step="2" value="${q}" aria-label="Quality"></div>
  <div class="opt"><b>Size</b>${choice('mode', [['keep', 'Keep size'], ['width', 'Width'], ['kb', 'File size']], mode)}
   <div class="field" id="ifw" ${mode === 'width' ? '' : 'hidden'} style="margin-top:10px"><label for="ifwi">Width in pixels</label><div class="inp"><input id="ifwi" inputmode="numeric" pattern="[0-9]*" placeholder="e.g. 1200" value="${esc(width)}"><span class="suf">px</span></div><p class="msg" id="ifwm">Height follows to keep the shape.</p></div>
   <div class="field" id="ifk" ${mode === 'kb' ? '' : 'hidden'} style="margin-top:10px"><label for="ifki">Largest file size</label><div class="inp"><input id="ifki" inputmode="numeric" pattern="[0-9]*" placeholder="e.g. 200" value="${esc(kb)}"><span class="suf">KB</span></div><p class="msg" id="ifkm">Useful for forms with an upload limit.</p></div></div>`;
  s.body.querySelector('#ifqr').addEventListener('input', e => { q = +e.target.value; s.body.querySelector('#ifqo').textContent = q + '%'; });
  s.body.querySelector('#ifwi').addEventListener('input', e => { width = e.target.value.replace(/\D/g, ''); e.target.value = width; update(); });
  s.body.querySelector('#ifki').addEventListener('input', e => { kb = e.target.value.replace(/\D/g, ''); e.target.value = kb; update(); });
  update();
 };
 function update() {
  s.body.querySelector('#ifq').hidden = fmt === 'png' || mode === 'kb';
  s.body.querySelector('#ifw').hidden = mode !== 'width'; s.body.querySelector('#ifk').hidden = mode !== 'kb';
  s.body.querySelector('#ifd').textContent = { jpg: 'Works everywhere. Small files. No see-through areas.', png: 'Sharp edges and see-through areas. Bigger files.', webp: 'Smallest files with good quality. Most apps open it.' }[fmt];
  const km = s.body.querySelector('#ifkm');
  if (mode === 'kb' && fmt === 'png') { km.className = 'msg err'; km.textContent = 'A size limit works with JPG or WebP. Pick one of those.'; return s.setGo('Convert', false, 'Switch to JPG or WebP for a size limit.'); }
  km.className = 'msg'; km.textContent = 'Useful for forms with an upload limit. Quality is chosen for you.';
  if (mode === 'width') {
   const w = +width; const m = s.body.querySelector('#ifwm');
   if (!w || w < 16) { m.textContent = 'Height follows to keep the shape.'; return s.setGo('Convert', false, 'Type a width in pixels.'); }
   if (w > 8000) { m.className = 'msg err'; m.textContent = 'Use 8000 px or less.'; return s.setGo('Convert', false); }
   m.className = 'msg'; const f = list[0]; m.textContent = f?.w ? `First image becomes ${w} × ${Math.round(f.h * w / f.w)} px.` : 'Height follows to keep the shape.';
  }
  if (mode === 'kb' && (!+kb || +kb < 10)) return s.setGo('Convert', false, 'Type a size of at least 10 KB.');
  s.setGo(`Convert ${plural(list.length, 'image')}`, true, list.length > 1 ? 'They come in one ZIP file.' : '');
 }
 async function add(fs) {
  for (const f of fs) {
   const x = { file: f, url: URL.createObjectURL(f) };
   try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); x.w = b.width; x.h = b.height; b.close(); } catch (_) { toast(`“${f.name}” couldn’t be read.`); URL.revokeObjectURL(x.url); continue; }
   list.push(x);
  }
  build();
 }
 s.body.addEventListener('click', async e => {
  if (e.target.closest('[data-add]')) { add(await pickImages(true)); return; }
  const rm = e.target.closest('[data-rm]');
  if (rm) { const i = +rm.dataset.rm; const x = list.splice(i, 1)[0]; build(); toast(`Removed ${x.file.name}`, { action: 'Undo', onAction: () => { list.splice(i, 0, x); build(); } }); }
 });
 wireChoices(s.body, (n, v) => { if (n === 'fmt') fmt = v; if (n === 'mode') mode = v; update(); });

 s.go.addEventListener('click', async () => {
  const out = await job('Converting', async p => {
   const res = [];
   for (let i = 0; i < list.length; i++) {
    throwIfCancelled(p); p.set(i, list.length + (list.length > 1 ? 1 : 0), `Image ${i + 1} of ${list.length}`);
    res.push(await convert(list[i].file, { fmt, q: q / 100, width: mode === 'width' ? +width : 0, maxBytes: mode === 'kb' ? +kb * 1024 : 0 }));
   }
   if (res.length === 1) return res;
   p.set(list.length, list.length + 1, 'Packing the ZIP…');
   const { zipSync } = await import('../vendor/fflate.mjs');
   const z = {}, used = new Set();
   for (let i = 0; i < res.length; i++) { let n = baseName(list[i].file.name), k = 2; while (used.has(n)) n = baseName(list[i].file.name) + '_' + k++; used.add(n); z[`${n}.${fmt}`] = [new Uint8Array(await res[i].blob.arrayBuffer()), { level: 0 }]; }
   return [{ zip: new Blob([zipSync(z)], { type: 'application/zip' }) }];
  });
  if (!out) return;
  const missed = out.filter(r => r.missed).length;
  if (out[0].zip) showResult({ toolId: id, blob: out[0].zip, base: 'Images_' + dateTag(), ext: 'zip', lines: [`${plural(list.length, 'image')} as ${fmt.toUpperCase()} in one ZIP · ${bytes(out[0].zip.size)}`] });
  else { const r = out[0]; showResult({ toolId: id, blob: r.blob, base: baseName(list[0].file.name), ext: fmt, lines: [`${r.w} × ${r.h} px · ${bytes(r.blob.size)}${r.missed ? ' (smallest possible)' : ''}`], compare: { before: list[0].file.size, after: r.blob.size } }); }
  if (missed) toast(`${plural(missed, 'image')} couldn’t get under ${kb} KB, so ${missed > 1 ? 'they were' : 'it was'} made as small as possible.`, { ms: 6000 });
 });

 if (files.length) add(files); else empty();
}

async function draw(bmp, w, h, fmt) {
 const c = new OffscreenCanvas(w, h); const g = c.getContext('2d');
 if (fmt === 'jpg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
 g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); return c;
}
/** Convert one image. maxBytes: binary-search quality, then shrink if needed */
async function convert(file, { fmt, q, width, maxBytes }) {
 const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
 let w = bmp.width, h = bmp.height;
 if (width) { h = Math.max(1, Math.round(h * width / w)); w = width; }
 const enc = async (c, qq) => c.convertToBlob({ type: TYPE[fmt], quality: fmt === 'png' ? undefined : qq });
 if (!maxBytes) { const c = await draw(bmp, w, h, fmt); const blob = await enc(c, q); bmp.close(); return { blob, w, h }; }
 let scale = 1, best = null;
 for (let round = 0; round < 8; round++) {
  const cw = Math.max(16, Math.round(w * scale)), ch = Math.max(16, Math.round(h * scale));
  const c = await draw(bmp, cw, ch, fmt);
  let lo = 0.3, hi = 0.95, fit = null;
  const top = await enc(c, hi); if (top.size <= maxBytes) fit = { blob: top, w: cw, h: ch };
  else for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; const b = await enc(c, m); if (b.size <= maxBytes) { fit = { blob: b, w: cw, h: ch }; lo = m; } else hi = m; }
  if (fit) { bmp.close(); return fit; }
  const small = await enc(c, 0.3); best = { blob: small, w: cw, h: ch, missed: true };
  scale *= Math.max(0.5, Math.min(0.9, Math.sqrt(maxBytes / small.size) * 0.95));
  if (cw <= 64) break;
 }
 bmp.close(); return best;
}

// Images to PDF: many photos, reorder, rotate, A4 or fit to image.
import { screen, sortable, toast, esc, bytes, plural, dateTag, choice, wireChoices } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { work } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { pickImages, job, throwIfCancelled } from './_common.js';

const MAXPX = 2600; // long side cap keeps phones from running out of memory

export async function open({ id, tool, files = [] }) {
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => list.forEach(x => URL.revokeObjectURL(x.url)) });
 const list = []; // {file, url, r}
 let size = 'a4', removed = null;

 const draw = () => {
  if (!list.length) {
   s.body.innerHTML = `<div class="empty"><div class="art">${svg('i2p')}</div><h3>Add photos</h3><p>JPG, PNG or WebP. Each photo becomes one page.</p><button class="pri" data-add>${svg('plus')}Add photos</button></div>`;
   s.setGo('Make PDF', false); return;
  }
  s.body.innerHTML = `<p class="hint">Hold and drag a photo to move it. Tap ↻ to rotate.</p>
  <div class="grid" id="igrid">${list.map((x, i) => `<div class="ph" data-i="${i}" data-drag><em>${i + 1}</em><div class="pic" style="transform:rotate(${x.r}deg) scale(${x.r % 180 ? .75 : 1})"><img src="${x.url}" alt="Photo ${i + 1}" draggable="false"></div>
   <button class="x" data-rm="${i}" aria-label="Remove photo ${i + 1}"><span>${svg('x')}</span></button><button class="rot" data-rot="${i}" aria-label="Rotate photo ${i + 1}"><span>${svg('rot')}</span></button></div>`).join('')}
   <button class="addph" data-add>${svg('plus')}Add more</button></div>
  <div class="opt"><b>Page size</b>${choice('size', [['a4', 'A4'], ['fit', 'Fit to image']], size)}
   <p id="psp">${size === 'a4' ? 'Each photo sits centred on an A4 page.' : 'Each page takes the shape of its photo.'}</p></div>`;
  s.setGo(`Make PDF · ${plural(list.length, 'page')}`, true);
 };
 async function add(fs) {
  for (const f of fs) list.push({ file: f, url: URL.createObjectURL(f), r: 0 });
  draw();
 }
 s.body.addEventListener('click', async e => {
  const r = e.target.closest('[data-rot]'); if (r) { const x = list[+r.dataset.rot]; x.r = (x.r + 90) % 360; draw(); return; }
  const rm = e.target.closest('[data-rm]');
  if (rm) { const i = +rm.dataset.rm; removed = { i, x: list.splice(i, 1)[0] }; draw(); toast('Removed photo ' + (i + 1), { action: 'Undo', onAction: () => { if (removed) { list.splice(removed.i, 0, removed.x); removed = null; draw(); } } }); return; }
  if (e.target.closest('[data-add]')) add(await pickImages(true));
 });
 wireChoices(s.body, (n, v) => { if (n === 'size') { size = v; s.body.querySelector('#psp').textContent = v === 'a4' ? 'Each photo sits centred on an A4 page.' : 'Each page takes the shape of its photo.'; } });
 sortable(s.body, () => list, draw, '[data-drag]', { hold: 260 });

 s.go.addEventListener('click', async () => {
  const res = await job('Making your PDF', async p => {
   const images = [];
   for (let i = 0; i < list.length; i++) {
    throwIfCancelled(p);
    p.set(i, list.length + 1, `Preparing photo ${i + 1} of ${list.length}`);
    images.push(await prep(list[i]));
   }
   p.set(list.length, list.length + 1, 'Building the PDF…');
   return work('images', { images, size }, images.map(x => x.bytes.buffer));
  });
  if (!res) return;
  showResult({ toolId: id, blob: new Blob([res], { type: 'application/pdf' }), base: 'Images_' + dateTag(), ext: 'pdf',
   lines: [`${plural(list.length, 'page')} · ${bytes(res.byteLength)}`], note: 'Your original photos are unchanged.' });
 });

 draw();
 if (files.length) add(files);
}

/** Decode (respecting camera orientation), apply rotation, cap size, re-encode as JPEG on white */
async function prep({ file, r }) {
 let bmp;
 try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
 catch (_) { const e = new Error('bad image'); e.kind = 'image'; throw e; }
 const s = Math.min(1, MAXPX / Math.max(bmp.width, bmp.height));
 const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
 const rot = r % 180 !== 0;
 const cw = rot ? h : w, ch = rot ? w : h;
 const c = new OffscreenCanvas(cw, ch); const g = c.getContext('2d');
 g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);
 g.translate(cw / 2, ch / 2); g.rotate(r * Math.PI / 180); g.drawImage(bmp, -w / 2, -h / 2, w, h); bmp.close();
 const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
 return { bytes: new Uint8Array(await blob.arrayBuffer()), w: cw, h: ch, type: 'jpg' };
}

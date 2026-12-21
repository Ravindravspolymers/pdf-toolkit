// Module worker: all pdf-lib editing runs here so the screen never freezes.
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, StandardFonts, degrees, rgb } from '../vendor/pdf-lib.esm.min.js';

const A4 = [595.28, 841.89];

async function load(buf) {
 try { return await PDFDocument.load(buf, { updateMetadata: false }); }
 catch (e) {
  const m = String(e && e.message || e);
  if (/encrypt/i.test(m)) throw tag('restricted', m);
  throw tag('damaged', m);
 }
}
function tag(kind, msg) { const e = new Error(msg || kind); e.kind = kind; return e; }
const save = (doc, extra = {}) => doc.save({ useObjectStreams: true, ...extra });

const ops = {
 async merge({ files }, prog) {
  const out = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
   const src = await load(files[i]).catch(e => { e.index = i; throw e; });
   const pages = await out.copyPages(src, src.getPageIndices());
   pages.forEach(p => out.addPage(p));
   prog(i + 1, files.length);
  }
  return save(out);
 },

 async extract({ file, pages }) {
  const src = await load(file);
  const out = await PDFDocument.create();
  (await out.copyPages(src, pages.map(n => n - 1))).forEach(p => out.addPage(p));
  return save(out);
 },

 async splitEach({ file, pages }, prog) {
  const src = await load(file); const res = [];
  for (let i = 0; i < pages.length; i++) {
   const out = await PDFDocument.create();
   const [p] = await out.copyPages(src, [pages[i] - 1]); out.addPage(p);
   res.push(await save(out)); prog(i + 1, pages.length);
  }
  return res;
 },

 async watermark({ file, text, opacity, sizePt, angle, pages }, prog) {
  const doc = await load(file);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  try { font.encodeText(text); } catch (_) { throw tag('charset'); }
  const all = doc.getPages();
  const targets = pages ? pages.map(n => n - 1) : all.map((_, i) => i);
  targets.forEach((i, k) => {
   const page = all[i]; if (!page) return;
   const r = ((page.getRotation().angle % 360) + 360) % 360;
   const box = page.getCropBox();
   const dispW = (r === 90 || r === 270) ? box.height : box.width;
   const size = sizePt * (dispW / 595.28);
   const tw = font.widthOfTextAtSize(text, size), th = size * 0.7;
   const phi = (angle + r) * Math.PI / 180;
   const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
   const x = cx - (tw / 2) * Math.cos(phi) + (th / 2) * Math.sin(phi);
   const y = cy - (tw / 2) * Math.sin(phi) - (th / 2) * Math.cos(phi);
   page.drawText(text, { x, y, size, font, color: rgb(0.23, 0.23, 0.23), opacity, rotate: degrees(angle + r) });
   prog(k + 1, targets.length);
  });
  return save(doc);
 },

 async sign({ file, png, placements }) {
  const doc = await load(file);
  const img = await doc.embedPng(png);
  const pages = doc.getPages();
  for (const pl of placements) {
   const page = pages[pl.page - 1]; if (!page) continue;
   page.drawImage(img, { x: pl.x, y: pl.y, width: pl.w, height: pl.h, rotate: degrees(pl.rotate || 0) });
  }
  return save(doc);
 },

 /** images: [{bytes, w, h, type}] ; size: 'a4' | 'fit' | 'exact' (exact uses pw/ph) */
 async images({ images, size, margin = 18 }, prog) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < images.length; i++) {
   const im = images[i];
   const emb = im.type === 'png' ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
   let pw, ph, x, y, w, h;
   if (size === 'exact') { pw = im.pw; ph = im.ph; x = 0; y = 0; w = pw; h = ph; }
   else if (size === 'fit') { pw = A4[0]; ph = A4[0] * im.h / im.w; x = 0; y = 0; w = pw; h = ph; }
   else {
    const land = im.w > im.h; pw = land ? A4[1] : A4[0]; ph = land ? A4[0] : A4[1];
    const s = Math.min((pw - 2 * margin) / im.w, (ph - 2 * margin) / im.h);
    w = im.w * s; h = im.h * s; x = (pw - w) / 2; y = (ph - h) / 2;
   }
   const page = doc.addPage([pw, ph]);
   page.drawImage(emb, { x, y, width: w, height: h });
   prog(i + 1, images.length);
  }
  return save(doc);
 },

 /** Light compression: re-encode JPEG photos inside the PDF, keep text as text */
 async compressLight({ file, maxDim, quality, estimate }, prog) {
  const doc = await load(file);
  const list = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
   if (!(obj instanceof PDFRawStream)) continue;
   const d = obj.dict;
   if (String(d.get(PDFName.of('Subtype'))) !== '/Image') continue;
   let f = d.get(PDFName.of('Filter'));
   if (f instanceof PDFArray) { if (f.size() !== 1) continue; f = f.get(0); }
   if (String(f) !== '/DCTDecode') continue;
   if (d.get(PDFName.of('Decode')) || d.get(PDFName.of('ImageMask'))) continue;
   const bpc = d.get(PDFName.of('BitsPerComponent'));
   if (bpc && bpc.asNumber && bpc.asNumber() !== 8) continue;
   const cs = d.lookup(PDFName.of('ColorSpace'));
   let ok = false;
   if (cs instanceof PDFName) ok = cs === PDFName.of('DeviceRGB') || cs === PDFName.of('DeviceGray');
   else if (cs instanceof PDFArray && String(cs.get(0)) === '/ICCBased') { const n = cs.lookup(1)?.dict?.get(PDFName.of('N')); ok = n && (n.asNumber() === 3 || n.asNumber() === 1); }
   if (!ok) continue;
   list.push({ ref, obj, size: obj.contents.length });
  }
  const total = file.byteLength;
  const jpegBytes = list.reduce((s, x) => s + x.size, 0);
  const sample = estimate ? [...list].sort((a, b) => b.size - a.size).slice(0, 4) : list;
  let before = 0, after = 0;
  for (let i = 0; i < sample.length; i++) {
   const it = sample[i];
   const out = await reencode(it.obj.contents, maxDim, quality).catch(() => null);
   before += it.size;
   if (!out || out.bytes.length >= it.size * 0.92) { after += it.size; prog(i + 1, sample.length); continue; }
   after += out.bytes.length;
   if (!estimate) {
    const d = it.obj.dict;
    d.set(PDFName.of('Width'), PDFNumber.of(out.w)); d.set(PDFName.of('Height'), PDFNumber.of(out.h));
    d.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB')); d.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
    d.delete(PDFName.of('DecodeParms')); d.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
    doc.context.assign(it.ref, PDFRawStream.of(d, out.bytes));
   }
   prog(i + 1, sample.length);
  }
  if (estimate) {
   const ratio = before ? after / before : 1;
   return { estimate: Math.round(total - jpegBytes + jpegBytes * ratio), images: list.length };
  }
  return save(doc);
 }
};

async function reencode(bytes, maxDim, quality) {
 const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
 const s = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
 const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
 const c = new OffscreenCanvas(w, h); const g = c.getContext('2d');
 g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h); bmp.close();
 const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
 return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

self.onmessage = async e => {
 const { id, op, args } = e.data;
 const prog = (i, total) => self.postMessage({ id, progress: { i, total } });
 try {
  const r = await ops[op](args, prog);
  const transfer = [];
  const collect = x => { if (x instanceof Uint8Array) transfer.push(x.buffer); else if (Array.isArray(x)) x.forEach(collect); };
  collect(r);
  self.postMessage({ id, ok: true, result: r }, transfer);
 } catch (err) {
  let kind = err && err.kind;
  if (!kind && (err instanceof RangeError || /memory|allocation/i.test(String(err && err.message)))) kind = 'memory';
  self.postMessage({ id, ok: false, kind: kind || 'failed', error: String(err && err.message || err), index: err && err.index });
 }
};

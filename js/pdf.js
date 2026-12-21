// PDF helpers: lazy pdf.js (preview/render), lazy pdf-lib, and the editing worker.
const V = new URL('../vendor/', import.meta.url).href;
let pdfjsP = null;
export function pdfjs() {
 if (!pdfjsP) pdfjsP = import(V + 'pdfjs/pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = V + 'pdfjs/pdf.worker.min.mjs'; return m; });
 return pdfjsP;
}
let libP = null;
export const pdflib = () => (libP ||= import(V + 'pdf-lib.esm.min.js'));

export class PdfError extends Error { constructor(kind, msg) { super(msg || kind); this.kind = kind; } }

/** Open with pdf.js. kind of failure: 'password' | 'damaged' */
export async function openDoc(src, password) {
 const lib = await pdfjs();
 const data = src instanceof Blob ? new Uint8Array(await src.arrayBuffer()) : new Uint8Array(src.slice ? src.slice(0) : src);
 const task = lib.getDocument({
  data, password, isEvalSupported: false, enableXfa: false,
  standardFontDataUrl: V + 'pdfjs/standard_fonts/', cMapUrl: V + 'pdfjs/cmaps/', cMapPacked: true,
  wasmUrl: V + 'pdfjs/wasm/', iccUrl: V + 'pdfjs/iccs/', useSystemFonts: false
 });
 try { return await task.promise; }
 catch (e) {
  if (e && e.name === 'PasswordException') throw new PdfError('password');
  throw new PdfError('damaged', e && e.message);
 }
}

/** Info about a PDF file: {pages, lock:false|'password'|'restricted'} */
export async function info(file) {
 let doc;
 try { doc = await openDoc(file); }
 catch (e) { if (e.kind === 'password') return { pages: 0, lock: 'password' }; throw e; }
 const pages = doc.numPages;
 let lock = false;
 // pdf.js opens owner-password files silently; pdf-lib cannot edit them, so detect via the trailer
 try { const b = new Uint8Array(await file.slice(Math.max(0, file.size - 4096)).arrayBuffer()); if (hasEncrypt(b) || hasEncrypt(new Uint8Array(await file.slice(0, Math.min(file.size, 1 << 20)).arrayBuffer()))) lock = 'restricted'; } catch (_) {}
 doc.destroy();
 return { pages, lock };
}
function hasEncrypt(u8) {
 const s = new TextDecoder('latin1').decode(u8);
 return /\/Encrypt\s+\d+\s+\d+\s+R/.test(s) || /\/Encrypt\s*<</.test(s);
}

/** Render a page into a canvas, fitting width (css px). returns canvas */
export async function renderPage(doc, n, cssWidth, { dpr = Math.min(devicePixelRatio || 1, 2), scale } = {}) {
 const page = await doc.getPage(n);
 const vp1 = page.getViewport({ scale: 1 });
 const s = scale || (cssWidth / vp1.width);
 const vp = page.getViewport({ scale: s * dpr });
 const c = document.createElement('canvas');
 c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
 c.style.width = Math.round(vp.width / dpr) + 'px';
 const ctx = c.getContext('2d', { alpha: false });
 ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
 await page.render({ canvasContext: ctx, viewport: vp }).promise;
 page.cleanup();
 return c;
}

/** Render a page at dpi to an image Blob. returns {blob, pw, ph (points, as displayed), w, h (px)} */
export async function renderToBlob(doc, n, dpi, type = 'image/jpeg', quality = 0.85) {
 const page = await doc.getPage(n);
 const vp1 = page.getViewport({ scale: 1 });
 const vp = page.getViewport({ scale: dpi / 72 });
 const c = document.createElement('canvas');
 c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
 const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
 await page.render({ canvasContext: g, viewport: vp }).promise;
 page.cleanup();
 const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(Object.assign(new Error('encode'), { kind: 'memory' })), type, quality));
 const out = { blob, pw: vp1.width, ph: vp1.height, w: c.width, h: c.height };
 c.width = c.height = 1;
 return out;
}

/** Lazy thumbnails for elements with data-page inside root. pv = element to fill */
export function thumbs(doc, root, width = 110) {
 const q = []; let busy = false;
 const run = async () => {
  if (busy) return; busy = true;
  while (q.length) {
   const el = q.shift();
   if (el.dataset.done || !el.isConnected) continue;
   el.dataset.done = 1;
   try { const c = await renderPage(doc, +el.dataset.page, width); el.replaceChildren(c); } catch (_) { el.textContent = '!'; }
  }
  busy = false;
 };
 const io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) { q.push(e.target); io.unobserve(e.target); } }); run(); }, { rootMargin: '300px' });
 root.querySelectorAll('[data-page]').forEach(el => io.observe(el));
 return { stop() { io.disconnect(); q.length = 0; } };
}

/* -------- editing worker (pdf-lib off the main thread) -------- */
let wk = null, seq = 0; const waits = new Map();
function worker() {
 if (wk) return wk;
 wk = new Worker(new URL('./pdfwork.js', import.meta.url), { type: 'module' });
 wk.onmessage = e => {
  const { id, ok, result, error, kind, progress, index } = e.data;
  const w = waits.get(id); if (!w) return;
  if (progress) { w.onProgress && w.onProgress(progress); return; }
  waits.delete(id);
  if (ok) w.res(result); else { const er = new PdfError(kind || 'failed', error); er.index = index; w.rej(er); }
 };
 wk.onerror = e => { for (const w of waits.values()) w.rej(new PdfError('failed', e.message)); waits.clear(); wk = null; };
 return wk;
}
/** run(op, args, transfer, onProgress) -> Promise. Cancel with cancelWork() */
export function work(op, args, transfer = [], onProgress) {
 const id = ++seq;
 return new Promise((res, rej) => { waits.set(id, { res, rej, onProgress }); worker().postMessage({ id, op, args }, transfer); });
}
export function cancelWork() {
 if (wk) { wk.terminate(); wk = null; }
 for (const w of waits.values()) { const e = new PdfError('cancelled'); e.cancelled = true; w.rej(e); }
 waits.clear();
}

/** Throw a friendly error for pdf-lib load failures */
export function friendly(e) {
 const k = e?.kind;
 if (k === 'password') return { title: 'This PDF is locked', text: 'It needs its password before it can be opened. Unlock it first with the password you know.' };
 if (k === 'restricted') return { title: 'This PDF has restrictions', text: 'It opens fine but blocks editing. Unlock removes the restriction, no password needed, then try again.' };
 if (k === 'damaged') return { title: 'This PDF looks damaged', text: 'It can’t be read. Try downloading or exporting it again, then add it here.' };
 if (k === 'image') return { title: 'A photo couldn’t be read', text: 'One of the photos is damaged or in a format this phone can’t open. Remove it and try again.' };
 if (k === 'charset') return { title: 'Use English letters for the watermark', text: 'The watermark font can draw A–Z, numbers and common symbols. Other scripts aren’t supported yet.' };
 if (k === 'memory') return { title: 'Your phone ran out of memory', text: 'The file is too big to finish here. Try fewer pages at a time, or a smaller file.' };
 return { title: 'Something went wrong', text: 'The job stopped before it finished. Your original file is unchanged. Try again, and if it keeps happening, try a different file.' };
}

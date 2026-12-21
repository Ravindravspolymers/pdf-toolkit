// Helpers shared by the tools: adding PDFs safely, running a job with progress, friendly errors.
import { pick, alert, progress, toast, esc, Cancelled } from '../js/ui.js';
import { info, friendly, cancelWork } from '../js/pdf.js';
import { ACCEPT, openTool } from '../js/registry.js';
import { kindOf, isImage, unsupported } from '../js/detect.js';

/** Check a PDF file. returns {file, pages, lock} or null (after telling the user why) */
export async function checkPdf(file, { allowLocked = false, onUnlocked } = {}) {
 const k = await kindOf(file).catch(() => 'other');
 if (k !== 'pdf') { const u = k === 'other' ? { title: 'This isn’t a PDF', text: `“${file.name}” isn’t a PDF file. Choose a PDF instead.` } : unsupported(k, file.name); await alert({ title: u.title, text: u.text }); return null; }
 let inf;
 try { inf = await info(file); }
 catch (_) { await alert({ title: 'This PDF looks damaged', text: `“${file.name}” can’t be read. Try downloading or exporting it again, then add it here.` }); return null; }
 if (inf.lock && !allowLocked) { lockedSheet(file, inf.lock, onUnlocked); return null; }
 return { file, ...inf };
}
/** Offer Unlock for a locked file. onUnlocked(file) gets the unlocked copy */
export function lockedSheet(file, lock, onUnlocked) {
 const pw = lock === 'password';
 alert({
  icon: 'lock', title: pw ? 'This PDF is locked' : 'This PDF has restrictions',
  text: pw ? `“${file.name}” needs its password before it can be used. Unlock it with the password you know.` : `“${file.name}” blocks editing. Unlock removes that, no password needed.`,
  actions: [{ label: 'Unlock it', primary: true, opens: true, run: () => openTool('unlock', [file], { onDone: onUnlocked }) }, { label: 'Not now' }]
 });
}
export const pickPdfs = (multiple = false) => pick({ accept: ACCEPT.pdf, multiple });
export async function pickImages(multiple = true) {
 const fs = await pick({ accept: ACCEPT.image, multiple });
 const out = [];
 for (const f of fs) { const k = await kindOf(f).catch(() => 'other'); if (isImage(k)) out.push(f); else { const u = unsupported(k, f.name); toast(k === 'pdf' ? `“${f.name}” is a PDF. Use PDF to images for that.` : u.title + '.'); } }
 return out;
}

/** Run a job with the progress sheet. fn(p) gets the progress handle. Returns result or null if cancelled/failed */
export async function job(title, fn, { onError, onCancel } = {}) {
 let cancelRej; const cancelP = new Promise((_, rej) => { cancelRej = rej; }); cancelP.catch(() => {});
 const p = progress({ title, onCancel: () => { cancelWork(); onCancel && onCancel(); cancelRej(new Cancelled()); } });
 try {
  const r = await Promise.race([fn(p), cancelP]);
  if (p.cancelled) return null;
  p.close();
  return r;
 } catch (e) {
  if (p.cancelled || e?.cancelled || e instanceof Cancelled) return null;
  p.close();
  if (onError && onError(e) === true) return null;
  console.error(e);
  const f = friendly(e);
  await alert({ title: f.title, text: f.text });
  return null;
 }
}
export const throwIfCancelled = p => { if (p.cancelled) throw new Cancelled(); };
export { esc };

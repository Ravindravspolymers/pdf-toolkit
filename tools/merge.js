// Merge: add PDFs, drag to order, combine into one.
import { screen, sortable, toast, esc, bytes, plural, baseName } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { work, openDoc, renderPage } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { checkPdf, lockedSheet, pickPdfs, job } from './_common.js';

export async function open({ id, tool, files = [] }) {
 const s = screen({ title: tool.name, accent: tool.accent });
 const list = []; // {file, pages, lock, thumb}
 let removed = null;

 const draw = () => {
  if (!list.length) {
   s.body.innerHTML = `<div class="empty"><div class="art">${svg('merge')}</div><h3>Add 2 or more PDFs</h3><p>You can drag them into order after.</p><button class="pri" data-add>${svg('plus')}Add PDFs</button></div>`;
  } else {
   const pages = list.reduce((n, x) => n + (x.pages || 0), 0);
   s.body.innerHTML = `<p class="hint">Top to bottom is the order. Drag ⠿ to move. ${plural(pages, 'page')} in all.</p>
   <div class="frows" id="mrows">${list.map((x, i) => `<div class="frow" data-i="${i}"><span class="grip" data-drag role="button" aria-label="Drag to move ${esc(x.file.name)}">${svg('grip')}</span><div class="thumb" data-th="${i}"><em>${i + 1}</em></div>
    <div class="t"><b>${esc(x.file.name)}</b><span>${x.lock ? `<span class="lockb">${svg('lock')}${x.lock === 'password' ? 'Locked' : 'Restricted'}, tap to unlock</span>` : `${plural(x.pages, 'page')} · ${bytes(x.file.size)}`}</span></div>
    <button class="rm" data-rm="${i}" aria-label="Remove ${esc(x.file.name)}">${svg('x')}</button></div>`).join('')}</div>
   <button class="addrow" data-add>${svg('plus')}Add more PDFs</button>`;
   list.forEach((x, i) => { const el = s.body.querySelector(`[data-th="${i}"]`); if (x.thumb) el.prepend(x.thumb.cloneNode ? cloneCanvas(x.thumb) : x.thumb); });
  }
  const locked = list.find(x => x.lock);
  s.setGo(list.length ? `Merge ${plural(list.length, 'PDF')}` : 'Merge', list.length >= 2 && !locked,
   !list.length ? '' : list.length < 2 ? 'Add at least 2 PDFs to merge.' : locked ? `Unlock “${locked.file.name}” first.` : '');
 };
 const cloneCanvas = c => { const n = document.createElement('canvas'); n.width = c.width; n.height = c.height; n.getContext('2d').drawImage(c, 0, 0); n.style.width = c.style.width; return n; };

 async function add(fs) {
  for (const f of fs) {
   const r = await checkPdf(f, { allowLocked: true });
   if (!r) continue;
   const item = { file: f, pages: r.pages, lock: r.lock };
   list.push(item); draw();
   if (!r.lock) thumb(item);
   if (r.lock) lockedSheet(f, r.lock, u => replaceUnlocked(item, u));
  }
  draw();
 }
 async function thumb(item) {
  try { const d = await openDoc(item.file); item.thumb = await renderPage(d, 1, 40); d.destroy(); draw(); } catch (_) {}
 }
 async function replaceUnlocked(item, file) {
  const r = await checkPdf(file); if (!r) return;
  Object.assign(item, { file, pages: r.pages, lock: false, thumb: null }); draw(); thumb(item);
  toast('Unlocked. It’s back in your list.');
 }

 s.body.addEventListener('click', async e => {
  const rm = e.target.closest('[data-rm]');
  if (rm) { const i = +rm.dataset.rm; removed = { i, x: list.splice(i, 1)[0] }; draw(); toast(`Removed ${removed.x.file.name}`, { action: 'Undo', onAction: () => { if (removed) { list.splice(removed.i, 0, removed.x); removed = null; draw(); } } }); return; }
  if (e.target.closest('[data-add]')) { add(await pickPdfs(true)); return; }
  const row = e.target.closest('.frow');
  if (row && !e.target.closest('.grip')) { const it = list[+row.dataset.i]; if (it?.lock) lockedSheet(it.file, it.lock, u => replaceUnlocked(it, u)); }
 });
 sortable(s.body, () => list, draw, '[data-drag]');

 s.go.addEventListener('click', async () => {
  const total = list.reduce((n, x) => n + x.pages, 0);
  const res = await job('Merging', async p => {
   p.set(0, list.length, `Reading ${plural(list.length, 'file')}…`);
   const bufs = await Promise.all(list.map(x => x.file.arrayBuffer()));
   return work('merge', { files: bufs }, bufs, ({ i, total: t }) => p.set(i, t, `Added ${i} of ${t} files`));
  }, { onError: e => { if (e.index != null && list[e.index]) { e.message = list[e.index].file.name; } } });
  if (!res) return;
  showResult({ toolId: id, blob: new Blob([res], { type: 'application/pdf' }), base: baseName(list[0].file.name) + '_merged', ext: 'pdf',
   lines: [`${plural(total, 'page')} · ${bytes(res.byteLength)}`], note: 'Your original files are unchanged.' });
 });

 draw();
 if (files.length) add(files);
}

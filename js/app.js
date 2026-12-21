// PDF Toolkit — home, Add file, Settings, sharing in, offline.
import { paint, svg } from './icons.js';
import { $, sheet, closeSheet, toast, alert, pick, bigCheck, esc, bytes, plural, reduced } from './ui.js';
import { TOOLS, TABS, ACCEPT, openTool, toolsFor } from './registry.js';
import { kindOf, isImage, unsupported } from './detect.js';
import * as store from './store.js';

paint(document);

/* ---------- theme ---------- */
const mq = matchMedia('(prefers-color-scheme: dark)');
const getMode = () => { try { return localStorage.getItem('pt.mode') || 'phone'; } catch (_) { return 'phone'; } };
function applyMode() {
 const m = getMode(); const dark = m === 'dark' || (m === 'phone' && mq.matches);
 document.documentElement.dataset.mode = dark ? 'dark' : 'light';
 document.querySelectorAll('meta[name=theme-color]').forEach(x => x.content = dark ? '#1B1917' : '#EDE5D6');
}
mq.addEventListener('change', applyMode); applyMode();

/* ---------- home ---------- */
let tab = 'pdf';
function slips() {
 $('slips').innerHTML = TABS[tab].map((k, i) => {
  const t = TOOLS[k];
  return `<button class="slip" style="--a:var(--${t.accent});animation-delay:${reduced() ? 0 : i * 35}ms" data-tool="${k}"><span class="tile">${svg(t.icon)}</span><span class="t"><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></span>${svg('chev')}</button>`;
 }).join('');
 $('seg').classList.toggle('two', tab === 'conv');
 $('seg').querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
 $('slips').setAttribute('aria-labelledby', 'tab-' + tab);
}
function setTab(t) { if (t !== tab) { tab = t; slips(); try { sessionStorage.setItem('pt.tab', t); } catch (_) {} } }
try { tab = sessionStorage.getItem('pt.tab') || 'pdf'; } catch (_) {}
slips();
$('seg').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
$('slips').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) openTool(b.dataset.tool); });
let sx = null, sy = null;
$('homebody').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$('homebody').addEventListener('touchend', e => {
 if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
 if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) setTab(dx < 0 ? 'conv' : 'pdf');
});

/* ---------- Add file: detect the type, offer only tools that fit ---------- */
$('addbtn').addEventListener('click', async () => { const files = await pick({ accept: ACCEPT.any, multiple: true }); if (files.length) route(files); });

async function route(files) {
 const kinds = await Promise.all(files.map(f => kindOf(f).catch(() => 'other')));
 const groups = {};
 const bad = [];
 files.forEach((f, i) => {
  const k = kinds[i]; const g = k === 'pdf' ? 'pdf' : isImage(k) ? 'image' : (k === 'xlsx' || k === 'csv') ? k : null;
  if (g) (groups[g] ||= []).push(f); else bad.push([f, k]);
 });
 const keys = Object.keys(groups);
 if (!keys.length) { const u = unsupported(bad[0][1], bad[0][0].name); alert({ title: u.title, text: u.text, actions: [{ label: 'Choose another file', primary: true, run: () => $('addbtn').click() }, { label: 'Close' }] }); return; }
 if (bad.length) toast(`Skipped ${plural(bad.length, 'file')} that can’t be opened here.`);
 // a spreadsheet tool takes one file
 for (const k of ['xlsx', 'csv']) if (groups[k] && groups[k].length > 1) { toast('Spreadsheet tools take one file at a time. Using the first one.'); groups[k] = groups[k].slice(0, 1); }
 if (keys.length === 1) {
  const k = keys[0], fs = groups[k];
  if (k === 'pdf' && fs.length === 1) return onePdf(fs[0]);
  const ids = toolsFor(k, fs.length);
  if (ids.length === 1) { openTool(ids[0], fs); toast(`Opened in ${TOOLS[ids[0]].name}, the only tool for ${fs.length > 1 ? 'these files' : 'this file'}.`); return; }
  return offer(fs, label(k, fs), ids.map(id => ({ id, files: fs })));
 }
 // mixed types: let the user choose which group to work on
 const acts = [];
 for (const k of keys) for (const id of toolsFor(k, groups[k].length).slice(0, 3)) acts.push({ id, files: groups[k], sub: label(k, groups[k]) });
 offer(files, `${plural(files.length - bad.length, 'file')} of different types`, acts, 'These files are different types. Pick one job; you can add the others after.');
}
function label(k, fs) {
 const n = fs.length;
 if (k === 'pdf') return n > 1 ? `${n} PDFs selected` : fs[0].name;
 if (k === 'image') return n > 1 ? `${n} photos selected` : fs[0].name;
 return fs[0].name;
}
async function onePdf(f) {
 let inf;
 try { const { info } = await import('./pdf.js'); inf = await info(f); }
 catch (_) { alert({ title: 'This PDF looks damaged', text: `“${f.name}” can’t be read. Try downloading or exporting it again, then add it here.`, actions: [{ label: 'Choose another file', primary: true, run: () => $('addbtn').click() }, { label: 'Close' }] }); return; }
 if (inf.lock) {
  offer([f], f.name, [{ id: 'unlock', files: [f] }], inf.lock === 'password' ? 'This PDF has a password. Unlock it with the password you know, then use any tool on it.' : 'This PDF has restrictions that block editing. Unlock removes them, no password needed.', inf);
  return;
 }
 offer([f], f.name, toolsFor('pdf', 1).filter(id => id !== 'unlock').map(id => ({ id, files: [f] })), '', inf);
}
function offer(files, title, acts, text = '', inf) {
 const size = files.reduce((s, f) => s + f.size, 0);
 const meta = inf ? `${inf.lock ? `<span class="lockb">${svg('lock')}${inf.lock === 'password' ? 'Locked' : 'Restricted'}</span> · ` : ''}${inf.pages ? plural(inf.pages, 'page') + ' · ' : ''}${bytes(size)}` : `${bytes(size)}${files.length > 1 ? ' in all' : ''}`;
 const b = sheet(`<div class="fchip"><span class="tile" style="--a:var(--ink)">${svg('file')}</span><div><b>${esc(title)}</b><span>${meta}</span></div></div>
  <h3>${text ? (inf?.lock ? (inf.lock === 'password' ? 'This PDF has a password' : 'This PDF is restricted') : 'Pick one job') : 'What do you want to do?'}</h3>${text ? `<p>${esc(text)}</p>` : ''}
  <div class="acts">${acts.map((a, i) => { const t = TOOLS[a.id]; return `<button class="act" style="--a:var(--${t.accent})" data-i="${i}"><span class="tile">${svg(t.icon)}</span><b>${a.id === 'merge' && a.files.length === 1 ? 'Merge with other PDFs' : esc(t.name)}${a.sub ? `<span style="display:block;font-weight:400;font-size:13px;color:var(--muted)">${esc(a.sub)}</span>` : ''}</b>${svg('chev')}</button>`; }).join('')}</div>
  <p style="margin-top:12px">Only tools that work for ${files.length > 1 ? 'these files' : 'this file'} are shown.</p>`, { label: 'Choose what to do' });
 b.querySelector('.acts').addEventListener('click', e => { const x = e.target.closest('[data-i]'); if (!x) return; const a = acts[+x.dataset.i]; openTool(a.id, a.files); });
}

/* ---------- Settings ---------- */
$('setbtn').addEventListener('click', settings);
async function settings() {
 const sig = await store.get('signature');
 const ready = await offlineReady();
 const m = getMode();
 const b = sheet(`<h3>Settings</h3>
  <div class="srow" style="display:block"><b>Look</b><div class="choice" style="margin-top:8px" data-choice="mode">${[['phone', 'Phone'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-v="${v}" aria-pressed="${v === m}">${l}</button>`).join('')}</div></div>
  <div class="srow"><div class="t"><b>Saved signature</b><span>${sig ? 'Saved on this phone only.' : 'None saved. Sign asks before saving one.'}</span></div>${sig ? `<button class="txt delsig" style="color:var(--bad)">${svg('trash')}Delete</button>` : ''}</div>
  <div class="srow"><div class="t"><b>Offline</b><span class="${ready ? 'good' : ''}">${ready ? 'Ready. Works in airplane mode.' : 'Getting ready. Keep the app open for a minute while online.'}</span></div></div>
  <div class="srow"><div class="t"><b>Privacy</b><span>Files are opened and changed on this phone only. Nothing is uploaded, and there are no accounts or tracking.</span></div></div>
  <div class="srow"><div class="t"><span>Version 1.0 · Free libraries: pdf.js, pdf-lib, qpdf, fflate, read-excel-file, write-excel-file. Fonts: Fraunces, Instrument Sans.</span></div></div>`, { label: 'Settings' });
 b.querySelector('[data-choice=mode]').addEventListener('click', e => {
  const x = e.target.closest('[data-v]'); if (!x) return;
  try { localStorage.setItem('pt.mode', x.dataset.v); } catch (_) {}
  b.querySelectorAll('[data-choice=mode] [data-v]').forEach(y => y.setAttribute('aria-pressed', y === x)); applyMode();
 });
 b.querySelector('.delsig')?.addEventListener('click', async () => { await store.del('signature'); closeSheet(); toast('Saved signature deleted from this phone.'); });
}

/* ---------- offline ---------- */
async function offlineReady() {
 try { if (!('caches' in self)) return false; const keys = await caches.keys(); if (!keys.some(k => k.startsWith('pt-'))) return false; return !!navigator.serviceWorker?.controller || keys.length > 0; } catch (_) { return false; }
}
if ('serviceWorker' in navigator) {
 navigator.serviceWorker.register('sw.js').then(reg => {
  reg.addEventListener('updatefound', () => {
   const w = reg.installing;
   w && w.addEventListener('statechange', () => { if (w.state === 'activated') { trust(); if (navigator.serviceWorker.controller && hadController) toast('PDF Toolkit was updated. It will use the new version next time you open it.'); } });
  });
 }).catch(() => {});
}
const hadController = !!navigator.serviceWorker?.controller;
async function trust() { $('trustline').textContent = (await offlineReady()) ? 'Works offline. Files stay on this phone.' : 'Getting ready to work offline…'; }
trust();

/* ---------- files shared into the app (Android share sheet) ---------- */
(async () => {
 const q = new URLSearchParams(location.search);
 if (!q.has('shared')) return;
 history.replaceState(history.state, '', location.pathname);
 const files = await store.get('shared'); await store.del('shared');
 if (q.get('shared') === 'error' || !files || !files.length) { toast('Nothing came through from the share. Try Add file instead.'); return; }
 const ok = await bigCheck(files.map(f => f instanceof File ? f : new File([f.blob], f.name, { type: f.type })));
 if (ok.length) route(ok);
})();

// "Add file" can also be triggered from tools wanting a fresh start
export { route };

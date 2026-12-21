// Shared UI: screens + history, sheets, toast, file picker, progress, alerts, drag-sort, helpers.
import { svg, paint } from './icons.js';

export const $ = id => document.getElementById(id);
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const MB = 1024 * 1024;
export function bytes(n) {
 if (n < 1024) return n + ' B';
 if (n < 1000 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
 return (n / MB).toFixed(n < 10 * MB ? 1 : 0) + ' MB';
}
export const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;
export function baseName(name) {
 const b = String(name || 'file').replace(/\.[a-z0-9]{1,5}$/i, '');
 return cleanName(b) || 'file';
}
export function cleanName(s) {
 return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 80);
}
export function dateTag(d = new Date()) {
 const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
 return `${String(d.getDate()).padStart(2, '0')}${m}${d.getFullYear()}`;
}
export const tick = () => new Promise(r => setTimeout(r, 0));
export const frame = () => new Promise(r => requestAnimationFrame(() => r()));

/* ---------------- layers: screens and sheets ----------------
 Our own model is the truth. Browser history only holds one "trap" entry while
 anything is open, so the phone's Back button closes the top layer first. */
const layers = [{ kind: 'screen', el: $('s-home') }];
let sheetLayer = null;
let trapped = false, skip = 0;
history.replaceState({ base: 1 }, '');
function sync() {
 if (layers.length > 1 && !trapped) { history.pushState({ trap: 1 }, ''); trapped = true; }
 else if (layers.length === 1 && trapped) { trapped = false; skip++; history.back(); }
}
function render() {
 const sc = layers.filter(l => l.kind === 'screen');
 const top = sc[sc.length - 1].el, under = sc[sc.length - 2]?.el;
 document.querySelectorAll('#app>.scr').forEach(el => {
  el.classList.toggle('on', el === top);
  el.classList.toggle('under', el === under);
  el.inert = el !== top || !!sheetLayer;
 });
}
function dispose(l, how) {
 if (l.kind === 'sheet') { if (l === sheetLayer) hideSheet(); l.onClose && l.onClose(how); }
 else { l.onPop && l.onPop(); const el = l.el; setTimeout(() => el.remove(), 330); }
}
function popTop(how) { if (layers.length > 1) dispose(layers.pop(), how); }
function changed() { render(); sync(); }
addEventListener('popstate', () => {
 if (skip > 0) { skip--; trapped = !!history.state?.trap; sync(); return; }
 trapped = false;
 userBack();
 sync();
});
function userBack() {
 const top = layers[layers.length - 1];
 if (top.kind === 'sheet' && top.locked) { top.onBack && top.onBack(); render(); return; }
 if (top.kind === 'screen' && top.onBack && top.onBack() === false) return;
 popTop('back'); render();
}
/** Back button in the app bar: same as the phone's Back */
export function back() { userBack(); sync(); }
export function goHome() { while (layers.length > 1) popTop('home'); changed(); }
export function depth() { return layers.filter(l => l.kind === 'screen').length; }

/** Create and show a new screen. returns helpers */
export function screen({ title = '', accent = 'ink', onPop, onBack, kind = 'tool' } = {}) {
 const el = document.createElement('section');
 el.className = 'scr';
 el.style.setProperty('--a', `var(--${accent})`);
 el.setAttribute('aria-label', title || 'Finished');
 el.innerHTML = `<div class="bar"><button class="ib" data-back aria-label="${kind === 'done' ? 'Close' : 'Back'}">${svg(kind === 'done' ? 'x' : 'back')}</button><h2>${esc(kind === 'done' ? '' : title)}</h2><span class="extra"></span></div>
 <div class="body"></div>
 <div class="foot"><div class="why"></div><button class="pri go"></button></div>`;
 $('app').appendChild(el);
 const s = {
  el, body: el.querySelector('.body'), foot: el.querySelector('.foot'), extra: el.querySelector('.extra'),
  why: el.querySelector('.why'), go: el.querySelector('.go'), title: el.querySelector('h2'),
  setGo(label, enabled = true, why = '') { s.go.innerHTML = label; s.go.disabled = !enabled; s.why.textContent = why; },
  hideFoot(h = true) { s.foot.hidden = h; },
  get alive() { return layers.some(l => l.el === el); },
 };
 el.querySelector('[data-back]').addEventListener('click', () => kind === 'done' ? goHome() : back());
 if (sheetLayer) { const l = sheetLayer; layers.splice(layers.indexOf(l), 1); dispose(l, 'replaced'); }
 layers.push({ kind: 'screen', el, onPop, onBack });
 void el.offsetWidth; changed();
 return s;
}
/** Go back to Home, then run fn (used by "Use in another tool") */
export function homeThen(fn) { goHome(); setTimeout(fn, 30); }

/* ---------------- sheet ---------------- */
const sheetEl = $('sheet'), sheetBody = $('sheet-body'), dim = $('dim');
function hideSheet() { sheetEl.classList.remove('on'); dim.classList.remove('on'); sheetLayer = null; }
/** Open a bottom sheet (replaces an open one). opts {locked, onClose, onBack, label, noFocus} */
export function sheet(html, opts = {}) {
 const l = { kind: 'sheet', ...opts };
 if (sheetLayer) { const old = sheetLayer; layers.splice(layers.indexOf(old), 1); old.onClose && old.onClose('replaced'); }
 if (typeof html === 'string') sheetBody.innerHTML = html; else { sheetBody.innerHTML = ''; sheetBody.append(html); }
 paint(sheetBody);
 sheetEl.setAttribute('aria-label', opts.label || 'Options');
 layers.push(l); sheetLayer = l;
 sheetEl.classList.add('on'); dim.classList.add('on'); sheetEl.scrollTop = 0;
 changed();
 if (!opts.noFocus) setTimeout(() => { const f = sheetBody.querySelector('[autofocus]'); (f || sheetEl).focus({ preventScroll: true }); }, 80);
 return sheetBody;
}
export function closeSheet() {
 if (!sheetLayer) return;
 const l = sheetLayer; layers.splice(layers.indexOf(l), 1); dispose(l, 'closed'); changed();
}
export const sheetOpen = () => !!sheetLayer;
dim.addEventListener('click', () => { if (sheetLayer && !sheetLayer.locked) closeSheet(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && sheetLayer) back(); });

/* ---------------- toast ---------------- */
let toastT = null;
export function toast(msg, { action, onAction, ms = 4000 } = {}) {
 $('toast-msg').textContent = msg;
 const b = $('toast-act'); b.hidden = !action; b.textContent = action || '';
 b.onclick = () => { hideToast(); onAction && onAction(); };
 $('toast').classList.add('on'); clearTimeout(toastT);
 toastT = setTimeout(hideToast, action ? Math.max(ms, 5000) : ms);
}
export function hideToast() { $('toast').classList.remove('on'); clearTimeout(toastT); }

/* ---------------- alert sheet ---------------- */
/** alert({icon, tone, title, text, actions:[{label, primary, run, close=true}]}) -> Promise<label|null> */
export function alert({ icon = 'alert', tone = 'bad', title, text, html = '', actions = [{ label: 'OK', primary: true }] }) {
 return new Promise(res => {
  let done = false;
  const body = sheet(`<div class="etile ${tone === 'warn' ? 'warn' : ''}">${svg(icon)}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${html}
  <div class="btns">${actions.map((a, i) => `<button class="${a.primary ? 'pri' : 'sec'}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>`,
   { label: title, onClose: () => { if (!done) { done = true; res(null); } } });
  body.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
   const a = actions[+b.dataset.i]; done = true;
   if (a.keep) { a.run && a.run(); return; }
   if (!a.opens) closeSheet();
   res(a.label); a.run && a.run();
  }));
 });
}

/* ---------------- file picker ---------------- */
const picker = $('picker');
export const BIG = 50 * MB;
/** pick({accept, multiple}) -> Promise<File[]> (empty if cancelled or user declines a big file) */
export function pick({ accept = '', multiple = false } = {}) {
 return new Promise(res => {
  picker.value = ''; picker.accept = accept; picker.multiple = multiple;
  let settled = false;
  const fin = async files => {
   if (settled) return; settled = true;
   picker.onchange = picker.oncancel = null;
   res(await bigCheck(files));
  };
  picker.onchange = () => fin([...picker.files]);
  picker.oncancel = () => fin([]);
  picker.click();
 });
}
export async function bigCheck(files) {
 const big = files.filter(f => f.size > BIG);
 if (!big.length) return files;
 const f = big[0];
 const r = await alert({
  icon: 'alert', tone: 'warn', title: `${big.length > 1 ? 'Some files are' : 'This file is'} over 50 MB`,
  text: `${big.length > 1 ? big.length + ' files are' : '“' + f.name + '” is ' + bytes(f.size) + ', which is'} large for a phone. It may run out of memory and stop. Try anyway, or choose a smaller file.`,
  actions: [{ label: 'Try anyway', primary: true }, { label: 'Choose another file' }]
 });
 return r === 'Try anyway' ? files : [];
}

/* ---------------- progress sheet ---------------- */
/** progress({title, onCancel}) -> {set(i,total,label), indet(label), close()} */
export function progress({ title, onCancel }) {
 let cancelled = false;
 const body = sheet(`<h3>${esc(title)}</h3><div class="bartrack"><div class="fill indet"></div></div><div class="wrow"><span class="pl">Starting…</span><button class="txt pc" style="color:var(--ink)">Cancel</button></div>`,
  { locked: true, label: title, noFocus: true, onBack: () => cancel() });
 const layer = sheetLayer;
 const fill = body.querySelector('.fill'), lab = body.querySelector('.pl');
 const cancel = () => { if (cancelled) return; cancelled = true; onCancel && onCancel(); p.close(); toast('Cancelled. Nothing was saved.'); };
 body.querySelector('.pc').addEventListener('click', cancel);
 const p = {
  get cancelled() { return cancelled; },
  set(i, total, label) { fill.classList.remove('indet'); fill.style.width = Math.min(100, i / Math.max(total, 1) * 100) + '%'; lab.textContent = label || `${i} of ${total}`; },
  indet(label) { fill.classList.add('indet'); fill.style.width = ''; if (label) lab.textContent = label; },
  close() { if (sheetLayer === layer) { layer.locked = false; closeSheet(); } }
 };
 return p;
}
export class Cancelled extends Error { constructor() { super('cancelled'); this.cancelled = true; } }

/* ---------------- drag to reorder ---------------- */
/** sortable(box, getArr, render, handleSel) — long-press (or handle drag) to move items with [data-i] */
export function sortable(box, getArr, rerender, handleSel = '[data-drag]', { hold = 0 } = {}) {
 let dragging = false;
 box.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false });
 box.addEventListener('pointerdown', e => {
  if (e.button > 0 || e.target.closest('button')) return;
  const h = e.target.closest(handleSel); if (!h || !box.contains(h)) return;
  const item = h.closest('[data-i]'); if (!item) return;
  let from = +item.dataset.i, started = false, x0 = e.clientX, y0 = e.clientY, timer = null;
  const start = () => { started = true; dragging = true; item.classList.add('lift'); try { box.setPointerCapture(e.pointerId); } catch (_) {} navigator.vibrate && !reduced() && navigator.vibrate(8); };
  if (hold) timer = setTimeout(start, hold); else { e.preventDefault(); start(); }
  const mv = ev => {
   if (!started) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) end(); return; }
   ev.preventDefault();
   const el = document.elementFromPoint(ev.clientX, ev.clientY);
   const o = el && el.closest('[data-i]');
   if (o && box.contains(o)) {
    const to = +o.dataset.i;
    if (to !== from) { const a = getArr(); a.splice(to, 0, a.splice(from, 1)[0]); from = to; rerender(); box.querySelector(`[data-i="${to}"]`)?.classList.add('lift'); }
   }
  };
  const end = () => {
   clearTimeout(timer); dragging = false;
   box.removeEventListener('pointermove', mv); box.removeEventListener('pointerup', end); box.removeEventListener('pointercancel', end);
   if (started) { box.querySelectorAll('.lift').forEach(x => x.classList.remove('lift')); box.dispatchEvent(new CustomEvent('sorted')); }
  };
  box.addEventListener('pointermove', mv, { passive: false }); box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
 });
 box.addEventListener('contextmenu', e => { if (e.target.closest(handleSel)) e.preventDefault(); });
}

/* ---------------- small builders ---------------- */
/** choice(id, options[[value,label]], current) -> html of a segmented control */
export const choice = (name, opts, cur) => `<div class="choice" role="group" data-choice="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === cur}">${esc(l)}</button>`).join('')}</div>`;
/** wire choices inside root: onChange(name, value) */
export function wireChoices(root, onChange) {
 root.addEventListener('click', e => {
  const b = e.target.closest('[data-choice] [data-v]'); if (!b) return;
  const g = b.closest('[data-choice]');
  g.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b));
  onChange(g.dataset.choice, b.dataset.v);
 });
}
export function emptyState({ icon, title, text, button }) {
 return `<div class="empty"><div class="art">${svg(icon)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${button ? `<button class="pri" data-add>${svg('plus')}${esc(button)}</button>` : ''}</div>`;
}
/** Parse "1-3, 7" into sorted unique 1-based page numbers. Returns {pages} or {error} */
export function parseRange(str, max) {
 const s = String(str || '').trim();
 if (!s) return { error: 'Type pages like 1-3, 7' };
 const out = new Set();
 for (const part of s.split(/[,;\s]+/).filter(Boolean)) {
  const m = part.match(/^(\d+)(?:\s*[-–]\s*(\d+|end))?$/i);
  if (!m) return { error: `“${part}” isn’t a page or range. Use numbers like 1-3, 7.` };
  const a = +m[1], b = m[2] ? (m[2].toLowerCase() === 'end' ? max : +m[2]) : a;
  if (a < 1 || b < 1) return { error: 'Pages start at 1.' };
  if (a > max || b > max) return { error: `Page ${Math.max(a, b)} doesn’t exist. This PDF has ${plural(max, 'page')}.` };
  if (b < a) return { error: `“${part}” goes backwards. Write it as ${b}-${a}.` };
  for (let i = a; i <= b; i++) out.add(i);
 }
 return { pages: [...out].sort((x, y) => x - y) };
}
/** Turn sorted page numbers into "1-3, 7" */
export function rangeText(pages) {
 const p = [...pages].sort((a, b) => a - b), out = [];
 for (let i = 0; i < p.length; i++) {
  let j = i; while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++;
  out.push(j > i ? `${p[i]}-${p[j]}` : `${p[i]}`); i = j;
 }
 return out.join(', ');
}
export function haptic(ms = 18) { try { if (!reduced() && navigator.vibrate) navigator.vibrate(ms); } catch (_) {} }

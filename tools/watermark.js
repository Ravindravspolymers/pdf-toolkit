// Watermark: text, opacity, size, angle, all or chosen pages, with a live preview.
import { screen, esc, bytes, plural, baseName, choice, wireChoices, parseRange } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { work, openDoc, renderPage } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { checkPdf, pickPdfs, job } from './_common.js';

// Characters the built-in PDF font can draw (Windows-1252)
const OK = /^[\x20-\x7E\u00A0-\u00FF\u20AC\u2018\u2019\u201C\u201D\u2013\u2014\u2022\u2026\u2122]*$/;

export async function open({ id, tool, files = [] }) {
 let doc = null;
 const s = screen({ title: tool.name, accent: tool.accent, onPop: () => doc && doc.destroy() });
 let cur = null, pageNo = 1, o = { text: 'CONFIDENTIAL', op: 25, size: 60, angle: 45 }, which = 'all', range = '', dispW = 595, dispH = 842;

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('wm')}</div><h3>Add a PDF to watermark</h3><p>Stamp words like CONFIDENTIAL or COPY across the pages.</p><button class="pri" data-add>${svg('plus')}Add a PDF</button></div>`;
  s.setGo('Add watermark', false);
 };
 const sl = (k, label, min, max, unit) => `<div class="slider"><div class="top"><b>${label}</b><output id="wo-${k}">${o[k]}${unit}</output></div><input type="range" id="wr-${k}" data-k="${k}" data-u="${unit}" min="${min}" max="${max}" value="${o[k]}" aria-label="${label}"></div>`;
 const build = () => {
  s.body.innerHTML = `<div class="stage" id="wmstage"><div style="aspect-ratio:3/4"></div></div>
  <div class="pnav"><button class="ib" data-prev aria-label="Previous page">${svg('back')}</button><span id="wmpn"></span><button class="ib" data-next aria-label="Next page">${svg('fwd')}</button></div>
  <div class="field"><label for="wmtext">Watermark text</label><div class="inp" id="wmbox"><input id="wmtext" maxlength="60" autocomplete="off" value="${esc(o.text)}"></div><p class="msg" id="wmmsg"></p></div>
  ${sl('op', 'Opacity', 5, 80, '%')}${sl('size', 'Size', 16, 160, '')}${sl('angle', 'Angle', -90, 90, '°')}
  <div class="opt"><b>Pages</b>${choice('which', [['all', 'All pages'], ['pick', 'Pick pages']], which)}
   <div class="field" id="wmpick" ${which === 'pick' ? '' : 'hidden'} style="margin-top:10px"><label for="wmrange">Pages</label><div class="inp" id="wmrbox"><input id="wmrange" placeholder="e.g. 1-3, 7" autocomplete="off" value="${esc(range)}"></div><p class="msg" id="wmrmsg"></p></div></div>`;
  s.body.querySelector('#wmtext').addEventListener('input', e => { o.text = e.target.value; paint(); });
  s.body.querySelectorAll('input[type=range]').forEach(r => r.addEventListener('input', () => { o[r.dataset.k] = +r.value; s.body.querySelector('#wo-' + r.dataset.k).textContent = r.value + r.dataset.u; paint(); }));
  s.body.querySelector('#wmrange').addEventListener('input', e => { range = e.target.value; validate(); });
  drawPage();
 };
 async function drawPage() {
  const st = s.body.querySelector('#wmstage'); if (!st) return;
  s.body.querySelector('#wmpn').textContent = `Page ${pageNo} of ${cur.pages}`;
  s.body.querySelector('[data-prev]').disabled = pageNo <= 1; s.body.querySelector('[data-next]').disabled = pageNo >= cur.pages;
  const page = await doc.getPage(pageNo); const vp = page.getViewport({ scale: 1 }); dispW = vp.width; dispH = vp.height;
  const c = await renderPage(doc, pageNo, Math.min(st.parentElement.clientWidth, 560));
  st.style.width = c.style.width; st.replaceChildren(c);
  const t = document.createElement('div'); t.className = 'wmtext'; st.append(t);
  paint();
 }
 function paint() {
  const st = s.body.querySelector('#wmstage'); const t = st?.querySelector('.wmtext'); if (!t) return;
  const scale = st.clientWidth / dispW; const pt = o.size * (dispW / 595.28);
  t.textContent = o.text;
  Object.assign(t.style, { fontSize: pt * scale + 'px', opacity: o.op / 100, transform: `translate(-50%,-50%) rotate(${-o.angle}deg)` });
  validate();
 }
 function targets() { return which === 'all' ? { pages: null, count: cur.pages } : (r => r.error ? r : { pages: r.pages, count: r.pages.length })(parseRange(range, cur.pages)); }
 function validate() {
  const m = s.body.querySelector('#wmmsg'), bx = s.body.querySelector('#wmbox');
  const bad = !OK.test(o.text);
  m.className = bad ? 'msg err' : 'msg'; m.textContent = bad ? 'Use English letters, numbers and common symbols. Other scripts can’t be drawn yet.' : '';
  bx.classList.toggle('err', bad);
  const t = targets(); const rm = s.body.querySelector('#wmrmsg');
  if (which === 'pick') { rm.className = t.error && range.trim() ? 'msg err' : 'msg'; rm.textContent = t.error && range.trim() ? t.error : ''; s.body.querySelector('#wmrbox').classList.toggle('err', !!(t.error && range.trim())); }
  if (!o.text.trim()) return s.setGo('Add watermark', false, 'Type the watermark text.');
  if (bad) return s.setGo('Add watermark', false, 'Change the text first.');
  if (t.error) return s.setGo('Add watermark', false, 'Type the pages to mark.');
  s.setGo(`Watermark ${t.count === cur.pages ? (cur.pages > 1 ? 'all ' + cur.pages + ' pages' : 'the page') : plural(t.count, 'page')}`, true);
 }
 async function load(f) {
  if (!f) return;
  const r = await checkPdf(f, { onUnlocked: u => load(u) }); if (!r) return;
  doc && doc.destroy(); try { doc = await openDoc(f); } catch (_) { return; }
  cur = r; pageNo = 1; build();
 }
 s.body.addEventListener('click', async e => {
  if (e.target.closest('[data-add]')) { const [f] = await pickPdfs(false); load(f); return; }
  if (e.target.closest('[data-prev]')) { if (pageNo > 1) { pageNo--; drawPage(); } return; }
  if (e.target.closest('[data-next]')) { if (pageNo < cur.pages) { pageNo++; drawPage(); } }
 });
 wireChoices(s.body, (n, v) => { if (n === 'which') { which = v; s.body.querySelector('#wmpick').hidden = v !== 'pick'; if (v === 'pick') s.body.querySelector('#wmrange').focus(); validate(); } });
 addEventListener('resize', () => s.alive && cur && paint());

 s.go.addEventListener('click', async () => {
  const t = targets(); if (t.error) return;
  const buf = await cur.file.arrayBuffer();
  const res = await job('Adding watermark', async p => work('watermark', { file: buf, text: o.text.trim(), opacity: o.op / 100, sizePt: o.size, angle: o.angle, pages: t.pages }, [buf], ({ i, total }) => p.set(i, total, `Page ${i} of ${total}`)));
  if (!res) return;
  showResult({ toolId: id, blob: new Blob([res], { type: 'application/pdf' }), base: baseName(cur.file.name) + '_watermarked', ext: 'pdf', lines: [`${plural(t.count, 'page')} marked · ${bytes(res.byteLength)}`] });
 });

 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

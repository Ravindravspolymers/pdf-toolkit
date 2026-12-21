// The finish screen shared by every tool: stamp, rename, Share, Save, Preview, Use in another tool.
import { screen, sheet, closeSheet, toast, esc, bytes, cleanName, haptic, reduced, homeThen, $ } from './ui.js';
import { svg } from './icons.js';
import { TOOLS, openTool } from './registry.js';
import { openDoc, renderPage } from './pdf.js';

const EXT_TYPE = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', zip: 'application/zip', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const NEXT = { pdf: ['sign', 'compress', 'split', 'wm', 'p2i', 'merge'], jpg: ['i2p', 'fmt'], png: ['i2p', 'fmt'], webp: ['i2p', 'fmt'], csv: ['c2x'], xlsx: ['x2c'] };

/**
 * showResult({toolId, blob, base, ext, lines:[html], compare:{before,after}, note})
 */
export function showResult({ toolId, blob, base, ext, lines = [], compare, note }) {
 const t = TOOLS[toolId];
 const s = screen({ kind: 'done', accent: t.accent, title: 'Finished' });
 s.hideFoot();
 const type = EXT_TYPE[ext] || 'application/octet-stream';
 const fileFor = () => new File([blob], (cleanName($in.value) || base) + '.' + ext, { type });
 const canShare = (() => { try { return !!navigator.canShare && navigator.canShare({ files: [new File([blob.slice(0, 1)], 'x.' + ext, { type })] }); } catch (_) { return false; } })();
 const previewable = ['pdf', 'jpg', 'png', 'webp', 'csv', 'zip'].includes(ext);
 s.extra.innerHTML = previewable ? `<button class="txt prev">${svg('eye')}Preview</button>` : '';
 const next = (NEXT[ext] || []).filter(id => id !== toolId);
 s.body.style.paddingBottom = '28px';
 s.body.innerHTML = `
  <div class="stackart"><div class="sheetp s1"><i></i><i></i><i></i><i></i></div><div class="sheetp s2"><i></i><i></i><i></i><i></i></div><div class="sheetp s3 top"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="stamp">${esc(t.stamp)}</div></div>
  ${compare ? `<div class="cmp"><div><small>Before</small><b>${bytes(compare.before)}</b></div>${svg('arrow')}<div><small>After</small><b>${bytes(compare.after)}</b></div></div>` : ''}
  <div class="field" style="margin-top:8px"><label for="rname">File name</label><div class="inp"><input id="rname" autocomplete="off" spellcheck="false" enterkeyhint="done"><span class="suf">.${esc(ext)}</span></div></div>
  <p class="dinfo">${lines.map(l => `<b>${l}</b>`).join('<br>')}${lines.length ? '<br>' : ''}${esc(note || 'Your original is unchanged.')}</p>
  <div class="dfoot">
   ${canShare ? `<button class="pri share">${svg('share')}Share</button><button class="sec save">${svg('down')}Save to Downloads</button>`
    : `<button class="pri save">${svg('down')}Save to Downloads</button>`}
   ${next.length ? `<button class="txt more" style="justify-self:center">Use this result in another tool${svg('arrow')}</button>` : ''}
  </div>`;
 const $in = s.body.querySelector('#rname'); $in.value = base; $in.id = 'rname' + Date.now();
 s.body.querySelector('label').htmlFor = $in.id;
 haptic(20);
 $('app').classList.remove('shk'); void $('app').offsetWidth; if (!reduced()) $('app').classList.add('shk');
 // real thumbnail on the top sheet
 thumbInto(s.body.querySelector('.s3'), blob, ext);

 s.body.querySelector('.save').addEventListener('click', () => {
  const f = fileFor(); const url = URL.createObjectURL(f);
  const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast(`Saved ${f.name} to Downloads.`);
 });
 s.body.querySelector('.share')?.addEventListener('click', async () => {
  try { await navigator.share({ files: [fileFor()] }); }
  catch (e) { if (e && e.name !== 'AbortError') toast('Sharing didn’t work. Use Save to Downloads instead.'); }
 });
 s.body.querySelector('.more')?.addEventListener('click', () => {
  const b = sheet(`<h3>Use this result in</h3><div class="acts">${next.map(id => { const x = TOOLS[id]; return `<button class="act" style="--a:var(--${x.accent})" data-t="${id}"><span class="tile">${svg(x.icon)}</span><b>${esc(x.name)}</b>${svg('chev')}</button>`; }).join('')}</div>`, { label: 'Use in another tool' });
  b.addEventListener('click', e => { const x = e.target.closest('[data-t]'); if (!x) return; const f = fileFor(); closeSheet(); homeThen(() => openTool(x.dataset.t, [f])); });
 });
 s.extra.querySelector('.prev')?.addEventListener('click', () => preview(blob, ext));
 return s;
}

async function thumbInto(el, blob, ext) {
 try {
  if (ext === 'pdf') { const d = await openDoc(blob); const c = await renderPage(d, 1, 140); el.append(c); d.destroy(); }
  else if (['jpg', 'png', 'webp'].includes(ext)) { const i = new Image(); i.src = URL.createObjectURL(blob); i.alt = ''; el.append(i); }
 } catch (_) {}
}

async function preview(blob, ext) {
 const b = sheet(`<h3>Preview</h3><div class="prevrow" id="pvrow"><p>Loading…</p></div><p class="pvnote"></p>`, { label: 'Preview', noFocus: true });
 const row = b.querySelector('#pvrow'), note = b.querySelector('.pvnote');
 try {
  if (ext === 'pdf') {
   const d = await openDoc(blob); row.innerHTML = '';
   const n = Math.min(d.numPages, 12);
   for (let i = 1; i <= n; i++) { const c = await renderPage(d, i, Math.min(innerWidth * 0.78, 420)); if (!b.isConnected) break; row.append(c); }
   note.textContent = d.numPages > n ? `Showing the first ${n} of ${d.numPages} pages. Swipe to see more.` : (d.numPages > 1 ? 'Swipe to see every page.' : '');
   d.destroy();
  } else if (['jpg', 'png', 'webp'].includes(ext)) {
   const i = new Image(); i.src = URL.createObjectURL(blob); i.alt = 'Result'; row.replaceChildren(i);
  } else if (ext === 'csv') {
   const text = (await blob.slice(0, 20000).text()).replace(/^\uFEFF/, '');
   const lines = text.split(/\r?\n/).slice(0, 12);
   row.outerHTML = `<div class="tbl"><table>${lines.map(l => `<tr>${l.split(',').map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  } else if (ext === 'zip') {
   const { unzipSync } = await import('../vendor/fflate.mjs');
   const files = Object.entries(unzipSync(new Uint8Array(await blob.arrayBuffer())));
   row.outerHTML = `<div class="acts">${files.slice(0, 40).map(([n, u]) => `<div class="act">${svg('file')}<b style="font-size:15px;overflow-wrap:anywhere">${esc(n)}</b><span style="color:var(--muted);font-size:13px">${bytes(u.length)}</span></div>`).join('')}</div>`;
   note.textContent = `${files.length} files inside the ZIP.`;
  }
 } catch (_) { row.innerHTML = '<p>Preview isn’t available for this file, but it saved correctly.</p>'; }
}

// Unlock: remove a password the user knows (or a no-password restriction) with qpdf. Nothing is guessed.
import { screen, back, toast, esc, bytes, plural, baseName } from '../js/ui.js';
import { svg } from '../js/icons.js';
import { info } from '../js/pdf.js';
import { showResult } from '../js/result.js';
import { pickPdfs, job } from './_common.js';
import { kindOf } from '../js/detect.js';

let wk = null, seq = 0;
function unlockRun(file, password) {
 return new Promise((res, rej) => {
  wk ||= new Worker(new URL('../js/unlockwork.js', import.meta.url));
  const id = ++seq;
  const on = e => { if (e.data.id !== id) return; wk.removeEventListener('message', on); e.data.ok ? res(e.data.result) : rej(Object.assign(new Error(e.data.error || e.data.kind), { kind: e.data.kind })); };
  wk.addEventListener('message', on);
  wk.onerror = e => rej(Object.assign(new Error(e.message), { kind: 'failed' }));
  file.arrayBuffer().then(buf => wk.postMessage({ id, file: buf, password }, [buf]));
 });
}
const stop = () => { if (wk) { wk.terminate(); wk = null; } };

export async function open({ id, tool, files = [], onDone }) {
 const s = screen({ title: tool.name, accent: tool.accent });
 let cur = null; // {file, lock, pages}

 const empty = () => {
  s.body.innerHTML = `<div class="empty"><div class="art">${svg('unlock')}</div><h3>Add a locked PDF</h3><p>You type the password you know. Nothing is guessed or sent anywhere.</p><button class="pri" data-add>${svg('plus')}Add a PDF</button></div>`;
  s.setGo('Unlock', false);
 };
 const draw = () => {
  const pw = cur.lock === 'password';
  s.body.innerHTML = `<div class="fchip"><span class="tile">${svg('lock')}</span><div><b>${esc(cur.file.name)}</b><span><span class="lockb">${svg('lock')}${pw ? 'Locked' : cur.lock ? 'Restricted' : 'Not locked'}</span>${cur.pages ? ' · ' + plural(cur.pages, 'page') : ''} · ${bytes(cur.file.size)}</span></div></div>
   ${cur.lock === false ? `<div class="notebox">${svg('info')}<span>This PDF isn’t locked, so there’s nothing to remove. You can use any tool on it.</span></div>` :
   pw ? `<div class="field"><label for="upw">Password for this PDF</label><div class="inp" id="upwbox"><input id="upw" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"><button class="ib" id="ueye" type="button" aria-label="Show password">${svg('eye')}</button></div>
    <p class="msg" id="umsg">Saves a copy without the password. Your original stays locked.</p></div>`
   : `<div class="notebox">${svg('info')}<span>This PDF opens without a password but blocks editing or printing. Unlock saves a copy with those limits removed.</span></div>`}
   <button class="txt" data-add style="margin-top:14px">${svg('file')}Choose a different PDF</button>`;
  if (pw) {
   const inp = s.body.querySelector('#upw');
   inp.addEventListener('input', () => { s.go.disabled = !inp.value; s.body.querySelector('#upwbox').classList.remove('err'); const m = s.body.querySelector('#umsg'); m.className = 'msg'; m.textContent = 'Saves a copy without the password. Your original stays locked.'; });
   inp.addEventListener('keydown', e => { if (e.key === 'Enter' && inp.value) s.go.click(); });
   s.body.querySelector('#ueye').addEventListener('click', () => { inp.type = inp.type === 'password' ? 'text' : 'password'; s.body.querySelector('#ueye').innerHTML = svg(inp.type === 'password' ? 'eye' : 'eyeoff'); s.body.querySelector('#ueye').setAttribute('aria-label', inp.type === 'password' ? 'Show password' : 'Hide password'); });
   setTimeout(() => inp.focus(), 350);
  }
  s.setGo('Unlock', cur.lock === 'restricted', cur.lock === false ? 'Nothing to unlock.' : '');
 };
 async function load(f) {
  if (!f) return;
  const k = await kindOf(f).catch(() => 'other');
  if (k !== 'pdf') { toast(`“${f.name}” isn’t a PDF.`); return; }
  let inf; try { inf = await info(f); } catch (_) { toast(`“${f.name}” looks damaged and can’t be read.`); return; }
  cur = { file: f, ...inf }; draw();
 }
 s.body.addEventListener('click', async e => { if (e.target.closest('[data-add]')) { const [f] = await pickPdfs(false); load(f); } });

 s.go.addEventListener('click', async () => {
  const inp = s.body.querySelector('#upw'); const password = inp ? inp.value : '';
  let wrong = false;
  const res = await job('Unlocking', async p => { p.indet('Removing the lock…'); return unlockRun(cur.file, password); },
   { onCancel: stop, onError: e => { if (e.kind === 'badpassword' || e.kind === 'needpassword') { wrong = true; return true; } stop(); } });
  if (wrong) {
   s.body.querySelector('#upwbox')?.classList.add('err');
   const m = s.body.querySelector('#umsg'); if (m) { m.className = 'msg err'; m.textContent = 'That password didn’t open it. Check capital letters and spaces, then try again.'; }
   inp?.focus(); inp?.select(); return;
  }
  if (!res) return;
  const blob = new Blob([res], { type: 'application/pdf' });
  const name = baseName(cur.file.name) + '_unlocked';
  if (onDone) { back(); onDone(new File([blob], name + '.pdf', { type: 'application/pdf' })); return; }
  showResult({ toolId: id, blob, base: name, ext: 'pdf', lines: [`${cur.pages ? plural(cur.pages, 'page') + ' · ' : ''}${bytes(blob.size)} · no password`], note: 'Your original stays locked.' });
 });

 if (files[0]) { await load(files[0]); if (!cur) empty(); } else empty();
}

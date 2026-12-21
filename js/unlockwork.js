// Classic worker: qpdf (WebAssembly) removes a password the user knows. Nothing is guessed.
importScripts('../vendor/qpdf/qpdf.js');
let modP = null;
const log = [];
function mod() {
 return (modP ||= Module({ locateFile: () => '../vendor/qpdf/qpdf.wasm', noInitialRun: true, print: s => log.push(s), printErr: s => log.push(s) }));
}
self.onmessage = async e => {
 const { id, file, password } = e.data;
 try {
  const q = await mod();
  log.length = 0;
  const inp = '/in' + id + '.pdf', out = '/out' + id + '.pdf';
  q.FS.writeFile(inp, new Uint8Array(file));
  const args = ['--decrypt'];
  if (password) args.push('--password=' + password);
  args.push(inp, out);
  let code;
  try { code = q.callMain(args); } catch (err) { code = typeof err?.status === 'number' ? err.status : 99; }
  const msg = log.join('\n');
  try { q.FS.unlink(inp); } catch (_) {}
  let bytes = null;
  try { bytes = q.FS.readFile(out); q.FS.unlink(out); } catch (_) {}
  // qpdf exits with 2 and writes nothing when the password is wrong (its message may go straight to the console)
  if (!bytes && (/invalid password/i.test(msg) || (code === 2 && !/damaged|not a PDF|can't find/i.test(msg)))) { self.postMessage({ id, ok: false, kind: password ? 'badpassword' : 'needpassword' }); return; }
  if (!bytes || code === 2 || code === 99) { self.postMessage({ id, ok: false, kind: 'damaged', error: msg }); return; }
  self.postMessage({ id, ok: true, result: bytes }, [bytes.buffer]);
 } catch (err) {
  self.postMessage({ id, ok: false, kind: 'failed', error: String(err && err.message || err) });
 }
};

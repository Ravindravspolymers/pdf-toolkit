// One place that lists every tool. Each tool lives in its own file under /tools and loads only when opened.
export const TOOLS = {
 merge:   { name: 'Merge', desc: 'Combine PDFs into one', accent: 'merge', icon: 'merge', stamp: 'MERGED', tab: 'pdf', takes: 'pdf', many: true },
 split:   { name: 'Split', desc: 'Take out pages', accent: 'split', icon: 'split', stamp: 'SPLIT', tab: 'pdf', takes: 'pdf' },
 compress:{ name: 'Compress', desc: 'Make a PDF smaller', accent: 'compress', icon: 'compress', stamp: 'SMALLER', tab: 'pdf', takes: 'pdf' },
 sign:    { name: 'Sign', desc: 'Add your signature', accent: 'sign', icon: 'sign', stamp: 'SIGNED', tab: 'pdf', takes: 'pdf' },
 wm:      { name: 'Watermark', desc: 'Stamp text across pages', accent: 'wm', icon: 'wm', stamp: 'MARKED', tab: 'pdf', takes: 'pdf', file: 'watermark' },
 unlock:  { name: 'Unlock', desc: 'Remove a known password', accent: 'unlock', icon: 'unlock', stamp: 'UNLOCKED', tab: 'pdf', takes: 'pdf' },
 i2p:     { name: 'Images to PDF', desc: 'Photos into one PDF', accent: 'i2p', icon: 'i2p', stamp: 'DONE', tab: 'conv', takes: 'image', many: true, file: 'img2pdf' },
 p2i:     { name: 'PDF to images', desc: 'Pages as JPG or PNG', accent: 'p2i', icon: 'p2i', stamp: 'DONE', tab: 'conv', takes: 'pdf', file: 'pdf2img' },
 fmt:     { name: 'Image format', desc: 'JPG, PNG, WebP, resize', accent: 'fmt', icon: 'fmt', stamp: 'DONE', tab: 'conv', takes: 'image', many: true, file: 'imgformat' },
 x2c:     { name: 'Excel to CSV', desc: 'One sheet, values only', accent: 'xl', icon: 'x2c', stamp: 'DONE', tab: 'conv', takes: 'xlsx', file: 'xlsx2csv' },
 c2x:     { name: 'CSV to Excel', desc: 'Keeps zeros and dates', accent: 'xl', icon: 'c2x', stamp: 'DONE', tab: 'conv', takes: 'csv', file: 'csv2xlsx' }
};
export const TABS = { pdf: ['merge', 'split', 'compress', 'sign', 'wm', 'unlock'], conv: ['i2p', 'p2i', 'fmt', 'x2c', 'c2x'] };
export const ACCEPT = {
 pdf: 'application/pdf,.pdf',
 image: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
 xlsx: '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 csv: '.csv,.tsv,.txt,text/csv,text/plain',
 any: 'application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.xlsx,.xlsm,.csv,.tsv,text/csv'
};
/** Open a tool: files = File[] to preload; opts passed through (e.g. onDone for chained unlock) */
export async function openTool(id, files = [], opts = {}) {
 const t = TOOLS[id];
 const m = await import(`../tools/${t.file || id}.js`);
 return m.open({ id, tool: t, files, ...opts });
}
/** Which tools can take this kind of file, best first */
export function toolsFor(kind, count = 1, locked = false) {
 if (kind === 'pdf') {
  if (locked) return ['unlock'];
  return count > 1 ? ['merge'] : ['sign', 'compress', 'split', 'wm', 'p2i', 'merge', 'unlock'];
 }
 if (kind === 'image') return ['i2p', 'fmt'];
 if (kind === 'xlsx') return ['x2c'];
 if (kind === 'csv') return ['c2x'];
 return [];
}

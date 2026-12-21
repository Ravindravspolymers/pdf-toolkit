// Work out what a file really is from its first bytes (names and types can lie).
export async function kindOf(file) {
 const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
 const name = (file.name || '').toLowerCase();
 const ext = name.includes('.') ? name.split('.').pop() : '';
 const s = new TextDecoder('latin1').decode(head);
 if (s.slice(0, 1024).includes('%PDF-')) return 'pdf';
 if (head[0] === 0xFF && head[1] === 0xD8 && head[2] === 0xFF) return 'jpg';
 if (head[0] === 0x89 && s.slice(1, 4) === 'PNG') return 'png';
 if (s.slice(0, 4) === 'RIFF' && s.slice(8, 12) === 'WEBP') return 'webp';
 if (s.slice(4, 12).match(/ftyp(heic|heix|hevc|mif1|msf1|heim|heis)/)) return 'heic';
 if (s.slice(4, 8) === 'ftyp' && /avif/.test(s.slice(8, 32))) return 'avif';
 if (s.slice(0, 2) === 'PK') {
  if (ext === 'xlsx' || ext === 'xlsm') return 'xlsx';
  if (ext === 'docx') return 'word';
  if (ext === 'pptx') return 'ppt';
  if (/xl\/workbook/.test(s) || /\[Content_Types\]/.test(s) && ext === '') return 'xlsx';
  return 'zip';
 }
 if (head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0) {
  if (ext === 'xls') return 'xls';
  if (ext === 'doc') return 'word';
  if (ext === 'ppt') return 'ppt';
  return 'office';
 }
 if (s.slice(0, 3) === 'GIF') return 'gif';
 if (ext === 'csv' || ext === 'tsv' || file.type === 'text/csv' || file.type === 'text/comma-separated-values') return looksText(head) ? 'csv' : 'other';
 if (ext === 'txt' && looksText(head) && /[,;\t]/.test(s)) return 'csv';
 if (ext === 'doc' || ext === 'docx') return 'word';
 return 'other';
}
function looksText(u8) {
 let bad = 0;
 for (const b of u8) if (b === 0 || (b < 9) || (b > 13 && b < 32 && b !== 27)) bad++;
 return bad < 2;
}
export const IMAGE = ['jpg', 'png', 'webp'];
export const isImage = k => IMAGE.includes(k);
/** Plain-English reason a kind can't be used */
export function unsupported(kind, name) {
 const n = name ? `“${name}”` : 'This file';
 switch (kind) {
  case 'heic': return { title: 'HEIC photos can’t be opened yet', text: `${n} is an iPhone-style HEIC photo. Share it as JPG, or set your camera to “Most compatible”, then add it again.` };
  case 'avif': return { title: 'AVIF images can’t be opened yet', text: `${n} is an AVIF image. Save it as JPG or PNG, then add it again.` };
  case 'gif': return { title: 'GIF images aren’t supported', text: `${n} is a GIF. Use a JPG, PNG or WebP image instead.` };
  case 'xls': return { title: 'Old Excel files (.xls) aren’t supported', text: `Open ${n} in Excel or Google Sheets, save it as .xlsx, then add it again.` };
  case 'word': return { title: 'Word files can’t be opened here', text: 'PDF Toolkit opens PDFs, photos (JPG, PNG, WebP), Excel (.xlsx) and CSV files. Save the Word file as PDF, then add it.' };
  case 'ppt': return { title: 'PowerPoint files can’t be opened here', text: 'Save the slides as PDF in PowerPoint or Google Slides, then add the PDF.' };
  case 'zip': return { title: 'ZIP files can’t be opened here', text: 'Unzip it in your Files app first, then add the PDF, photo or spreadsheet inside.' };
  default: return { title: 'This file type isn’t supported', text: 'PDF Toolkit opens PDFs, photos (JPG, PNG, WebP), Excel (.xlsx) and CSV files.' };
 }
}

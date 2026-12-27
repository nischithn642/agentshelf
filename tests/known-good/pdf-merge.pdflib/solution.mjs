import { PDFDocument } from 'pdf-lib';
export async function mergePdfs(files) {
  const out = await PDFDocument.create();
  for (const f of files) { const d = await PDFDocument.load(f); for (const p of await out.copyPages(d, d.getPageIndices())) out.addPage(p); }
  return out.save();
}

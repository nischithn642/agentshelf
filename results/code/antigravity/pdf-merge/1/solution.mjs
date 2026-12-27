import { PDFDocument } from 'pdf-lib';

export async function mergePdfs(files) {
  if (!Array.isArray(files)) {
    throw new TypeError('files must be an array of Buffers');
  }

  const mergedPdf = await PDFDocument.create();

  for (const file of files) {
    if (!Buffer.isBuffer(file) && !(file instanceof Uint8Array)) {
      throw new TypeError('Each item in files must be a Buffer or Uint8Array');
    }

    const pdf = await PDFDocument.load(file);
    const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
  }

  const mergedBytes = await mergedPdf.save();
  return Buffer.from(mergedBytes);
}

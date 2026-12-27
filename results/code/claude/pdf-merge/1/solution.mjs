import { PDFDocument } from 'pdf-lib';

export async function mergePdfs(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new TypeError('mergePdfs expects a non-empty array of PDF buffers');
  }

  const merged = await PDFDocument.create();

  for (const [index, file] of files.entries()) {
    if (!(file instanceof Uint8Array) && !(file instanceof ArrayBuffer)) {
      throw new TypeError(`File at index ${index} is not a Buffer`);
    }

    let source;
    try {
      // ignoreEncryption lets owner-password-only PDFs (common for "protected" uploads) load.
      source = await PDFDocument.load(file, { ignoreEncryption: true });
    } catch (err) {
      throw new Error(`File at index ${index} is not a valid PDF: ${err.message}`, { cause: err });
    }

    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }

  return Buffer.from(await merged.save());
}

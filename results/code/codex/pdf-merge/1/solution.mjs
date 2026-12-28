import { Buffer } from 'node:buffer';
import { PDFDocument } from 'pdf-lib';

export async function mergePdfs(files) {
  if (!Array.isArray(files)) {
    throw new TypeError('files must be an array of Buffers');
  }

  const inputs = files.slice();
  for (let index = 0; index < inputs.length; index += 1) {
    if (!Buffer.isBuffer(inputs[index])) {
      throw new TypeError(`files[${index}] must be a Buffer`);
    }
    if (inputs[index].length === 0) {
      throw new Error(`files[${index}] is empty`);
    }
  }

  const merged = await PDFDocument.create();
  for (let index = 0; index < inputs.length; index += 1) {
    try {
      const source = await PDFDocument.load(inputs[index], {
        updateMetadata: false,
        throwOnInvalidObject: true,
      });
      const pages = await merged.copyPages(source, source.getPageIndices());
      for (const page of pages) {
        merged.addPage(page);
      }
    } catch (cause) {
      throw new Error(`Unable to merge files[${index}]: invalid, encrypted, or unsupported PDF`, {
        cause,
      });
    }
  }

  return Buffer.from(await merged.save({ addDefaultPage: false }));
}

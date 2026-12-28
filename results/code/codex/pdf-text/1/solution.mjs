import { Buffer } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const packageUrl = new URL('./', import.meta.resolve('pdfjs-dist/package.json'));
const assetPath = (directory) => fileURLToPath(new URL(`${directory}/`, packageUrl));

export async function readPdf(bytes) {
  if (!Buffer.isBuffer(bytes)) {
    throw new TypeError('readPdf expects a Buffer.');
  }
  if (bytes.length === 0) {
    throw new Error('Cannot read an empty PDF.');
  }

  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    cMapUrl: assetPath('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetPath('standard_fonts'),
    wasmUrl: assetPath('wasm'),
    useWorkerFetch: false,
    useSystemFonts: false,
    stopAtErrors: true,
  });

  try {
    const document = await loadingTask.promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        const parts = [];
        for (const item of content.items) {
          if (typeof item.str !== 'string') continue;
          parts.push(item.str);
          if (item.hasEOL) parts.push('\n');
        }
        pages.push(parts.join('').trim());
      } finally {
        page.cleanup();
      }
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

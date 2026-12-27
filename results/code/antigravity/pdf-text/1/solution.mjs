import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

function extractPageText(items) {
  const parts = [];
  let lastY = null;

  for (const item of items) {
    if (!('str' in item)) {
      continue;
    }

    const y = item.transform?.[5];
    if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 1e-2) {
      if (parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
    }

    parts.push(item.str);
    if (item.hasEOL) {
      parts.push('\n');
    }

    if (y !== undefined) {
      lastY = y;
    }
  }

  return parts.join('').replace(/[ \t]+\n/g, '\n').trim();
}

export async function readPdf(bytes) {
  if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) {
    throw new TypeError('Expected PDF bytes to be a Buffer or Uint8Array.');
  }

  if (bytes.byteLength === 0) {
    throw new RangeError('PDF bytes must not be empty.');
  }

  // Copy into a plain Uint8Array so pdf.js accepts Node Buffers and cannot detach caller memory.
  const data = new Uint8Array(bytes);

  const loadingTask = getDocument({
    data,
    verbosity: VerbosityLevel.ERRORS,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
  });

  try {
    const pdf = await loadingTask.promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      try {
        const textContent = await page.getTextContent();
        pages.push(extractPageText(textContent.items));
      } finally {
        page.cleanup();
      }
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}

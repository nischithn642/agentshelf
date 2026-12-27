import { getDocument, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";

const MAX_BYTES = Number(process.env.PDF_MAX_BYTES) || 50 * 1024 * 1024;
const MAX_PAGES = Number(process.env.PDF_MAX_PAGES) || 2000;

function pageText(items) {
  let out = "";
  for (const item of items) {
    if (typeof item.str !== "string") continue; // marked-content markers
    out += item.str;
    if (item.hasEOL) out += "\n";
  }
  return out.replace(/[ \t]+\n/g, "\n").trim();
}

export async function readPdf(bytes) {
  if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) {
    throw new TypeError("readPdf expects a Buffer");
  }
  if (bytes.length === 0) throw new Error("PDF is empty");
  if (bytes.length > MAX_BYTES) {
    throw new Error(`PDF exceeds maximum size of ${MAX_BYTES} bytes`);
  }

  // pdf.js may detach the underlying ArrayBuffer, so hand it a private copy.
  const data = new Uint8Array(bytes);

  const task = getDocument({
    data,
    // Uploaded files are untrusted: no eval, no system font access, no network.
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    enableXfa: false,
    stopAtErrors: false,
    verbosity: VerbosityLevel.ERRORS,
  });

  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    await task.destroy().catch(() => {});
    if (err?.name === "PasswordException") {
      throw new Error("PDF is password protected", { cause: err });
    }
    throw new Error(`Invalid or unreadable PDF: ${err?.message ?? err}`, { cause: err });
  }

  try {
    if (doc.numPages > MAX_PAGES) {
      throw new Error(`PDF exceeds maximum of ${MAX_PAGES} pages`);
    }
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      try {
        const content = await page.getTextContent();
        pages.push(pageText(content.items));
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

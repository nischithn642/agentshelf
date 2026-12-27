import { extractText, getDocumentProxy } from 'unpdf';
export async function readPdf(bytes) { return (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false })).text; }

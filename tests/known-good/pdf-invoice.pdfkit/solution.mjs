import PDFDocument from 'pdfkit';
export function makeInvoice({ number, items }) {
  return new Promise((ok, no) => {
    const doc = new PDFDocument({ margin: 50 }); const parts = [];
    doc.on('data', (d) => parts.push(d)).on('end', () => ok(Buffer.concat(parts))).on('error', no);
    doc.fontSize(20).text(`Invoice ${number}`).fontSize(11);
    for (const i of items) doc.text(`${i.name}  ${i.price.toFixed(2)}`);
    doc.text(`Total ${items.reduce((s, i) => s + i.price, 0).toFixed(2)}`); doc.end();
  });
}

import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function decimal(value) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const scale = fraction.length - Number(exponent);
  const coefficient = BigInt(whole + fraction);
  return scale < 0
    ? { coefficient: coefficient * 10n ** BigInt(-scale), scale: 0 }
    : { coefficient, scale };
}

function formatAmount(coefficient, scale) {
  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient)
    .toString().padStart(scale + 1, '0');
  const whole = scale ? digits.slice(0, -scale) : digits;
  const fraction = scale ? digits.slice(-scale) : '';
  return `${negative ? '-' : ''}${whole}.${fraction.padEnd(2, '0')}`;
}

export async function makeInvoice({ number, items } = {}) {
  if (!(
    (typeof number === 'string' && number.trim().length > 0) ||
    (typeof number === 'number' && Number.isFinite(number))
  )) {
    throw new TypeError('number must be a nonempty string or a finite number');
  }
  if (!Array.isArray(items)) {
    throw new TypeError('items must be an array');
  }

  const rows = Array.from(items, (item, index) => {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) {
      throw new TypeError(`items[${index}].name must be a nonempty string`);
    }
    if (typeof item.price !== 'number' || !Number.isFinite(item.price)) {
      throw new TypeError(`items[${index}].price must be a finite number`);
    }
    return { name: item.name, ...decimal(item.price) };
  });
  const scale = rows.reduce((maximum, row) => Math.max(maximum, row.scale), 2);
  const total = rows.reduce((sum, row) =>
    sum + row.coefficient * 10n ** BigInt(scale - row.scale), 0n);
  const font = process.env.INVOICE_FONT_PATH ||
    require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: { Title: `Invoice ${number}`, Creator: 'Invoice generator' },
    });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.once('error', reject);
    doc.once('end', () => resolve(Buffer.concat(chunks)));

    try {
      doc.font(font);
      doc.fontSize(24).text('INVOICE');
      doc.moveDown(0.5);
      doc.fontSize(12).text(`Invoice number: ${number}`);
      doc.moveDown();
      doc.fontSize(14).text('Items');
      doc.moveDown(0.5);
      doc.fontSize(11);

      for (const row of rows) {
        doc.text(`${row.name} — ${formatAmount(row.coefficient, row.scale)}`, {
          lineGap: 3,
        });
        doc.moveDown(0.5);
      }

      doc.moveDown();
      doc.fontSize(14).text(`Total: ${formatAmount(total, scale)}`);
      doc.end();
    } catch (error) {
      doc.destroy();
      reject(error);
    }
  });
}

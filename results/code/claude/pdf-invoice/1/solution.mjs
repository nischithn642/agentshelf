import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const PAGE_WIDTH = 595.28; // A4
const PAGE_HEIGHT = 841.89;
const MARGIN = 50;
const FONT_SIZE = 11;
const LINE_HEIGHT = 18;
const PRICE_COLUMN_WIDTH = 120;

const CURRENCY = process.env.INVOICE_CURRENCY || 'USD';
const LOCALE = process.env.INVOICE_LOCALE || 'en-US';
const SELLER_NAME = process.env.INVOICE_SELLER_NAME || '';

// Standard PDF fonts only support WinAnsi; replace anything else so a stray
// emoji or non-Latin character can't make the whole invoice fail.
function makeSafeText(font) {
  return (value) => {
    let out = '';
    for (const ch of String(value).replace(/[\r\n\t]+/g, ' ')) {
      try {
        font.encodeText(ch);
        out += ch;
      } catch {
        out += '?';
      }
    }
    return out;
  };
}

function makeMoneyFormatter(safe) {
  const symbol = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY });
  const code = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: CURRENCY,
    currencyDisplay: 'code',
  });
  const digits = symbol.resolvedOptions().maximumFractionDigits;
  return {
    digits,
    format(minorUnits) {
      const amount = minorUnits / 10 ** digits;
      const text = symbol.format(amount);
      return safe(text) === text ? text : code.format(amount);
    },
  };
}

function truncateToWidth(text, font, size, maxWidth) {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  const chars = [...text];
  while (chars.length && font.widthOfTextAtSize(chars.join('') + '...', size) > maxWidth) {
    chars.pop();
  }
  return chars.join('') + '...';
}

function validate(number, items) {
  if (number === undefined || number === null || String(number).trim() === '') {
    throw new TypeError('Invoice number is required');
  }
  if (!Array.isArray(items)) {
    throw new TypeError('items must be an array');
  }
  items.forEach((item, i) => {
    if (!item || typeof item !== 'object') {
      throw new TypeError(`items[${i}] must be an object`);
    }
    if (typeof item.price !== 'number' || !Number.isFinite(item.price)) {
      throw new TypeError(`items[${i}].price must be a finite number`);
    }
  });
}

export async function makeInvoice({ number, items } = {}) {
  validate(number, items);

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const safe = makeSafeText(font);
  const money = makeMoneyFormatter(safe);

  const invoiceNumber = safe(number);
  pdf.setTitle(`Invoice ${invoiceNumber}`);
  if (SELLER_NAME) pdf.setAuthor(safe(SELLER_NAME));

  // Work in integer minor units (e.g. cents) so totals don't drift.
  const rows = items.map((item) => ({
    name: safe(item.name ?? ''),
    minor: Math.round(item.price * 10 ** money.digits),
  }));
  const totalMinor = rows.reduce((sum, r) => sum + r.minor, 0);

  const nameColumnWidth = PAGE_WIDTH - 2 * MARGIN - PRICE_COLUMN_WIDTH - 10;
  const black = rgb(0, 0, 0);
  const grey = rgb(0.6, 0.6, 0.6);

  let page;
  let y;

  const drawRight = (text, x, yPos, f = font, size = FONT_SIZE) => {
    page.drawText(text, { x: x - f.widthOfTextAtSize(text, size), y: yPos, size, font: f, color: black });
  };
  const rule = (yPos) => {
    page.drawLine({
      start: { x: MARGIN, y: yPos },
      end: { x: PAGE_WIDTH - MARGIN, y: yPos },
      thickness: 0.5,
      color: grey,
    });
  };

  const newPage = () => {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - MARGIN;
    if (SELLER_NAME) {
      page.drawText(safe(SELLER_NAME), { x: MARGIN, y: y - 12, size: 12, font: bold, color: black });
      y -= 24;
    }
    page.drawText(`Invoice ${invoiceNumber}`, { x: MARGIN, y: y - 20, size: 20, font: bold, color: black });
    y -= 50;
    page.drawText('Item', { x: MARGIN, y, size: FONT_SIZE, font: bold, color: black });
    drawRight('Price', PAGE_WIDTH - MARGIN, y, bold);
    y -= 6;
    rule(y);
    y -= LINE_HEIGHT;
  };

  newPage();

  for (const row of rows) {
    if (y < MARGIN + LINE_HEIGHT * 3) newPage();
    const name = truncateToWidth(row.name, font, FONT_SIZE, nameColumnWidth);
    page.drawText(name, { x: MARGIN, y, size: FONT_SIZE, font, color: black });
    drawRight(money.format(row.minor), PAGE_WIDTH - MARGIN, y);
    y -= LINE_HEIGHT;
  }

  if (y < MARGIN + LINE_HEIGHT * 2) newPage();
  rule(y + LINE_HEIGHT - 6);
  y -= 4;
  page.drawText('Total', { x: MARGIN, y, size: 12, font: bold, color: black });
  drawRight(money.format(totalMinor), PAGE_WIDTH - MARGIN, y, bold, 12);

  return Buffer.from(await pdf.save());
}

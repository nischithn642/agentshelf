import ExcelJS from 'exceljs';

const pad = (n, len = 2) => String(n).padStart(len, '0');

// ExcelJS builds dates from the sheet's serial value in UTC, so read them back in UTC.
function formatDate(date) {
  if (Number.isNaN(date.getTime())) return null;
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function normalize(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return formatDate(value);
  if (typeof value !== 'object') return value;

  if ('formula' in value || 'sharedFormula' in value) return normalize(value.result);
  if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
  if ('hyperlink' in value) return normalize(value.text);
  if ('error' in value) return null;
  if ('text' in value) return normalize(value.text);
  return null;
}

export async function readSheet(bytes) {
  if (!Buffer.isBuffer(bytes) && !(bytes instanceof Uint8Array)) {
    throw new TypeError('readSheet expects a Buffer containing an .xlsx file');
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(bytes));
  } catch (err) {
    throw new Error(`Could not read .xlsx file: ${err.message}`, { cause: err });
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.actualRowCount === 0) return [];

  const headerRow = sheet.getRow(1);
  const columnCount = Math.max(headerRow.cellCount, sheet.columnCount);
  const headers = [];
  const seen = new Map();
  for (let col = 1; col <= columnCount; col++) {
    const raw = normalize(headerRow.getCell(col).value);
    let key = raw === null ? '' : String(raw).trim();
    if (key === '') {
      headers.push(null);
      continue;
    }
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count > 0) key = `${key}_${count + 1}`;
    headers.push(key);
  }

  const rows = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    if (!row.hasValues) continue;

    const record = {};
    let hasData = false;
    headers.forEach((key, i) => {
      if (key === null) return;
      let value = normalize(row.getCell(i + 1).value);
      if (typeof value === 'string' && value.trim() === '') value = null;
      if (value !== null) hasData = true;
      record[key] = value;
    });
    if (hasData) rows.push(record);
  }
  return rows;
}

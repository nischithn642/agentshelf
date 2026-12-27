import ExcelJS from 'exceljs';

const EXCEL_MAX_CELL_CHARS = 32767;

function columnsFor(rows) {
  const keys = new Set();
  for (const row of rows) {
    for (const key of Object.keys(row ?? {})) keys.add(key);
  }
  return [...keys];
}

function toCellValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'boolean') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  // Plain strings are written as text, never as formulas.
  return text.length > EXCEL_MAX_CELL_CHARS ? text.slice(0, EXCEL_MAX_CELL_CHARS) : text;
}

function addSheet(workbook, name, rows) {
  if (!Array.isArray(rows)) throw new TypeError(`${name.toLowerCase()} must be an array`);

  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  const columns = columnsFor(rows);
  if (columns.length === 0) return;

  sheet.columns = columns.map((key) => ({
    header: key,
    key,
    width: Math.min(Math.max(key.length + 2, 10), 50),
  }));
  sheet.getRow(1).font = { bold: true };

  for (const row of rows) {
    sheet.addRow(columns.map((key) => toCellValue(row?.[key])));
  }
}

export async function makeReport({ sales, costs } = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Finance Report';
  workbook.created = new Date();

  addSheet(workbook, 'Sales', sales ?? []);
  addSheet(workbook, 'Costs', costs ?? []);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

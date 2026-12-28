import { Buffer } from 'node:buffer';
import { readSheet as readExcelSheet } from 'read-excel-file/node';

function cellValue(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value ?? null;
}

export async function readSheet(bytes) {
  if (!Buffer.isBuffer(bytes)) {
    throw new TypeError('readSheet expects an .xlsx file as a Buffer.');
  }

  const rows = await readExcelSheet(bytes, 1, { trim: false });
  if (rows.length === 0) return [];

  const seen = new Set();
  const headers = Array.from(rows[0], (value) => {
    if (value == null || value === '') return null;
    const key = String(cellValue(value));
    if (seen.has(key)) {
      throw new Error(`Duplicate column header: ${JSON.stringify(key)}.`);
    }
    seen.add(key);
    return key;
  });

  const result = [];
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (row.every((value) => value == null || value === '')) continue;

    for (let column = 0; column < row.length; column += 1) {
      if (headers[column] == null && row[column] != null && row[column] !== '') {
        throw new Error(`Missing header for column ${column + 1} in row ${index + 1}.`);
      }
    }

    result.push(Object.fromEntries(
      headers.flatMap((key, column) =>
        key === null ? [] : [[key, cellValue(row[column])]]),
    ));
  }
  return result;
}

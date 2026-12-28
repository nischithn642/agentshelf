import ExcelJS from 'exceljs';

export async function makeReport({ sales, costs }) {
  const workbook = new ExcelJS.Workbook();

  for (const [name, rows] of [['Sales', sales], ['Costs', costs]]) {
    if (!Array.isArray(rows)) {
      throw new TypeError(`${name} must be an array of objects`);
    }

    const sheet = workbook.addWorksheet(name);
    const headers = rows.length ? Object.keys(rows[0]) : [];
    sheet.addRow(headers);

    for (const row of rows) {
      sheet.addRow(headers.map((key) => {
        const value = row[key];
        if (value == null) return null;
        if (typeof value === 'number' && !Number.isFinite(value)) {
          throw new TypeError(`${name}.${key} must be a finite number`);
        }
        if (value instanceof Date) return value;
        if (typeof value === 'object') return JSON.stringify(value);
        if (typeof value === 'bigint') return value.toString();
        return value;
      }));
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

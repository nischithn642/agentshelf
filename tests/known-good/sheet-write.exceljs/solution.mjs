import Excel from 'exceljs';
export async function makeReport({ sales, costs }) {
  const wb = new Excel.Workbook();
  for (const [name, rows] of [['Sales', sales], ['Costs', costs]]) {
    const s = wb.addWorksheet(name); const keys = Object.keys(rows[0] ?? {}); s.addRow(keys); for (const r of rows) s.addRow(keys.map((k) => r[k]));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

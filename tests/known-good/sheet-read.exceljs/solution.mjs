import Excel from 'exceljs';
export async function readSheet(bytes) {
  const wb = new Excel.Workbook(); await wb.xlsx.load(bytes); const rows = [];
  wb.worksheets[0].eachRow((r) => rows.push(r.values.slice(1)));
  const [keys, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] instanceof Date ? r[i].toISOString().slice(0, 10) : r[i]])));
}

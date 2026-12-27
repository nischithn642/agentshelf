import Papa from 'papaparse';
export const parseCsv = (text) => Papa.parse(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true }).data;

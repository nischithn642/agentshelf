const BOM = '﻿';

function parseRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const endRow = () => {
    row.push(field);
    field = '';
    // Skip blank lines (a row with a single empty, unquoted field).
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i++;
        }
      } else {
        field += ch;
        i++;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i++;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
      i++;
    } else if (ch === '\r') {
      endRow();
      i += text[i + 1] === '\n' ? 2 : 1;
    } else if (ch === '\n') {
      endRow();
      i++;
    } else {
      field += ch;
      i++;
    }
  }

  // Flush the last row unless the input ended with a line break.
  if (field !== '' || row.length > 0) endRow();

  return rows;
}

/**
 * Parse CSV text (as exported by Excel) into an array of objects keyed by the header row.
 *
 * @param {string} text
 * @param {{ delimiter?: string }} [options]
 * @returns {Record<string, string>[]}
 */
export function parseCsv(text, { delimiter = ',' } = {}) {
  if (typeof text !== 'string') {
    throw new TypeError('parseCsv expects a string');
  }
  if (text.startsWith(BOM)) text = text.slice(1);

  const rows = parseRows(text, delimiter);
  if (rows.length === 0) return [];

  const headers = rows[0].map((h) => h.trim());

  return rows.slice(1).map((values) =>
    // Object.fromEntries keeps headers like "__proto__" as plain own properties.
    Object.fromEntries(headers.map((h, idx) => [h, values[idx] ?? '']))
  );
}

/**
 * Parses an RFC 4180 CSV string (including Excel-exported UTF-8 CSVs)
 * into an array of objects keyed by the first non-empty row.
 *
 * @param {string} text
 * @returns {Array<Record<string, string>>}
 */
export function parseCsv(text) {
  if (typeof text !== "string" || text.length === 0) {
    return [];
  }

  // Strip UTF-8 BOM that Excel prepends to CSV files.
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];

  let row = [];
  let field = "";
  let inQuotes = false;
  let fieldWasQuoted = false;
  let i = 0;

  const pushRow = () => {
    const isEmptyLine =
      row.length === 0 && !fieldWasQuoted && field.trim() === "";

    if (!isEmptyLine) {
      row.push(field);
      rows.push(row);
    }

    row = [];
    field = "";
    fieldWasQuoted = false;
  };

  while (i < input.length) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      fieldWasQuoted = true;
      i += 1;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      fieldWasQuoted = false;
      i += 1;
    } else if (ch === "\r") {
      pushRow();
      i += input[i + 1] === "\n" ? 2 : 1;
    } else if (ch === "\n") {
      pushRow();
      i += 1;
    } else {
      field += ch;
      i += 1;
    }
  }

  if (field.length > 0 || row.length > 0 || fieldWasQuoted) {
    pushRow();
  }

  if (rows.length <= 1) {
    return [];
  }

  const headers = rows[0];
  const records = [];

  for (let r = 1; r < rows.length; r += 1) {
    const values = rows[r];
    const record = {};

    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      const value = c < values.length ? values[c] : "";

      if (key === "__proto__") {
        Object.defineProperty(record, key, {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      } else {
        record[key] = value;
      }
    }

    records.push(record);
  }

  return records;
}

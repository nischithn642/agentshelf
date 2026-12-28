export function parseCsv(text) {
  if (typeof text !== 'string') {
    throw new TypeError('CSV input must be a string');
  }

  const records = [];
  let headers;
  let row = [];
  let field = '';
  let state = 'unquoted';
  let rowStarted = false;
  let line = 1;

  function finishRow() {
    if (!rowStarted) return;
    row.push(field);
    if (headers === undefined) {
      headers = row;
    } else {
      if (row.length !== headers.length) {
        throw new SyntaxError(
          `CSV record ending at line ${line} has ${row.length} fields; expected ${headers.length}`,
        );
      }
      records.push(Object.fromEntries(headers.map((key, i) => [key, row[i]])));
    }
    row = [];
    field = '';
    state = 'unquoted';
    rowStarted = false;
  }

  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const char = text[i];

    if (state === 'quoted') {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          state = 'closed';
        }
      } else {
        field += char;
        if (char === '\n' || (char === '\r' && text[i + 1] !== '\n')) line++;
      }
      continue;
    }

    if (char === ',') {
      row.push(field);
      field = '';
      state = 'unquoted';
      rowStarted = true;
    } else if (char === '\r' || char === '\n') {
      finishRow();
      if (char === '\r' && text[i + 1] === '\n') i++;
      line++;
    } else if (state === 'closed') {
      throw new SyntaxError(`Unexpected character after closing quote at line ${line}`);
    } else if (char === '"') {
      if (field.length !== 0) {
        throw new SyntaxError(`Unexpected quote in unquoted field at line ${line}`);
      }
      state = 'quoted';
      rowStarted = true;
    } else {
      field += char;
      rowStarted = true;
    }
  }

  if (state === 'quoted') {
    throw new SyntaxError(`Unterminated quoted field at line ${line}`);
  }
  finishRow();
  return records;
}

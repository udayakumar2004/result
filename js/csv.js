/**
 * Small, dependency-free CSV reader.
 * Supports quoted fields, commas and newlines inside quotes, escaped quotes,
 * CRLF/LF line endings, and UTF-8 or Windows-1252 encoded files.
 */

export class CsvParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CsvParseError';
  }
}

/**
 * Decode CSV bytes produced by Excel.
 * UTF-8 (with or without BOM) is preferred; files saved as "CSV (Comma
 * delimited)" on Windows are often Windows-1252, so fall back to that.
 *
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {string}
 */
export function decodeCsvBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);

  try {
    return new TextDecoder('utf-8', { fatal: true })
      .decode(bytes)
      .replace(/^\uFEFF/, '');
  } catch {
    // Not valid UTF-8. Excel's Windows CSV export commonly uses Windows-1252.
  }

  try {
    return new TextDecoder('windows-1252').decode(bytes);
  } catch {
    // Last-resort fallback for very old environments without windows-1252.
    let output = '';
    for (let i = 0; i < bytes.length; i += 1) {
      output += String.fromCharCode(bytes[i]);
    }
    return output;
  }
}

/**
 * Parse CSV text into a two-dimensional array of strings.
 *
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  if (typeof text !== 'string') {
    throw new CsvParseError('CSV input must be text.');
  }

  const source = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < source.length) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }

      field += char;
      i += 1;
      continue;
    }

    if (char === '"' && field === '') {
      inQuotes = true;
      i += 1;
      continue;
    }

    if (char === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }

    if (char === '\r' || char === '\n') {
      if (char === '\r' && source[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
      continue;
    }

    field += char;
    i += 1;
  }

  if (inQuotes) {
    throw new CsvParseError('CSV contains an unterminated quoted field.');
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

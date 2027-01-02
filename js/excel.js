/**
 * Excel workbook support (.xlsx / .xls).
 *
 * SheetJS is vendored in vendor/xlsx.full.min.js and loaded lazily only when
 * the manifest contains an Excel file, so CSV-only folders do not download
 * the spreadsheet library. Every worksheet that matches the consolidated
 * result layout is parsed as a separate class result set.
 */

import { ResultDataError, parseResultRows } from './results.js';

export const SHEETJS_URL = new URL('../vendor/xlsx.full.min.js', import.meta.url).href;

let sheetJsPromise = null;

function isSheetJsLibrary(value) {
  return Boolean(
    value
    && typeof value.read === 'function'
    && value.utils
    && typeof value.utils.sheet_to_json === 'function',
  );
}

function defaultLoadScript(src, globalObject) {
  return new Promise((resolve, reject) => {
    const doc = globalObject.document;
    if (!doc || !doc.head) {
      reject(new Error('A browser document is required to load the spreadsheet library.'));
      return;
    }

    const existing = doc.querySelector('script[data-sheetjs]');
    if (existing) {
      if (isSheetJsLibrary(globalObject.XLSX)) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('The local spreadsheet library could not be loaded.')), { once: true });
      return;
    }

    const script = doc.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.sheetjs = 'true';
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener('error', () => reject(new Error('The local spreadsheet library could not be loaded.')), { once: true });
    doc.head.appendChild(script);
  });
}

/**
 * Load the local SheetJS bundle once, on first use.
 *
 * @param {object} [options]
 * @param {object} [options.globalObject] Injectable for tests
 * @param {(src: string, globalObject: object) => Promise<void>} [options.loadScriptImpl] Injectable for tests
 */
export async function ensureSheetJs({
  globalObject = globalThis,
  loadScriptImpl = defaultLoadScript,
} = {}) {
  if (isSheetJsLibrary(globalObject.XLSX)) {
    return globalObject.XLSX;
  }

  if (!sheetJsPromise) {
    sheetJsPromise = Promise.resolve(loadScriptImpl(SHEETJS_URL, globalObject))
      .then(() => {
        if (!isSheetJsLibrary(globalObject.XLSX)) {
          throw new Error('The local spreadsheet library did not initialise correctly.');
        }
        return globalObject.XLSX;
      })
      .catch((error) => {
        sheetJsPromise = null;
        const detail = error && error.message ? error.message : String(error);
        throw new ResultDataError(
          `The spreadsheet reader could not be loaded (${detail}).`,
          'EXCEL_LIBRARY_UNAVAILABLE',
        );
      });
  }

  return sheetJsPromise;
}

function resolveLibrary(XLSX, sourceName) {
  if (!isSheetJsLibrary(XLSX)) {
    throw new ResultDataError(
      `The spreadsheet reader is not available for "${sourceName}".`,
      'EXCEL_LIBRARY_UNAVAILABLE',
      { source: sourceName },
    );
  }
  return XLSX;
}

/**
 * Parse every valid result worksheet in an Excel workbook.
 *
 * Sheets without the expected result header (cover pages, instructions, notes)
 * are ignored. A worksheet that has the result header but is malformed causes
 * the workbook to be rejected, rather than silently dropping a class.
 *
 * @param {ArrayBuffer|Uint8Array} input Workbook bytes
 * @param {string} [sourceName] File name used in errors and JSON source labels
 * @param {object} [options]
 * @param {object} [options.xlsx] Injectable SheetJS object (mainly for tests)
 * @returns {Promise<Array<object>>} One parsed result set per valid sheet
 */
export async function parseResultWorkbook(input, sourceName = 'workbook.xlsx', { xlsx } = {}) {
  if (!input) {
    throw new ResultDataError(`Excel workbook "${sourceName}" is empty.`, 'EXCEL_READ_ERROR', { source: sourceName });
  }

  const XLSX = resolveLibrary(xlsx || await ensureSheetJs(), sourceName);
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);

  let workbook;
  try {
    workbook = XLSX.read(bytes, { type: 'array', cellDates: false });
  } catch (error) {
    const detail = error && error.message ? error.message : String(error);
    throw new ResultDataError(
      `Could not read Excel workbook "${sourceName}": ${detail}`,
      'EXCEL_READ_ERROR',
      { source: sourceName },
    );
  }

  const sheetNames = workbook && Array.isArray(workbook.SheetNames) ? workbook.SheetNames : [];
  if (sheetNames.length === 0) {
    throw new ResultDataError(
      `Excel workbook "${sourceName}" contains no worksheets.`,
      'EXCEL_READ_ERROR',
      { source: sourceName },
    );
  }

  const parsedSheets = [];
  const issues = [];

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets ? workbook.Sheets[sheetName] : undefined;
    if (!sheet) {
      continue;
    }

    const label = `${sourceName} [${sheetName}]`;
    let rows;
    try {
      rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
      });
    } catch (error) {
      const detail = error && error.message ? error.message : String(error);
      issues.push({
        sheetName,
        error: new ResultDataError(`Could not read worksheet "${sheetName}": ${detail}`, 'INVALID_SHEET', { source: label }),
      });
      continue;
    }

    try {
      const parsed = parseResultRows(rows, label);
      // A valid header with no student rows is a template/example sheet, not a class.
      if (parsed.students.size > 0) {
        parsedSheets.push(parsed);
      }
    } catch (error) {
      if (error instanceof ResultDataError && error.code === 'MISSING_HEADER') {
        // Cover, instructions or notes sheet — not a result table.
        continue;
      }
      issues.push({ sheetName, error });
    }
  }

  if (issues.length > 0) {
    const first = issues[0];
    const message = first.error instanceof Error ? first.error.message : String(first.error);
    const code = first.error && first.error.code ? first.error.code : 'INVALID_SHEET';
    throw new ResultDataError(
      `Excel workbook "${sourceName}" has a problem in worksheet "${first.sheetName}": ${message}`,
      code,
      { source: sourceName, issues },
    );
  }

  if (parsedSheets.length === 0) {
    throw new ResultDataError(
      `Excel workbook "${sourceName}" does not contain a usable result sheet. Check that a worksheet has "Register Number", "Name of the Student" and subject columns.`,
      'NO_RESULT_SHEET',
      { source: sourceName },
    );
  }

  return parsedSheets;
}

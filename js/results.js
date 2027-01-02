/**
 * Reads the college's consolidated result CSV layout:
 *
 *   Academic Year ...
 *   Consolidated Result and Grade Details
 *   Department of ...
 *
 *   S.No | Register Number | Name of the Student | <Subject 1> (5 cols) | <Subject 2> (5 cols) ...
 *        |                   |                     | Internal | External | Total | Result | Grade | ...
 *   1    | ...               | ...                 | ...      | ...      | ...   | ...    | ...   | ...
 *
 * Only the fields needed by the result statement are kept on each subject:
 * subject code, subject title, grade and result. Mark values (internal,
 * external and total) are never stored in the UI model or rendered.
 */

import { parseCsv } from './csv.js';

export class ResultDataError extends Error {
  constructor(message, code = 'RESULT_DATA_ERROR', details = undefined) {
    super(message);
    this.name = 'ResultDataError';
    this.code = code;
    this.details = details;
  }
}

const BLOCK_WIDTH = 5;
const BLOCK_LABELS = ['internal mark', 'external mark', 'total', 'result', 'grade'];

const HEADER_ALIASES = {
  sno: new Set(['sno', 'serial no', 'serial number', 'sl no', 'slno']),
  register: new Set(['register number', 'register no', 'reg no', 'roll number', 'roll no']),
  name: new Set(['name of the student', 'student name', 'name of student', 'name']),
};

/** Trim and clean a single CSV cell for display. */
export function normalizeCell(value) {
  return String(value ?? '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .trim();
}

/** Normalize a header/label for comparisons only. */
function normalizeLabel(value) {
  return normalizeCell(value)
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ');
}

/** Register numbers are identifiers, never numbers. Keep leading zeros. */
export function normalizeRegisterNo(value) {
  return normalizeCell(value).replace(/\s+/g, ' ').toUpperCase();
}

/** Excel turns long register numbers into values such as 2.61052E+13. */
export function isScientificNotation(value) {
  return /^[+-]?\d+(?:\.\d+)?\s*e\s*[+-]?\d+$/i.test(normalizeCell(value));
}

/**
 * "26PCMA11 Group Theory" -> { code: "26PCMA11", title: "Group Theory" }
 * If no course code can be identified, the whole text is used as the title.
 */
export function parseSubjectHeading(value) {
  const heading = normalizeCell(value).replace(/\s+/g, ' ');
  if (!heading) {
    return { code: '', title: '' };
  }

  const match = heading.match(/^(\S*\d\S*)\s+(.+)$/);
  if (match) {
    return { code: match[1], title: match[2] };
  }

  return { code: '', title: heading };
}

function isBlankRow(row) {
  return !row || row.every((cell) => normalizeCell(cell) === '');
}

function firstNonEmptyCell(row) {
  return (row || []).map(normalizeCell).find((cell) => cell !== '') || '';
}

function findHeaderRow(rows) {
  for (let r = 0; r < rows.length; r += 1) {
    const labels = rows[r].map(normalizeLabel);
    const sno = labels.findIndex((label) => HEADER_ALIASES.sno.has(label));
    const register = labels.findIndex((label) => HEADER_ALIASES.register.has(label));
    const name = labels.findIndex((label) => HEADER_ALIASES.name.has(label));

    if (register !== -1 && name !== -1) {
      return {
        headerIndex: r,
        base: {
          sno,
          register,
          name,
          lastBase: Math.max(register, name, sno === -1 ? 0 : sno),
        },
      };
    }
  }

  return null;
}

function findNextNonBlankRow(rows, startIndex) {
  for (let r = startIndex; r < rows.length; r += 1) {
    if (!isBlankRow(rows[r])) {
      return r;
    }
  }
  return -1;
}

function readMetadata(rows, headerIndex) {
  const lines = [];
  for (let r = 0; r < headerIndex; r += 1) {
    const line = firstNonEmptyCell(rows[r]);
    if (line) {
      lines.push(line);
    }
  }

  const meta = {
    academicYear: '',
    title: '',
    department: '',
    lines,
  };

  for (const line of lines) {
    if (/^academic\s+year\b/i.test(line)) {
      meta.academicYear = line;
    } else if (/^(department|dept)\b/i.test(line)) {
      meta.department = line;
    } else if (!meta.title) {
      meta.title = line;
    }
  }

  return meta;
}

function readSubjectBlocks(headingRow, subheaderRow, base) {
  const blocks = [];
  const columnCount = Math.max(headingRow.length, subheaderRow.length);

  for (let col = base.lastBase + 1; col < columnCount; col += 1) {
    const heading = normalizeCell(headingRow[col]);
    if (!heading) {
      continue;
    }

    const { code, title } = parseSubjectHeading(heading);
    blocks.push({
      heading,
      code,
      title,
      start: col,
    });
  }

  if (blocks.length === 0) {
    throw new ResultDataError(
      'No subject columns were found in the CSV header.',
      'NO_SUBJECTS',
    );
  }

  blocks.forEach((block, index) => {
    const nextStart = index + 1 < blocks.length
      ? blocks[index + 1].start
      : block.start + BLOCK_WIDTH;

    if (nextStart - block.start !== BLOCK_WIDTH) {
      throw new ResultDataError(
        `Subject "${block.heading}" does not occupy exactly ${BLOCK_WIDTH} columns.`,
        'UNSUPPORTED_LAYOUT',
        { subject: block.heading, start: block.start, nextStart },
      );
    }

    const labels = [];
    for (let offset = 0; offset < BLOCK_WIDTH; offset += 1) {
      const label = normalizeLabel(subheaderRow[block.start + offset]);
      if (label !== BLOCK_LABELS[offset]) {
        throw new ResultDataError(
          `Unexpected subheader for subject "${block.heading}". Expected "${BLOCK_LABELS[offset]}", found "${label || '(blank)'}".`,
          'UNSUPPORTED_LAYOUT',
          { subject: block.heading, column: block.start + offset, expected: BLOCK_LABELS[offset], found: label },
        );
      }
      labels.push(label);
    }

    block.columns = {
      internal: block.start,
      external: block.start + 1,
      total: block.start + 2,
      result: block.start + 3,
      grade: block.start + 4,
    };
  });

  return blocks;
}

/**
 * Parse a two-dimensional array of cells from any source (CSV or an Excel
 * worksheet) into a lookup-able result set.
 *
 * @param {string[][]} rows
 * @param {string} [sourceName] file/sheet name used in error messages
 */
export function parseResultRows(rows, sourceName = 'result.csv') {
  if (!Array.isArray(rows)) {
    throw new ResultDataError('Result rows must be an array.', 'INVALID_ROWS', { source: sourceName });
  }

  const found = findHeaderRow(rows);
  if (!found) {
    throw new ResultDataError(
      'Result sheet header is missing "Register Number" or "Name of the Student".',
      'MISSING_HEADER',
      { source: sourceName },
    );
  }

  const { headerIndex, base } = found;
  const subheaderIndex = findNextNonBlankRow(rows, headerIndex + 1);
  const headerRow = rows[headerIndex];

  if (subheaderIndex === -1) {
    throw new ResultDataError(
      'Result sheet is missing the subject subheader row.',
      'MISSING_SUBHEADER',
      { source: sourceName },
    );
  }

  const meta = readMetadata(rows, headerIndex);
  const blocks = readSubjectBlocks(headerRow, rows[subheaderIndex], base);
  const students = new Map();
  let hasInexactRegisters = false;

  for (let r = subheaderIndex + 1; r < rows.length; r += 1) {
    const row = rows[r] || [];
    if (isBlankRow(row)) {
      continue;
    }

    const subjects = [];
    for (const block of blocks) {
      const grade = normalizeCell(row[block.columns.grade]);
      const result = normalizeCell(row[block.columns.result]);

      // A subject belongs to this student only when at least one of the
      // displayed values is present. Blank elective blocks are skipped.
      // Mark columns are deliberately not read into the UI model.
      if (!grade && !result) {
        continue;
      }

      subjects.push({
        code: block.code,
        title: block.title,
        grade,
        result,
      });
    }

    // Ignore footer/note lines that contain no subject data.
    if (subjects.length === 0) {
      continue;
    }

    const rawRegister = normalizeCell(row[base.register]);
    const name = normalizeCell(row[base.name]);

    if (!rawRegister || !name) {
      throw new ResultDataError(
        `Row ${r + 1} has subject data but is missing a register number or student name.`,
        'MALFORMED_ROW',
        { row: r + 1, source: sourceName },
      );
    }

    const registerKey = normalizeRegisterNo(rawRegister);
    const inexact = isScientificNotation(rawRegister);
    if (inexact) {
      hasInexactRegisters = true;
    }

    const record = Object.freeze({
      registerNo: rawRegister,
      registerKey,
      name,
      subjects: Object.freeze(subjects.map((subject) => Object.freeze(subject))),
      meta: Object.freeze({ ...meta }),
      source: sourceName,
      rowNumber: r + 1,
      inexactRegister: inexact,
    });

    const existing = students.get(registerKey);
    if (existing) {
      existing.push(record);
    } else {
      students.set(registerKey, [record]);
    }
  }

  return {
    source: sourceName,
    meta,
    blocks: blocks.map((block) => ({ code: block.code, title: block.title })),
    students,
    hasInexactRegisters,
  };
}

/**
 * Parse one consolidated result CSV into a lookup-able result set.
 *
 * @param {string} text CSV text
 * @param {string} [sourceName] file path used in error messages
 */
export function parseResultCsv(text, sourceName = 'result.csv') {
  return parseResultRows(parseCsv(text), sourceName);
}

function metaFingerprint(meta) {
  return [meta.academicYear, meta.title, meta.department]
    .map((value) => normalizeRegisterNo(value))
    .join('\u0001');
}

function studentNameKey(name) {
  return normalizeCell(name).replace(/\s+/g, ' ').toUpperCase();
}

function subjectIdentity(subject) {
  return normalizeCell(subject.code || subject.title).replace(/\s+/g, ' ').toUpperCase();
}

/**
 * Combine one row per file for the same student. This lets subjects be split
 * across CSVs with the same header metadata, but only when the name matches
 * and every file contributes distinct subjects. Anything uncertain is treated
 * as ambiguous rather than showing a partial or blended result.
 */
function mergeAcrossFiles(records) {
  const base = records[0];
  const nameKey = studentNameKey(base.name);
  const fingerprint = metaFingerprint(base.meta || {});
  const seenSubjects = new Set();
  const subjects = [];

  for (const record of records) {
    if (studentNameKey(record.name) !== nameKey) {
      return null;
    }
    if (metaFingerprint(record.meta || {}) !== fingerprint) {
      return null;
    }

    for (const subject of record.subjects) {
      const identity = subjectIdentity(subject);
      if (!identity || seenSubjects.has(identity)) {
        return null;
      }
      seenSubjects.add(identity);
      subjects.push(subject);
    }
  }

  return Object.freeze({
    ...base,
    subjects: Object.freeze(subjects),
    source: records.map((record) => record.source).join(', '),
  });
}

/**
 * Find exactly one student across the parsed CSV files.
 *
 * @param {Array<ReturnType<typeof parseResultCsv>>} parsedFiles
 * @param {string} registerInput
 * @returns {{status:'ok', student:object}|{status:'empty'|'not-found'|'ambiguous'|'data-error', reason?:string}}
 */
export function lookupStudent(parsedFiles, registerInput) {
  const key = normalizeRegisterNo(registerInput);
  if (!key) {
    return { status: 'empty' };
  }

  if (!Array.isArray(parsedFiles) || parsedFiles.length === 0) {
    return { status: 'data-error', reason: 'no-data' };
  }

  const matches = [];
  let hasInexactRegisters = false;

  for (const parsed of parsedFiles) {
    if (parsed.hasInexactRegisters) {
      hasInexactRegisters = true;
    }
    const records = parsed.students.get(key) || [];

    // The same register number appearing more than once inside one file is
    // never safe to resolve automatically.
    if (records.length > 1) {
      return { status: 'ambiguous' };
    }
    if (records.length === 1) {
      matches.push(records[0]);
    }
  }

  if (matches.length === 1) {
    return { status: 'ok', student: matches[0] };
  }

  if (matches.length > 1) {
    const merged = mergeAcrossFiles(matches);
    return merged ? { status: 'ok', student: merged } : { status: 'ambiguous' };
  }

  if (hasInexactRegisters) {
    // Some identifiers in the data were rounded by Excel. A full register
    // number cannot be matched against them, so "not found" would mislead.
    return { status: 'data-error', reason: 'inexact-register' };
  }

  return { status: 'not-found' };
}

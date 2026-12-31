import { CONFIG } from './config.js';
import { loadResultFiles } from './loader.js';
import { lookupStudent } from './results.js';

const HOME_TITLE = document.title;

const els = {
  lookupView: document.getElementById('lookup-view'),
  resultView: document.getElementById('result-view'),
  resultContent: document.getElementById('result-content'),
  template: document.getElementById('result-template'),
  form: document.getElementById('lookup-form'),
  input: document.getElementById('register-number'),
  label: document.querySelector('label[for="register-number"]'),
  submit: document.getElementById('lookup-submit'),
  submitText: document.querySelector('#lookup-submit .btn-text'),
  fieldError: document.getElementById('register-error'),
  notice: document.getElementById('lookup-notice'),
  print: document.getElementById('print-result'),
  newSearch: document.getElementById('new-search'),
};

const state = {
  loading: false,
};

function init() {
  if (CONFIG.lookupLabel) {
    els.label.textContent = CONFIG.lookupLabel;
  }
  if (CONFIG.lookupPlaceholder) {
    els.input.placeholder = CONFIG.lookupPlaceholder;
  }

  els.form.addEventListener('submit', handleSubmit);
  els.input.addEventListener('input', () => {
    if (!els.fieldError.hidden) {
      clearFieldError();
    }
    if (!els.notice.hidden) {
      hideNotice();
    }
  });
  els.print.addEventListener('click', () => window.print());
  els.newSearch.addEventListener('click', resetToLookup);
}

function setLoading(isLoading) {
  state.loading = isLoading;
  els.submit.disabled = isLoading;
  els.form.classList.toggle('is-loading', isLoading);
  els.form.setAttribute('aria-busy', String(isLoading));
  els.submitText.textContent = isLoading ? 'Checking...' : 'View Result';
}

function clearFieldError() {
  els.fieldError.textContent = '';
  els.fieldError.hidden = true;
  els.input.removeAttribute('aria-invalid');
}

function showFieldError(message) {
  els.fieldError.textContent = message;
  els.fieldError.hidden = false;
  els.input.setAttribute('aria-invalid', 'true');
  els.input.focus();
}

function hideNotice() {
  els.notice.hidden = true;
  els.notice.replaceChildren();
  els.notice.className = 'notice';
}

function showNotice(kind, heading, message) {
  const title = document.createElement('strong');
  title.textContent = heading;
  const detail = document.createElement('p');
  detail.textContent = message;

  els.notice.replaceChildren(title, detail);
  els.notice.className = `notice notice--${kind}`;
  els.notice.hidden = false;
}

async function handleSubmit(event) {
  event.preventDefault();

  if (state.loading) {
    return;
  }

  clearFieldError();
  hideNotice();

  const registerNo = els.input.value.trim();
  if (!registerNo) {
    showFieldError('Please enter your register number.');
    return;
  }

  setLoading(true);

  try {
    // Fetch the manifest and every class CSV fresh on each lookup.
    const { parsedFiles, failedFiles, ignoredFiles } = await loadResultFiles({
      manifestUrl: CONFIG.resultsManifest,
      baseUrl: document.baseURI,
    });

    ignoredFiles.forEach((name) => {
      console.warn(`[Result Portal] Ignored invalid or duplicate manifest entry: ${name}`);
    });

    failedFiles.forEach(({ name, error }) => {
      console.error(`[Result Portal] Skipped class file "${name}":`, error);
    });

    const lookup = lookupStudent(parsedFiles, registerNo);

    if (lookup.status === 'ok') {
      // A clear match is displayed even if another class file failed to load.
      els.input.value = '';
      showResult(lookup.student);
      return;
    }

    if (lookup.status === 'ambiguous') {
      showNotice(
        'warning',
        'Result not displayed',
        'More than one student record matches this register number, so the result cannot be shown. Please contact the exam cell.',
      );
    } else if (failedFiles.length > 0) {
      // A missing/malformed class file means a complete search was not possible,
      // so "No result found" would be misleading.
      showNotice(
        'warning',
        'Result unavailable',
        'Some class result files could not be loaded, so a complete check was not possible. Please try again in a moment or contact the exam cell.',
      );
    } else if (lookup.status === 'not-found') {
      showNotice(
        'warning',
        'No result found',
        'No student record was found for this register number. Check the number and try again.',
      );
    } else {
      showNotice(
        'warning',
        'Result unavailable',
        'A result for this register number could not be retrieved. Please check the number and try again, or contact the exam cell.',
      );
    }

    els.input.focus();
  } catch (error) {
    console.error('[Result Portal] Lookup failed:', error);
    showNotice(
      'error',
      'Results temporarily unavailable',
      'We could not load the result data right now. Please try again in a moment.',
    );
  } finally {
    setLoading(false);
  }
}

/* ---------- Result rendering (DOM APIs + textContent only) ---------- */

function setAllFields(root, fieldName, value) {
  root.querySelectorAll(`[data-field="${fieldName}"]`).forEach((element) => {
    element.textContent = value;
  });
}

function setOptionalField(root, fieldName, value) {
  root.querySelectorAll(`[data-field="${fieldName}"]`).forEach((element) => {
    element.textContent = value;
    element.hidden = !value;
  });
}

function createCell(text, className, tagName = 'td') {
  const cell = document.createElement(tagName);
  if (className) {
    cell.className = className;
  }
  cell.textContent = text;
  return cell;
}

function toneForResult(value) {
  const key = String(value || '').trim().toLowerCase();

  if (/^(pass|passed|p)$/.test(key)) {
    return 'pass';
  }

  if (/^(fail|failed|f|ra|ar|re[\s-]*appear)$/.test(key)) {
    return 'fail';
  }

  return 'neutral';
}

function createCodeCell(code) {
  const cell = document.createElement('td');
  cell.className = 'cell-code';
  const span = document.createElement('span');
  span.className = 'subject-code';
  span.textContent = code || '\u2014';
  cell.append(span);
  return cell;
}

function createGradeCell(grade) {
  const cell = document.createElement('td');
  cell.className = 'cell-grade';
  const span = document.createElement('span');
  const tone = toneForResult(grade);
  span.className = `grade-chip${tone === 'fail' ? ' is-fail' : ''}`;
  span.textContent = grade || '\u2014';
  cell.append(span);
  return cell;
}

function createResultCell(result) {
  const cell = document.createElement('td');
  cell.className = 'cell-result';
  const tone = toneForResult(result);
  if (tone === 'neutral') {
    cell.textContent = result || '\u2014';
  } else {
    const span = document.createElement('span');
    span.className = `result-badge is-${tone}`;
    span.textContent = result;
    cell.append(span);
  }
  return cell;
}

function fillStatement(statement, student) {
  const meta = student.meta || {};

  setOptionalField(statement, 'academic-year', meta.academicYear || '');
  setAllFields(statement, 'result-title', meta.title || 'Consolidated Result and Grade Details');
  setAllFields(statement, 'register', student.registerNo);
  setAllFields(statement, 'name', student.name);
  setAllFields(statement, 'disclaimer', CONFIG.disclaimer || '');

  const department = meta.department || '';
  const departmentMeta = statement.querySelector('.statement-dept');
  departmentMeta.textContent = department;
  departmentMeta.hidden = !department;

  const departmentDetail = statement.querySelector('[data-detail="department"]');
  const departmentValue = departmentDetail.querySelector('[data-field="department"]');
  departmentValue.textContent = department;
  departmentDetail.hidden = !department;

  const caption = statement.querySelector('caption');
  caption.textContent = `Subject-wise result for ${student.name}`;

  const tbody = statement.querySelector('[data-rows]');
  tbody.replaceChildren();

  student.subjects.forEach((subject, index) => {
    const row = document.createElement('tr');

    row.append(
      createCell(String(index + 1), 'cell-sno'),
      createCodeCell(subject.code),
      createCell(subject.title, 'cell-title'),
      createGradeCell(subject.grade),
      createResultCell(subject.result),
    );

    tbody.append(row);
  });
}

function showResult(student) {
  els.resultContent.replaceChildren();

  const fragment = els.template.content.cloneNode(true);
  const statement = fragment.querySelector('.statement');
  fillStatement(statement, student);
  els.resultContent.append(fragment);

  els.lookupView.hidden = true;
  els.resultView.hidden = false;
  document.body.classList.add('showing-result');
  document.title = `${student.name} | Result | JP College of Arts and Science`;

  window.scrollTo(0, 0);
  const heading = document.getElementById('statement-heading');
  if (heading) {
    heading.focus({ preventScroll: true });
  }
}

function resetToLookup() {
  els.resultContent.replaceChildren();
  els.resultView.hidden = true;
  els.lookupView.hidden = false;
  document.body.classList.remove('showing-result');
  document.title = HOME_TITLE;

  els.form.reset();
  clearFieldError();
  hideNotice();
  setLoading(false);

  window.scrollTo(0, 0);
  els.input.focus({ preventScroll: true });
}

init();

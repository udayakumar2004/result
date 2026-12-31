/**
 * Loads every result CSV listed in the generated manifest.
 *
 * Folder auto-discovery is not possible on a normal static website, so
 * update-results.bat writes results/index.json. At lookup time this module
 * fetches that manifest fresh and then fetches every CSV in parallel.
 *
 * One broken or missing class file never prevents other class files from
 * being searched. Failures are returned to the caller for diagnostics.
 */

import { decodeCsvBytes } from './csv.js';
import { parseResultCsv } from './results.js';

/**
 * A manifest entry must be a plain .csv filename (not a path).
 * The manifest itself is under our control, but this keeps a typo or a
 * hand-edited entry such as "../secret.csv" from requesting anything outside
 * the results folder.
 */
export function isSafeCsvFilename(name) {
  return (
    typeof name === 'string'
    && name.length > 0
    && name.length <= 200
    && name === name.trim()
    && /\.csv$/i.test(name)
    && !/[\\/\0]/.test(name)
    && name !== '.'
    && name !== '..'
  );
}

function defaultCacheBuster() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function fetchOk(url, fetchImpl, label) {
  let response;
  try {
    response = await fetchImpl(url.toString(), {
      cache: 'no-store',
      headers: { Accept: 'text/csv,text/plain;q=0.9,application/json;q=0.8,*/*;q=0.1' },
    });
  } catch (error) {
    const detail = error && error.message ? error.message : String(error);
    throw new Error(`Could not fetch "${label}" (${detail}).`);
  }

  if (!response || !response.ok) {
    throw new Error(`Could not fetch "${label}" (HTTP ${response ? response.status : 'unknown'}).`);
  }

  return response;
}

/**
 * Fetch and parse the manifest plus every CSV it lists.
 *
 * @param {object} options
 * @param {string} options.manifestUrl Path/URL of index.json, e.g. "./results/index.json"
 * @param {string} options.baseUrl URL of the page, used to resolve relative paths
 * @param {typeof fetch} [options.fetchImpl] Injectable for tests
 * @param {() => string} [options.cacheBuster] Injectable for tests
 * @returns {Promise<{
 *   parsedFiles: Array<object>,
 *   failedFiles: Array<{name: string, error: Error}>,
 *   ignoredFiles: string[],
 *   listedFiles: string[]
 * }>}
 */
export async function loadResultFiles({
  manifestUrl,
  baseUrl,
  fetchImpl = globalThis.fetch.bind(globalThis),
  cacheBuster = defaultCacheBuster,
} = {}) {
  if (!manifestUrl) {
    throw new Error('No results manifest URL is configured.');
  }

  const manifest = new URL(manifestUrl, baseUrl);
  manifest.searchParams.set('_', cacheBuster());

  const manifestResponse = await fetchOk(manifest, fetchImpl, manifestUrl);
  let payload;
  try {
    payload = await manifestResponse.json();
  } catch {
    throw new Error(`The results manifest "${manifestUrl}" is not valid JSON.`);
  }

  if (!payload || !Array.isArray(payload.files)) {
    throw new Error(`The results manifest "${manifestUrl}" must contain a "files" list.`);
  }

  const listedFiles = [];
  const ignoredFiles = [];
  const seen = new Set();

  for (const rawName of payload.files) {
    const name = typeof rawName === 'string' ? rawName : String(rawName);
    const key = name.toLowerCase();

    if (!isSafeCsvFilename(rawName) || seen.has(key)) {
      ignoredFiles.push(name);
      continue;
    }

    seen.add(key);
    listedFiles.push(rawName);
  }

  if (listedFiles.length === 0) {
    throw new Error('The results manifest does not list any usable CSV files.');
  }

  const folderUrl = new URL('./', manifest);

  const outcomes = await Promise.allSettled(
    listedFiles.map(async (name) => {
      const csvUrl = new URL(encodeURIComponent(name), folderUrl);
      csvUrl.searchParams.set('_', cacheBuster());

      try {
        const response = await fetchOk(csvUrl, fetchImpl, name);
        const bytes = await response.arrayBuffer();
        return parseResultCsv(decodeCsvBytes(bytes), name);
      } catch (error) {
        const wrapped = error instanceof Error ? error : new Error(String(error));
        wrapped.message = `${name}: ${wrapped.message}`;
        throw wrapped;
      }
    }),
  );

  const parsedFiles = [];
  const failedFiles = [];

  outcomes.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') {
      parsedFiles.push(outcome.value);
    } else {
      failedFiles.push({
        name: listedFiles[index],
        error: outcome.reason instanceof Error ? outcome.reason : new Error(String(outcome.reason)),
      });
    }
  });

  if (parsedFiles.length === 0) {
    const firstError = failedFiles[0] ? failedFiles[0].error.message : 'unknown error';
    throw new Error(`None of the listed result CSV files could be loaded. First error: ${firstError}`);
  }

  return { parsedFiles, failedFiles, ignoredFiles, listedFiles };
}

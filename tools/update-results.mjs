#!/usr/bin/env node
/**
 * Refreshes results/index.json from the CSV and Excel files in results/.
 *
 * Static hosting cannot list a folder, so the portal reads this generated
 * manifest. Run this after adding, renaming or removing any class result file
 * (.csv, .xlsx or .xls):
 *
 *   node tools/update-results.mjs       (or double-click update-results.bat)
 *
 * This is a development/upload helper only. The website itself remains
 * plain HTML, CSS and JavaScript.
 */

import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(scriptDir, '..');
const resultsDir = path.join(projectDir, 'results');
const manifestPath = path.join(resultsDir, 'index.json');

async function main() {
  let entries;
  try {
    entries = await readdir(resultsDir, { withFileTypes: true });
  } catch (error) {
    throw new Error(`Could not read the results folder at ${resultsDir}: ${error.message}`);
  }

  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => (
      /\.(csv|xlsx|xls)$/i.test(name)
      && !name.startsWith('.')
      && !name.startsWith('~$')
    ))
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true }));

  const manifest = { files };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(`Updated results/index.json with ${files.length} file${files.length === 1 ? '' : 's'}.`);
  if (files.length === 0) {
    console.log('No .csv, .xlsx or .xls files were found in results/. The portal will show "Results temporarily unavailable" until one is added.');
  } else {
    for (const file of files) {
      console.log(`  - ${file}`);
    }
  }
}

main().catch((error) => {
  console.error(`Could not update results/index.json: ${error.message}`);
  process.exitCode = 1;
});

# JP College Result Publication Portal

A static result lookup portal for **JP College of Arts and Science, Tenkasi**, built with plain **HTML, CSS and JavaScript**. There is no backend, database, framework, build step or runtime dependency.

Students enter their register number and see a PDF-style consolidated result statement containing only:

- Register Number and Name of the Student
- Department and Academic Year (from that student's CSV)
- Subject serial number, subject code, subject title, grade and result
- **End of the Statement**, followed by the grading key (percentage range, letter grade, grade point and performance), the official disclaimer note, and the result-status hints (P, WW, MM, RA, AA)
- College letterhead and print button

No student marks of any kind — internal, external or total — are displayed or stored by the page. The grading key's percentage ranges are a fixed reference legend only; grades shown for a student are never recalculated from it. The legend is reproduced as requested even though it differs from the grades in the current CSV (for example, the CSV has `97 → O`, while the legend lists 90–100 as `O+`).

## Run locally

The app must be served over HTTP because browsers block `fetch()` of local files from `file://`.

```powershell
# from the project folder
python -m http.server 8123
```

Open <http://localhost:8123/> in a browser. The Python command is only a convenient static file server for preview; the app itself contains no Python code.

To deploy, upload this entire folder to any static web host (Nginx, IIS, Apache, GitHub Pages, Netlify, cPanel, etc.). HTTPS is recommended.

## Project structure

```text
index.html                    Lookup view, result statement template
css/styles.css                Responsive screen styles and A4 print stylesheet
js/config.js                  Results manifest path and lookup labels
js/csv.js                     CSV parser and encoding detection (UTF-8 / Windows-1252)
js/loader.js                  Fetches the manifest and every listed class CSV
js/results.js                 Layout parser, subject grouping, register lookup rules
js/app.js                     View switching and safe DOM rendering
results/index.json            Generated list of CSV files in results/
results/*.csv                 Class result files (one CSV per class)
assets/images/jp-college-logo.png  Official college emblem (saved locally)
tools/update-results.mjs      Development helper that regenerates results/index.json
update-results.bat            Double-click Windows wrapper for the helper
tests.html                    Browser-run parser, loader and data-quality test suite
```

## Adding class result files

Put every class CSV inside the **`results/`** folder. Do not put class files in other folders.

A static website cannot list the contents of a folder in the browser, so the portal reads `results/index.json`. After adding, replacing, renaming or removing any CSV:

1. Open the project folder.
2. Double-click **`update-results.bat`** (or run `node tools/update-results.mjs`).
3. The helper scans `results/*.csv` and rewrites `results/index.json`.
4. Upload the project, including the updated `results/index.json`.

The helper needs Node.js on the computer preparing the files. The hosted website itself needs only a static file server and does not run Node or Python.

Example manifest:

```json
{
  "files": [
    "bca-sem5.csv",
    "maths-pg.csv"
  ]
}
```

### How lookup works across files

On every lookup the portal:

1. Fetches `results/index.json` fresh (`cache: "no-store"` plus a timestamp).
2. Fetches and parses every listed CSV fresh, in parallel.
3. Searches all successfully loaded files for the register number.
4. Displays the matching student's result with the department, academic year and subjects from that student's own file.

Rules when files are missing, malformed or conflicting:

- Only plain `.csv` filenames are allowed in the manifest; paths such as `../secret.csv`, non-CSV files and duplicate entries are ignored.
- If one class CSV is missing or malformed, the other valid files are still searched. A clear match is displayed.
- If no match is found while any listed file failed to load, the page shows **"Result unavailable"** instead of a misleading "No result found".
- If the same register number appears in several files, the rows are merged only when the student name and the academic year, title and department match, and every file contributes different subjects. Duplicate subjects, differing names or differing metadata produce **"Result not displayed"** instead of a partial or blended result.
- The same register number appearing more than once inside one file is always treated as ambiguous.

## CSV format

The parser expects the consolidated layout supplied with the project:

```csv
Academic Year 2026 -2027 (ODD SEMESTER)
Consolidated Result and Grade Details
Department of Maths (PG)

S.No,Register Number,Name of the Student,26PCMA11 Group Theory,,,,,26PCMA12 Real Analysis – I,,,,,...
,,,Internal Mark,External Mark,Total,Result,Grade,Internal Mark,External Mark,Total,Result,Grade,...
1,26105200000001,SEETHADEVI S,50,47,97,Pass,O,50,43,93,Pass,O,...
```

- The first non-empty rows before the header provide the academic year, result title and department.
- The app detects the header row by `Register Number` and `Name of the Student`.
- Each subject heading cell (for example `26PCMA11 Group Theory`) starts a five-column block: `Internal Mark`, `External Mark`, `Total`, `Result`, `Grade`.
- Any number of subject blocks and any number of class files are supported.
- A subject block that is blank for a student is skipped for that student. This is how different subject sets are handled inside one file.
- Subject code and title are split at the first whitespace, giving `26PCMA11` and `Group Theory`.
- The CSV's `Internal Mark`, `External Mark` and `Total` values are only used to confirm the five-column layout; they are never copied into the result data or displayed.
- Grade and Result are shown exactly as written in the CSV. The portal does **not** recalculate them.
- Files saved as UTF-8 or Windows-1252 are both decoded correctly, so `Real Analysis – I` displays properly.

### Updating results

- **Same filenames:** replace the CSV inside `results/`; `results/index.json` does not need to change.
- **New, renamed or removed files:** run `update-results.bat` again before uploading.

Students see the update on the next lookup; the manifest and every CSV are fetched fresh on each search.

## Register number export rules

The current `results/result.csv` contains complete, unique register numbers (`26105200000001`, `26105200000002`, `26105200000003`) and works directly.

`results/result2.csv` previously contained the rounded register number `2.61E+13` on all three rows. Because the original digits were not available, it now uses **temporary lookup numbers** so the second class can be tested:

| Student | Temporary Register Number |
|---|---|
| mani | `26105200000004` |
| muni | `26105200000005` |
| nova | `26105200000006` |

Replace these with the students' real register numbers when they are available. In Excel, format the **Register Number** column as **Text** before typing or exporting, so the numbers are not rounded again.

When preparing any class CSV:

- Format the **Register Number** column as **Text** in Excel before exporting.
- Keep each student on one row with a unique register number.
- Never save register numbers as numbers, because Excel displays values such as `2.61E+13` and permanently drops the remaining digits.

The portal treats register numbers strictly as text and refuses to guess. A rounded identifier is flagged as inexact, and duplicate identifiers are treated as ambiguous. No JavaScript can recover digits Excel has already rounded away.

## Privacy

This is a frontend-only site. Everything in `results/` is public: `results/index.json` lists every class CSV, and anyone can download those files directly or inspect them in browser developer tools. Filtering by register number controls what the page **displays**, not who can access the underlying files. Do not treat this as access control for confidential results; that would require a server-side component.

## Branding

- College emblem source: <https://jpcas.edu.in/wp-content/uploads/2026/08/JPCAS_NEW_LOGO.png> from the official website <https://jpcas.edu.in/>. It was cropped, made transparent and resized for web use before saving locally.
- College name, location and affiliation wording follow the official website header: JP College of Arts and Science (Autonomous), Ayikudy, Tenkasi – 627852, affiliated to Manonmaniam Sundaranar University, Tirunelveli.
- The purple and gold palette is drawn from the official logo and website.
- The disclaimer, grading key and status hints are taken from the supplied sample result PDF.

## Tests

Start a local server and open <http://localhost:8123/tests.html>. The page runs 32 checks covering CSV parsing, encoding fallback, the two-header layout, dynamic subject counts, blank subject blocks, official value preservation, lookup isolation, duplicate and scientific-notation guards, multi-file merging rules, manifest loading and partial-failure isolation, safe filename handling, grading key placement, and live data quality.

Lookup scenarios use synthetic fixture data. Live checks read the real `results/index.json` and every CSV it lists, and verify each file's layout and that every register number is full and unique.

All 32 checks pass with the current files. If a future CSV contains rounded scientific-notation register numbers or duplicate rows inside one file, the live data-quality check will fail with the file name and the reason.

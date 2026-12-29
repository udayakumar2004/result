# JP College Result Publication Portal

A static result lookup portal for **JP College of Arts and Science, Tenkasi**, built with plain **HTML, CSS and JavaScript**. There is no backend, database, framework, build step or runtime dependency.

Students enter their register number and see a PDF-style consolidated result statement containing only:

- Register Number and Name of the Student
- Department and Academic Year (from the CSV)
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
index.html                    Lookup view, result template and statement styles hooks
css/styles.css                Responsive screen styles and A4 print stylesheet
js/config.js                  CSV file list and lookup labels
js/csv.js                     CSV parser and encoding detection (UTF-8 / Windows-1252)
js/results.js                 Layout parser, subject grouping, register lookup rules
js/app.js                     Fetching, view switching, safe DOM rendering
result.csv                    Live CSV read by the portal (update this file)
assets/images/jp-college-logo.png  Official college emblem (saved locally)
tests.html                    Browser-run parser and lookup test suite
```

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
- Each subject heading cell (for example `26PCMA11 Group Theory`) starts a five-column block:
  `Internal Mark`, `External Mark`, `Total`, `Result`, `Grade`.
- Any number of subject blocks is supported.
- A subject block that is blank for a student is skipped for that student. This is how different subject sets are handled inside one file.
- Subject code and title are split at the first whitespace, giving `26PCMA11` and `Group Theory`.
- The CSV's `Internal Mark`, `External Mark` and `Total` values are only used to confirm the five-column layout; they are never copied into the result data or displayed.
- Grade and Result are shown exactly as written in the CSV. The portal does **not** recalculate them; the official grades in the supplied data do not match the grade table in the sample PDF.
- Files saved as UTF-8 or Windows-1252 are both decoded correctly, so `Real Analysis – I` displays properly.

### Updating results

Replace `result.csv` in the project root with the new export. Students see the update on the next lookup; files are fetched fresh on every search with `cache: "no-store"` and a timestamp parameter. There is only one live copy, so no separate sync step is needed.

### Multiple CSV files

Static hosting cannot list folders. Add additional paths to `dataFiles` in `js/config.js`:

```js
dataFiles: ['./result.csv', './result-part2.csv'],
```

Rules for multiple files:

- A register number may appear once per file.
- If it appears in several files, the rows are merged only when the student name and the academic year, title and department match, and every file contributes different subjects.
- Duplicate subject codes, differing names or differing metadata produce an "ambiguous" message instead of a partial or blended result.

## Register number export rules

The current `result.csv` contains complete, unique register numbers (`26105200000001`, `26105200000002`, `26105200000003`) and works directly with the portal.

When replacing the CSV later, always format the **Register Number** column as **Text** in Excel before exporting. Otherwise Excel may save values such as `2.61052E+13`, losing digits and making students indistinguishable.

The portal treats register numbers strictly as text and refuses to guess:

- A rounded value such as `2.61052E+13` is flagged as inexact.
- A value that matches more than one row inside one file produces **"Result not displayed"**.
- A lookup that cannot be matched while rounded identifiers exist in the file produces **"Result unavailable"**.

Keep each student on one row with a unique, full register number. No JavaScript can recover digits that Excel has already rounded away.

## Privacy

This is a frontend-only site. The CSV files must be readable by the browser, so anyone can download `result.csv` directly or inspect it in developer tools. Filtering by register number controls what the page **displays**, not who can access the underlying file. Do not treat this as access control for confidential results; that would require a server-side component.

## Branding

- College emblem source: <https://jpcas.edu.in/wp-content/uploads/2026/08/JPCAS_NEW_LOGO.png> from the official website <https://jpcas.edu.in/>. It was cropped, made transparent and resized for web use before saving locally.
- College name, location and affiliation wording follow the official website header: JP College of Arts and Science (Autonomous), Ayikudy, Tenkasi – 627852, affiliated to Manonmaniam Sundaranar University, Tirunelveli.
- The purple and gold palette is drawn from the official logo and website.
- The disclaimer is taken from the supplied sample result PDF.

## Tests

Start a local server and open <http://localhost:8123/tests.html>. The page runs 29 checks covering CSV parsing, encoding fallback, the two-header layout, dynamic subject counts, blank subject blocks, official value preservation, lookup isolation, duplicate and scientific-notation guards, multi-file merging rules, the live CSV structure and register-number uniqueness, and the placement and contents of the grading key and hints after End of the Statement.

Lookup scenarios use synthetic fixture data; the live-file checks read the real `result.csv` and verify its layout and that every register number is full and unique.

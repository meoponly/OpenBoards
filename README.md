[README.md](https://github.com/user-attachments/files/35805778/README.md)
<div align="center">

# OpenBoards

**Solve CBSE Class 10 PYQs without any worries.**

A free, open, no-login archive of CBSE Class 10 previous year question papers.
Preview any paper in your browser, or download a whole subject as a ZIP.

![No ads](https://img.shields.io/badge/ads-none-0f766e)
![No login](https://img.shields.io/badge/login-not%20needed-0f766e)
![Anonymous stats](https://img.shields.io/badge/stats-anonymous-0f766e)
![Built with](https://img.shields.io/badge/built%20with-HTML%20%C2%B7%20CSS%20%C2%B7%20vanilla%20JS-44403c)

[**Open the site**](https://openboards.vercel.app/) &nbsp;|&nbsp; [**Report a problem**](https://github.com/meoponly/OpenBoards/issues) &nbsp;|&nbsp; [**Made by @meoponly**](https://github.com/meoponly)

</div>

---

## What you get

- **783 papers** across **7 subjects**: Mathematics, Science, Social Science, English, Hindi Course A, Hindi Course B and AI / IT
- **Instant preview** in a built-in PDF viewer, with previous / next arrows and keyboard support
- **Question practice**: read any paper as clean LaTeX questions, one at a time, with OCR running entirely in your browser
- **Filters that stay out of your way**: subject, year, exam type, sort order and a search box
- **ZIP downloads** for a whole subject, or in parts of 50 papers
- **Light and dark mode**, remembered between visits
- **Shareable links**, like `/papers?subject=science`
- **No ads, no login, no framework.** Plain HTML, CSS and JavaScript. Anonymous usage stats only (no names, no IP addresses, Do Not Track respected)

## How it works

```mermaid
flowchart LR
    A["assets/data/papers.js<br/>(the paper list)"] --> B["assets/js/app.js<br/>sidebar, filters, table"]
    C["papers/&lt;subject&gt;/*.pdf"] --> D["PDF viewer<br/>and downloads"]
    B --> D
    E["GitHub Release<br/>subject ZIP files"] --> F["Download ZIP menu"]
    B --> F
```

## Project structure

```text
OpenBoards/
├── index.html                  landing page
├── papers.html                 the app (served at /papers)
├── admin.html                  private stats dashboard (served at /admin)
├── api/geo.js                  returns country only, for stats
├── view.html                   standalone PDF page (served at /view)
├── questions.html              question reader (served at /questions)
├── legal.html                  privacy policy and terms (served at /legal)
├── vercel.json                 clean URLs and caching
├── sitemap.xml
├── favicon.svg / .ico / .png   the OpenBoards icon
├── assets/
│   ├── css/site.css            the whole theme (light + dark)
│   ├── js/
│   │   ├── config.js           site settings: repo, release URL, PDF locations
│   │   ├── track.js            anonymous usage stats (public pages)
│   │   ├── admin.js            the /admin dashboard
│   │   ├── theme.js            light / dark switch (all pages)
│   │   ├── app.js              the papers app
│   │   └── ocr/
│   │       ├── latex.js        text -> LaTeX + question splitter (tested)
│   │       ├── engine.js       PDF pages + in-browser OCR
│   │       ├── app.js          the /questions screen
│   │       └── sample.js       demo text for "Try a sample"
│   └── data/papers.js          the list of every paper
├── tests/                      node --test tests/
└── papers/                     the PDFs, one folder per subject
    ├── math/  science/  social/  english/
    └── hindi_a/  hindi_b/  ait/
```

## Run it on your computer

No build step. Links are root-relative, so use a local server: `npx vercel dev`, or `python -m http.server` and open `http://localhost:8000/papers.html`.

## Question practice (/questions)

Open any paper as a clean set of questions, one at a time.

1. Pick a subject and paper, drop in a PDF or an image, or paste text.
2. The paper is read with Tesseract.js **inside the browser**; the file is never uploaded.
3. Numbered questions are split apart, section headings and marks are picked up, and the maths is converted to LaTeX.
4. KaTeX renders each question. Move with **Previous / Next** or the **arrow keys**, press **D** to mark a question done (kept in your browser), copy the LaTeX, or download every question as a `.tex` file.

OCR is a helpful first pass, not a guarantee: give the equations a quick check, and edit the LaTeX if a symbol came out wrong. For Hindi papers, choose **English + Hindi** in the picker.

The converter and splitter in `assets/js/ocr/latex.js` are plain functions with no DOM or network code, so they can be tested directly. The suite needs only Node:

```sh
node --test tests/
```

## Add or change a paper

1. Put the PDF in `papers/<subject>/`.
2. Add one entry to that subject's list in `assets/data/papers.js`:

```js
{ "n": 1, "file": "papers/math/01_2026_main_set1.pdf", "year": 2026,
  "exam": "Main", "set": "1", "type": "Board", "source": "CBSE Official", "size": 2831744 }
```

| Field | Meaning |
| --- | --- |
| `n` | running number inside the subject |
| `file` | path to the PDF, starting with `papers/` |
| `year` | exam year |
| `exam` | `Main`, `Compartment` or `Sample` |
| `set` | paper set or code, or an empty string |
| `type` | `Board` or `Sample` |
| `source` | where the paper came from |
| `size` | file size in bytes |

## ZIP downloads

The "Download ZIP" menu links to files attached to the **v1.0.0** release of this repo:

- one file per subject: `math.zip`, `science.zip`, `social.zip`, `english.zip`, `hindi_a.zip`, `hindi_b.zip`, `ait.zip`
- parts of 50 papers: `math_part1.zip` to `math_part5.zip`, `science_part1.zip` to `science_part3.zip`, and so on

To use a different release, change `releases` in `assets/js/config.js`.

## Analytics and /admin

Public pages send anonymous usage events (see the Privacy page) to a Firebase Realtime Database. `/admin` reads them, but **access is decided by the database rules, not by this code**: only one Google account, named in the rules (never in this repo), can read the data. Anyone else who signs in is refused and signed out. Visitors can only write their own records and cannot read anything. Keep the rules file out of the repo.

## Hosting notes

The site is hosted on **Vercel**: import the repo, leave the build command empty and the output directory as the root. `vercel.json` turns on clean URLs (`/papers`, `/legal`) and long caching for the PDFs. Every push to `main` deploys automatically. The ZIP files stay on GitHub Releases.

## Disclaimer

OpenBoards is an independent student-friendly project. It is **not affiliated with CBSE or NCERT**. Question papers belong to their original owners and are shared here for personal, non-commercial study. If you own something here and want it removed, [open an issue](https://github.com/meoponly/OpenBoards/issues). Always check [cbseacademic.nic.in](https://cbseacademic.nic.in/) for official, current material.

## Credits

Made by [@meoponly](https://github.com/meoponly). Dashboard layout inspired by PyqHub.

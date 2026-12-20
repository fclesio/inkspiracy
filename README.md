# Inkspiracy

They want your ink. Keep it.

A browser-only tool that makes PDFs and images lighter or single-color so they use less ink. Files never leave your computer.

Status: first working version. See [docs/SPEC.md](docs/SPEC.md).

## Run it

No build step, no install. Browsers block script modules opened straight from disk, so serve the folder:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open http://127.0.0.1:8000. To publish, copy the folder to any static host.

## Files

- `index.html`, `style.css`: the page
- `app.js`: file handling, preview, controls
- `ink.js`: color and ink-saving math
- `convert.js`: writes the new PDF
- `image.js`: opens images as one-page PDFs
- `zip.js`: packs several page images into one download
- `vendor/`: PDF.js 6.5.438 (Apache 2.0) and pdf-lib 1.17.1 (MIT), unmodified

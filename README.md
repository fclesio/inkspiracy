# Inkspiracy

They want your ink. Keep it.

A browser-only tool that makes PDFs and images lighter or single-color so they use less ink. Files never leave your computer.

**Use it now: https://inkspiracy.flavioclesio.workers.dev**

Version 0.1.2. See [docs/SPEC.md](docs/SPEC.md).

## Run it

Needs Python 3. Nothing to install.

```bash
make run            # http://127.0.0.1:8000
make run PORT=9000  # another port
```

Python only serves the files on your computer; the site itself is static.

## Test it

```bash
make test   # needs Node 22 or newer, nothing to install
```

GitHub runs the same tests on every push.

## Self-host

With Docker:

```bash
docker build -t inkspiracy https://github.com/fclesio/inkspiracy.git
docker run --rm -p 8080:8080 inkspiracy   # http://localhost:8080
```

Without Docker, copy `index.html`, `style.css`, `icon.svg`, the `.js` files and `vendor/` to any static host. There is no build step. The host must serve `.js` and `.mjs` files as JavaScript.

## Files

- `index.html`, `style.css`: the page
- `app.js`: file handling, preview, controls
- `ink.js`: color and ink-saving math
- `convert.js`: writes the new PDF
- `image.js`: opens images as one-page PDFs
- `scan.js`: scan mode, turns a gray photo background white
- `zip.js`: packs several page images into one download
- `serve.py`, `Makefile`: local server
- `Dockerfile`: self-hosting
- `test/`: automated tests of the ink math, the PDF writer, scan mode and the ZIP writer
- `_headers`: browser caching on Cloudflare; other hosts ignore it
- `vendor/`: PDF.js 6.5.438 (Apache 2.0) and pdf-lib 1.17.1 (MIT), unmodified. Folder names carry the version: change them on every update, because browsers keep these files for a year

## License

[MIT](LICENSE). The libraries, fonts and other files in `vendor/` keep their own licenses, included next to them.

# Inkspiracy

They want your ink. Keep it.

A browser-only tool that makes PDFs and images lighter or single-color so they use less ink. Files never leave your computer.

Status: first working version. See [docs/SPEC.md](docs/SPEC.md).

## Run it

Needs [uv](https://docs.astral.sh/uv/). It creates a local `.venv` on the first run; nothing is installed system-wide.

```bash
make run            # http://127.0.0.1:8000
make run PORT=9000  # another port
```

Python only serves the files on your computer; the site itself is static. To publish, copy `index.html`, `style.css`, `icon.svg`, the `.js` files and `vendor/` to any static host.

## Files

- `index.html`, `style.css`: the page
- `app.js`: file handling, preview, controls
- `ink.js`: color and ink-saving math
- `convert.js`: writes the new PDF
- `image.js`: opens images as one-page PDFs
- `zip.js`: packs several page images into one download
- `serve.py`, `Makefile`, `pyproject.toml`, `uv.lock`: local server
- `vendor/`: PDF.js 6.5.438 (Apache 2.0) and pdf-lib 1.17.1 (MIT), unmodified

## License

[MIT](LICENSE). The libraries, fonts and other files in `vendor/` keep their own licenses, included next to them.

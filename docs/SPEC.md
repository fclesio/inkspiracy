# Inkspiracy: product spec

Status: v1.0, 2026-12-20. Version 1 is built and its design approved; not launched. Site language: English only.

## 1. What it is

A one-page website. Drop a PDF or image, make it lighter or a single color, see how much ink you save, download it.

> **Inkspiracy. They want your ink. Keep it.**

**Problem.** Ink is expensive, and the controls that save it are buried in printer dialogs that differ by brand and system.

**Audience.** People who print at home: parents and teachers (worksheets, coloring pages, mazes), students, small offices.

**Promise.** Your file never leaves your computer. No account, no upload, no cookies.

## 2. Benchmark

Checked on 2026-12-19, desktop, first screen and page text only. No files were converted.

| Site | Worth copying | What we do differently |
|---|---|---|
| [iLovePDF](https://www.ilovepdf.com/word_to_pdf) | Title, one sentence, one huge button. Nothing else competes | Consent box naming 154 vendors and 54 ad partners; we need no consent box |
| [PDF24](https://tools.pdf24.org/en/word-to-pdf) | Big dashed drop area; "free, no limits" said up front | Consent box covers the tool; ad-funded; files processed on a server |
| [Smallpdf](https://smallpdf.com/word-to-pdf) | Colored drop area, short trust list, how-to and FAQ below for search traffic | Account, free trial and paid plan around the tool |
| [FileWorld](https://fileworld.co/en/convert?v=1) | Two-line headline, drop anywhere on the page, limits stated, three-step explainer | Files go to a server and are deleted after 1 hour; ours are never sent |

**Shared pattern we keep:** headline, one sentence, one drop area, trust line.

**Our openings:** files stay on the device, an instant preview with an ink estimate, and a sense of humor.

## 3. User flow

One page, three states. No page loads between them.

1. **Drop.** Choose a file or drop it anywhere on the page.
2. **Adjust.** Controls on the left, preview on the right. Defaults already applied, so Download works immediately.
3. **Save.** The file downloads as `<name>-inkspiracy` in the chosen format. Black versions show a tip to print in "Black & white" or "Grayscale".

### Controls

| Control | Options | Default |
|---|---|---|
| Print it in | Keep original colors, Black, Cyan, Magenta, Red, Blue, Green | Black |
| Ink level | 20% to 100%, step 5 | 55% |
| Scan mode | On or off. Turns the gray background of a photographed page white | Off |
| Resolution | 72 to 400 dpi. Images stop at their own resolution. Used for PNG, JPG and scan mode | 200 dpi; full size for images |
| Save as | PDF, PNG, JPG | Same kind as the file opened: PDF, JPG for JPEG, PNG for other images |
| Preview | "Show original" checkbox, previous / next page | New version, page 1 |

- Black, cyan and magenta are labelled **"1 cartridge"**; red, blue and green **"2 cartridges"**. Red is printed with magenta plus yellow, so a red page can use more ink than a gray one.
- Below 35%, show: "Very light. Print one page first."

## 4. Functional requirements

**Version 1**

- F1. Open one PDF or image: JPG, PNG, WebP, GIF, BMP, SVG, AVIF. HEIC and TIFF open only where the browser supports them; Chrome does not, and the site says so.
- F2. Convert every page to the chosen color and ink level.
- F3. In PDFs, keep text selectable and vector art sharp. Never turn pages into images unless the user saves as PNG or JPG or turns on scan mode.
- F4. Update the preview within 300 ms of a control change on a typical A4 page.
- F5. Show the estimated ink saving for the whole file, always as "About N%".
- F6. Keep page size, rotation and page order unchanged.
- F7. Explain failures in plain words: password-protected, unreadable, unsupported image, too large. Limits are 50 MB and 200 pages.
- F8. Make no network request that contains the file, its name or its contents.
- F9. Converting and saving work with the network switched off once the page has loaded. Some previews (Asian text, unusual image types) first need one more file from the site.
- F10. Save as PDF, PNG or JPG. PDF pages become images at 200 dpi unless the user changes it; several pages arrive in one ZIP. Images keep their pixel size by default, up to 16 megapixels.
- F11. The page never scrolls. At 1270 x 620 and above, everything stays visible.
- F12. Scan mode evens out gray backgrounds and soft shadows to white. It does not crop or straighten the page.

**Later**

- Thinner lines. This was one of the biggest savers in the maze test that started the project, but needs per-drawing edits, so it will not work on every PDF.
- Remove pages, merge files, several files at once.
- Remove dark backgrounds.

**Not planned:** accounts, server-side conversion, ads, Word conversion, general PDF editing.

## 5. Conversion method

Add blend layers over each page instead of rewriting its contents:

1. Put a white rectangle behind the page, so empty paper stays white.
2. One color only: cover with neutral gray in `Saturation` blend mode. This removes color and keeps brightness.
3. Cover with a tint in `Screen` blend mode. For ink level `s` and ink color `c`, the tint is `1 - s * (1 - c)` per channel. "Keep original colors" skips step 2 and uses black as `c`.

Images are first placed on a one-page PDF, so they follow the same path.

**Tested on 2026-12-19** with pdf-lib on one generated page (text, color swatches, an image, white text on a dark box). Text stayed extractable, the image stayed in place, and paper stayed white. Swatches matched the formula in MuPDF and came out correct in Apple's PDF renderer, allowing for its color management. The v1 code was then run on 37 real PDFs, checking up to 4 pages each in PDF.js: colors matched the formula and text was unchanged in all of them. Many came from the same few sources, so more variety is needed. **Tested on 2026-12-20:** opening PNG, JPG, GIF, BMP and SVG, saving in all three formats, and the ZIP. All browser tests ran in Chrome on a Mac.

**Not tested:** Safari, Firefox, Edge, real phones, Adobe Acrobat, Chrome's own PDF viewer, WebP, AVIF, paper.

**Known limits**

- Light colors nearly vanish in One color (yellow text at 55% red is almost white). v1 shows a warning.
- Some printer drivers mix color ink to make gray. The message after saving a black version covers this.
- Existing annotations and form fields draw above page content, so v1 draws them into the page. They stop being editable.
- Digital signatures become invalid after any change. v1 warns when the file opens.

**Fallback.** If a file cannot be handled this way, v1 explains that it cannot convert the file. Later: offer a 300 dpi image version and say that text will no longer be selectable.

## 6. Ink estimate

Render the original at low resolution and apply this to each pixel. The "after" figure is calculated with the same formula, so no second render is needed.

```
C, M, Y = 1 - R, 1 - G, 1 - B
K       = min(C, M, Y)
ink     = (C - K) + (M - K) + (Y - K) + K
saving  = 1 - ink_after / ink_before
```

- Over 30 pages: sample 30 evenly spaced pages and say so.
- If the saving is zero or negative (for example, black text turned red at 100%), say so. If it uses more: "This uses more ink than the original. They'd love that."
- Blank document: show no percentage.
- Never convert the figure to money in v1. Cartridge price and yield vary too much.

## 7. Voice

Dry, short, written like a person. The joke lives in the headline and a few status lines. Controls, errors and privacy text stay plain.

The copy itself lives in `index.html` and `app.js`.

**Page content.** Only the tool. No evidence section, FAQ or footer, and no other company is named on the site.

## 8. Look

A printer test page: white paper, black Helvetica or Arial, left-aligned.

- The only decoration is a CMYK color bar and crop marks around the preview.
- Native browser controls: buttons, radio buttons, slider, drop-down, checkbox.
- No gradients, rounded cards, shadows, icons in circles, emoji, animation, feature columns or testimonials.
- Controls on the left; the preview fills the window height, centered in the remaining space.
- The page never scrolls: the preview stays on the right and shrinks with the window. Only on phones (under 560 px wide) does it sit below, still on one screen.
- Accessibility: WCAG 2.2 AA, full keyboard use, color choices named in text. Not audited yet.

## 9. Technology

| Part | Choice | Why |
|---|---|---|
| Page | Plain HTML, CSS and JavaScript modules | No build step, no framework |
| Preview and ink estimate | PDF.js, copied into `vendor/` | Renders in the browser |
| Writing PDFs | pdf-lib, copied into `vendor/` | Runs in the browser |
| Hosting | Static host, to be chosen | No server to run |

- A Python back end was considered and rejected: it adds a server to pay for and protect, and breaks the promise that files never leave the computer. Reconsider only if thinner lines become essential.
- A content security policy blocks requests to other sites.
- Avoid AGPL libraries such as MuPDF unless we accept the license terms.

## 10. Status and next steps

**Done:** working tool, images in and out, one-window layout, design approved on 2026-12-20.

**Before launch**

1. **Paper test.** Print 3 files (text, photo, maze) at 35%, 55% and 75% in grayscale. Confirm or change the 55% default.
2. **More real files.** At least 20 varied ones: scans, photos, slides, filled forms, rotated and CMYK pages. Open results in Acrobat, Chrome and Preview.
3. **Other browsers.** Safari, Firefox, Edge, one iPhone and one Android phone.
4. **Accessibility check.** Keyboard only, screen reader, contrast, 200% zoom. Zoom matters most, because a page that never scrolls can hide controls.
5. **Automated tests.** Done on 2026-12-27 for the ink math, the PDF writer, scan mode and the ZIP writer: `make test`, also on every push. The page itself (`app.js`) and opening images (`image.js`) are still checked by hand.
6. **Go live.** Decide section 12, publish to a static host, add a short privacy note.

**After launch:** thinner lines, then the rest of "Later" in section 4, guided by what people ask for.

## 11. Success

- Download works with no setting changed.
- Ink estimate is within 15 percentage points of a measured print test on 3 documents.
- Usage counts: none in v1, in line with the privacy promise. Revisit after launch.

## 12. Open decisions

1. **Price.** Proposed: free, with an optional "donate what you saved on ink" link.
2. **Source code.** Decided on 2026-12-25: open source, MIT license.

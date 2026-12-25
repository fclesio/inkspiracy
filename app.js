import { COLORS, tint, measure, saving } from "./ink.js";
import { cleanScan } from "./scan.js";
import { zip } from "./zip.js";

const assets = new URL("./vendor/pdfjs-6.5.438/", import.meta.url).href;

// The libraries are large, so they load after the page already responds. A file
// opened before they arrive waits for them. One worker serves every file.
let pdfjs, worker, convert, inspect, imageToPdf, imagesToPdf, toBlob;
const libraries = loadLibraries();
libraries.catch(console.error);

async function loadLibraries() {
  const port = new Worker(`${assets}pdf.worker.min.mjs`, { type: "module" });
  const broken = new Promise((_, reject) => {
    port.addEventListener("error", () => reject(new Error("The PDF worker did not load")), { once: true });
  });
  broken.catch(() => {});
  [pdfjs, { convert, inspect }, { imageToPdf, imagesToPdf, toBlob }] = await Promise.race([broken, Promise.all([
    import("./vendor/pdfjs-6.5.438/pdf.min.mjs"), import("./convert.js"), import("./image.js"),
  ])]);
  worker = new pdfjs.PDFWorker({ port });
  return { broken };
}

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_PAGES = 200;
const SAMPLE_PAGES = 30;
const DEFAULT_DPI = 200;
const IMAGE_NAME = /\.(jpe?g|jfif|png|webp|gif|bmp|avif|svg|heic|heif|tiff?)$/i;
const MAX_PIXELS = 16_000_000; // the most some phones can draw
const MAX_DPI = 400; // an A4 page at 400 dpi just fits in MAX_PIXELS

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");

let current = null;   // { bytes, name, pdf, fullScale, isPdf, pageSize, totals, sampled }
let pageNumber = 1;
let pageImage = null; // the untouched page, kept so controls only re-tint it
let scanImage = null; // the same page after scan mode, made when first needed
let loadId = 0;
let drawId = 0;

for (const [id, { label, cartridges }] of Object.entries(COLORS)) {
  const row = document.createElement("label");
  const radio = Object.assign(document.createElement("input"), {
    type: "radio", name: "color", value: id, checked: id === "black",
  });
  row.append(radio, label);
  if (cartridges) {
    const note = document.createElement("span");
    note.textContent = cartridges === 1 ? "1 cartridge" : `${cartridges} cartridges`;
    row.append(note);
  }
  $("colors").append(row);
}

const color = () => document.querySelector("input[name=color]:checked").value;
const level = () => Number($("level").value) / 100;
const isImage = (file) => file.type.startsWith("image/") || IMAGE_NAME.test(file.name);
const scanning = () => $("scan").checked;
const savesPixels = () => scanning() || $("format").value !== "pdf";

// Pixels per point for saved images. An image at full dpi keeps its exact pixel size.
function exportScale({ fullScale }, { width, height }, dpi = Number($("dpi").value)) {
  const scale = fullScale && dpi === Number($("dpi").max) ? fullScale : dpi / 72;
  return Math.min(scale, Math.sqrt(MAX_PIXELS / (width * height)));
}

function explain(error) {
  if (error?.plain) return error.message;
  if (error?.name === "PasswordException" || /encrypt/i.test(error?.message ?? "")) {
    return "This PDF is locked with a password or permissions. Save an unlocked copy and try that one.";
  }
  return "This file can't be read. Use a PDF or an image.";
}

function plainError(message) {
  return Object.assign(new Error(message), { plain: true });
}

async function open(file) {
  const id = ++loadId;
  drawId++;
  current?.pdf.loadingTask.destroy();
  current = pageImage = scanImage = null;
  $("settings").disabled = true;
  $("pager").hidden = canvas.hidden = true;
  $("empty").hidden = false;
  $("estimate").textContent = $("warning").textContent = "";
  $("message").textContent = `Reading ${file.name}…`;

  let pdf;
  try {
    if (file.size > MAX_BYTES) throw plainError("That file is over 50 MB. Try a smaller one.");
    const { broken } = await libraries.catch(() => {
      throw plainError("Inkspiracy didn't finish loading. Check your connection, reload the page and try again.");
    });
    if (id !== loadId) return;
    let bytes, fullScale = null, format = "pdf";
    if (isImage(file)) {
      ({ bytes, exportScale: fullScale, format } = await imageToPdf(file, MAX_PIXELS).catch((error) => {
        console.error(error);
        throw plainError("This browser can't open that image. Try a JPG or PNG copy.");
      }));
    } else {
      bytes = new Uint8Array(await file.arrayBuffer());
    }
    pdf = await Promise.race([broken, pdfjs.getDocument({
      worker,
      data: bytes.slice(),
      cMapUrl: `${assets}cmaps/`,
      standardFontDataUrl: `${assets}standard_fonts/`,
      wasmUrl: `${assets}wasm/`,
      iccUrl: `${assets}iccs/`,
    }).promise]);
    if (pdf.numPages > MAX_PAGES) throw plainError(`That file has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`);
    const { signed } = await inspect(bytes);
    if (id !== loadId) return void pdf.loadingTask.destroy();

    current = { bytes, name: file.name, pdf, fullScale, isPdf: !fullScale, pageSize: null, totals: null, sampled: 0 };
    // More dpi than an image has would only make a bigger file.
    $("dpi").max = fullScale ? Math.round(fullScale * 72) : MAX_DPI;
    $("dpi").value = fullScale ? $("dpi").max : DEFAULT_DPI;
    pageNumber = 1;
    $("settings").disabled = false;
    $("pager").hidden = false;
    $("format").value = format;
    $("choose").textContent = "Choose another file";
    $("message").textContent = signed
      ? `${file.name}. This file is digitally signed. The new copy will not be.`
      : file.name;
    await showPage();
    await estimate(id);
  } catch (error) {
    if (id !== loadId) return;
    pdf?.loadingTask.destroy();
    current = null;
    $("settings").disabled = true;
    $("pager").hidden = canvas.hidden = true;
    $("empty").hidden = false;
    $("message").textContent = explain(error);
    if (!error?.plain) console.error(error);
  }
}

async function render(pdf, number, scaleFor) {
  const page = await pdf.getPage(number);
  const viewport = page.getViewport({ scale: scaleFor(page.getViewport({ scale: 1 })) });
  const image = document.createElement("canvas");
  image.width = Math.max(1, Math.round(viewport.width));
  image.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas: image, viewport }).promise;
  return image;
}

async function showPage() {
  const id = ++drawId;
  const { pdf } = current;
  $("pageText").textContent = `Page ${pageNumber} of ${pdf.numPages}`;
  $("previous").disabled = pageNumber === 1;
  $("next").disabled = pageNumber === pdf.numPages;
  let sharp = 1, pageSize;
  let image = await render(pdf, pageNumber, (size) => {
    pageSize = size;
    const box = $("sheet").getBoundingClientRect();
    const fit = Math.min((box.width - 44) / size.width, (box.height - 44) / size.height);
    const scale = fit * Math.max(1.5, devicePixelRatio);
    // Below screen resolution, show the page as coarse as it will be saved.
    sharp = savesPixels() ? Math.min(1, exportScale(current, size) / scale) : 1;
    return scale * sharp;
  });
  if (id !== drawId) return;
  if (sharp < 1) image = enlarge(image, 1 / sharp);
  pageImage = image;
  scanImage = null;
  current.pageSize = pageSize;
  showDpi();
  $("empty").hidden = true;
  canvas.hidden = false;
  paint();
}

function paint() {
  if (!pageImage) return;
  const untouched = $("original").checked;
  const image = scanning() && !untouched ? (scanImage ??= cleanScan(pageImage)) : pageImage;
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);
  if (!untouched) recolor(canvas, color(), level());
}

function enlarge(image, times) {
  const large = document.createElement("canvas");
  large.width = Math.round(image.width * times);
  large.height = Math.round(image.height * times);
  large.getContext("2d").drawImage(image, 0, 0, large.width, large.height);
  return large;
}

// Same layers as convert.js, drawn on a canvas.
function recolor(target, ink, amount) {
  const pen = target.getContext("2d");
  if (ink !== "original") {
    pen.globalCompositeOperation = "saturation";
    pen.fillStyle = "#808080";
    pen.fillRect(0, 0, target.width, target.height);
  }
  pen.globalCompositeOperation = "screen";
  pen.fillStyle = `rgb(${tint(ink, amount).map((v) => Math.round(v * 255)).join(" ")})`;
  pen.fillRect(0, 0, target.width, target.height);
}

// Returns a function that makes the finished image of a page. Settings are read
// once, so changing a control while saving cannot mix two versions.
function pageMaker(file, ink, amount) {
  const id = loadId, scan = scanning(), dpi = Number($("dpi").value), { pdf } = file;
  return async (number) => {
    if (id !== loadId) throw new Error("Another file was opened");
    if (pdf.numPages > 1) $("message").textContent = `Redacting excess ink… page ${number} of ${pdf.numPages}`;
    let size;
    let image = await render(pdf, number, (points) => exportScale(file, size = points, dpi));
    if (scan) image = cleanScan(image);
    recolor(image, ink, amount);
    return { image, width: size.width, height: size.height };
  };
}

// One image, or a ZIP with one image per page.
async function exportImages({ pdf }, stem, format, pageImage) {
  const files = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const { image } = await pageImage(number);
    const digits = String(number).padStart(String(pdf.numPages).length, "0");
    files.push({ name: `${stem}-${digits}.${format}`, blob: await toBlob(image, format) });
    image.width = 0; // free the memory now, long files add up
  }
  return files.length === 1
    ? { blob: files[0].blob, extension: format }
    : { blob: await zip(files), extension: "zip" };
}

async function estimate(id) {
  const { pdf } = current;
  const count = Math.min(pdf.numPages, SAMPLE_PAGES);
  const totals = { original: { ink: 0, dark: 0, pale: 0 }, scan: { ink: 0, dark: 0, pale: 0 } };
  $("estimate").textContent = "Measuring ink…";
  for (let i = 0; i < count; i++) {
    const number = count === 1 ? 1 : 1 + Math.round((i * (pdf.numPages - 1)) / (count - 1));
    const image = await render(pdf, number, ({ width, height }) => 600 / Math.max(width, height));
    if (id !== loadId) return;
    for (const [version, total] of Object.entries(totals)) {
      const source = version === "scan" ? cleanScan(image) : image;
      const page = measure(source.getContext("2d").getImageData(0, 0, source.width, source.height).data);
      total.ink += page.ink;
      total.dark += page.dark;
      total.pale = Math.max(total.pale, page.pale);
    }
  }
  current.totals = totals;
  current.sampled = count;
  showNumbers();
}

function showDpi() {
  $("dpi").disabled = !savesPixels();
  if (!current?.pageSize) return;
  const { width, height } = current.pageSize;
  const scale = exportScale(current, current.pageSize);
  $("dpiText").textContent = savesPixels()
    ? `${$("dpi").value} dpi, ${Math.round(width * scale)} × ${Math.round(height * scale)} px`
    : "not needed for this PDF";
}

function showNumbers() {
  $("levelText").textContent = `${$("level").value}%`;
  if (!current?.totals) return;

  const { original, scan } = current.totals;
  const page = scanning() ? scan : original;
  const saved = saving(original, page, color(), level());
  const percent = Math.round(saved * 100);
  const basis = current.sampled < current.pdf.numPages ? ` (from ${current.sampled} of ${current.pdf.numPages} pages)` : "";
  $("estimate").textContent =
    saved === null ? "This file looks blank. Nothing to save."
    : percent > 0 ? `About ${percent}% less ink${basis}`
    : percent === 0 ? "No ink saved. Try a lower level."
    : "This uses more ink than the original. They'd love that.";

  const warnings = [];
  if (level() < 0.35) warnings.push("Very light. Print one page first.");
  if (color() !== "original" && page.pale > 0.0005) {
    warnings.push("Pale colors may disappear.");
  }
  if (scanning() && current.isPdf) warnings.push("Scan mode turns text into an image.");
  $("warning").textContent = warnings.join(" ");
}

let redraw = 0;
function update({ target }) {
  paint();
  showNumbers();
  showDpi();
  if (["dpi", "scan", "format"].includes(target.id) && current) {
    clearTimeout(redraw);
    redraw = setTimeout(() => current && refresh(), 80); // the preview follows the dpi
  }
}

async function download() {
  const { bytes, name } = current;
  const stem = `${name.replace(/\.[^.]+$/, "")}-inkspiracy`;
  const format = $("format").value, ink = color(), amount = level();
  const id = loadId;
  $("download").disabled = true;
  $("message").textContent = "Redacting excess ink…";
  await new Promise((done) => setTimeout(done, 30)); // let the message appear
  try {
    const pageImage = pageMaker(current, ink, amount);
    const { blob, extension } = format !== "pdf"
      ? await exportImages(current, stem, format, pageImage)
      : {
        blob: new Blob([scanning()
          ? await imagesToPdf(current.pdf.numPages, pageImage)
          : await convert(bytes, ink, amount)], { type: "application/pdf" }),
        extension: "pdf",
      };
    if (id !== loadId) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${stem}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    $("message").textContent = ink === "black"
      ? "Saved. Print it in “Black & white” or “Grayscale”."
      : "Saved.";
  } catch (error) {
    if (id === loadId) $("message").textContent = "This file could not be converted. Nothing was saved.";
    console.error(error);
  } finally {
    $("download").disabled = false;
  }
}

function turn(step) {
  pageNumber += step;
  refresh();
}

function refresh() {
  showPage().catch((error) => {
    console.error(error);
    $("message").textContent = "This page can't be shown.";
  });
}

$("choose").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", (event) => {
  const [file] = event.target.files;
  event.target.value = "";
  if (file) open(file);
});
$("settings").addEventListener("input", update);
$("original").addEventListener("change", paint);
$("previous").addEventListener("click", () => turn(-1));
$("next").addEventListener("click", () => turn(1));
$("download").addEventListener("click", download);

let dragDepth = 0;
const dragging = (on) => document.body.classList.toggle("dropping", on);
addEventListener("dragenter", () => dragging(++dragDepth > 0));
addEventListener("dragleave", () => dragging(--dragDepth > 0));
addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", (event) => {
  event.preventDefault();
  dragDepth = 0;
  dragging(false);
  const [file] = event.dataTransfer.files;
  if (file) open(file);
});

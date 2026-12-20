import * as pdfjs from "./vendor/pdfjs/pdf.min.mjs";
import { COLORS, tint, measure, saving } from "./ink.js";
import { convert, inspect } from "./convert.js";
import { imageToPdf, isImage, toBlob } from "./image.js";
import { zip } from "./zip.js";

const assets = new URL("./vendor/pdfjs/", import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_PAGES = 200;
const SAMPLE_PAGES = 30;
const EXPORT_SCALE = 200 / 72; // PDF pages saved as images come out at 200 dpi

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");

let current = null;   // { bytes, name, pdf, exportScale, totals, sampled }
let pageNumber = 1;
let pageImage = null; // the untouched page, kept so controls only re-tint it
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
  current = pageImage = null;
  $("settings").disabled = true;
  $("pager").hidden = canvas.hidden = true;
  $("empty").hidden = false;
  $("estimate").textContent = $("warning").textContent = "";
  $("message").textContent = `Reading ${file.name}…`;

  let pdf;
  try {
    if (file.size > MAX_BYTES) throw plainError("That file is over 50 MB. Try a smaller one.");
    let bytes, exportScale = EXPORT_SCALE, format = "pdf";
    if (isImage(file)) {
      ({ bytes, exportScale, format } = await imageToPdf(file).catch((error) => {
        console.error(error);
        throw plainError("This browser can't open that image. Try a JPG or PNG copy.");
      }));
    } else {
      bytes = new Uint8Array(await file.arrayBuffer());
    }
    pdf = await pdfjs.getDocument({
      data: bytes.slice(),
      cMapUrl: `${assets}cmaps/`,
      standardFontDataUrl: `${assets}standard_fonts/`,
      wasmUrl: `${assets}wasm/`,
      iccUrl: `${assets}iccs/`,
    }).promise;
    if (pdf.numPages > MAX_PAGES) throw plainError(`That file has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`);
    const { signed } = await inspect(bytes);
    if (id !== loadId) return void pdf.loadingTask.destroy();

    current = { bytes, name: file.name, pdf, exportScale, totals: null, sampled: 0 };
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
  const image = await render(pdf, pageNumber, ({ width, height }) => {
    const box = $("sheet").getBoundingClientRect();
    const fit = Math.min((box.width - 44) / width, (box.height - 44) / height);
    return fit * Math.max(1.5, devicePixelRatio);
  });
  if (id !== drawId) return;
  pageImage = image;
  $("empty").hidden = true;
  canvas.hidden = false;
  paint();
}

function paint() {
  if (!pageImage) return;
  canvas.width = pageImage.width;
  canvas.height = pageImage.height;
  canvas.getContext("2d").drawImage(pageImage, 0, 0);
  if (!$("original").checked) recolor(canvas, color(), level());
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

// One image, or a ZIP with one image per page.
async function exportImages({ pdf, exportScale }, stem, format, ink, amount) {
  const files = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const image = await render(pdf, number, () => exportScale);
    recolor(image, ink, amount);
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
  const totals = { ink: 0, dark: 0, pale: 0 };
  $("estimate").textContent = "Measuring ink…";
  for (let i = 0; i < count; i++) {
    const number = count === 1 ? 1 : 1 + Math.round((i * (pdf.numPages - 1)) / (count - 1));
    const image = await render(pdf, number, ({ width, height }) => 600 / Math.max(width, height));
    if (id !== loadId) return;
    const { data } = image.getContext("2d").getImageData(0, 0, image.width, image.height);
    const page = measure(data);
    totals.ink += page.ink;
    totals.dark += page.dark;
    totals.pale = Math.max(totals.pale, page.pale);
  }
  current.totals = totals;
  current.sampled = count;
  showNumbers();
}

function showNumbers() {
  $("levelText").textContent = `${$("level").value}%`;
  if (!current?.totals) return;

  const saved = saving(current.totals, color(), level());
  const percent = Math.round(saved * 100);
  const basis = current.sampled < current.pdf.numPages ? ` (from ${current.sampled} of ${current.pdf.numPages} pages)` : "";
  $("estimate").textContent =
    saved === null ? "This file looks blank. Nothing to save."
    : percent > 0 ? `About ${percent}% less ink${basis}`
    : percent === 0 ? "No ink saved. Try a lower level."
    : "This uses more ink than the original. They'd love that.";

  const warnings = [];
  if (level() < 0.35) warnings.push("Very light. Print one page first.");
  if (color() !== "original" && current.totals.pale > 0.0005) {
    warnings.push("Pale colors may disappear.");
  }
  $("warning").textContent = warnings.join(" ");
}

function update() {
  paint();
  showNumbers();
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
    const { blob, extension } = format === "pdf"
      ? { blob: new Blob([await convert(bytes, ink, amount)], { type: "application/pdf" }), extension: "pdf" }
      : await exportImages(current, stem, format, ink, amount);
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

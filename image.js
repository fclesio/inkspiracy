// Turns an image into a one-page PDF, so images and PDFs share one path through the app.

import { PDFDocument } from "./vendor/pdf-lib/pdf-lib.esm.min.js";

const IMAGE_NAME = /\.(jpe?g|jfif|png|webp|gif|bmp|avif|svg|heic|heif|tiff?)$/i;
export const MAX_PIXELS = 16_000_000; // above A4 at 300 dpi, and the most some phones can draw
const LONGEST_SIDE = 842;      // A4 height in points

export const isImage = (file) => file.type.startsWith("image/") || IMAGE_NAME.test(file.name);

export async function imageToPdf(file) {
  const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  const isJpeg = file.type === "image/jpeg";
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h) throw new Error("Image has no size");

    const scale = Math.min(isSvg ? 3000 / Math.max(w, h) : 1, Math.sqrt(MAX_PIXELS / (w * h)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff"; // paper behind transparent images
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);

    const doc = await PDFDocument.create();
    const data = await (await toBlob(canvas, isJpeg ? "jpg" : "png")).arrayBuffer();
    const picture = isJpeg ? await doc.embedJpg(data) : await doc.embedPng(data);
    const points = Math.min(0.75, LONGEST_SIDE / Math.max(canvas.width, canvas.height));
    const size = { width: canvas.width * points, height: canvas.height * points };
    doc.addPage([size.width, size.height]).drawImage(picture, { x: 0, y: 0, ...size });
    return { bytes: await doc.save(), exportScale: 1 / points, format: isJpeg ? "jpg" : "png" };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Builds a PDF from page images made one at a time, keeping each page's size in points.
export async function imagesToPdf(count, pageImage) {
  const doc = await PDFDocument.create();
  for (let number = 1; number <= count; number++) {
    const { image, width, height } = await pageImage(number);
    const picture = await doc.embedJpg(await (await toBlob(image, "jpg")).arrayBuffer());
    image.width = 0; // free the memory now, long files add up
    doc.addPage([width, height]).drawImage(picture, { x: 0, y: 0, width, height });
    await picture.embed();
  }
  return doc.save();
}

export function toBlob(canvas, format) {
  const type = format === "jpg" ? "image/jpeg" : "image/png";
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Image too large"))), type, 0.93);
  });
}

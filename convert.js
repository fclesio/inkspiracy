// Recolors a PDF without turning its pages into images: each page gets a white
// backing and one or two full-page layers that change the color of what is below.

import {
  PDFDocument, PDFName, PDFDict, PDFArray, PDFStream, PDFNumber, PDFRef,
} from "./vendor/pdf-lib-1.17.1/pdf-lib.esm.min.js";
import { tint } from "./ink.js";

const name = (text) => PDFName.of(text);
const num = (value) => Number(value.toFixed(5));

export async function inspect(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.catalog.lookup(name("AcroForm"));
  const flags = form instanceof PDFDict ? form.lookup(name("SigFlags")) : null;
  return { signed: flags instanceof PDFNumber && (flags.asNumber() & 1) === 1 };
}

export async function convert(bytes, color, level) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const layer = tint(color, level).map(num).join(" ");
  let widgetsLeft = false;

  for (const page of doc.getPages()) {
    const { node } = page;
    const { context } = doc;
    const { x, y, width, height } = page.getMediaBox();
    // Reach past the edges, or half-covered edge pixels leave a faint line.
    const sheet = `${num(x - 9)} ${num(y - 9)} ${num(width + 18)} ${num(height + 18)} re f`;

    const resources = ownResources(node, context);
    const states = ownSubdict(resources, "ExtGState", context);
    for (const mode of ["Normal", "Saturation", "Screen"]) {
      states.set(name(`Inkspiracy${mode}`), context.obj({
        Type: "ExtGState", BM: mode, ca: 1, SMask: "None",
      }));
    }
    const flattened = flattenAnnotations(node, resources, context);
    widgetsLeft ||= flattened.widgetsLeft;

    const before = `q /InkspiracyNormal gs 1 1 1 rg ${sheet} Q q\n`;
    let after = `\nQ\n${flattened.operators}`;
    if (color !== "original") after += `q /InkspiracySaturation gs 0.5 0.5 0.5 rg ${sheet} Q\n`;
    after += `q /InkspiracyScreen gs ${layer} rg ${sheet} Q\n`;

    const add = (text) => context.register(context.flateStream(text));
    node.set(name("Contents"), context.obj([add(before), ...contentRefs(node, context), add(after)]));
    node.set(name("Group"), context.obj({ Type: "Group", S: "Transparency", CS: "DeviceRGB" }));
  }

  if (!widgetsLeft) doc.catalog.delete(name("AcroForm"));
  return doc.save();
}

function contentRefs(node, context) {
  const raw = node.get(name("Contents"));
  const contents = context.lookup(raw);
  if (contents instanceof PDFArray) return contents.asArray();
  return contents ? [raw] : [];
}

// Pages can share or inherit resources, so edit a copy.
function ownResources(node, context) {
  const inherited = context.lookup(node.getInheritableAttribute(name("Resources")));
  const copy = inherited instanceof PDFDict ? inherited.clone(context) : context.obj({});
  node.set(name("Resources"), copy);
  return copy;
}

function ownSubdict(resources, key, context) {
  const current = resources.lookup(name(key));
  const copy = current instanceof PDFDict ? current.clone(context) : context.obj({});
  resources.set(name(key), copy);
  return copy;
}

// Notes, stamps and form fields are drawn on top of the page, where the layers
// cannot reach them. Draw their appearance into the page instead.
function flattenAnnotations(node, resources, context) {
  const annotations = context.lookup(node.get(name("Annots")));
  if (!(annotations instanceof PDFArray)) return { operators: "", widgetsLeft: false };

  const objects = ownSubdict(resources, "XObject", context);
  const keep = [];
  let operators = "", widgetsLeft = false;

  annotations.asArray().forEach((entry, index) => {
    const annotation = context.lookup(entry);
    if (!(annotation instanceof PDFDict)) return;
    const flags = annotation.lookup(name("F"));
    const hidden = flags instanceof PDFNumber && (flags.asNumber() & 2) === 2;
    const look = hidden ? null : appearance(annotation, context);
    if (!look) {
      keep.push(entry);
      if (annotation.lookup(name("Subtype")) === name("Widget")) widgetsLeft = true;
      return;
    }
    const placement = place(annotation, look.stream.dict);
    if (!placement) return;
    const id = `InkspiracyNote${index}`;
    objects.set(name(id), look.ref);
    operators += `q /InkspiracyNormal gs ${placement.map(num).join(" ")} cm /${id} Do Q\n`;
  });

  node.set(name("Annots"), context.obj(keep));
  return { operators, widgetsLeft };
}

function appearance(annotation, context) {
  if (annotation.lookup(name("Subtype")) === name("Popup")) return null;
  const all = annotation.lookup(name("AP"));
  if (!(all instanceof PDFDict)) return null;
  let ref = all.get(name("N"));
  let stream = context.lookup(ref);
  if (stream instanceof PDFDict) {
    const state = annotation.lookup(name("AS"));
    if (!(state instanceof PDFName)) return null;
    ref = stream.get(state);
    stream = context.lookup(ref);
  }
  return stream instanceof PDFStream && ref instanceof PDFRef ? { ref, stream } : null;
}

// PDF 32000-1, 12.5.5: fit the appearance's transformed box into the annotation's rectangle.
function place(annotation, dict) {
  const read = (source, key) => source.lookup(name(key))?.asArray?.()
    .map((value) => source.context.lookup(value).asNumber());
  const rect = read(annotation, "Rect"), box = read(dict, "BBox");
  if (!rect || !box) return null;
  const [a, b, c, d, e, f] = read(dict, "Matrix") ?? [1, 0, 0, 1, 0, 0];
  const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]]
    .map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const left = Math.min(...xs), bottom = Math.min(...ys);
  const wide = Math.max(...xs) - left, tall = Math.max(...ys) - bottom;
  if (!wide || !tall) return null;
  const sx = Math.abs(rect[2] - rect[0]) / wide, sy = Math.abs(rect[3] - rect[1]) / tall;
  return [sx, 0, 0, sy, Math.min(rect[0], rect[2]) - left * sx, Math.min(rect[1], rect[3]) - bottom * sy];
}

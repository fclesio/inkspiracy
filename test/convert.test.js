import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import {
  PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber,
} from "../vendor/pdf-lib-1.17.1/pdf-lib.esm.min.js";
import { convert, inspect } from "../convert.js";

const name = (text) => PDFName.of(text);

// The drawing instructions of one page, in order.
function operators(page) {
  const { context } = page.doc;
  return page.node.lookup(name("Contents"), PDFArray).asArray().map((ref) => {
    const stream = context.lookup(ref);
    const bytes = Buffer.from(stream.getContents());
    const packed = stream.dict.get(name("Filter")) === name("FlateDecode");
    return (packed ? inflateSync(bytes) : bytes).toString("latin1");
  });
}

async function sample(draw = () => {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 100]);
  page.drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
  await draw(doc, page);
  return doc.save();
}

test("the page keeps its content between a white sheet and the color layers", async () => {
  const doc = await PDFDocument.load(await convert(await sample(), "red", 0.5));
  const page = doc.getPage(0);
  assert.deepEqual(page.getSize(), { width: 200, height: 100 });

  const parts = operators(page);
  assert.equal(parts.length, 3);
  assert.match(parts[0], /^q \/InkspiracyNormal gs 1 1 1 rg -9 -9 218 118 re f Q q\n$/);
  assert.match(parts[2], /\/InkspiracySaturation gs 0\.5 0\.5 0\.5 rg/);
  assert.match(parts[2], /\/InkspiracyScreen gs 1 0\.5 0\.5 rg -9 -9 218 118 re f Q\n$/);

  const states = page.node.Resources().lookup(name("ExtGState"), PDFDict);
  for (const mode of ["Normal", "Saturation", "Screen"]) {
    assert.equal(states.lookup(name(`Inkspiracy${mode}`), PDFDict).get(name("BM")), name(mode));
  }
});

test("keeping the original colors only lightens them", async () => {
  const doc = await PDFDocument.load(await convert(await sample(), "original", 0.55));
  const after = operators(doc.getPage(0)).at(-1);
  assert.doesNotMatch(after, /InkspiracySaturation/);
  assert.match(after, /\/InkspiracyScreen gs 0\.45 0\.45 0\.45 rg/);
});

test("every page is converted, also an empty one", async () => {
  const bytes = await sample((doc) => { doc.addPage([300, 300]); });
  const doc = await PDFDocument.load(await convert(bytes, "black", 1));
  assert.equal(doc.getPageCount(), 2);
  for (const page of doc.getPages()) assert.match(operators(page).at(-1), /InkspiracyScreen/);
});

test("a filled form field is drawn into the page", async () => {
  const bytes = await sample((doc, page) => {
    const field = doc.getForm().createTextField("who");
    field.setText("Ada");
    field.addToPage(page, { x: 20, y: 30, width: 100, height: 20, borderWidth: 0 });
  });
  const doc = await PDFDocument.load(await convert(bytes, "black", 0.5));
  const page = doc.getPage(0);
  const after = operators(page).at(-1);
  const id = after.match(/\/(InkspiracyNote\d+) Do/)?.[1];
  assert.ok(id, after);
  assert.ok(page.node.Resources().lookup(name("XObject"), PDFDict).has(name(id)));
  assert.match(after, /1 0 0 1 20 30 cm/);
  assert.ok(after.indexOf(id) < after.indexOf("InkspiracyScreen"), "the field must be under the color layer");
  assert.equal(page.node.Annots().size(), 0);
  assert.equal(doc.catalog.has(name("AcroForm")), false);
});

test("links stay clickable", async () => {
  const bytes = await sample((doc, page) => {
    page.node.set(name("Annots"), doc.context.obj([{ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10] }]));
  });
  const doc = await PDFDocument.load(await convert(bytes, "black", 0.5));
  assert.equal(doc.getPage(0).node.Annots().size(), 1);
});

test("a signed PDF is recognised", async () => {
  assert.deepEqual(await inspect(await sample()), { signed: false });
  const signed = await sample((doc) => {
    doc.catalog.set(name("AcroForm"), doc.context.obj({ Fields: [], SigFlags: PDFNumber.of(3) }));
  });
  assert.deepEqual(await inspect(signed), { signed: true });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanScan } from "../scan.js";

// The little of a browser canvas that scan mode uses.
class Canvas {
  width = 0;
  height = 0;
  getContext() {
    return {
      drawImage: (source) => { this.data = source.data.slice(); },
      getImageData: () => ({ data: this.data }),
      putImageData: (image) => { this.data = image.data; },
    };
  }
}
globalThis.document = { createElement: () => new Canvas() };

function photo(width, height, color) {
  const canvas = Object.assign(new Canvas(), { width, height, data: new Uint8ClampedArray(width * height * 4) });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) canvas.data.set([...color(x, y), 255], (y * width + x) * 4);
  }
  return canvas;
}
const at = (canvas, x, y) => [...canvas.data.subarray((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 4)];

test("gray and yellowish paper become white", () => {
  for (const paper of [[180, 180, 180], [220, 200, 150]]) {
    const clean = cleanScan(photo(300, 200, () => paper));
    assert.equal(clean.width, 300);
    assert.equal(clean.height, 200);
    for (const [x, y] of [[0, 0], [150, 100], [299, 199]]) assert.deepEqual(at(clean, x, y), [255, 255, 255, 255]);
  }
});

test("text stays dark while a shadow across the page disappears", () => {
  const isText = (x, y) => y % 40 < 4 && x % 10 < 5;
  const clean = cleanScan(photo(640, 480, (x, y) => {
    const paper = 230 - (x / 640) * 110; // the light falls off to the right
    return Array(3).fill(isText(x, y) ? paper * 0.15 : paper);
  }));
  for (const x of [12, 322, 622]) {
    assert.deepEqual(at(clean, x, 81), [0, 0, 0, 255], `text at ${x}`);
    assert.deepEqual(at(clean, x, 100), [255, 255, 255, 255], `paper at ${x}`);
  }
});

test("the source image is left alone", () => {
  const source = photo(50, 50, () => [180, 180, 180]);
  cleanScan(source);
  assert.deepEqual(at(source, 25, 25), [180, 180, 180, 255]);
});

test("a one-pixel image does not break it", () => {
  assert.equal(cleanScan(photo(1, 1, () => [200, 200, 200])).data.length, 4);
});

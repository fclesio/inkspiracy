import { test } from "node:test";
import assert from "node:assert/strict";
import { COLORS, tint, measure, saving } from "../ink.js";

const page = (...pixels) => Uint8ClampedArray.from(pixels.flatMap((rgb) => [...rgb, 255]));
const WHITE = [255, 255, 255], BLACK = [0, 0, 0], YELLOW = [255, 255, 0];
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test("tint turns full black into the chosen color at the chosen level", () => {
  assert.deepEqual(tint("black", 1), [0, 0, 0]);
  assert.deepEqual(tint("black", 0), [1, 1, 1]);
  assert.deepEqual(tint("red", 0.5), [1, 0.5, 0.5]);
  assert.deepEqual(tint("original", 0.25), [0.75, 0.75, 0.75]);
});

test("a blank page uses no ink and has no saving to show", () => {
  const blank = measure(page(WHITE, WHITE));
  assert.deepEqual(blank, { ink: 0, dark: 0, pale: 0 });
  assert.equal(saving(blank, blank, "black", 1), null);
});

test("black is printed by the black cartridge alone", () => {
  const { ink, dark, pale } = measure(page(BLACK, WHITE));
  near(ink, 1);
  near(dark, 1);
  assert.equal(pale, 0);
});

test("light colors that may vanish in one color are counted", () => {
  const { ink, pale } = measure(page(YELLOW, WHITE, BLACK, WHITE));
  near(ink, 2);
  near(pale, 0.25);
});

test("the saving follows the level and the number of cartridges", () => {
  const original = measure(page(BLACK, WHITE));
  near(saving(original, original, "black", 0.55), 0.45);
  near(saving(original, original, "original", 0.4), 0.6);
  near(saving(original, original, "red", 1), -1); // two cartridges for each black dot
});

test("cartridges match how each color is mixed from cyan, magenta and yellow", () => {
  for (const [id, { rgb, cartridges }] of Object.entries(COLORS)) {
    if (!rgb || id === "black") continue;
    assert.equal(cartridges, rgb.filter((channel) => channel === 0).length, id);
  }
});

// The ink model, shared by the preview, the estimate and the PDF writer.

export const COLORS = {
  original: { label: "Keep original colors" },
  black: { label: "Black", rgb: [0, 0, 0], cartridges: 1 },
  red: { label: "Red", rgb: [1, 0, 0], cartridges: 2 },
  cyan: { label: "Cyan", rgb: [0, 1, 1], cartridges: 1 },
  blue: { label: "Blue", rgb: [0, 0, 1], cartridges: 2 },
  magenta: { label: "Magenta", rgb: [1, 0, 1], cartridges: 1 },
  green: { label: "Green", rgb: [0, 1, 0], cartridges: 2 },
};

// The color to lay over the page in Screen mode so that full black
// comes out as the chosen color at the chosen ink level (0 to 1).
export function tint(color, level) {
  const rgb = COLORS[color].rgb ?? [0, 0, 0];
  return rgb.map((channel) => 1 - level * (1 - channel));
}

// Totals for one rendered page (RGBA pixels on a white background).
//   ink:  what the page uses now, with black printed by the black cartridge
//   dark: how dark the page is once color is removed
//   pale: share of colored pixels so light they may vanish in one color
export function measure(pixels) {
  let ink = 0, dark = 0, pale = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (min === 255) continue;
    const darkness = 255 - (0.3 * r + 0.59 * g + 0.11 * b);
    ink += 765 - r - g - b - 2 * (255 - max);
    dark += darkness;
    if (max - min > 130 && darkness < 60) pale++;
  }
  return { ink: ink / 255, dark: dark / 255, pale: pale / (pixels.length / 4) };
}

// Fraction of ink saved. Negative means the new version uses more.
// "page" is what gets recolored: the original, or its cleaned scan.
export function saving(original, page, color, level) {
  if (!original.ink) return null;
  const used = color === "original" ? page.ink : page.dark * COLORS[color].cartridges;
  return 1 - (level * used) / original.ink;
}

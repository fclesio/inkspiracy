// Scan mode: turns a photo of a document into clean ink on white paper.
// It estimates how bright the bare paper is around each spot, then divides it
// out, so gray backgrounds, soft shadows and yellow light become white.

const CELLS = 64;    // grid cells along the longest side
const PAPER = 0.9;   // the paper is about as bright as this percentile of a cell
const REACH = 2;     // cells; dark shapes narrower than about twice this keep their fill
const DARKEST = 48;  // never treat anything darker than this as paper
const BLACK = 0.25, WHITE = 0.85; // share of paper brightness that becomes full ink / no ink

const LEVELS = Uint8ClampedArray.from({ length: 512 }, (_, i) => ((i / 256 - BLACK) / (WHITE - BLACK)) * 255);

// Returns a new canvas; the source is left alone.
export function cleanScan(source) {
  const { width, height } = source;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(source, 0, 0);
  const image = pen.getImageData(0, 0, width, height);
  const { data } = image;

  const size = Math.max(1, Math.ceil(Math.max(width, height) / CELLS));
  const across = Math.ceil(width / size), down = Math.ceil(height / size);
  for (let channel = 0; channel < 3; channel++) {
    let paper = brightness(data, channel, width, height, size, across, down);
    // Growing then shrinking the bright areas fills in text and small dark shapes.
    paper = spread(paper, across, down, REACH, Math.max);
    paper = spread(paper, across, down, REACH, Math.min);
    divide(data, channel, width, height, size, across, down, smooth(paper, across, down));
  }
  pen.putImageData(image, 0, 0);
  return canvas;
}

function brightness(data, channel, width, height, size, across, down) {
  const grid = new Float32Array(across * down);
  const counts = new Uint32Array(256);
  const step = Math.max(1, size >> 4); // about 16 x 16 samples per cell are enough
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      counts.fill(0);
      let total = 0;
      const bottom = Math.min(height, (row + 1) * size), right = Math.min(width, (column + 1) * size);
      for (let y = row * size; y < bottom; y += step) {
        for (let x = column * size; x < right; x += step) {
          counts[data[(y * width + x) * 4 + channel]]++;
          total++;
        }
      }
      let value = 255;
      for (let left = total * (1 - PAPER) - counts[255]; left > 0 && value > 0;) left -= counts[--value];
      grid[row * across + column] = Math.max(DARKEST, value);
    }
  }
  return grid;
}

// Replaces each cell with the largest or smallest value nearby, one direction at a time.
function spread(grid, across, down, reach, pick) {
  const pass = (from, stride, length, lineStride, lines) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      for (let i = 0; i < length; i++) {
        let value = from[line * lineStride + i * stride];
        for (let j = Math.max(0, i - reach); j <= Math.min(length - 1, i + reach); j++) {
          value = pick(value, from[line * lineStride + j * stride]);
        }
        to[line * lineStride + i * stride] = value;
      }
    }
    return to;
  };
  return pass(pass(grid, 1, across, across, down), across, down, 1, across);
}

function smooth(grid, across, down) {
  return grid.map((_, i) => {
    const column = i % across, row = (i - column) / across;
    let sum = 0, count = 0;
    for (let y = Math.max(0, row - 1); y <= Math.min(down - 1, row + 1); y++) {
      for (let x = Math.max(0, column - 1); x <= Math.min(across - 1, column + 1); x++) {
        sum += grid[y * across + x];
        count++;
      }
    }
    return sum / count;
  });
}

// The paper brightness between cell centers is interpolated, so cells leave no visible edges.
function divide(data, channel, width, height, size, across, down, paper) {
  const place = (i, cells) => {
    const at = Math.min(cells - 1, Math.max(0, (i + 0.5) / size - 0.5));
    const first = Math.floor(at);
    return [first, Math.min(cells - 1, first + 1), at - first];
  };
  const columns = Array.from({ length: width }, (_, x) => place(x, across));
  const left = Uint16Array.from(columns, (c) => c[0]);
  const right = Uint16Array.from(columns, (c) => c[1]);
  const share = Float32Array.from(columns, (c) => c[2]);
  const line = new Float32Array(across);
  for (let y = 0; y < height; y++) {
    const [top, bottom, part] = place(y, down);
    for (let c = 0; c < across; c++) {
      line[c] = paper[top * across + c] * (1 - part) + paper[bottom * across + c] * part;
    }
    for (let x = 0, i = y * width * 4 + channel; x < width; x++, i += 4) {
      const a = line[left[x]];
      const ratio = data[i] / (a + (line[right[x]] - a) * share[x]);
      data[i] = LEVELS[Math.min(511, (ratio * 256) | 0)];
    }
  }
}

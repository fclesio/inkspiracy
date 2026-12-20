// A minimal ZIP writer for several page images. Nothing is compressed: PNG and JPG already are.

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

// Writes [value, byteCount] pairs, little-endian.
function record(...fields) {
  const bytes = [];
  for (const [value, size] of fields) {
    for (let i = 0; i < size; i++) bytes.push(Math.floor(value / 2 ** (8 * i)) & 255);
  }
  return Uint8Array.from(bytes);
}

export async function zip(files) {
  const body = [], index = [];
  let offset = 0, indexSize = 0;
  for (const { name, blob } of files) {
    const data = new Uint8Array(await blob.arrayBuffer());
    const title = new TextEncoder().encode(name);
    // version, UTF-8 names, stored, time, date (1980-01-01), crc, sizes, name length, extra length
    const common = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4],
      [data.length, 4], [data.length, 4], [title.length, 2], [0, 2]];
    const local = record([0x04034b50, 4], ...common);
    const central = record([0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]);
    body.push(local, title, blob);
    index.push(central, title);
    offset += local.length + title.length + data.length;
    indexSize += central.length + title.length;
  }
  const end = record([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2],
    [indexSize, 4], [offset, 4], [0, 2]);
  return new Blob([...body, ...index, end], { type: "application/zip" });
}

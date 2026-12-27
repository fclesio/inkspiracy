import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { zip } from "../zip.js";

// Reads an archive back through its index, the way unzip programs do.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  assert.equal(at + size, end);
  const files = [];
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const crc = view.getUint32(at + 16, true), length = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + length);
    assert.equal(crc32(data), crc, name);
    files.push({ name, text: new TextDecoder().decode(data) });
    at += 46 + nameLength;
  }
  return files;
}

const archive = async (files) => {
  const blob = await zip(files.map(({ name, text }) => ({ name, blob: new Blob([text]) })));
  assert.equal(blob.type, "application/zip");
  return new Uint8Array(await blob.arrayBuffer());
};

test("every file comes back with its name and contents", async () => {
  const files = [
    { name: "page-1.png", text: "first" },
    { name: "página-2.png", text: "second, longer" },
    { name: "empty.png", text: "" },
  ];
  assert.deepEqual(unzip(await archive(files)), files);
});

test("an empty archive is still valid", async () => {
  assert.deepEqual(unzip(await archive([])), []);
});

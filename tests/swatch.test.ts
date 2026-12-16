import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { test } from "node:test";
import { crc32, inflateSync } from "node:zlib";
import { LOGO_COLOURS, PALETTE, SWATCHES, swatchFile } from "../scripts/brand.ts";
import { pngSize } from "../scripts/png.ts";
import { swatchPng } from "../scripts/swatch.ts";
import { REPOSITORY } from "../scripts/tools.ts";

const WIDTH = 600;
const HEIGHT = 90;
const ROW = 1 + WIDTH * 3;

function chunks(png: Uint8Array): { type: string; data: Buffer; crc: number }[] {
  const bytes = Buffer.from(png);
  const found = [];
  for (let offset = 8; offset < bytes.length; ) {
    const length = bytes.readUInt32BE(offset);
    found.push({
      type: bytes.toString("latin1", offset + 4, offset + 8),
      data: bytes.subarray(offset + 8, offset + 8 + length),
      crc: bytes.readUInt32BE(offset + 8 + length),
    });
    offset += 12 + length;
  }
  return found;
}

/** The pixel at (x, y) of a swatch, as "rrggbb". */
function pixel(rows: Buffer, x: number, y: number): string {
  assert.equal(rows[y * ROW], 0, `row ${y} has filter 0`);
  const start = y * ROW + 1 + x * 3;
  return rows.subarray(start, start + 3).toString("hex");
}

test("a swatch is a 600 × 90 truecolour PNG: one IDAT, correct CRCs, no other chunks", () => {
  const png = swatchPng("#da572b");
  assert.deepEqual(pngSize(png), { width: WIDTH, height: HEIGHT });
  assert.equal(Buffer.from(png).toString("hex", 0, 8), "89504e470d0a1a0a");
  const found = chunks(png);
  assert.deepEqual(
    found.map((chunk) => chunk.type),
    ["IHDR", "IDAT", "IEND"],
  );
  // Bit depth 8, colour type 2 (truecolour), then no compression method, filter method or interlace.
  assert.deepEqual([...(found[0]?.data.subarray(8) ?? [])], [8, 2, 0, 0, 0]);
  for (const { type, data, crc } of found) {
    assert.equal(crc, crc32(Buffer.concat([Buffer.from(type, "latin1"), data])), type);
  }
});

test("a swatch is its colour inside a 2-pixel Warm Slate border", () => {
  const idat = chunks(swatchPng("#fbe3d6")).find((chunk) => chunk.type === "IDAT");
  const rows = inflateSync(idat?.data ?? Buffer.alloc(0));
  assert.equal(rows.length, ROW * HEIGHT);
  const border = "5e4f49";
  const inside = "fbe3d6";
  const expected: [x: number, y: number, colour: string][] = [
    [0, 0, border],
    [WIDTH - 1, 0, border],
    [300, 1, border],
    [0, 45, border],
    [1, 45, border],
    [2, 45, inside],
    [300, 2, inside],
    [WIDTH - 3, 45, inside],
    [WIDTH - 2, 45, border],
    [WIDTH - 1, 45, border],
    [300, HEIGHT - 3, inside],
    [300, HEIGHT - 2, border],
    [0, HEIGHT - 1, border],
    [WIDTH - 1, HEIGHT - 1, border],
  ];
  for (const [x, y, colour] of expected) {
    assert.equal(pixel(rows, x, y), colour, `pixel ${x}, ${y}`);
  }
});

test("a swatch's bytes are the same on every call, and differ with the colour", () => {
  assert.deepEqual(swatchPng("#da572b"), swatchPng("#da572b"));
  assert.deepEqual(swatchPng("#DA572B"), swatchPng("#da572b"));
  assert.notDeepEqual(swatchPng("#da572b"), swatchPng("#b4441e"));
});

test("a hex that isn't #rrggbb is refused", () => {
  for (const hex of ["", "da572b", "#fff", "#da572", "#da572bb", "#gg0000", "rgb(1, 2, 3)"]) {
    assert.throws(() => swatchPng(hex), /#rrggbb/, hex);
  }
});

test("a colour's swatch file is named after it", () => {
  assert.equal(SWATCHES, "assets/colours");
  assert.equal(swatchFile("Leaf Orange"), "assets/colours/leaf-orange.png");
  assert.equal(swatchFile("Peach 50"), "assets/colours/peach-50.png");
  assert.equal(swatchFile("Tree and wordmark"), "assets/colours/tree-and-wordmark.png");
});

test("the logo's colours are named as the pack's README names them", () => {
  assert.deepEqual(
    LOGO_COLOURS.map(({ name, hex }) => [name, hex]),
    [
      ["Leaf fade 1", "#cf512f"],
      ["Leaf fade 2", "#d26037"],
      ["Leaf fade 3", "#dc7e56"],
      ["Leaf fade 4", "#e49470"],
      ["Tree and wordmark", "#181617"],
    ],
  );
});

test("every swatch file is the swatch of its colour, and no other file is there", async () => {
  const colours = [...PALETTE, ...LOGO_COLOURS];
  for (const { name, hex } of colours) {
    const file = await readFile(join(REPOSITORY, ...swatchFile(name).split("/")));
    assert.ok(Buffer.from(swatchPng(hex)).equals(file), `${name}'s swatch is ${hex}`);
  }
  assert.deepEqual(
    (await readdir(join(REPOSITORY, ...SWATCHES.split("/")))).sort(),
    colours.map(({ name }) => basename(swatchFile(name))).sort(),
  );
});

// A colour's swatch: a small PNG of the colour inside a thin Warm Slate border, so Paper and the light
// peaches show on a white page. The pages show it as a picture, because SharePoint's text web part
// can't be relied on to keep a custom colour. The files in `assets/colours/` are what this makes.

import { crc32, deflateSync } from "node:zlib";

const WIDTH = 600;
const HEIGHT = 90;
const BORDER = 2;
const BORDER_COLOUR = [0x5e, 0x4f, 0x49];
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ROW = 1 + WIDTH * 3;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length, 0);
  body.copy(bytes, 4);
  bytes.writeUInt32BE(crc32(body), 8 + data.length);
  return bytes;
}

/**
 * The swatch of a colour written `#rrggbb`: 600 × 90 pixels, 8-bit truecolour, one IDAT of rows
 * with filter 0, and no other chunks. The same colour always gives the same bytes.
 */
export function swatchPng(hex: string): Uint8Array {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (match === null) {
    throw new Error("A swatch's colour is written #rrggbb.");
  }
  const fill = [...Buffer.from(match[1] ?? "", "hex")];
  const rows = Buffer.alloc(HEIGHT * ROW);
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const edge = x < BORDER || x >= WIDTH - BORDER || y < BORDER || y >= HEIGHT - BORDER;
      rows.set(edge ? BORDER_COLOUR : fill, y * ROW + 1 + x * 3);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header[8] = 8;
  header[9] = 2;
  return new Uint8Array(
    Buffer.concat([
      SIGNATURE,
      chunk("IHDR", header),
      // Level 9 gives the same bytes in Node's zlib and in stock zlib; the default level doesn't.
      chunk("IDAT", deflateSync(rows, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

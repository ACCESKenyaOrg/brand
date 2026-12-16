// Reading a PNG's header: its size in pixels, and the resolution it's tagged with.

// A PNG's signature, then the four letters of its chunks' names, as numbers.
const PNG_SIGNATURE = [0x89504e47, 0x0d0a1a0a];
const IHDR = 0x49484452;
const PHYS = 0x70485973;
const IDAT = 0x49444154;

export interface PngHeader {
  /** In pixels. */
  width: number;
  height: number;
  /** Dots per inch, or 96 for a PNG without a resolution, as pandoc reads it. */
  dpiX: number;
  dpiY: number;
}

/** A PNG's header, or nothing if the bytes aren't a PNG. */
export function pngHeader(bytes: Uint8Array): PngHeader | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length < 24 ||
    view.getUint32(0) !== PNG_SIGNATURE[0] ||
    view.getUint32(4) !== PNG_SIGNATURE[1] ||
    view.getUint32(12) !== IHDR
  ) {
    return undefined;
  }
  let dpiX = 96;
  let dpiY = 96;
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    if (type === PHYS && length === 9 && view.getUint8(offset + 16) === 1) {
      const x = Math.round(view.getUint32(offset + 8) * 0.0254);
      const y = Math.round(view.getUint32(offset + 12) * 0.0254);
      if (x > 0 && y > 0) {
        [dpiX, dpiY] = [x, y];
      }
    }
    if (type === IDAT) {
      break;
    }
    offset += 12 + length;
  }
  return { width: view.getUint32(16), height: view.getUint32(20), dpiX, dpiY };
}

/** A PNG's size in pixels, as its header says. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const header = pngHeader(bytes);
  if (header === undefined) {
    throw new Error("A picture isn't a PNG.");
  }
  return { width: header.width, height: header.height };
}

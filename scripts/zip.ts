// A reader for ZIP files (the logo pack, Office files), on Node's built-ins alone. It lists the
// central directory and reads one entry at a time. It refuses what it can't read faithfully: ZIP64,
// encryption and any method but stored or deflated. Errors say what failed, never a file's name or
// content.
import { crc32, inflateRawSync } from "node:zlib";

export interface ZipEntry {
  name: string;
  method: 0 | 8;
  crc32: number;
  compressedSize: number;
  size: number;
  offset: number;
}

const END_SIGNATURE = 0x06054b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const END_SIZE = 22;
const ZIP64_LOCATOR_SIZE = 20;
const CENTRAL_SIZE = 46;
const LOCAL_SIZE = 30;
const LONGEST_COMMENT = 0xffff;
const ENCRYPTED = 0x1;
const FIELD_FULL_16 = 0xffff;
const FIELD_FULL_32 = 0xffffffff;

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Where the end-of-central-directory record starts, or -1 when there is none. */
function findEnd(data: DataView): number {
  const last = data.byteLength - END_SIZE;
  for (let at = last; at >= 0 && last - at <= LONGEST_COMMENT; at--) {
    if (data.getUint32(at, true) === END_SIGNATURE) {
      return at;
    }
  }
  return -1;
}

export function zipEntries(bytes: Uint8Array): ZipEntry[] {
  const data = view(bytes);
  const end = findEnd(data);
  if (end < 0) {
    throw new Error("Not a ZIP file");
  }
  const count = data.getUint16(end + 10, true);
  const directorySize = data.getUint32(end + 12, true);
  const directoryOffset = data.getUint32(end + 16, true);
  const hasLocator =
    end >= ZIP64_LOCATOR_SIZE &&
    data.getUint32(end - ZIP64_LOCATOR_SIZE, true) === ZIP64_LOCATOR_SIGNATURE;
  if (
    hasLocator ||
    count === FIELD_FULL_16 ||
    directorySize === FIELD_FULL_32 ||
    directoryOffset === FIELD_FULL_32
  ) {
    throw new Error("ZIP unsupported: ZIP64");
  }
  if (directoryOffset + directorySize > end) {
    throw new Error("ZIP corrupt: central directory");
  }

  const entries: ZipEntry[] = [];
  let at = directoryOffset;
  for (let index = 0; index < count; index++) {
    if (at + CENTRAL_SIZE > end || data.getUint32(at, true) !== CENTRAL_SIGNATURE) {
      throw new Error("ZIP corrupt: central directory");
    }
    const flags = data.getUint16(at + 8, true);
    const method = data.getUint16(at + 10, true);
    const compressedSize = data.getUint32(at + 20, true);
    const size = data.getUint32(at + 24, true);
    const nameLength = data.getUint16(at + 28, true);
    const extraLength = data.getUint16(at + 30, true);
    const commentLength = data.getUint16(at + 32, true);
    const offset = data.getUint32(at + 42, true);
    if (at + CENTRAL_SIZE + nameLength + extraLength + commentLength > end) {
      throw new Error("ZIP corrupt: central directory");
    }
    if (compressedSize === FIELD_FULL_32 || size === FIELD_FULL_32 || offset === FIELD_FULL_32) {
      throw new Error("ZIP unsupported: ZIP64");
    }
    if ((flags & ENCRYPTED) !== 0) {
      throw new Error("ZIP unsupported: encrypted entry");
    }
    if (method !== 0 && method !== 8) {
      throw new Error("ZIP unsupported: compression method");
    }
    const nameStart = at + CENTRAL_SIZE;
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength)),
      method,
      crc32: data.getUint32(at + 16, true),
      compressedSize,
      size,
      offset,
    });
    at = nameStart + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** The entry's content, checked against its size and CRC-32. */
export function zipEntryBytes(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const data = view(bytes);
  if (
    entry.offset + LOCAL_SIZE > bytes.length ||
    data.getUint32(entry.offset, true) !== LOCAL_SIGNATURE
  ) {
    throw new Error("ZIP corrupt: entry header");
  }
  // The local header's own sizes can be zero (a data descriptor follows), so only its lengths are used.
  const start =
    entry.offset +
    LOCAL_SIZE +
    data.getUint16(entry.offset + 26, true) +
    data.getUint16(entry.offset + 28, true);
  const end = start + entry.compressedSize;
  if (end > bytes.length) {
    throw new Error("ZIP corrupt: entry data");
  }
  const stored = bytes.subarray(start, end);
  let content: Uint8Array;
  if (entry.method === 0) {
    content = new Uint8Array(stored);
  } else {
    try {
      content = new Uint8Array(
        inflateRawSync(stored, { maxOutputLength: Math.max(entry.size, 1) }),
      );
    } catch {
      throw new Error("ZIP corrupt: compressed data");
    }
  }
  if (content.length !== entry.size) {
    throw new Error("ZIP corrupt: size");
  }
  if (crc32(content) !== entry.crc32) {
    throw new Error("ZIP corrupt: checksum");
  }
  return content;
}

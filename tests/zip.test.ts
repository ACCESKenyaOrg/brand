import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { LOGO_PACK, LOGO_ZIP } from "../scripts/brand.ts";
import { zipEntries, zipEntryBytes } from "../scripts/zip.ts";

const ROOT = join(import.meta.dirname, "..");
const README = "acces-logo-pack/README.md";

test("reads the logo pack's entries", async () => {
  const names = zipEntries(await readFile(join(ROOT, LOGO_ZIP))).map((entry) => entry.name);
  assert.ok(names.includes(README));
  assert.ok(names.includes("acces-logo-pack/svg/acces-logo-horizontal.svg"));
});

test("an entry's bytes are the file's", async () => {
  const zip = await readFile(join(ROOT, LOGO_ZIP));
  const entry = zipEntries(zip).find((candidate) => candidate.name === README);
  assert.ok(entry);
  assert.deepEqual(
    zipEntryBytes(zip, entry),
    new Uint8Array(await readFile(join(ROOT, LOGO_PACK, "README.md"))),
  );
});

test("bytes that aren't a ZIP are refused", () => {
  assert.throws(() => zipEntries(new TextEncoder().encode("not a zip")), /Not a ZIP file/);
});

/** A one-entry ZIP built by hand, so each test can break one field of it. */
function zipOf(options: { method?: number; flags?: number; zip64?: boolean; crc?: number }) {
  const text = "hello hello hello hello";
  const data = new TextEncoder().encode(text);
  const method = options.method ?? 8;
  const body = method === 8 ? deflateRawSync(data) : data;
  const name = new TextEncoder().encode("a.txt");
  const flags = options.flags ?? 0;
  const crc = options.crc ?? crc32(data);

  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(flags, 6);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.set(name, 30);

  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(flags, 8);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(options.zip64 ? 0xffffffff : body.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  central.set(name, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + body.length, 16);
  return { zip: Buffer.concat([local, body, central, end]), text };
}

test("a stored or deflated entry reads back as written", () => {
  for (const method of [0, 8]) {
    const { zip, text } = zipOf({ method });
    const [entry] = zipEntries(zip);
    assert.ok(entry);
    assert.equal(entry.method, method);
    assert.equal(new TextDecoder().decode(zipEntryBytes(zip, entry)), text);
  }
});

test("a wrong checksum is refused", () => {
  const { zip } = zipOf({ crc: 1 });
  const [entry] = zipEntries(zip);
  assert.ok(entry);
  assert.throws(() => zipEntryBytes(zip, entry), /checksum/);
});

test("ZIP64, encryption and other methods are refused", () => {
  assert.throws(() => zipEntries(zipOf({ zip64: true }).zip), /ZIP64/);
  assert.throws(() => zipEntries(zipOf({ flags: 1 }).zip), /encrypted/);
  assert.throws(() => zipEntries(zipOf({ method: 12 }).zip), /compression method/);
});

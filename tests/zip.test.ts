import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { LOGO_PACK, LOGO_ZIP } from "../scripts/brand.ts";
import { zipEntries, zipEntryBytes } from "../scripts/zip.ts";
import { zipOf } from "./zip-fixture.ts";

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

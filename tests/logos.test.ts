import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { LOCKUPS, LOGO_PACK, LOGO_ZIP } from "../scripts/brand.ts";
import { pngHeader, pngSize } from "../scripts/png.ts";
import { zipEntries } from "../scripts/zip.ts";

const ROOT = join(import.meta.dirname, "..");
const PREFIX = "acces-logo-pack/";

/** The pack's files, as `/` paths inside the pack, sorted. */
async function packFiles(): Promise<string[]> {
  const entries = await readdir(join(ROOT, LOGO_PACK), { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => path.slice(join(ROOT, LOGO_PACK).length + 1).replaceAll("\\", "/"))
    .sort();
}

async function zipFiles() {
  const zip = zipEntries(await readFile(join(ROOT, LOGO_ZIP)));
  return zip.filter((entry) => !entry.name.endsWith("/"));
}

test("the ZIP holds exactly the pack's files", async () => {
  const names = (await zipFiles()).map((entry) => entry.name);
  assert.ok(names.every((name) => name.startsWith(PREFIX)));
  assert.deepEqual(names.map((name) => name.slice(PREFIX.length)).sort(), await packFiles());
});

test("each file in the ZIP matches the file in the folder", async () => {
  for (const entry of await zipFiles()) {
    const file = await readFile(join(ROOT, LOGO_PACK, entry.name.slice(PREFIX.length)));
    assert.equal(file.length, entry.size, entry.name);
    assert.equal(crc32(file), entry.crc32, entry.name);
  }
});

test("every lockup is there as SVG, PDF and a 1024 px PNG", async () => {
  const files = new Set(await packFiles());
  for (const lockup of LOCKUPS) {
    assert.ok(files.has(`svg/${lockup.file}.svg`), lockup.file);
    assert.ok(files.has(`pdf/${lockup.file}.pdf`), lockup.file);
    assert.ok(files.has(`png/${lockup.file}-1024.png`), lockup.file);
  }
});

const RGB_NO_ALPHA = 2;
const LOCKUP_SIZES = [256, 512, 1024, 2048, 4096];

test("every lockup PNG has a twin on white", async () => {
  const files = await packFiles();
  const transparent = LOCKUPS.flatMap((lockup) =>
    LOCKUP_SIZES.map((size) => `${lockup.file}-${size}`).filter((name) =>
      files.includes(`png/${name}.png`),
    ),
  );
  for (const lockup of LOCKUPS) {
    assert.ok(
      transparent.some((name) => name.startsWith(`${lockup.file}-`)),
      lockup.file,
    );
  }
  for (const name of transparent) {
    const twin = await readFile(join(ROOT, LOGO_PACK, "png-on-white", `${name}-on-white.png`));
    const original = await readFile(join(ROOT, LOGO_PACK, "png", `${name}.png`));
    assert.deepEqual(pngSize(twin), pngSize(original), name);
    assert.equal(pngHeader(twin)?.dpiX, pngHeader(original)?.dpiX, name);
    assert.equal(twin[25], RGB_NO_ALPHA, `${name} has no alpha channel`);
  }
  assert.deepEqual(
    files.filter((file) => file.startsWith("png-on-white/")),
    transparent.map((name) => `png-on-white/${name}-on-white.png`).sort(),
  );
});

test("no banned version is in the pack", async () => {
  const banned = /white-tree|reverse|outline|invert/i;
  const paths = [...(await packFiles()), ...(await zipFiles()).map((entry) => entry.name)];
  assert.deepEqual(
    paths.filter((path) => banned.test(path)),
    [],
  );
});

test("the guide's fonts are WOFF2 files", async () => {
  for (const font of ["bricolage-grotesque-opsz.woff2", "figtree.woff2"]) {
    const bytes = await readFile(join(ROOT, "guide", "fonts", font));
    assert.equal(bytes.subarray(0, 4).toString("latin1"), "wOF2", font);
  }
});

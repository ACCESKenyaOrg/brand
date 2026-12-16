import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { test } from "node:test";
import { CANVA_KITS, LOGO_PACK } from "../scripts/brand.ts";
import { readPages } from "../scripts/pages.ts";
import { privacyProblems } from "../scripts/privacy.ts";
import { REPOSITORY, runTool } from "../scripts/tools.ts";
import { zipEntries, zipEntryBytes } from "../scripts/zip.ts";

const KITS = join(REPOSITORY, ...CANVA_KITS.split("/"));
const PAGES = join(REPOSITORY, "pages");

/** One order for every list of names, so two lists of the same names always agree. */
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Each kit's folder, with the names of its files. */
async function kits(): Promise<{ name: string; files: string[] }[]> {
  const found: { name: string; files: string[] }[] = [];
  for (const entry of await readdir(KITS, { withFileTypes: true })) {
    assert.ok(entry.isDirectory(), `${entry.name} is a kit's folder`);
    const inside = await readdir(join(KITS, entry.name), { withFileTypes: true });
    assert.ok(
      inside.every((file) => file.isFile()),
      `${entry.name} holds files only`,
    );
    found.push({ name: entry.name, files: inside.map((file) => file.name).sort(byName) });
  }
  return found.sort((a, b) => byName(a.name, b.name));
}

const templatesPage = async () =>
  (await readPages(PAGES)).find((page) => page.slug === "templates")?.markdown ?? "";

test("each Canva kit is a folder of one PDF of steps and one ZIP of files, and nothing else", async () => {
  const found = await kits();
  assert.ok(found.length > 0, "there is a kit");
  for (const kit of found) {
    assert.deepEqual(kit.files.map((file) => extname(file).toLowerCase()).sort(byName), [
      ".pdf",
      ".zip",
    ]);
  }
});

test("the Instagram kit keeps the names it was delivered with, which the owner's links use", async () => {
  const instagram = (await kits()).find((kit) => kit.name === "Instagram kit");
  assert.deepEqual(instagram?.files, [
    "acces-instagram-kit-files.zip",
    "acces-instagram-kit-steps.pdf",
  ]);
});

test("every kit has its line on the Templates page, and every line names a kit", async () => {
  const section = (await templatesPage())
    .split(/^## /m)
    .find((part) => part.startsWith("Canva kits\n"));
  assert.ok(section, "the Templates page has a Canva kits section");
  const items = section.split("\n").filter((line) => line.startsWith("- "));
  const named = [...section.matchAll(/^- \*\*([^*:]+):\*\*/gm)].map((match) => match[1] ?? "");
  assert.equal(named.length, items.length, "each item starts with its kit's name in bold");
  assert.deepEqual(
    named.sort(byName),
    (await kits()).map((kit) => kit.name),
  );
});

test("the Templates and Downloads pages link to the Canva kits library", async () => {
  for (const page of (await readPages(PAGES)).filter((entry) =>
    ["templates", "downloads"].includes(entry.slug),
  )) {
    assert.ok(page.markdown.includes("](library:Canva%20kits)"), page.file);
  }
});

test("nothing private is in a kit's files, its PDF's author or its PDF's links", async () => {
  let checked = 0;
  for (const kit of await kits()) {
    for (const file of kit.files) {
      const bytes = await readFile(join(KITS, kit.name, file));
      const where = `${kit.name}/${file}`;
      if (extname(file).toLowerCase() === ".zip") {
        for (const entry of zipEntries(bytes).filter((item) => /\.(?:txt|md)$/i.test(item.name))) {
          const text = new TextDecoder().decode(zipEntryBytes(bytes, entry));
          assert.deepEqual(privacyProblems(text), [], `${where}: ${entry.name}`);
          checked += 1;
        }
      } else {
        // The PDF's bytes are scanned for these two entries alone: its font tables look like phone numbers.
        // An author written any other way, such as a hex string, fails: its name couldn't be read here.
        const pdf = Buffer.from(bytes).toString("latin1");
        for (const [, written] of pdf.matchAll(/\/Author(?![\w#])(\s*\(ACCES\))?/g)) {
          assert.ok(written !== undefined, `${where}: the author must be written as (ACCES)`);
        }
        for (const [, address] of pdf.matchAll(/\/URI\s*\(([^)]*)\)/g)) {
          assert.deepEqual(privacyProblems(address ?? ""), [], `${where}: a link`);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 0, "the scan found something to read");
});

test("each logo in a kit's ZIP is a file of the logo pack, byte for byte", async () => {
  const pack = new Set<string>();
  const files = await readdir(join(REPOSITORY, ...LOGO_PACK.split("/")), {
    recursive: true,
    withFileTypes: true,
  });
  for (const file of files.filter((entry) => entry.isFile())) {
    pack.add(sha256(await readFile(join(file.parentPath, file.name))));
  }
  let checked = 0;
  for (const kit of await kits()) {
    for (const file of kit.files.filter((name) => extname(name).toLowerCase() === ".zip")) {
      const bytes = await readFile(join(KITS, kit.name, file));
      for (const entry of zipEntries(bytes)) {
        const folders = entry.name.split("/").slice(0, -1);
        if (entry.name.endsWith("/") || !folders.includes("logos")) continue;
        assert.ok(
          pack.has(sha256(zipEntryBytes(bytes, entry))),
          `${kit.name}/${file}: ${entry.name} isn't a file of the logo pack, byte for byte`,
        );
        checked += 1;
      }
    }
  }
  assert.ok(checked > 0, "the kits have logos to check");
});

test("GitHub's source archives leave each Canva kit file out, but not the logo pack's ZIP", async () => {
  const exportIgnore = async (path: string) =>
    (
      await runTool("git", ["check-attr", "export-ignore", "--", path], { cwd: REPOSITORY })
    ).stdout.trim();
  for (const kit of await kits()) {
    for (const file of kit.files) {
      const path = `${CANVA_KITS}/${kit.name}/${file}`;
      assert.equal(await exportIgnore(path), `${path}: export-ignore: set`);
    }
  }
  assert.equal(
    await exportIgnore("assets/logos/acces-logo-pack.zip"),
    "assets/logos/acces-logo-pack.zip: export-ignore: unspecified",
  );
});

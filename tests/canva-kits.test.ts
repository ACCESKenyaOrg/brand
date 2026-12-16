import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { test } from "node:test";
import { CANVA_KITS } from "../scripts/brand.ts";
import { readPages } from "../scripts/pages.ts";
import { privacyProblems } from "../scripts/privacy.ts";
import { REPOSITORY, runTool } from "../scripts/tools.ts";
import { zipEntries, zipEntryBytes } from "../scripts/zip.ts";

const KITS = join(REPOSITORY, ...CANVA_KITS.split("/"));
const PAGES = join(REPOSITORY, "pages");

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
    found.push({ name: entry.name, files: inside.map((file) => file.name).sort() });
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

const templatesPage = async () =>
  (await readPages(PAGES)).find((page) => page.slug === "templates")?.markdown ?? "";

test("each Canva kit is a folder of one PDF of steps and one ZIP of files, and nothing else", async () => {
  const found = await kits();
  assert.ok(found.length > 0, "there is a kit");
  for (const kit of found) {
    assert.deepEqual(kit.files.map((file) => extname(file).toLowerCase()).sort(), [".pdf", ".zip"]);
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
    named.sort(),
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
        const pdf = Buffer.from(bytes).toString("latin1");
        for (const [, author] of pdf.matchAll(/\/Author\s*\(([^)]*)\)/g)) {
          assert.equal(author, "ACCES", `${where}: its author`);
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

test("GitHub's source archives leave the Canva kits out, and nothing else of the repository", async () => {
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

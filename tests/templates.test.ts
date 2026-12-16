import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { CONTACT, OFFICE_THEME } from "../scripts/brand.ts";
import { inspectOffice, packFileHashes } from "../scripts/office.ts";
import { privacyProblems } from "../scripts/privacy.ts";

const ROOT = join(import.meta.dirname, "..");
const PRESENTATION = join(ROOT, "templates", "ACCES presentation.potx");

const OFFICE_FONTS = [
  "Segoe UI",
  "Aptos",
  "+mj-lt",
  "+mn-lt",
  "+mj-ea",
  "+mn-ea",
  "+mj-cs",
  "+mn-cs",
];

const presentation = async () => inspectOffice(await readFile(PRESENTATION));

// A text field's ID (the slide number's `<a:fld id="{…}">`) must be a GUID by the schema. It names
// the field, not a site, a tenant or a person, so the privacy check leaves it out, and only it.
const FIELD_ID = /(<a:fld\s[^>]*\bid=")\{[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}\}"/gi;

test("the presentation is a 16:9 PowerPoint template", async () => {
  const facts = await presentation();
  assert.equal(
    facts.mainContentType,
    "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml",
  );
  assert.deepEqual(facts.pageSize, { width: 12192000, height: 6858000 });
});

test("its theme is ACCES: the brand colours, Segoe UI headings and Aptos text", async () => {
  const { theme } = await presentation();
  assert.equal(theme.name, "ACCES");
  assert.deepEqual(theme.colours, OFFICE_THEME);
  assert.equal(theme.majorLatin, "Segoe UI");
  assert.equal(theme.minorLatin, "Aptos");
  assert.deepEqual(theme.otherScripts, []);
});

test("it names no other font and embeds none", async () => {
  const facts = await presentation();
  assert.deepEqual(
    facts.fontsNamed.filter((font) => !OFFICE_FONTS.includes(font)),
    [],
  );
  assert.equal(facts.embedsFonts, false);
});

test("every picture is a logo from the pack, unchanged", async () => {
  const { media } = await presentation();
  const pack = await packFileHashes();
  assert.ok(media.length > 0);
  for (const picture of media) {
    assert.ok(pack.has(picture.sha256), picture.part);
  }
  const logos = media.map((picture) => pack.get(picture.sha256) ?? "");
  assert.ok(logos.some((logo) => logo.startsWith("png/acces-logo-foundation-horizontal-")));
});

test("it has the eight layouts", async () => {
  assert.deepEqual((await presentation()).layouts, [
    "Title slide",
    "Title slide, ACCES Foundation",
    "Section",
    "Title and content",
    "Two columns",
    "Title only",
    "Blank",
    "Thank you",
  ]);
});

test("it carries the website and no private details", async () => {
  const facts = await presentation();
  assert.ok(facts.text.split("\n").some((line) => line.includes(CONTACT.web)));
  assert.ok(facts.parts.length > 0);
  for (const part of facts.parts) {
    assert.deepEqual(privacyProblems(part.text.replace(FIELD_ID, '$1"')), [], part.name);
  }
});

test("its properties name ACCES, not a person", async () => {
  const facts = await presentation();
  assert.equal(facts.properties.creator, "ACCES");
  assert.ok(["ACCES", ""].includes(facts.properties.lastModifiedBy));
  const app = facts.parts.find((part) => part.name === "docProps/app.xml")?.text ?? "";
  assert.doesNotMatch(app, /<Company>[^<]/);
  assert.doesNotMatch(app, /<Template>[^<]/);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { CONTACT, OFFICE_THEME } from "../scripts/brand.ts";
import { inspectOffice, officePrivacyProblems, packFileHashes } from "../scripts/office.ts";
import { zipOf } from "./zip-fixture.ts";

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

test("every picture is a logo from the pack, unchanged, but the File → New thumbnail", async () => {
  const { media, thumbnail } = await presentation();
  const pack = await packFileHashes();
  assert.equal(thumbnail, "docProps/thumbnail.jpeg");
  assert.deepEqual(
    media.filter((picture) => !pack.has(picture.sha256)).map((picture) => picture.part),
    [thumbnail],
  );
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

test("its Thank you heading is fixed text, so it shows in a slide show", async () => {
  const { parts } = await presentation();
  const layout = parts.find((part) => part.text.includes('<p:cSld name="Thank you"'))?.text ?? "";
  const shapes = layout.split("<p:sp>").filter((shape) => shape.includes("<a:t>Thank you</a:t>"));
  assert.equal(shapes.length, 1);
  assert.doesNotMatch(shapes[0] ?? "", /<p:ph\b/);
});

test("it carries the website and no private details", async () => {
  const facts = await presentation();
  assert.ok(facts.text.split("\n").some((line) => line.includes(CONTACT.web)));
  assert.deepEqual(officePrivacyProblems(await readFile(PRESENTATION)), []);
});

test("its properties name ACCES, not a person", async () => {
  const facts = await presentation();
  assert.equal(facts.properties.creator, "ACCES");
  assert.ok(["ACCES", ""].includes(facts.properties.lastModifiedBy));
  const app = facts.parts.find((part) => part.name === "docProps/app.xml")?.text ?? "";
  assert.doesNotMatch(app, /<Company>[^<]/);
  assert.doesNotMatch(app, /<Template>[^<]/);
});

// In-memory Office files for the privacy rule. Private-looking values are built from parts.
const office = (...entries: [string, string][]) =>
  zipOf({ entries: entries.map(([name, text]) => ({ name, text })) }).zip;
const SLIDE = "ppt/slides/slide1.xml";
const CLEAN = "<p:sld><p:cSld/></p:sld>";
const ID = `{${["3F2504E0", "4F89", "11D3", "9A0C", "0305E82C3301"].join("-")}}`;
const refused = (part: string) =>
  `${part}: a part for authors, comments, labels or custom properties`;

test("Office's own IDs in an Office file aren't private details", () => {
  const slide =
    `<p:cNvPr id="2" name="Title"><a:extLst><a:ext uri="${ID}">\n` +
    `<a16:creationId xmlns:a16="http://schemas.microsoft.com/office/drawing/2014/main" id="${ID}"/>\n` +
    `</a:ext></a:extLst></p:cNvPr>\n<a:fld id="${ID}" type="slidenum"><a:t>‹#›</a:t></a:fld>`;
  const theme = `<thm15:themeFamily name="ACCES" id="${ID}" vid="${ID}"/>`;
  const tables = `<a:tblStyleLst def="${ID}"/>`;
  assert.deepEqual(
    officePrivacyProblems(
      office([SLIDE, slide], ["ppt/theme/theme1.xml", theme], ["ppt/tableStyles.xml", tables]),
    ),
    [],
  );
});

test("an Office file with custom properties or SharePoint metadata is refused", () => {
  for (const part of ["docProps/custom.xml", "customXml/item1.xml", "customXml/itemProps1.xml"]) {
    assert.deepEqual(officePrivacyProblems(office([SLIDE, CLEAN], [part, "<Properties/>"])), [
      refused(part),
    ]);
  }
});

test("an Office file with a sensitivity label is refused", () => {
  const part = "docMetadata/LabelInfo.xml";
  assert.deepEqual(officePrivacyProblems(office([SLIDE, CLEAN], [part, "<clbl:labelList/>"])), [
    refused(part),
  ]);
});

test("an Office file with comments or their authors is refused", () => {
  for (const part of [
    "ppt/comments/modernComment_100_0.xml",
    "ppt/commentAuthors.xml",
    "ppt/authors.xml",
    "word/comments.xml",
    "word/commentsExtended.xml",
    "word/people.xml",
  ]) {
    assert.deepEqual(officePrivacyProblems(office([SLIDE, CLEAN], [part, "<a/>"])), [
      refused(part),
    ]);
  }
});

test("an email address or phone number in any part of an Office file is a problem", () => {
  const email = "jane.doe" + "@gmail.com";
  const zip = office(
    [SLIDE, `<a:t>Write to info@acceskenya.org</a:t>\n<a:t>or ${email}</a:t>`],
    ["ppt/slides/_rels/slide1.xml.rels", `<Relationship Target="mailto:${email}"/>`],
    ["docProps/core.xml", `<cp:lastModifiedBy>${"604-555" + "-0199"}</cp:lastModifiedBy>`],
  );
  assert.deepEqual(officePrivacyProblems(zip), [
    `${SLIDE}, line 2: an email address other than info@acceskenya.org`,
    "ppt/slides/_rels/slide1.xml.rels, line 1: an email address other than info@acceskenya.org",
    "docProps/core.xml, line 1: a phone number other than +1 604 688 4880",
  ]);
});

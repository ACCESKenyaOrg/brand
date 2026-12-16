import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { CHARITY, CONTACT, LOCKUPS, LOGO_PACK, OFFICE_THEME } from "../scripts/brand.ts";
import {
  inspectOffice,
  type OfficeFacts,
  officePrivacyProblems,
  packFileHashes,
} from "../scripts/office.ts";
import { privacyProblems } from "../scripts/privacy.ts";
import { inspectSignature } from "../scripts/signature.ts";
import { zipOf } from "./zip-fixture.ts";

const ROOT = join(import.meta.dirname, "..");
const PRESENTATION = join(ROOT, "templates", "ACCES presentation.potx");
const ACCES_LETTERHEAD = join(ROOT, "templates", "ACCES letterhead.dotx");
const FOUNDATION_LETTERHEAD = join(ROOT, "templates", "ACCES Foundation letterhead.dotx");
const LETTERHEADS = [ACCES_LETTERHEAD, FOUNDATION_LETTERHEAD];
const REFERENCE = join(ROOT, "guide", "reference.docx");

const SIGNATURES: readonly {
  file: string;
  logo: string;
  width: string;
  name: string;
  charityLine: string;
  avoid: string[];
}[] = [
  {
    file: join(ROOT, "templates", "ACCES email signature.html"),
    logo: "png/acces-logo-horizontal-512.png",
    width: "180",
    name: "African Canadian Continuing Education Society",
    charityLine: `Charitable registration number ${CHARITY.society}`,
    avoid: [CHARITY.foundation, "Foundation"],
  },
  {
    file: join(ROOT, "templates", "ACCES Foundation email signature.html"),
    logo: "png/acces-logo-foundation-horizontal-512.png",
    width: "200",
    name: "ACCES Foundation",
    charityLine: `ACCES Foundation · Charitable registration number ${CHARITY.foundation}`,
    avoid: [CHARITY.society, "African Canadian"],
  },
];
const EMAIL_FONTS = ["Aptos", "Segoe UI", "Arial", "Helvetica", "sans-serif"];
const EMAIL_COLOURS = ["#414042", "#5e4f49", "#b4441e", "#ffffff"];
const readSignature = (file: string) => readFile(file, "utf8");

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
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const US_LETTER = { width: 12240, height: 15840 };
const CHARCOAL = OFFICE_THEME.dk1;
const WARM_SLATE = OFFICE_THEME.dk2;
const DEEP_LEAF = OFFICE_THEME.hlink;

const presentation = async () => inspectOffice(await readFile(PRESENTATION));
const readOffice = async (path: string) => inspectOffice(await readFile(path));

function assertAccesTheme({ theme }: OfficeFacts, file = ""): void {
  assert.equal(theme.name, "ACCES", file);
  assert.deepEqual(theme.colours, OFFICE_THEME, file);
  assert.equal(theme.majorLatin, "Segoe UI", file);
  assert.equal(theme.minorLatin, "Aptos", file);
  assert.deepEqual(theme.otherScripts, [], file);
}

function assertOnlyOfficeFonts(facts: OfficeFacts, file = ""): void {
  assert.deepEqual(
    facts.fontsNamed.filter((font) => !OFFICE_FONTS.includes(font)),
    [],
    file,
  );
  assert.equal(facts.embedsFonts, false, file);
}

/** A template's author is ACCES, and nothing in its properties names a person or a company. */
function assertNamesAcces({ properties }: OfficeFacts, file = ""): void {
  assert.equal(properties.creator, "ACCES", file);
  assert.ok(["ACCES", ""].includes(properties.lastModifiedBy), file);
  assert.deepEqual(
    [properties.company, properties.manager, properties.template],
    ["", "", ""],
    file,
  );
}

/** Whether one run of the file's text holds `text`, so it reads as one piece. */
const says = (facts: OfficeFacts, text: string) =>
  facts.text.split("\n").some((line) => line.includes(text));

/**
 * The first match of `pattern` in a Word style or the styles it's based on, then in the document
 * defaults, as Word resolves a style's formatting.
 */
function styleMatch(facts: OfficeFacts, id: string, pattern: RegExp): RegExpMatchArray | null {
  const styles = facts.parts.find((part) => part.name === "word/styles.xml")?.text ?? "";
  const seen = new Set<string>();
  for (let next: string | undefined = id; next !== undefined && !seen.has(next); ) {
    seen.add(next);
    const style: string | undefined = styles.match(
      new RegExp(`<w:style\\b[^>]*\\sw:styleId="${next}"[^>]*>([\\s\\S]*?)</w:style>`),
    )?.[1];
    assert.ok(style !== undefined, `no style ${next}`);
    const found = style.match(pattern);
    if (found !== null) {
      return found;
    }
    next = style.match(/<w:basedOn w:val="([^"]*)"/)?.[1];
  }
  return (styles.match(/<w:docDefaults>([\s\S]*?)<\/w:docDefaults>/)?.[1] ?? "").match(pattern);
}

/** A Word style's font, size in half-points and colour, as Word resolves them. */
function wordStyle(facts: OfficeFacts, id: string) {
  const fonts = styleMatch(facts, id, /<w:rFonts\b[^>]*\sw:(?:asciiTheme|ascii)="[^"]*"[^>]*>/);
  const themed = fonts?.[0].match(/\sw:asciiTheme="([^"]*)"/)?.[1];
  const font =
    themed === undefined
      ? fonts?.[0].match(/\sw:ascii="([^"]*)"/)?.[1]
      : themed.startsWith("major")
        ? facts.theme.majorLatin
        : facts.theme.minorLatin;
  return {
    font,
    size: Number(styleMatch(facts, id, /<w:sz w:val="(\d+)"/)?.[1]),
    colour: styleMatch(facts, id, /<w:color w:val="([^"]*)"/)?.[1]?.toUpperCase(),
  };
}

test("the presentation is a 16:9 PowerPoint template", async () => {
  const facts = await presentation();
  assert.equal(
    facts.mainContentType,
    "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml",
  );
  assert.deepEqual(facts.pageSize, { width: 12192000, height: 6858000 });
});

test("its theme is ACCES: the brand colours, Segoe UI headings and Aptos text", async () => {
  assertAccesTheme(await presentation());
});

test("it names no other font and embeds none", async () => {
  assertOnlyOfficeFonts(await presentation());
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
  assertNamesAcces(await presentation());
});

test("each letterhead is a US Letter Word template", async () => {
  for (const file of LETTERHEADS) {
    const facts = await readOffice(file);
    assert.equal(facts.mainContentType, `${WORD}.template.main+xml`, file);
    assert.deepEqual(facts.pageSize, US_LETTER, file);
  }
});

test("the letterheads' theme is ACCES, and they name no other font and embed none", async () => {
  for (const file of LETTERHEADS) {
    const facts = await readOffice(file);
    assertAccesTheme(facts, file);
    assertOnlyOfficeFonts(facts, file);
  }
});

test("the letterheads write in Aptos, head in Segoe UI and link in Deep Leaf", async () => {
  for (const file of LETTERHEADS) {
    const facts = await readOffice(file);
    assert.deepEqual(
      wordStyle(facts, "Normal"),
      { font: "Aptos", size: 22, colour: CHARCOAL },
      file,
    );
    for (const id of ["Title", "Heading1", "Heading2", "Heading3"]) {
      const style = wordStyle(facts, id);
      assert.deepEqual([style.font, style.colour], ["Segoe UI", CHARCOAL], `${file} ${id}`);
    }
    // The letterhead's own lines: the footer's details and the later pages' number.
    for (const id of ["Header", "Footer"]) {
      const style = wordStyle(facts, id);
      assert.deepEqual([style.font, style.colour], ["Segoe UI", WARM_SLATE], `${file} ${id}`);
      assert.ok(style.size >= 16, `${file} ${id} is under 8 pt`);
    }
    assert.equal(wordStyle(facts, "Hyperlink").colour, DEEP_LEAF, file);
  }
});

test("the ACCES letterhead carries the Society's details, not the Foundation's", async () => {
  const facts = await readOffice(ACCES_LETTERHEAD);
  for (const detail of [CONTACT.address, CONTACT.phone, CONTACT.email, CONTACT.web]) {
    assert.ok(says(facts, detail), detail);
  }
  assert.ok(says(facts, `Charitable registration number ${CHARITY.society}`));
  assert.ok(!says(facts, CHARITY.foundation));
  assert.ok(!says(facts, "Foundation"));
});

test("the Foundation letterhead carries the Foundation's details, not the Society's", async () => {
  const facts = await readOffice(FOUNDATION_LETTERHEAD);
  for (const detail of [CONTACT.address, CONTACT.phone, CONTACT.email, CONTACT.web]) {
    assert.ok(says(facts, detail), detail);
  }
  assert.ok(says(facts, `ACCES Foundation · Charitable registration number ${CHARITY.foundation}`));
  assert.ok(!says(facts, CHARITY.society));
});

test("each letterhead's logo is its lockup from the pack, unchanged", async () => {
  const pack = await packFileHashes();
  const lockups: [file: string, lockup: string][] = [
    [ACCES_LETTERHEAD, "acces-logo-name-horizontal"],
    [FOUNDATION_LETTERHEAD, "acces-logo-foundation-horizontal"],
  ];
  for (const [file, lockup] of lockups) {
    const { media, thumbnail, parts } = await readOffice(file);
    const logo = `png/${lockup}-1024.png`;
    assert.equal(thumbnail, "docProps/thumbnail.jpeg", file);
    assert.deepEqual(
      media.filter((picture) => !pack.has(picture.sha256)).map((picture) => picture.part),
      [thumbnail],
      file,
    );
    assert.deepEqual(
      media.flatMap((picture) => pack.get(picture.sha256) ?? []),
      [logo],
      file,
    );

    // Shown once, no smaller than the pack's smallest width, and not stretched.
    const extents = parts.flatMap((part) => [
      ...part.text.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g),
    ]);
    assert.equal(extents.length, 1, file);
    const [width, height] = [Number(extents[0]?.[1]), Number(extents[0]?.[2])];
    const smallest = LOCKUPS.find((entry) => entry.file === lockup)?.smallest ?? "";
    const smallestMm = Number(smallest.match(/(\d+) mm/)?.[1]);
    assert.ok(width >= smallestMm * 36000, `${file}: logo under ${smallestMm} mm`);
    const png = await readFile(join(ROOT, LOGO_PACK, logo));
    const ratio = png.readUInt32BE(16) / png.readUInt32BE(20);
    assert.ok(Math.abs(width / height / ratio - 1) < 0.002, `${file}: logo stretched`);
  }
});

test("the letterheads hold no private details and name ACCES as their author", async () => {
  for (const file of LETTERHEADS) {
    const bytes = await readFile(file);
    assert.deepEqual(officePrivacyProblems(bytes), [], file);
    assertNamesAcces(inspectOffice(bytes), file);
  }
});

test("the guide's Word styles use Segoe UI headings, Aptos text and Deep Leaf links", async () => {
  const facts = await readOffice(REFERENCE);
  assert.equal(facts.mainContentType, `${WORD}.document.main+xml`);
  assert.deepEqual(facts.pageSize, US_LETTER);
  assertAccesTheme(facts);
  assertOnlyOfficeFonts(facts);
  for (const id of ["Title", "Heading1", "Heading2", "Heading3"]) {
    const style = wordStyle(facts, id);
    assert.deepEqual([style.font, style.colour], ["Segoe UI", CHARCOAL], id);
  }
  for (const id of ["BodyText", "FirstParagraph", "Compact"]) {
    const style = wordStyle(facts, id);
    assert.deepEqual([style.font, style.size], ["Aptos", 22], id);
  }
  assert.equal(wordStyle(facts, "Hyperlink").colour, DEEP_LEAF);
});

test("the guide's Figure style keeps a logo's clear space above and below a picture", async () => {
  const facts = await readOffice(REFERENCE);
  const styles = facts.parts.find((part) => part.name === "word/styles.xml")?.text ?? "";
  const figure = styles.match(/<w:style\b[^>]*w:styleId="Figure"[^>]*>[\s\S]*?<\/w:style>/)?.[0];
  const spacing = /<w:spacing w:before="(\d+)" w:after="(\d+)"/.exec(figure ?? "");
  // The widest leaf the guide prints is 1.8 in, so a fifth of it, 0.36 in, is 518 twips.
  assert.ok(Number(spacing?.[1]) >= 518, "space before a figure");
  assert.ok(Number(spacing?.[2]) >= 518, "space after a figure");
});

test("the guide's Word styles hold no private details and name no person", async () => {
  const bytes = await readFile(REFERENCE);
  assert.deepEqual(officePrivacyProblems(bytes), []);
  const { properties } = inspectOffice(bytes);
  assert.ok(["ACCES", ""].includes(properties.creator));
  assert.ok(["ACCES", ""].includes(properties.lastModifiedBy));
  assert.deepEqual([properties.company, properties.manager, properties.template], ["", "", ""]);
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

test("a person in an Office file's properties is read, even with xml:space", async () => {
  const facts = await readOffice(ACCES_LETTERHEAD);
  const person = (name: string) => `<${name} xml:space="preserve">Jane Doe</${name}>`;
  const changed = facts.parts.map(({ name, text }): [string, string] => {
    if (name === "docProps/core.xml") {
      return [
        name,
        text.replace(/<cp:lastModifiedBy>[^<]*<\/cp:lastModifiedBy>/, person("cp:lastModifiedBy")),
      ];
    }
    if (name === "docProps/app.xml") {
      const people = ["Company", "Manager", "Template"].map(person).join("");
      return [name, text.replace("</Properties>", `${people}</Properties>`)];
    }
    return [name, text];
  });
  const properties = inspectOffice(office(...changed)).properties;
  assert.deepEqual(
    [properties.lastModifiedBy, properties.company, properties.manager, properties.template],
    ["Jane Doe", "Jane Doe", "Jane Doe", "Jane Doe"],
  );
});

test("a font-table entry other than Segoe UI or Aptos is a font the file names", async () => {
  const facts = await readOffice(ACCES_LETTERHEAD);
  const other = '<w:font w:name="Courier New"><w:family w:val="modern"/></w:font>';
  const changed = facts.parts.map(({ name, text }): [string, string] => [
    name,
    name === "word/fontTable.xml" ? text.replace("</w:fonts>", `${other}</w:fonts>`) : text,
  ]);
  const named = inspectOffice(office(...changed)).fontsNamed;
  assert.deepEqual(
    named.filter((font) => !OFFICE_FONTS.includes(font)),
    ["Courier New"],
  );
});

test("each signature is a plain, self-contained file with email-safe styling", async () => {
  for (const { file } of SIGNATURES) {
    const html = await readSignature(file);
    assert.ok(!html.startsWith("\uFEFF"), `${file}: starts with a byte order mark`);
    assert.ok(!html.includes("\r"), `${file}: has CRLF line endings`);
    assert.doesNotMatch(html, /\sclass\s*=|<style|<link|@font-face|@import|url\(/i, file);
    assert.doesNotMatch(html, /\b(?:rgb|hsl)a?\(/i, file);
    const sizes = [...html.matchAll(/font-size\s*:\s*([^;"']+)/gi)].map(([, size]) => size ?? "");
    assert.ok(sizes.length > 0, file);
    for (const size of sizes) {
      assert.ok(Number.parseFloat(size) >= 9 && size.endsWith("pt"), `${file}: ${size}`);
    }
    const colours = html.matchAll(/(?:^|[\s;"'])(?:background-)?color\s*:\s*([^;"']+)/gi);
    for (const [, colour] of colours) {
      assert.match(colour ?? "", /^#[0-9a-f]{6}$/i, file);
    }
  }
});

test("each signature uses only email-safe fonts and brand colours", async () => {
  for (const { file } of SIGNATURES) {
    const { fonts, colours } = inspectSignature(await readSignature(file));
    assert.ok(fonts.length > 0 && colours.length > 0, file);
    assert.deepEqual(
      fonts.filter((font) => !EMAIL_FONTS.includes(font)),
      [],
      file,
    );
    assert.deepEqual(
      colours.filter((colour) => !EMAIL_COLOURS.includes(colour)),
      [],
      file,
    );
  }
});

test("each signature's fonts start with Aptos, or Segoe UI for the name line, then fall back", async () => {
  const fontLists = (html: string) =>
    [...html.matchAll(/font-family\s*:\s*([^;"]+)/gi)].map(([, list]) =>
      (list ?? "").split(",").map((font) => font.trim()),
    );
  for (const { file } of SIGNATURES) {
    const html = await readSignature(file);
    const nameLine = html.match(/<td\b[^>]*>Your name<\/td>/)?.[0] ?? "";
    assert.deepEqual(
      fontLists(nameLine),
      [["'Segoe UI'", "Arial", "Helvetica", "sans-serif"]],
      `${file}: the name line`,
    );
    const others = fontLists(html.replace(nameLine, ""));
    assert.ok(others.length > 0, file);
    for (const list of others) {
      assert.deepEqual(list, ["Aptos", "Arial", "Helvetica", "sans-serif"], file);
    }
  }
});

test("each signature's logo is the pack's PNG, embedded, at its width", async () => {
  const pack = await packFileHashes();
  for (const { file, logo, width } of SIGNATURES) {
    const html = await readSignature(file);
    const { images } = inspectSignature(html);
    assert.equal(images.length, 1, file);
    assert.equal(html.match(/<img\b/gi)?.length, 1, `${file}: a picture that isn't embedded`);
    assert.ok(html.includes('src="data:image/png;base64,'), file);
    assert.equal(pack.get(images[0]?.sha256 ?? ""), logo, file);
    assert.equal(images[0]?.width, width, file);
    assert.match(html, /<img\b[^>]*\salt="[^"]+"/i, `${file}: the logo has no alt text`);

    // Shown no smaller than the pack's smallest width, with a height that keeps its proportions.
    const lockup = logo.match(/^png\/(.+)-512\.png$/)?.[1];
    const smallest = LOCKUPS.find((entry) => entry.file === lockup)?.smallest ?? "";
    assert.ok(Number(width) >= Number.parseInt(smallest, 10), `${file}: logo under ${smallest}`);
    const png = await readFile(join(ROOT, LOGO_PACK, logo));
    const height = Number(html.match(/<img\b[^>]*\sheight="(\d+)"/i)?.[1]);
    const expected = (Number(width) * png.readUInt32BE(20)) / png.readUInt32BE(16);
    assert.ok(Math.abs(height - expected) <= 1, `${file}: logo stretched`);
  }
});

test("each signature links only to ACCES", async () => {
  const allowed = [`https://${CONTACT.web}`, `mailto:${CONTACT.email}`, "tel:+16046884880"];
  for (const { file } of SIGNATURES) {
    const { links, scripts } = inspectSignature(await readSignature(file));
    assert.ok(links.length > 0, file);
    assert.deepEqual(
      links.filter((link) => !allowed.includes(link)),
      [],
      file,
    );
    assert.equal(scripts, false, file);
  }
});

test("each signature has its prompts, details and charity number, and nothing private", async () => {
  for (const { file, name, charityLine, avoid } of SIGNATURES) {
    const html = await readSignature(file);
    const lines = inspectSignature(html).text.split("\n");
    const prompts = ["Your name", "Your role", name];
    for (const text of [...prompts, ...Object.values(CONTACT)]) {
      assert.ok(
        lines.some((line) => line.includes(text)),
        `${file}: ${text}`,
      );
    }
    assert.ok(lines.includes(charityLine), `${file}: ${charityLine}`);
    for (const text of avoid) {
      assert.ok(!html.includes(text), `${file}: ${text}`);
    }
    assert.deepEqual(privacyProblems(html), [], file);
  }
});

test("each signature opens with numbered steps for both Outlooks, then the signature", async () => {
  for (const { file, logo, width } of SIGNATURES) {
    const html = await readSignature(file);
    const { text } = inspectSignature(html);
    const menus = [
      "Settings → Accounts → Signatures",
      "Add signature",
      "File → Options → Mail → Signatures",
    ];
    for (const steps of menus) {
      assert.ok(text.includes(steps), `${file}: ${steps}`);
    }
    for (const word of [
      "Edge or Chrome",
      "Logos library",
      logo.slice(logo.indexOf("/") + 1),
      `${width} pixels`,
    ]) {
      assert.ok(text.includes(word), `${file}: ${word}`);
    }
    const lists = [...html.matchAll(/<ol\b/gi)].length;
    assert.ok(lists >= 3, `${file}: ${lists} numbered lists`);
    assert.ok(html.search(/<ol\b/i) < html.search(/<img\b/i), file);
  }
});

test("the signature reader finds fonts, colours, embedded pictures, links, text and scripts", () => {
  const picture = Buffer.from("not really a picture");
  const html = [
    `<p style="font-family: 'Segoe UI', &quot;Arial&quot;,sans-serif; color:#ABCDEF">`,
    `Hello&nbsp;&amp;  <b>bye</b></p><p>Two<br>lines</p>`,
    `<img src="data:image/png;base64,${picture.toString("base64")}" alt="x" width="90">`,
    `<img src="https://example.org/logo.png" width="10">`,
    `<a href='mailto:info@acceskenya.org?a=1&amp;b=2'>mail</a><!-- hidden -->`,
    `<script>alert(1)</script>`,
  ].join("\n");
  assert.deepEqual(inspectSignature(html), {
    fonts: ["Segoe UI", "Arial", "sans-serif"],
    colours: ["#abcdef"],
    images: [{ sha256: createHash("sha256").update(picture).digest("hex"), width: "90" }],
    links: ["mailto:info@acceskenya.org?a=1&b=2"],
    text: "Hello & bye\nTwo\nlines\nmail",
    scripts: true,
  });
  assert.equal(inspectSignature(`<a href="#" onclick="go()">x</a>`).scripts, true);
  assert.equal(inspectSignature(`<a href="#">on = off</a>`).scripts, false);
});

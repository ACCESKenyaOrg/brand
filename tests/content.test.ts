import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { CHARITY, CONTACT, LOCKUPS, LOGO_COLOURS, PALETTE, swatchFile } from "../scripts/brand.ts";
import { logoWidth } from "../scripts/guide.ts";
import { readPages } from "../scripts/pages.ts";

const PAGES = join(import.meta.dirname, "..", "pages");

const GUIDE = [
  { slug: "home", title: "ACCES brand guide", order: 1 },
  { slug: "logo", title: "Logo", order: 2 },
  { slug: "colour", title: "Colour", order: 3 },
  { slug: "type", title: "Type", order: 4 },
  { slug: "writing", title: "Writing", order: 5 },
  { slug: "photos", title: "Photos", order: 6 },
  { slug: "templates", title: "Templates", order: 7 },
  { slug: "downloads", title: "Downloads", order: 8 },
];

/** "#da572b" → "218, 87, 43", as the Colour page writes RGB. */
function rgb(hex: string): string {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(", ");
}

const FACTS: [slug: string, text: string][] = [
  ...LOCKUPS.flatMap((lockup): [string, string][] => [
    ["logo", lockup.file],
    ["logo", lockup.smallest],
  ]),
  ["logo", "one fifth of the leaf"],
  ["logo", "est. 1993"],
  ["logo", "#181617"],
  ...PALETTE.flatMap((colour): [string, string][] => [
    ["colour", colour.name],
    ["colour", colour.hex],
    ["colour", rgb(colour.hex)],
  ]),
  ...[
    "10.31:1",
    "9.30:1",
    "8.38:1",
    "7.81:1",
    "5.55:1",
    "5.00:1",
    "4.51:1",
    "3.90:1",
    "4.95:1",
  ].map((ratio): [string, string] => ["colour", ratio]),
  ["type", "Segoe UI"],
  ["type", "Aptos"],
  ["type", "Arial"],
  ["type", "Bricolage Grotesque"],
  ["type", "Figtree"],
  ["type", "Gelasio"],
  ["type", "Mac"],
  ["writing", CHARITY.society],
  ["writing", CHARITY.foundation],
  ["writing", CONTACT.address],
  ["writing", CONTACT.phone],
  ["writing", CONTACT.email],
  ["writing", CONTACT.web],
  ["writing", "African Canadian Continuing Education Society"],
  ["writing", "ACCES Kenya"],
  ["writing", "100% of donations to ACCES for its programs are used for those programs."],
  [
    "writing",
    "When ACCES awards a scholarship, we make a commitment to support the student through to graduation.",
  ],
  ["writing", "acces-logo-horizontal-512.png"],
  ["writing", "200 px"],
  ["photos", "alt text"],
  ["photos", "focal point"],
  ["photos", "white panel or tab docked against the photo"],
  ["templates", "24 hours"],
  ["templates", "E3"],
  ["downloads", "https://github.com/ACCESKenyaOrg/brand/releases/latest"],
];

test("the guide has its eight pages, in order", async () => {
  const pages = await readPages(PAGES);
  assert.deepEqual(
    pages.map(({ slug, title, order }) => ({ slug, title, order })),
    GUIDE,
  );
});

test("each page carries its brand facts", async () => {
  const pages = new Map((await readPages(PAGES)).map((page) => [page.slug, page.markdown]));
  for (const [slug, text] of FACTS) {
    assert.ok(pages.get(slug)?.includes(text), `${slug} should say "${text}"`);
  }
});

test("no page holds the two rules the owner dropped", async () => {
  const dropped = [/belong to the logo alone/i, /white or Peach 50 panel/i];
  for (const page of await readPages(PAGES)) {
    const text = page.markdown.replace(/\s+/g, " ");
    for (const rule of dropped) {
      assert.doesNotMatch(text, rule, page.file);
    }
  }
});

test("no page names a colour outside the brand's", async () => {
  const brand = new Set([
    ...PALETTE.map((colour) => colour.hex),
    ...LOGO_COLOURS.map((colour) => colour.hex),
  ]);
  for (const page of await readPages(PAGES)) {
    for (const [hex] of page.markdown.matchAll(/#[0-9a-f]{6}\b/gi)) {
      assert.ok(brand.has(hex.toLowerCase()), `${page.file} names ${hex}`);
    }
  }
});

test("the colour page shows each colour's swatch right after its name, and its hex right after that", async () => {
  const colour = (await readPages(PAGES)).find((page) => page.slug === "colour")?.markdown ?? "";
  const sections = colour.split(/^#{2,3} /m);
  const colours = [...PALETTE, ...LOGO_COLOURS];
  assert.equal(
    colour.split("![").length - 1,
    colours.length,
    "the page's pictures are the colours' swatches",
  );
  for (const { name, hex } of colours) {
    const section = sections.find((entry) => entry.startsWith(`${name}\n`));
    const picture = `![${name} swatch](../${swatchFile(name)})`;
    assert.ok(section?.startsWith(`${name}\n\n${picture}\n\n`), `${name}'s swatch comes first`);
    const after = section?.slice(`${name}\n\n${picture}\n\n`.length) ?? "";
    assert.ok(after.split("\n\n")[0]?.includes(hex), `${name}'s hex comes right after its swatch`);
  }
});

/** A lockup's smallest width in millimetres: its mm, or its px at 96 to the inch. */
function smallestMillimetres(smallest: string): number {
  const mm = /([\d.]+) mm/.exec(smallest)?.[1];
  const px = /([\d.]+) px/.exec(smallest)?.[1];
  return mm === undefined ? (Number(px) * 25.4) / 96 : Number(mm);
}

test("the logo page shows each lockup from the pack's own PNG, alone, at or above its smallest width", async () => {
  const logo = (await readPages(PAGES)).find((page) => page.slug === "logo")?.markdown ?? "";
  const lines = logo.split("\n");
  const alone = lines.flatMap((line, index) => {
    const picture = /^!\[([^\]]*)\]\(([^)\s]*)\)$/.exec(line);
    const isAlone = lines[index - 1] === "" && lines[index + 1] === "";
    return picture === null || !isAlone ? [] : [{ alt: picture[1] ?? "", src: picture[2] ?? "" }];
  });
  assert.equal(
    alone.length,
    logo.split("![").length - 1,
    "every picture is alone in its paragraph",
  );
  assert.equal(alone.length, LOCKUPS.length, "the page's pictures are the ten lockups");
  for (const lockup of LOCKUPS) {
    // The tagline lockup's 1024 px file is 86.7 mm wide at 300 dpi, under its 87 mm smallest width.
    const size = lockup.file === "acces-logo-tagline-horizontal" ? 2048 : 1024;
    const src = `../assets/logos/acces-logo-pack/png/${lockup.file}-${size}.png`;
    const picture = alone.filter((entry) => entry.src === src);
    assert.equal(picture.length, 1, `${lockup.name} is shown once, from ${src}`);
    assert.ok(picture[0]?.alt.startsWith(`Lockup ${lockup.number}, ${lockup.name}`), lockup.name);
    assert.ok(
      logo.includes(`### ${lockup.number} ${lockup.name}\n\n![`),
      `${lockup.name}'s heading`,
    );
    const width = logoWidth(src);
    assert.ok(
      (width ?? 0) * 25.4 >= smallestMillimetres(lockup.smallest),
      `${lockup.name} prints ${width} in wide, under ${lockup.smallest}`,
    );
  }
});

test("the logo page links each lockup's transparent and on-white PNG", async () => {
  const logo = (await readPages(PAGES)).find((page) => page.slug === "logo")?.markdown ?? "";
  const pack = "../assets/logos/acces-logo-pack";
  for (const lockup of LOCKUPS) {
    const size = lockup.file === "acces-logo-tagline-horizontal" ? 2048 : 1024;
    const transparent = `[PNG, transparent](${pack}/png/${lockup.file}-${size}.png)`;
    const onWhite = `[PNG, on white](${pack}/png-on-white/${lockup.file}-${size}-on-white.png)`;
    assert.ok(logo.includes(`- ${transparent}\n- ${onWhite}`), `${lockup.name}'s two links`);
  }
});

test("the contact sheet is a link to its file, not a picture", async () => {
  const logo = (await readPages(PAGES)).find((page) => page.slug === "logo")?.markdown ?? "";
  assert.ok(logo.includes("](../assets/logos/acces-logo-pack/contact-sheet.png)"));
  assert.doesNotMatch(logo, /!\[[^\]]*\]\([^)]*contact-sheet/);
});

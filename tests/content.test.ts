import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { CHARITY, CONTACT, LOCKUPS, LOGO_COLOURS, PALETTE } from "../scripts/brand.ts";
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
  ["writing", "100% of donations to ACCES for its programs are used for those programs."],
  [
    "writing",
    "When ACCES awards a scholarship, we make a commitment to support the student through to graduation.",
  ],
  ["writing", "acces-logo-horizontal-512.png"],
  ["writing", "200 px"],
  ["photos", "alt text"],
  ["photos", "focal point"],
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

test("no page names a colour outside the brand's", async () => {
  const brand = new Set([...PALETTE.map((colour) => colour.hex), ...LOGO_COLOURS]);
  for (const page of await readPages(PAGES)) {
    for (const [hex] of page.markdown.matchAll(/#[0-9a-f]{6}\b/gi)) {
      assert.ok(brand.has(hex.toLowerCase()), `${page.file} names ${hex}`);
    }
  }
});

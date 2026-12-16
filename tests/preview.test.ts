import assert from "node:assert/strict";
import { test } from "node:test";
import { LIBRARIES, releaseUrl, repoUrl } from "../scripts/kit.ts";
import { previewPage, previewPictures } from "../scripts/preview.ts";
import type { PageModel } from "../scripts/sharepoint.ts";

const PACK = "assets/logos/acces-logo-pack";
const SLUGS = ["home", "logo", "colour", "type", "writing", "photos", "templates", "downloads"];
const MODELS: PageModel[] = SLUGS.map((slug, index) => ({
  slug,
  name: `brand-${slug}.aspx`,
  title: slug === "home" ? "ACCES brand guide" : `${slug[0]?.toUpperCase()}${slug.slice(1)} & more`,
  order: index + 1,
  blocks: [{ kind: "text", html: `<h2>One</h2>\n<p>The ${slug} page.</p>` }],
}));
const LINKS: PageModel = {
  slug: "logo",
  name: "brand-logo.aspx",
  title: "Logo",
  order: 2,
  blocks: [
    {
      kind: "text",
      html: [
        '<p><a href="brand:page:home">Home</a>, <a href="brand:page:colour">Colour</a>,',
        '<a href="brand:kit:ACCES-brand-guide.pdf">the PDF</a>,',
        '<a href="brand:library:Guide">the Guide library</a>,',
        `<a href="brand:repo:${PACK}/contact-sheet.png">the contact sheet</a>,`,
        '<a href="https://www.acceskenya.org">our website</a>.</p>',
      ].join("\n"),
    },
    {
      kind: "image",
      path: `${PACK}/png/acces-logo-stacked-1024.png`,
      alt: 'Stacked, with a "quote" & more',
    },
    { kind: "text", html: "<p>The end.</p>" },
  ],
};

const positions = (html: string, markers: string[]) =>
  markers.map((marker) => html.indexOf(marker));

test("each preview page lists every page and marks its own", () => {
  for (const page of MODELS) {
    const html = previewPage(page, MODELS);
    const items = [...html.matchAll(/<li><a href="([^"]+)"([^>]*)>(.*?)<\/a><\/li>/g)];
    assert.deepEqual(
      items.map((item) => item[1]),
      SLUGS.map((slug) => (slug === "home" ? "index.html" : `${slug}.html`)),
    );
    assert.deepEqual(
      items.map((item) => item[3]),
      MODELS.map((model) => model.title.replace("&", "&amp;")),
    );
    const marked = items.filter((item) => item[2]?.includes('aria-current="page"'));
    assert.equal(marked.length, 1, page.slug);
    assert.equal(marked[0]?.[3], page.title.replace("&", "&amp;"));
    assert.equal(html.split('aria-current="page"').length - 1, 1);

    const order = positions(html, [
      "<nav",
      `<h1>${page.title.replace("&", "&amp;")}</h1>`,
      `The ${page.slug} page.`,
    ]);
    assert.ok(order.every((index) => index >= 0));
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
    assert.ok(html.includes('<link rel="stylesheet" href="preview.css">'));
  }
});

test("preview links go to the preview's pages, the latest release and GitHub", () => {
  const html = previewPage(LINKS, MODELS);
  assert.ok(html.includes('<a href="index.html">Home</a>'));
  assert.ok(html.includes('<a href="colour.html">Colour</a>'));
  assert.ok(html.includes(`<a href="${releaseUrl("ACCES-brand-guide.pdf")}">the PDF</a>`));
  const guide = LIBRARIES.find((library) => library.name === "Guide")?.outside ?? "";
  assert.ok(html.includes(`<a href="${guide}">the Guide library</a>`));
  assert.ok(
    html.includes(`<a href="${repoUrl(`${PACK}/contact-sheet.png`)}">the contact sheet</a>`),
  );
  assert.ok(html.includes('<a href="https://www.acceskenya.org">our website</a>'));
  assert.ok(!html.includes("brand:"));
});

test("a link to Canva kits, which has no outside address, goes to the library on the site", () => {
  const page: PageModel = {
    ...LINKS,
    blocks: [{ kind: "text", html: '<p><a href="brand:library:Canva kits">the kits</a></p>' }],
  };
  assert.ok(
    previewPage(page, MODELS).includes(
      '<a href="https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits">the kits</a>',
    ),
  );
});

test("a picture shows from the preview's images folder, with its alt text", () => {
  const html = previewPage(LINKS, MODELS);
  assert.ok(
    html.includes(
      '<img src="images/acces-logo-stacked-1024.png" alt="Stacked, with a &quot;quote&quot; &amp; more">',
    ),
  );
  const order = positions(html, ["the PDF", "<img", "The end."]);
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
});

test("lists each picture once, and refuses two with one file name", () => {
  const other: PageModel = {
    ...LINKS,
    slug: "colour",
    blocks: [
      { kind: "image", path: `${PACK}/png/acces-logo-stacked-1024.png`, alt: "Again" },
      { kind: "image", path: `${PACK}/png/acces-logo-mark-1024.png`, alt: "Mark" },
    ],
  };
  assert.deepEqual(previewPictures([LINKS, other]), [
    { name: "acces-logo-stacked-1024.png", path: `${PACK}/png/acces-logo-stacked-1024.png` },
    { name: "acces-logo-mark-1024.png", path: `${PACK}/png/acces-logo-mark-1024.png` },
  ]);
  const clash: PageModel = {
    ...LINKS,
    blocks: [{ kind: "image", path: `${PACK}/social/acces-logo-stacked-1024.png`, alt: "Clash" }],
  };
  assert.throws(() => previewPictures([LINKS, clash]), {
    message: "Two pictures of the guide are both called acces-logo-stacked-1024.png.",
  });
});

import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { LOGO_PACK } from "../scripts/brand.ts";
import {
  chromeArgs,
  fitPictures,
  formatUpdated,
  logoWidth,
  type PictureSize,
  pandocDocxArgs,
  pandocPageArgs,
  pdfFacts,
  pdfReferences,
  pictureSources,
  pngInches,
  printHtml,
  type RenderedPage,
  sizePictures,
  swatchWidth,
  wordHtml,
} from "../scripts/guide.ts";
import { REPOSITORY } from "../scripts/tools.ts";

const SLUGS = ["home", "logo", "colour", "type", "writing", "photos", "templates", "downloads"];
const PAGES: RenderedPage[] = SLUGS.map((slug, index) => ({
  slug,
  title: slug === "home" ? "ACCES brand guide" : `${slug[0]?.toUpperCase()}${slug.slice(1)}`,
  order: index + 1,
  html: `<h2 id="${slug}-one">One</h2>\n<p>The ${slug} page.</p>`,
}));
const BRICOLAGE = new Uint8Array([1, 2, 3, 250, 251, 252]);
const FIGTREE = new Uint8Array([9, 8, 7, 240, 241, 242]);
const INPUT = {
  pages: PAGES,
  css: "body { color: #414042; }",
  bricolage: BRICOLAGE,
  figtree: FIGTREE,
  updated: "16 December 2026",
  logo: "../../assets/logos/acces-logo-pack/svg/acces-logo-horizontal.svg",
};

const positions = (html: string, markers: string[]) =>
  markers.map((marker) => html.indexOf(marker));

function png(width: number, height: number, dpi?: number): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const bytes = Buffer.alloc(12 + data.length);
    bytes.writeUInt32BE(data.length, 0);
    bytes.write(type, 4, "latin1");
    data.copy(bytes, 8);
    return bytes;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  const density = Buffer.alloc(9);
  density.writeUInt32BE(Math.round((dpi ?? 0) / 0.0254), 0);
  density.writeUInt32BE(Math.round((dpi ?? 0) / 0.0254), 4);
  density[8] = 1;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    dpi === undefined ? Buffer.alloc(0) : chunk("pHYs", density),
    chunk("IDAT", Buffer.alloc(0)),
  ]);
}

test("the print HTML opens with the cover and contents, then each page in order", () => {
  const html = printHtml(INPUT);
  const cover = positions(html, ['class="cover"', 'class="contents"']);
  const pages = positions(
    html,
    SLUGS.map((slug) => `id="page-${slug}"`),
  );
  const order = [...cover, ...pages];
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  for (const text of [
    "ACCES brand guide",
    "ACCES and the ACCES Foundation",
    "Updated 16 December 2026",
  ]) {
    assert.ok(html.slice(0, order[2]).includes(text), text);
  }
  assert.ok(html.includes(`src="${INPUT.logo}"`));
  for (const slug of SLUGS) {
    assert.ok(html.includes(`href="#page-${slug}"`), slug);
  }
  assert.ok(html.includes(`<p>The colour page.</p>`));
  assert.doesNotMatch(html, /<script|\ssrc="https?:/i);
});

test("a page title is escaped", () => {
  const html = printHtml({
    ...INPUT,
    pages: [{ slug: "x", title: "Type & <Colour>", order: 1, html: "<p>Text</p>" }],
  });
  assert.ok(html.includes("Type &amp; &lt;Colour&gt;"));
  assert.ok(!html.includes("<Colour>"));
});

test("the fonts are inlined as WOFF2 data", () => {
  const html = printHtml(INPUT);
  assert.equal(html.split("url(data:font/woff2;base64,").length - 1, 2);
  assert.ok(html.includes(`font-family: "Bricolage Grotesque"`));
  assert.ok(html.includes(`font-family: "Figtree"`));
  assert.ok(html.includes(Buffer.from(BRICOLAGE).toString("base64")));
  assert.ok(html.includes(Buffer.from(FIGTREE).toString("base64")));
  assert.ok(html.includes(INPUT.css));
});

test("the Word copy has the pages without the cover or the fonts", () => {
  const html = wordHtml(PAGES);
  assert.doesNotMatch(html, /cover|@font-face|<style|<script/);
  const order = positions(
    html,
    SLUGS.map((slug) => `<h1 id="page-${slug}">`),
  );
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.ok(html.includes('<h1 id="page-home">ACCES brand guide</h1>'));
  assert.ok(html.includes("<p>The logo page.</p>"));
});

test("the Word copy opens with a written contents list, each title linked to its page", () => {
  const html = wordHtml([
    ...PAGES,
    { slug: "x", title: "Type & <Colour>", order: 9, html: "<p>Text</p>" },
  ]);
  const entries = [
    ...PAGES.map((page) => `<li><a href="#page-${page.slug}">${page.title}</a></li>`),
    '<li><a href="#page-x">Type &amp; &lt;Colour&gt;</a></li>',
  ];
  const order = positions(html, [
    '<div data-custom-style="TOC Heading">',
    ...entries,
    '<h1 id="page-home">',
  ]);
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.ok(html.includes('<div data-custom-style="TOC Heading"><p>Contents</p></div>'));
});

test("a picture alone in its paragraph is a figure in the Word copy, and a picture in a line of text isn't", () => {
  const html = wordHtml([
    {
      slug: "x",
      title: "X",
      order: 1,
      html: '<p><img src="a.png" alt="A" /></p>\n<p>Text <img src="b.png" alt="B" /> more</p>',
    },
  ]);
  assert.ok(html.includes('<figure><img src="a.png" alt="A" /></figure>'));
  assert.ok(html.includes('<p>Text <img src="b.png" alt="B" /> more</p>'));
});

test("each lockup of the pack prints at its own width, in the PDF and in the Word copy", () => {
  const pack = "../../assets/logos/acces-logo-pack";
  const widths: [string, number][] = [
    ["png/acces-logo-stacked-1024.png", 1.8],
    ["png/acces-logo-name-stacked-1024.png", 1.8],
    ["png/acces-logo-mark-1024.png", 1.8],
    ["png/acces-logo-mark-flat-1024.png", 1.8],
    ["png/acces-logo-horizontal-1024.png", 3.4],
    ["png/acces-logo-name-horizontal-1024.png", 3.4],
    ["png/acces-logo-foundation-horizontal-1024.png", 3.4],
    ["png/acces-logo-tagline-horizontal-2048.png", 4],
  ];
  for (const [file, width] of widths) {
    assert.equal(logoWidth(`${pack}/${file}`), width, file);
  }
  assert.equal(logoWidth(`${pack}/contact-sheet.png`), undefined);
  assert.equal(logoWidth(`${pack}/svg/acces-logo-stacked.svg`), undefined);
  assert.equal(logoWidth("../photo.png"), undefined);

  const html = [
    `<p><img src="${pack}/png/acces-logo-stacked-1024.png" alt="Stacked" /></p>`,
    '<p><img src="../photo.png" alt="Photo" /></p>',
    `<p><img src="${pack}/png/acces-logo-mark-1024.png" alt="Mark" width="50%" /></p>`,
  ].join("\n");
  assert.deepEqual(sizePictures(html, "print").split("\n"), [
    `<p><img src="${pack}/png/acces-logo-stacked-1024.png" alt="Stacked" style="width: 1.8in" /></p>`,
    '<p><img src="../photo.png" alt="Photo" /></p>',
    `<p><img src="${pack}/png/acces-logo-mark-1024.png" alt="Mark" width="50%" /></p>`,
  ]);
  assert.ok(sizePictures(html, "word").includes('alt="Stacked" width="1.8in" />'));
  const printed = printHtml({ ...INPUT, pages: [{ slug: "x", title: "X", order: 1, html }] });
  assert.ok(printed.includes('alt="Stacked" style="width: 1.8in" />'));
});

test("each colour swatch prints 2.5 in wide, in the PDF and in the Word copy", () => {
  const swatch = "../../assets/colours/leaf-orange.png";
  assert.equal(swatchWidth(swatch), 2.5);
  assert.equal(swatchWidth("../../assets/colours/tree-and-wordmark.png"), 2.5);
  assert.equal(swatchWidth("../../assets/colours/notes.txt"), undefined);
  assert.equal(
    swatchWidth("../../assets/logos/acces-logo-pack/png/acces-logo-stacked-1024.png"),
    undefined,
  );
  assert.equal(swatchWidth("../photo.png"), undefined);

  const html = `<p><img src="${swatch}" alt="Leaf Orange swatch" /></p>`;
  assert.equal(
    sizePictures(html, "print"),
    `<p><img src="${swatch}" alt="Leaf Orange swatch" style="width: 2.5in" /></p>`,
  );
  assert.equal(
    sizePictures(html, "word"),
    `<p><img src="${swatch}" alt="Leaf Orange swatch" width="2.5in" /></p>`,
  );
  const printed = printHtml({ ...INPUT, pages: [{ slug: "x", title: "X", order: 1, html }] });
  assert.ok(printed.includes('alt="Leaf Orange swatch" style="width: 2.5in" />'));
});

test("a swatch stays an ordinary paragraph in the Word copy: the figure style is the logos' clear space", () => {
  const swatch = '<p><img src="../../assets/colours/leaf-orange.png" alt="Swatch" /></p>';
  const logo =
    '<p><img src="../../assets/logos/acces-logo-pack/png/acces-logo-stacked-1024.png" alt="Logo" /></p>';
  const html = wordHtml([{ slug: "x", title: "X", order: 1, html: `${swatch}\n${logo}` }]);
  assert.ok(html.includes(swatch));
  assert.ok(html.includes(`<figure>${logo.slice("<p>".length, -"</p>".length)}</figure>`));
});

test("the cover says when the guide was updated", () => {
  assert.equal(formatUpdated("2026-12-16"), "16 December 2026");
  assert.equal(formatUpdated("2027-01-05"), "5 January 2027");
  assert.throws(() => formatUpdated("16 December 2026"), /isn't a date/);
  assert.throws(() => formatUpdated("2026-13-01"), /isn't a date/);
});

test("references point at the PDF's pages, the release and GitHub", () => {
  const resolveFor = pdfReferences(join(REPOSITORY, "dist"));
  assert.equal(resolveFor({ kind: "page", slug: "colour" }, "href"), "#page-colour");
  assert.equal(
    resolveFor({ kind: "kit", release: "ACCES-brand-guide.pdf" }, "href"),
    "https://github.com/ACCESKenyaOrg/brand/releases/latest/download/ACCES-brand-guide.pdf",
  );
  assert.equal(
    resolveFor({ kind: "library", name: "Templates" }, "href"),
    "https://github.com/ACCESKenyaOrg/brand/tree/main/templates",
  );
  assert.equal(
    resolveFor({ kind: "library", name: "Canva kits" }, "href"),
    "https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits",
  );
  assert.equal(
    resolveFor({ kind: "repo", path: "templates/ACCES letterhead.dotx" }, "href"),
    "https://github.com/ACCESKenyaOrg/brand/blob/main/templates/ACCES%20letterhead.dotx",
  );
  assert.equal(
    resolveFor({ kind: "repo", path: `${LOGO_PACK}/png/acces-logo-horizontal-1024.png` }, "src"),
    `../../${LOGO_PACK}/png/acces-logo-horizontal-1024.png`,
  );
  assert.throws(() => resolveFor({ kind: "library", name: "Elsewhere" }, "href"), /Elsewhere/);
});

test("Chrome prints with scripts off and no header or footer, into its own profile", () => {
  const html = resolve("dist", "ACCES guide", "print.html");
  const args = chromeArgs(html, "out.pdf", "profile-folder");
  assert.deepEqual(args, [
    "--headless",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--no-pdf-header-footer",
    "--user-data-dir=profile-folder",
    "--print-to-pdf=out.pdf",
    pathToFileURL(html).href,
  ]);
  assert.match(args.at(-1) ?? "", /^file:\/\/\/.*ACCES%20guide\/print\.html$/);
  assert.match(
    printHtml(INPUT),
    /<meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'">/,
  );
});

test("pandoc makes the page HTML and the Word copy with the guide's styles", () => {
  assert.deepEqual(pandocPageArgs("pages/colour.md", "colour"), [
    "--from=gfm-raw_html-autolink_bare_uris",
    "--to=html5",
    "--wrap=none",
    "--eol=lf",
    "--id-prefix=colour-",
    "--fail-if-warnings",
    "pages/colour.md",
  ]);
  assert.deepEqual(pandocDocxArgs("guide/word.html", "guide/out.docx", "guide"), [
    "--from=html",
    "--to=docx",
    "--reference-doc=guide/reference.docx",
    "--resource-path=guide",
    "--metadata=title:ACCES brand guide",
    "--fail-if-warnings",
    "--output=guide/out.docx",
    "guide/word.html",
  ]);
});

test("reads a PNG's size in inches from its pixels and dpi, or 96 dpi without one", () => {
  assert.deepEqual(pngInches(png(1024, 300, 300)), { width: 1024 / 300, height: 1 });
  assert.deepEqual(pngInches(png(960, 480)), { width: 10, height: 5 });
  assert.equal(
    pngInches(new TextEncoder().encode("<svg></svg> and more text, not a PNG")),
    undefined,
  );
});

test("a picture too big for a Word page is given a smaller size, and no other", () => {
  const sizes: Record<string, PictureSize> = {
    "../tall.png": { width: 40 / 3, height: 143 / 3 },
    "../wide.png": { width: 13, height: 2 },
    "../small.png": { width: 3.4, height: 0.9 },
    "../sized.png": { width: 13, height: 2 },
  };
  const html = [
    '<p><img src="../tall.png" alt="Tall, with a &gt; sign" /></p>',
    '<p><img src="../wide.png" alt="Wide" /></p>',
    '<p><img src="../small.png" alt="Small" /></p>',
    '<p><img src="../sized.png" alt="Sized" width="50%" /></p>',
    '<p><img src="../unknown.png" alt="Unknown" /></p>',
  ].join("\n");
  assert.deepEqual(pictureSources(html), [
    "../tall.png",
    "../wide.png",
    "../small.png",
    "../sized.png",
    "../unknown.png",
  ]);
  assert.deepEqual(fitPictures(html, (src) => sizes[src]).split("\n"), [
    '<p><img src="../tall.png" alt="Tall, with a &gt; sign" width="2.24in" height="8.00in" /></p>',
    '<p><img src="../wide.png" alt="Wide" width="6.50in" height="1.00in" /></p>',
    '<p><img src="../small.png" alt="Small" /></p>',
    '<p><img src="../sized.png" alt="Sized" width="50%" /></p>',
    '<p><img src="../unknown.png" alt="Unknown" /></p>',
  ]);
});

test("reads a PDF's page count, page size and fonts", () => {
  const pdf = [
    "%PDF-1.4",
    "1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj",
    "2 0 obj\n<</Type /Pages /Count 3 /Kids [3 0 R 4 0 R 5 0 R]>>\nendobj",
    "3 0 obj\n<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792]>>\nendobj",
    "4 0 obj\n<</Type/Page /Parent 2 0 R /MediaBox [0 0 595 842]>>\nendobj",
    "5 0 obj\n<</Type /Page /Parent 2 0 R>>\nendobj",
    "6 0 obj\n<</Type /FontDescriptor /FontName /AAAAAA+BricolageGrotesque-Bold /Flags 4>>\nendobj",
    "7 0 obj\n<</Type /FontDescriptor /FontName /BBBBBB+Figtree-Regular /Flags 4>>\nendobj",
    "8 0 obj\n<</Type /FontDescriptor /FontName /AAAAAA+BricolageGrotesque-Bold /Flags 4>>\nendobj",
    "%%EOF",
  ].join("\n");
  assert.deepEqual(pdfFacts(new TextEncoder().encode(pdf)), {
    pages: 3,
    mediaBox: "[0 0 612 792]",
    fonts: ["AAAAAA+BricolageGrotesque-Bold", "BBBBBB+Figtree-Regular"],
  });
  assert.deepEqual(pdfFacts(new TextEncoder().encode("%PDF-1.4\n%%EOF")), {
    pages: 0,
    mediaBox: "",
    fonts: [],
  });
});

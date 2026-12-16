import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  type BrandRef,
  type Known,
  parseFrontMatter,
  readPages,
  resolveRefs,
  sharePointHtml,
  sharePointPageName,
  splitBlocks,
  toRefs,
} from "../scripts/pages.ts";

const LOGO = "assets/logos/acces-logo-pack/png/acces-logo-horizontal-1024.png";
const SWATCH = "assets/colours/leaf-orange.png";
const KNOWN: Known = {
  pages: new Set(["home", "colour"]),
  kit: new Set(["acces-logo-pack.zip"]),
  libraries: new Set(["Logos", "Templates", "Guide"]),
  files: new Set([LOGO, SWATCH, "assets/other/x.png", "templates/ACCES letterhead.dotx"]),
};
const NOT_PICTURE = "isn't a picture from the logo pack or the colour swatches";

const SCRATCH = join(import.meta.dirname, "..", "dist", "pages-test");
after(() => rm(SCRATCH, { recursive: true, force: true }));

async function pagesFolder(files: Record<string, string>): Promise<string> {
  await mkdir(SCRATCH, { recursive: true });
  const directory = await mkdtemp(join(SCRATCH, "run-"));
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(directory, name), text);
  }
  return directory;
}

const page = (title: string, order: number, body = "Body\n") =>
  `---\ntitle: ${title}\norder: ${order}\n---\n${body}`;

test("reads the title and order", () => {
  assert.deepEqual(
    parseFrontMatter("---\ntitle: Colour\norder: 3\n---\nBody\n", "pages/colour.md"),
    { title: "Colour", order: 3, markdown: "Body\n" },
  );
});

test("reads front matter written with Windows line endings, in either order", () => {
  assert.deepEqual(
    parseFrontMatter("---\r\norder: 3\r\ntitle: Type: fonts\r\n---\r\nBody\r\n", "pages/type.md"),
    { title: "Type: fonts", order: 3, markdown: "Body\r\n" },
  );
});

test("refuses front matter that's missing, has another key, or a non-whole order", () => {
  const message = /^Error: pages\/x\.md: front matter needs title and order, and nothing else$/;
  const bad = [
    "Body only\n",
    "---\ntitle: Colour\n---\nBody\n",
    "---\norder: 3\n---\nBody\n",
    "---\ntitle: Colour\norder: 3\nauthor: Someone\n---\nBody\n",
    "---\ntitle: Colour\ntitle: Colours\norder: 3\n---\nBody\n",
    "---\ntitle:\norder: 3\n---\nBody\n",
    "---\ntitle: Colour\norder: 3.5\n---\nBody\n",
    "---\ntitle: Colour\norder: -1\n---\nBody\n",
    "---\ntitle: Colour\norder: three\n---\nBody\n",
    "---\ntitle: Colour\n\norder: 3\n---\nBody\n",
    "---\ntitle: Colour\norder: 3\nBody\n",
    "\n---\ntitle: Colour\norder: 3\n---\nBody\n",
  ];
  for (const text of bad) {
    assert.throws(() => parseFrontMatter(text, "pages/x.md"), message, text);
  }
});

test("reads pages in order", async () => {
  const directory = await pagesFolder({
    "colour.md": page("Colour", 3, "## Contrast\n"),
    "home.md": page("Home", 1),
    "logo.md": page("Logo", 2),
    "notes.txt": "not a page",
  });
  const pages = await readPages(directory);
  assert.deepEqual(
    pages.map((entry) => [entry.slug, entry.file, entry.title, entry.order]),
    [
      ["home", "pages/home.md", "Home", 1],
      ["logo", "pages/logo.md", "Logo", 2],
      ["colour", "pages/colour.md", "Colour", 3],
    ],
  );
  assert.equal(pages[2]?.markdown, "## Contrast\n");
});

test("refuses two pages with one order", async () => {
  const directory = await pagesFolder({ "a.md": page("A", 2), "b.md": page("B", 2) });
  await assert.rejects(
    readPages(directory),
    /^Error: pages\/b\.md: the order is also used by pages\/a\.md$/,
  );
});

test("refuses a home page that isn't first", async () => {
  const directory = await pagesFolder({ "home.md": page("Home", 2) });
  await assert.rejects(readPages(directory), /^Error: pages\/home\.md: home must have order 1$/);
});

test("refuses a file name that isn't a slug", async () => {
  for (const name of ["Colour.md", "3-colour.md", "colour_guide.md"]) {
    const directory = await pagesFolder({ [name]: page("Colour", 3) });
    await assert.rejects(
      readPages(directory),
      new RegExp(`^Error: pages/${name.replace(".", "\\.")}: file names use lowercase letters`),
    );
  }
});

test("refuses a level-one heading in a page's body", async () => {
  const directory = await pagesFolder({ "colour.md": page("Colour", 3, "Intro\n\n# Colour\n") });
  await assert.rejects(
    readPages(directory),
    /^Error: pages\/colour\.md: the title comes from front matter; start sections at ##$/,
  );
});

test("allows ## headings, and a # line inside a code fence", async () => {
  const body = "## Section\n\n```text\n# not a heading\n```\n\n#hashtag\n";
  const directory = await pagesFolder({ "colour.md": page("Colour", 3, body) });
  assert.equal((await readPages(directory))[0]?.markdown, body);
});

test("names a page's SharePoint file", () => {
  assert.equal(sharePointPageName("colour"), "brand-colour.aspx");
});

test("turns links to pages, kit files, libraries and repository files into references", () => {
  const html = `<p><a href="colour.md">Colour</a> <a href="kit:acces-logo-pack.zip">ZIP</a> <a href="library:Logos">Logos</a> <a href="https://www.acceskenya.org">site</a></p>\n<p><img src="../${LOGO}" alt="The ACCES logo" /></p>`;
  assert.equal(
    toRefs(html, "pages/home.md", KNOWN),
    `<p><a href="brand:page:colour">Colour</a> <a href="brand:kit:acces-logo-pack.zip">ZIP</a> <a href="brand:library:Logos">Logos</a> <a href="https://www.acceskenya.org">site</a></p>\n<p><img src="brand:repo:${LOGO}" alt="The ACCES logo" /></p>`,
  );
});

test("leaves https, mailto and tel addresses alone, and keeps other attributes", () => {
  const html =
    '<p><a href="mailto:info@acceskenya.org">Write</a> <a href="tel:+16046884880" class="x">Call</a> <a href="https://www.acceskenya.org/a?b=1&amp;c=2" class="uri">https://www.acceskenya.org/a?b=1&amp;c=2</a></p>';
  assert.equal(toRefs(html, "pages/home.md", KNOWN), html);
});

test("reads links written in any form pandoc or a hand edit might leave", () => {
  assert.equal(
    toRefs(
      "<p><a class=\"x\" href='./colour.md'>C</a> <a HREF=../pages/home.md>H</a></p>",
      "pages/home.md",
      KNOWN,
    ),
    '<p><a class="x" href="brand:page:colour">C</a> <a href="brand:page:home">H</a></p>',
  );
});

test("reads a link's address after unescaping it, so a file name with a space works", () => {
  assert.equal(
    toRefs(
      '<p><a href="../templates/ACCES%20letterhead.dotx">Letterhead</a></p>',
      "pages/home.md",
      KNOWN,
    ),
    '<p><a href="brand:repo:templates/ACCES letterhead.dotx">Letterhead</a></p>',
  );
});

test("only reads addresses inside tags", () => {
  const html =
    '<p>Write href=missing.md or src=nowhere.png, like <a title="href=x" href="colour.md">this</a>.</p>';
  assert.equal(
    toRefs(html, "pages/home.md", KNOWN),
    '<p>Write href=missing.md or src=nowhere.png, like <a title="href=x" href="brand:page:colour">this</a>.</p>',
  );
});

test("refuses a link to a missing page, kit file, library or file, http:, a fragment, or outside the repository", () => {
  const cases: [string, string][] = [
    ["missing.md", "isn't a page of the guide"],
    ["../pages/missing.md", "isn't a page of the guide"],
    ["kit:missing.zip", "isn't in the kit"],
    ["library:Missing", "isn't one of the libraries"],
    ["../assets/missing.png", "isn't a file in the repository"],
    ["http://www.acceskenya.org", "isn't secure; use https:"],
    ["#contrast", "points inside a page, which SharePoint can't follow"],
    ["colour.md#contrast", "points inside a page, which SharePoint can't follow"],
    ["../../outside.md", "is outside the repository"],
    ["../assets/../../outside.md", "is outside the repository"],
    ["/colour.md", "starts with /; write it relative to pages/"],
    ["javascript:alert(1)", "isn't an address a page can use"],
    ["brand:page:colour", "isn't an address a page can use"],
    ["", "is empty"],
    ["../%zz", "isn't a valid address"],
  ];
  for (const [href, reason] of cases) {
    assert.throws(
      () => toRefs(`<p><a href="${href}">Link</a></p>`, "pages/home.md", KNOWN),
      new Error(`pages/home.md links to ${href}, which ${reason}`),
    );
  }
});

test("accepts a picture of the logo pack or of the colour swatches", () => {
  const html = (src: string) => `<p><img src="${src}" alt="x" /></p>`;
  assert.equal(
    toRefs(html(`../${SWATCH}`), "pages/colour.md", KNOWN),
    html(`brand:repo:${SWATCH}`),
  );
  assert.equal(toRefs(html(`../${LOGO}`), "pages/logo.md", KNOWN), html(`brand:repo:${LOGO}`));
});

test("refuses a picture that isn't a file of the logo pack or the colour swatches", () => {
  const cases: [string, string][] = [
    ["https://example.org/x.png", NOT_PICTURE],
    ["HTTPS://example.org/x.png", NOT_PICTURE],
    ["http://example.org/x.png", NOT_PICTURE],
    ["mailto:info@acceskenya.org", NOT_PICTURE],
    ["tel:+16046884880", NOT_PICTURE],
    ["../templates/ACCES%20letterhead.dotx", NOT_PICTURE],
    ["../assets/other/x.png", NOT_PICTURE],
    ["../assets/logos/acces-logo-pack-copy/x.png", NOT_PICTURE],
    ["../assets/colours-old/x.png", NOT_PICTURE],
    ["../assets/colours.png", NOT_PICTURE],
    ["colour.md", NOT_PICTURE],
    ["kit:acces-logo-pack.zip", NOT_PICTURE],
    ["library:Logos", NOT_PICTURE],
    ["../assets/logos/acces-logo-pack/png/missing.png", "isn't a file in the repository"],
    ["../assets/colours/missing.png", "isn't a file in the repository"],
    ["../../x.png", "is outside the repository"],
    ["", "is empty"],
  ];
  for (const [src, reason] of cases) {
    assert.throws(
      () => toRefs(`<p><img src="${src}" alt="x" /></p>`, "pages/logo.md", KNOWN),
      new Error(`pages/logo.md links to ${src}, which ${reason}`),
      src,
    );
  }
});

test("a file outside the pack is still a link, but never a picture", () => {
  assert.equal(
    toRefs(
      '<p><a href="../templates/ACCES%20letterhead.dotx">Letterhead</a></p>',
      "pages/templates.md",
      KNOWN,
    ),
    '<p><a href="brand:repo:templates/ACCES letterhead.dotx">Letterhead</a></p>',
  );
  assert.throws(
    () =>
      toRefs(
        '<img src="../templates/ACCES%20letterhead.dotx" alt="x" />',
        "pages/templates.md",
        KNOWN,
      ),
    new Error(
      `pages/templates.md links to ../templates/ACCES%20letterhead.dotx, which ${NOT_PICTURE}`,
    ),
  );
});

test("replaces each reference with the resolver's address, escaped", () => {
  const seen: [BrandRef, string][] = [];
  const html = `<p><a href="brand:page:colour">C</a> <a href="brand:kit:acces-logo-pack.zip">K</a> <a href="brand:library:Logos">L</a> <a href="https://www.acceskenya.org">S</a></p>\n<p><img src="brand:repo:${LOGO}" alt="x" /></p>`;
  const out = resolveRefs(html, (ref, attribute) => {
    seen.push([ref, attribute]);
    return `https://example.org/${ref.kind}?a=1&b="2"`;
  });
  assert.deepEqual(seen, [
    [{ kind: "page", slug: "colour" }, "href"],
    [{ kind: "kit", release: "acces-logo-pack.zip" }, "href"],
    [{ kind: "library", name: "Logos" }, "href"],
    [{ kind: "repo", path: LOGO }, "src"],
  ]);
  assert.equal(
    out,
    '<p><a href="https://example.org/page?a=1&amp;b=&quot;2&quot;">C</a> <a href="https://example.org/kit?a=1&amp;b=&quot;2&quot;">K</a> <a href="https://example.org/library?a=1&amp;b=&quot;2&quot;">L</a> <a href="https://www.acceskenya.org">S</a></p>\n<p><img src="https://example.org/repo?a=1&amp;b=&quot;2&quot;" alt="x" /></p>',
  );
});

test("refuses a reference of a kind it doesn't know", () => {
  assert.throws(
    () => resolveRefs('<a href="brand:video:x">V</a>', () => "x"),
    /^Error: A brand: reference isn't a page, kit, repo or library reference$/,
  );
});

test("a paragraph holding only an image becomes an image block", () => {
  assert.deepEqual(
    splitBlocks(
      '<h2>Logo</h2>\n<p><img src="brand:repo:assets/x.png" alt="The logo" /></p>\n<p>Text</p>',
      "pages/logo.md",
    ),
    [
      { kind: "text", html: "<h2>Logo</h2>" },
      { kind: "image", path: "assets/x.png", alt: "The logo" },
      { kind: "text", html: "<p>Text</p>" },
    ],
  );
});

test("splits a page of several images and keeps the text between them whole", () => {
  const html =
    '<p><img src="brand:repo:assets/a.png" alt="A &amp; B" /></p>\n<p><img src="brand:repo:assets/b.png" alt="B" style="width:50%" /></p>\n<ul>\n<li>One</li>\n<li>Two</li>\n</ul>\n<p><img src="brand:repo:assets/c.png" alt="C" /></p>';
  assert.deepEqual(splitBlocks(html, "pages/logo.md"), [
    { kind: "image", path: "assets/a.png", alt: "A & B" },
    { kind: "image", path: "assets/b.png", alt: "B" },
    { kind: "text", html: "<ul>\n<li>One</li>\n<li>Two</li>\n</ul>" },
    { kind: "image", path: "assets/c.png", alt: "C" },
  ]);
});

test("a page with no image is one text block, and an empty page has none", () => {
  assert.deepEqual(splitBlocks("<p>One</p>\n<p>Two</p>\n", "pages/home.md"), [
    { kind: "text", html: "<p>One</p>\n<p>Two</p>" },
  ]);
  assert.deepEqual(splitBlocks("\n", "pages/home.md"), []);
});

test("text blocks use plain line endings, whatever pandoc wrote", () => {
  assert.deepEqual(splitBlocks("<ul>\r\n<li>One</li>\r\n</ul>\r\n", "pages/home.md"), [
    { kind: "text", html: "<ul>\n<li>One</li>\n</ul>" },
  ]);
});

test("an image inside text, or without alt text, fails", () => {
  const inText = [
    '<p>See <img src="brand:repo:assets/x.png" alt="The logo" /> here</p>',
    '<p><a href="brand:page:colour"><img src="brand:repo:assets/x.png" alt="The logo" /></a></p>',
    '<p><img src="brand:repo:assets/x.png" alt="A" /><img src="brand:repo:assets/y.png" alt="B" /></p>',
    '<blockquote>\n<p><img src="brand:repo:assets/x.png" alt="The logo" /></p>\n</blockquote>',
    '<ul>\n<li><p><img src="brand:repo:assets/x.png" alt="The logo" /></p></li>\n</ul>',
  ];
  for (const html of inText) {
    assert.throws(
      () => splitBlocks(html, "pages/logo.md"),
      new Error("pages/logo.md: a picture needs a paragraph of its own"),
      html,
    );
  }
  for (const img of [
    '<img src="brand:repo:assets/x.png" alt="" />',
    '<img src="brand:repo:assets/x.png" alt="  " />',
    '<img src="brand:repo:assets/x.png" />',
  ]) {
    assert.throws(
      () => splitBlocks(`<p>${img}</p>`, "pages/logo.md"),
      new Error("pages/logo.md: the picture assets/x.png needs alt text"),
      img,
    );
  }
});

test("a picture that isn't from the repository fails", () => {
  for (const src of ["https://example.org/x.png", "brand:page:colour"]) {
    assert.throws(
      () => splitBlocks(`<p><img src="${src}" alt="x" /></p>`, "pages/logo.md"),
      new Error(`pages/logo.md: the picture ${src} isn't a file of the repository`),
    );
  }
});

test("a picture's reference carries through to its image block", () => {
  const html = toRefs(
    `<p><img src="../${LOGO}" alt="The ACCES logo" /></p>`,
    "pages/logo.md",
    KNOWN,
  );
  assert.deepEqual(splitBlocks(html, "pages/logo.md"), [
    { kind: "image", path: LOGO, alt: "The ACCES logo" },
  ]);
});

test("keeps SharePoint's tags and only href", () => {
  assert.equal(
    sharePointHtml(
      '<h2 id="colour-contrast">Contrast</h2>\n<table>\n<colgroup>\n<col style="width: 50%" />\n</colgroup>\n<thead>\n<tr class="header">\n<th style="text-align: left;">Pair</th>',
      "pages/colour.md",
    ),
    "<h2>Contrast</h2>\n<table>\n<thead>\n<tr>\n<th>Pair</th>",
  );
});

test("keeps a link's address, the other tags SharePoint holds, and line breaks", () => {
  assert.equal(
    sharePointHtml(
      '<h3 id="a">A</h3><h4 id="b">B</h4><blockquote><p>Said <strong>this</strong> and <em>that</em><br />\nnext, see <a href="brand:page:colour" class="uri" id="x">Colour</a> or <a href="https://www.acceskenya.org/a?b=1&amp;c=2">the site</a>.</p></blockquote><ol><li>One</li></ol><table><tbody><tr class="odd"><td style="text-align: right;">1</td></tr></tbody></table>',
      "pages/colour.md",
    ),
    '<h3>A</h3><h4>B</h4><blockquote><p>Said <strong>this</strong> and <em>that</em><br />\nnext, see <a href="brand:page:colour">Colour</a> or <a href="https://www.acceskenya.org/a?b=1&amp;c=2">the site</a>.</p></blockquote><ol><li>One</li></ol><table><tbody><tr><td>1</td></tr></tbody></table>',
  );
});

test("refuses tags SharePoint's text web part can't hold", () => {
  const html: Record<string, string> = {
    code: "<p>Use <code>x</code></p>",
    div: "<div>x</div>",
    span: '<p><span class="x">x</span></p>',
    img: '<p><img src="x.png" alt="x" /></p>',
    script: "<script>x</script>",
    section: "<section>x</section>",
    h1: "<h1>x</h1>",
    h5: "<h5>x</h5>",
    pre: "<pre>x</pre>",
    hr: "<hr />",
    caption: "<table><caption>x</caption></table>",
  };
  for (const [tag, text] of Object.entries(html)) {
    assert.throws(
      () => sharePointHtml(text, "pages/colour.md"),
      new Error(`pages/colour.md: SharePoint's text web part can't hold <${tag}>`),
    );
  }
});

test("refuses a closing tag, a comment or a half-written tag it can't keep", () => {
  assert.throws(() => sharePointHtml("<p>x</div>", "pages/colour.md"), /can't hold <div>/);
  for (const text of ["<!-- note --><p>x</p>", "<p>x</p><b"]) {
    assert.throws(
      () => sharePointHtml(text, "pages/colour.md"),
      new Error("pages/colour.md: SharePoint's text web part can't hold a comment or a broken tag"),
    );
  }
});

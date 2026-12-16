// The guide's two documents: the HTML Chrome prints as the PDF, and the HTML pandoc turns into the
// Word copy. Also the arguments of each tool, and the facts the build reads back from the PDF.

import { isAbsolute, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { SWATCHES } from "./brand.ts";
import { LIBRARIES, releaseUrl, repoUrl } from "./kit.ts";
import type { BrandRef } from "./pages.ts";
import { pngHeader } from "./png.ts";
import { REPOSITORY } from "./tools.ts";

export interface RenderedPage {
  slug: string;
  title: string;
  order: number;
  /** The page's HTML, with its references resolved for the PDF. */
  html: string;
}

const TITLE = "ACCES brand guide";
const NO_SCRIPTS = "script-src 'none'; object-src 'none'";
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fontFace(family: string, weights: string, font: Uint8Array): string {
  const data = Buffer.from(font).toString("base64");
  return [
    "@font-face {",
    `  font-family: "${family}";`,
    "  font-style: normal;",
    `  font-weight: ${weights};`,
    `  src: url(data:font/woff2;base64,${data}) format("woff2");`,
    "}",
  ].join("\n");
}

function pageHtml(page: RenderedPage): string {
  return `<h1 id="page-${page.slug}">${escapeHtml(page.title)}</h1>\n${page.html}`;
}

/**
 * The HTML Chrome prints: a cover, a contents list, then each page. The fonts go in as data,
 * because Chrome won't load fonts from `file:` addresses; pictures stay as relative paths. `logo`
 * is the cover logo's path relative to the folder the HTML is in, and `updated` is the date as the
 * cover says it (see `formatUpdated`).
 */
export function printHtml(input: {
  pages: RenderedPage[];
  css: string;
  bricolage: Uint8Array;
  figtree: Uint8Array;
  updated: string;
  logo: string;
}): string {
  const contents = input.pages
    .map((page) => `<li><a href="#page-${page.slug}">${escapeHtml(page.title)}</a></li>`)
    .join("\n");
  const pages = input.pages
    .map((page) => {
      const html = sizePictures(page.html, "print");
      return `<section class="page">\n${pageHtml({ ...page, html })}\n</section>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${NO_SCRIPTS}">
<title>${TITLE}</title>
<style>
${fontFace("Bricolage Grotesque", "200 800", input.bricolage)}
${fontFace("Figtree", "300 900", input.figtree)}
${input.css}
</style>
</head>
<body>
<section class="cover">
<img class="cover-logo" src="${escapeHtml(input.logo)}" alt="ACCES">
<div class="cover-text">
<h1 class="cover-title">${TITLE}</h1>
<p class="cover-subtitle">ACCES and the ACCES Foundation</p>
</div>
<p class="cover-updated">Updated ${escapeHtml(input.updated)}</p>
</section>
<nav class="contents">
<h1 class="contents-title">Contents</h1>
<ol>
${contents}
</ol>
</nav>
${pages}
</body>
</html>
`;
}

/**
 * The same pages as the PDF, without the cover or the fonts, after a contents list: each page's
 * title, linked to its heading. The list is written out, because a Word contents field stays empty
 * until Word updates its fields, which it never does in Protected View or Word for the web. A
 * picture alone in its paragraph is made a figure, so pandoc gives it the Word style Figure, which
 * keeps a logo's clear space (`guide/reference.docx`); a colour swatch stays an ordinary paragraph.
 */
export function wordHtml(pages: RenderedPage[]): string {
  const contents = pages
    .map((page) => `<li><a href="#page-${page.slug}">${escapeHtml(page.title)}</a></li>`)
    .join("\n");
  const body = pages
    .map((page) => pageHtml({ ...page, html: page.html.replace(PICTURE_PARAGRAPH, asFigure) }))
    .join("\n");
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<title>${TITLE}</title>
</head>
<body>
<div data-custom-style="TOC Heading"><p>Contents</p></div>
<ol>
${contents}
</ol>
${body}
</body>
</html>
`;
}

/** The largest a picture may be in the Word copy, in inches: the page's text area, less room for a heading. */
const WORD_PICTURE_BOX = { width: 6.5, height: 8 };

export interface PictureSize {
  width: number;
  height: number;
}

/** The size of a PNG in inches, as pandoc reads it: its pixels over its dpi, or over 96 if it has none. */
export function pngInches(bytes: Uint8Array): PictureSize | undefined {
  const header = pngHeader(bytes);
  return header && { width: header.width / header.dpiX, height: header.height / header.dpiY };
}

const PICTURE = /<img\s([^>]*?)\s*\/?>/gi;
const PICTURE_PARAGRAPH = /<p>\s*(<img\s[^>]*?\s*\/?>)\s*<\/p>/gi;
const SOURCE = /(?:^|\s)src="([^"]*)"/i;
const SIZED = /(?:^|\s)(?:width|height|style)=/i;
const SWATCH_SOURCE = new RegExp(`(?:^|/)${SWATCHES}/[^/]+\\.png$`);

/** A picture alone in its paragraph as a figure, except a swatch, which keeps its paragraph. */
function asFigure(paragraph: string, picture: string): string {
  const src = SOURCE.exec(picture)?.[1];
  return src !== undefined && swatchWidth(src) !== undefined
    ? paragraph
    : `<figure>${picture}</figure>`;
}

/** The `src` of each picture in the HTML. */
export function pictureSources(html: string): string[] {
  return [...html.matchAll(PICTURE)].flatMap((match) => SOURCE.exec(match[1] ?? "")?.[1] ?? []);
}

/**
 * The width in inches a lockup of the pack prints at, in the PDF and the Word copy; nothing for any
 * other picture. A logo keeps clear space of a fifth of its leaf's width, and the leaf is as wide
 * as a stacked logo or a leaf mark, so these print at 1.8 in (0.36 in of clear space, and wider than
 * any of their smallest widths). The horizontal logos' leaf is under 0.4 of their width: the 1024 px
 * files print at their own size at the pack's 300 dpi, 3.4 in, and the tagline logo, whose
 * 1024 px file is 86.7 mm wide against a smallest width of 87 mm, from its 2048 px file at 4 in.
 * The clear space around a picture is 0.45 in, in `guide/print.css` and `guide/reference.docx`.
 */
export function logoWidth(src: string): number | undefined {
  const logo = /(?:^|\/)acces-logo-pack\/png\/acces-logo-([a-z0-9-]+)-(\d+)\.png$/.exec(src);
  if (logo === null) {
    return undefined;
  }
  if (!/(?:^|-)horizontal$/.test(logo[1] ?? "")) {
    return 1.8;
  }
  return logo[2] === "2048" ? 4 : 3.4;
}

/**
 * The width in inches a colour swatch prints at, in the PDF and the Word copy; nothing for any other
 * picture. At 2.5 in a swatch is a clear patch of colour without filling the line. A swatch has
 * ordinary spacing: the logos' clear space (`logoWidth`) is for logos only.
 */
export function swatchWidth(src: string): number | undefined {
  return SWATCH_SOURCE.test(src) ? 2.5 : undefined;
}

/**
 * Gives each of the pack's lockups (`logoWidth`) and each colour swatch (`swatchWidth`) its printed
 * width: as a style for Chrome, which doesn't read inches in `width`, and as `width` for pandoc,
 * which doesn't read the style.
 */
export function sizePictures(html: string, target: "print" | "word"): string {
  return html.replace(PICTURE, (tag: string, attributes: string) => {
    const src = SOURCE.exec(attributes)?.[1];
    const width = src === undefined ? undefined : (logoWidth(src) ?? swatchWidth(src));
    if (width === undefined || SIZED.test(attributes)) {
      return tag;
    }
    const size = target === "print" ? `style="width: ${width}in"` : `width="${width}in"`;
    return `<img ${attributes} ${size} />`;
  });
}

/**
 * Pandoc fits a picture to the width of a Word page, but not its height, so one taller than the
 * page is cut off. Gives each picture that's too big for `WORD_PICTURE_BOX` its smaller size.
 */
export function fitPictures(
  html: string,
  sizeOf: (src: string) => PictureSize | undefined,
): string {
  return html.replace(PICTURE, (tag: string, attributes: string) => {
    const src = SOURCE.exec(attributes)?.[1];
    const size = src === undefined ? undefined : sizeOf(src);
    if (size === undefined || /(?:^|\s)(?:width|height)=/i.test(attributes)) {
      return tag;
    }
    const scale = Math.min(
      1,
      WORD_PICTURE_BOX.width / size.width,
      WORD_PICTURE_BOX.height / size.height,
    );
    if (scale === 1) {
      return tag;
    }
    const inches = (value: number) => `${(value * scale).toFixed(2)}in`;
    return `<img ${attributes} width="${inches(size.width)}" height="${inches(size.height)}" />`;
  });
}

/**
 * Where each reference goes in the PDF and the Word copy: a page to its title in the same file, the
 * kit to the latest release, a library to where people outside ACCES find it, and a file of the
 * repository to GitHub, or for a picture to its path from `<out>/guide/`.
 */
export function pdfReferences(out: string): (ref: BrandRef, attribute: "href" | "src") => string {
  return (ref, attribute) => {
    switch (ref.kind) {
      case "page":
        return `#page-${ref.slug}`;
      case "kit":
        return releaseUrl(ref.release);
      case "library": {
        const library = LIBRARIES.find((entry) => entry.name === ref.name);
        if (library === undefined) {
          throw new Error(`${ref.name} isn't one of the libraries`);
        }
        return library.outside;
      }
      case "repo": {
        if (attribute === "href") {
          return repoUrl(ref.path);
        }
        const path = relative(join(out, "guide"), join(REPOSITORY, ...ref.path.split("/")));
        // On another drive there's no relative path.
        return isAbsolute(path)
          ? pathToFileURL(path).href
          : path.split(sep).map(encodeURIComponent).join("/");
      }
    }
  };
}

/** "2026-12-16" as "16 December 2026". */
export function formatUpdated(isoDate: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  const month = MONTHS[Number(parts?.[2]) - 1];
  const day = Number(parts?.[3]);
  if (parts === null || month === undefined || day < 1 || day > 31) {
    throw new Error("The commit's date isn't a date written as YYYY-MM-DD");
  }
  return `${day} ${month} ${parts[1]}`;
}

/**
 * `-raw_html` doesn't stop raw HTML: pandoc's gfm reader passes it through anyway. What stops it is
 * rumdl's MD033, which refuses inline HTML in the pages; `sharePointHtml`, which fails the build on
 * any tag a text web part doesn't keep; and the print HTML's `NO_SCRIPTS`, which blocks scripts.
 * Without `autolink_bare_uris`, pandoc leaves `www.…` and an email address inside a link's own text
 * alone, instead of nesting a second link, which SharePoint's HTML check refuses. `--eol=lf` keeps
 * the output the same on Windows and Linux.
 */
export function pandocPageArgs(file: string, slug: string): string[] {
  return [
    "--from=gfm-raw_html-autolink_bare_uris",
    "--to=html5",
    "--wrap=none",
    "--eol=lf",
    `--id-prefix=${slug}-`,
    "--fail-if-warnings",
    file,
  ];
}

/**
 * Chrome prints from its own profile, with no header or footer. Scripts are off in the print HTML
 * itself (`NO_SCRIPTS`), so a script in a page that got past the other checks doesn't run: Edge
 * prints nothing at all when told `--blink-settings=scriptEnabled=false`.
 */
export function chromeArgs(htmlPath: string, pdfPath: string, profile: string): string[] {
  return [
    "--headless",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--no-pdf-header-footer",
    `--user-data-dir=${profile}`,
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ];
}

/** Run from the repository's root, where `guide/reference.docx` is. */
export function pandocDocxArgs(htmlPath: string, docxPath: string, resourcePath: string): string[] {
  return [
    "--from=html",
    "--to=docx",
    "--reference-doc=guide/reference.docx",
    `--resource-path=${resourcePath}`,
    `--metadata=title:${TITLE}`,
    "--fail-if-warnings",
    `--output=${docxPath}`,
    htmlPath,
  ];
}

/**
 * What the build checks in the PDF: its page count, the size of the first page and the fonts it
 * names. Chrome writes PDF 1.4 without object streams, so these are plain text in the file.
 */
export function pdfFacts(bytes: Uint8Array): { pages: number; mediaBox: string; fonts: string[] } {
  const text = Buffer.from(bytes).toString("latin1");
  const box = /\/MediaBox\s*\[([^\]]*)\]/.exec(text)?.[1];
  const fonts = [...text.matchAll(/\/FontName\s*\/([^\s/<>[\]()]+)/g)].map(
    (match) => match[1] ?? "",
  );
  return {
    pages: text.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0,
    mediaBox: box === undefined ? "" : `[${box.trim().split(/\s+/).map(Number).join(" ")}]`,
    fonts: [...new Set(fonts)],
  };
}

// The guide's two documents: the HTML Chrome prints as the PDF, and the HTML pandoc turns into the
// Word copy. Also the arguments of each tool, and the facts the build reads back from the PDF.

import { isAbsolute, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { LIBRARIES, releaseUrl, repoUrl } from "./kit.ts";
import type { BrandRef } from "./pages.ts";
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

function escapeHtml(text: string): string {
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
    .map((page) => `<section class="page">\n${pageHtml(page)}\n</section>`)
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

/** The same pages as the PDF, without the cover or the fonts: pandoc adds the contents. */
export function wordHtml(pages: RenderedPage[]): string {
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<title>${TITLE}</title>
</head>
<body>
${pages.map(pageHtml).join("\n")}
</body>
</html>
`;
}

/** The largest a picture may be in the Word copy, in inches: the page's text area, less room for a heading. */
const WORD_PICTURE_BOX = { width: 6.5, height: 8 };
// A PNG's signature, then the four letters of its chunks' names, as numbers.
const PNG_SIGNATURE = [0x89504e47, 0x0d0a1a0a];
const IHDR = 0x49484452;
const PHYS = 0x70485973;
const IDAT = 0x49444154;

export interface PictureSize {
  width: number;
  height: number;
}

/** The size of a PNG in inches, as pandoc reads it: its pixels over its dpi, or over 96 if it has none. */
export function pngSize(bytes: Uint8Array): PictureSize | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length < 24 ||
    view.getUint32(0) !== PNG_SIGNATURE[0] ||
    view.getUint32(4) !== PNG_SIGNATURE[1] ||
    view.getUint32(12) !== IHDR
  ) {
    return undefined;
  }
  let dpiX = 96;
  let dpiY = 96;
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    if (type === PHYS && length === 9 && view.getUint8(offset + 16) === 1) {
      const x = Math.round(view.getUint32(offset + 8) * 0.0254);
      const y = Math.round(view.getUint32(offset + 12) * 0.0254);
      if (x > 0 && y > 0) {
        [dpiX, dpiY] = [x, y];
      }
    }
    if (type === IDAT) {
      break;
    }
    offset += 12 + length;
  }
  return { width: view.getUint32(16) / dpiX, height: view.getUint32(20) / dpiY };
}

const PICTURE = /<img\s([^>]*?)\s*\/?>/gi;
const SOURCE = /(?:^|\s)src="([^"]*)"/i;

/** The `src` of each picture in the HTML. */
export function pictureSources(html: string): string[] {
  return [...html.matchAll(PICTURE)].flatMap((match) => SOURCE.exec(match[1] ?? "")?.[1] ?? []);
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
 * Without `raw_html` a page can't carry HTML to the guide; without `autolink_bare_uris`, pandoc
 * leaves `www.…` and an email address inside a link's own text alone, instead of nesting a second
 * link, which SharePoint's HTML check refuses. `--eol=lf` keeps the output the same on Windows and
 * Linux.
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
 * itself (`NO_SCRIPTS`): Edge prints nothing at all when told `--blink-settings=scriptEnabled=false`.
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
    "--toc",
    "--toc-depth=2",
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

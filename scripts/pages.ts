// The guide's pages: reading them, turning their links into references the build resolves for each
// output, and cutting pandoc's HTML down to what SharePoint's text web part keeps.

import { readdir, readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { LOGO_PACK, SWATCHES } from "./brand.ts";

export interface PageSource {
  slug: string;
  file: string;
  title: string;
  order: number;
  markdown: string;
}

export type BrandRef =
  | { kind: "page"; slug: string }
  | { kind: "kit"; release: string }
  | { kind: "repo"; path: string }
  | { kind: "library"; name: string };

export interface Known {
  pages: ReadonlySet<string>;
  kit: ReadonlySet<string>;
  libraries: ReadonlySet<string>;
  files: ReadonlySet<string>;
}

export type Block = { kind: "text"; html: string } | { kind: "image"; path: string; alt: string };

const SLUG = /^[a-z][a-z0-9-]*$/;
const KEPT_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "blockquote",
  "br",
]);
const VOID_TAGS = new Set(["br", "img", "hr", "col", "input"]);
const REPO_PREFIX = "brand:repo:";

// A tag's attributes, where a quoted value may hold a `>`.
const INSIDE_TAG = `(?:"[^"]*"|'[^']*'|[^>"'])*`;
const TAG = new RegExp(`<(/?)([a-zA-Z][a-zA-Z0-9-]*)(${INSIDE_TAG})>`, "g");
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const COLUMNS = new RegExp(
  String.raw`<colgroup(?=[\s/>])${INSIDE_TAG}>[\s\S]*?</colgroup\s*>\n?|<col(?=[\s/>])${INSIDE_TAG}>\n?`,
  "gi",
);
const IMAGE_PARAGRAPH = new RegExp(
  String.raw`<p(?:\s${INSIDE_TAG})?>\s*<img(?=[\s/>])(${INSIDE_TAG})>\s*</p>`,
  "iy",
);

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
};

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39);/g, (entity: string, name: string) => {
    return ENTITIES[name] ?? entity;
  });
}

function escapeAttribute(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function attributes(text: string): { name: string; value: string }[] {
  return [...text.matchAll(ATTRIBUTE)].map((match) => ({
    name: (match[1] ?? "").toLowerCase(),
    value: decode(match[2] ?? match[3] ?? match[4] ?? ""),
  }));
}

function attributeValue(text: string, name: string): string {
  return attributes(text).find((attribute) => attribute.name === name)?.value ?? "";
}

/** Changes the `href` and `src` of every tag; `change` returns the new address, or nothing to keep it. */
function mapAddresses(
  html: string,
  change: (address: string, attribute: "href" | "src") => string | undefined,
): string {
  return html.replace(TAG, (tag: string, slash: string, name: string, rest: string) => {
    if (slash) {
      return tag;
    }
    const changed = rest.replace(
      ATTRIBUTE,
      (
        token: string,
        attribute: string,
        double: string | undefined,
        single: string | undefined,
        bare: string | undefined,
      ) => {
        const lower = attribute.toLowerCase();
        if (lower !== "href" && lower !== "src") {
          return token;
        }
        const address = change(decode(double ?? single ?? bare ?? ""), lower);
        return address === undefined ? token : `${lower}="${escapeAttribute(address)}"`;
      },
    );
    return `<${name}${changed}>`;
  });
}

export function parseFrontMatter(
  text: string,
  file: string,
): { title: string; order: number; markdown: string } {
  const refusal = new Error(`${file}: front matter needs title and order, and nothing else`);
  const lines = text.split("\n");
  if (lines[0]?.trimEnd() !== "---") {
    throw refusal;
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === "---");
  if (end < 0) {
    throw refusal;
  }
  const fields = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    const field = /^(title|order):[ \t]*(.*?)\s*$/.exec(line);
    if (!field || fields.has(field[1] ?? "")) {
      throw refusal;
    }
    fields.set(field[1] ?? "", field[2] ?? "");
  }
  const title = fields.get("title");
  const order = fields.get("order");
  if (!title || order === undefined || !/^\d{1,6}$/.test(order)) {
    throw refusal;
  }
  return { title, order: Number(order), markdown: lines.slice(end + 1).join("\n") };
}

function hasTitleHeading(markdown: string): boolean {
  let fence: string | undefined;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== undefined) {
      if (marker?.startsWith(fence)) {
        fence = undefined;
      }
    } else if (marker !== undefined) {
      fence = marker;
    } else if (/^ {0,3}#(?:[ \t]|$)/.test(line)) {
      return true;
    }
  }
  return false;
}

export async function readPages(directory: string): Promise<PageSource[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name)
    .sort();
  const pages: PageSource[] = [];
  const orders = new Map<number, string>();
  for (const name of names) {
    const slug = name.slice(0, -".md".length);
    const file = `pages/${name}`;
    if (!SLUG.test(slug)) {
      throw new Error(
        `${file}: file names use lowercase letters, digits and hyphens, and start with a letter`,
      );
    }
    const { title, order, markdown } = parseFrontMatter(
      await readFile(join(directory, name), "utf8"),
      file,
    );
    if (hasTitleHeading(markdown)) {
      throw new Error(`${file}: the title comes from front matter; start sections at ##`);
    }
    if (slug === "home" && order !== 1) {
      throw new Error(`${file}: home must have order 1`);
    }
    const other = orders.get(order);
    if (other !== undefined) {
      throw new Error(`${file}: the order is also used by ${other}`);
    }
    orders.set(order, file);
    pages.push({ slug, file, title, order, markdown });
  }
  return pages.sort((a, b) => a.order - b.order);
}

export function sharePointPageName(slug: string): string {
  return `brand-${slug}.aspx`;
}

/**
 * The reference for one address in a page, nothing for a link that stays as it is. A picture (`src`)
 * must be a file of the logo pack or a colour swatch, so it never stays as it is.
 */
function reference(
  address: string,
  attribute: "href" | "src",
  file: string,
  known: Known,
): string | undefined {
  const fail = (reason: string): never => {
    throw new Error(`${file} links to ${address}, which ${reason}`);
  };
  const picture = attribute === "src";
  const notPicture = "isn't a picture from the logo pack or the colour swatches";
  if (/^(?:https:|mailto:|tel:)/i.test(address)) {
    return picture ? fail(notPicture) : undefined;
  }
  if (address === "") {
    return fail("is empty");
  }
  if (address.includes("#")) {
    return fail("points inside a page, which SharePoint can't follow");
  }
  if (/^http:/i.test(address)) {
    return fail(picture ? notPicture : "isn't secure; use https:");
  }
  let name: string;
  try {
    name = decodeURIComponent(address);
  } catch {
    return fail("isn't a valid address");
  }
  if (name.startsWith("kit:")) {
    if (picture) {
      return fail(notPicture);
    }
    return known.kit.has(name.slice("kit:".length))
      ? `brand:kit:${name.slice("kit:".length)}`
      : fail("isn't in the kit");
  }
  if (name.startsWith("library:")) {
    if (picture) {
      return fail(notPicture);
    }
    return known.libraries.has(name.slice("library:".length))
      ? `brand:library:${name.slice("library:".length)}`
      : fail("isn't one of the libraries");
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(name)) {
    return fail("isn't an address a page can use");
  }
  if (name.startsWith("/")) {
    return fail("starts with /; write it relative to pages/");
  }
  const target = posix.normalize(posix.join("pages", name));
  if (target === ".." || target.startsWith("../")) {
    return fail("is outside the repository");
  }
  if (picture && ![LOGO_PACK, SWATCHES].some((folder) => target.startsWith(`${folder}/`))) {
    return fail(notPicture);
  }
  const slug = /^pages\/([^/]+)\.md$/.exec(target)?.[1];
  if (slug !== undefined) {
    return known.pages.has(slug) ? `brand:page:${slug}` : fail("isn't a page of the guide");
  }
  return known.files.has(target)
    ? `${REPO_PREFIX}${target}`
    : fail("isn't a file in the repository");
}

export function toRefs(html: string, file: string, known: Known): string {
  return mapAddresses(html, (address, attribute) => reference(address, attribute, file, known));
}

function parseRef(value: string): BrandRef {
  const match = /^brand:(page|kit|repo|library):(.+)$/s.exec(value);
  const kind = match?.[1];
  const rest = match?.[2] ?? "";
  switch (kind) {
    case "page":
      return { kind, slug: rest };
    case "kit":
      return { kind, release: rest };
    case "repo":
      return { kind, path: rest };
    case "library":
      return { kind, name: rest };
    default:
      throw new Error("A brand: reference isn't a page, kit, repo or library reference");
  }
}

export function resolveRefs(
  html: string,
  resolve: (ref: BrandRef, attribute: "href" | "src") => string,
): string {
  return mapAddresses(html, (address, attribute) =>
    address.startsWith("brand:") ? resolve(parseRef(address), attribute) : undefined,
  );
}

export function sharePointHtml(html: string, file: string): string {
  const withoutColumns = html.replace(COLUMNS, "");
  if (withoutColumns.replace(TAG, "").includes("<")) {
    throw new Error(`${file}: SharePoint's text web part can't hold a comment or a broken tag`);
  }
  return withoutColumns.replace(TAG, (_tag: string, slash: string, name: string, rest: string) => {
    const tag = name.toLowerCase();
    if (!KEPT_TAGS.has(tag)) {
      throw new Error(`${file}: SharePoint's text web part can't hold <${tag}>`);
    }
    if (slash) {
      return `</${tag}>`;
    }
    const href =
      tag === "a" ? attributes(rest).find((attribute) => attribute.name === "href") : undefined;
    const address = href === undefined ? "" : ` href="${escapeAttribute(href.value)}"`;
    return `<${tag}${address}${/\/\s*$/.test(rest) ? " /" : ""}>`;
  });
}

function imageBlock(imageAttributes: string, file: string): Block {
  const src = attributeValue(imageAttributes, "src");
  if (!src.startsWith(REPO_PREFIX)) {
    throw new Error(`${file}: the picture ${src} isn't a file of the repository`);
  }
  const path = src.slice(REPO_PREFIX.length);
  const alt = attributeValue(imageAttributes, "alt").trim();
  if (alt === "") {
    throw new Error(`${file}: the picture ${path} needs alt text`);
  }
  return { kind: "image", path, alt };
}

export function splitBlocks(source: string, file: string): Block[] {
  const html = source.replace(/\r\n?/g, "\n");
  const blocks: Block[] = [];
  let start = 0;
  let depth = 0;
  let skipTo = 0;
  const textUntil = (end: number) => {
    const text = html.slice(start, end).trim();
    if (text === "") {
      return;
    }
    if (/<img(?=[\s/>])/i.test(text)) {
      throw new Error(`${file}: a picture needs a paragraph of its own`);
    }
    blocks.push({ kind: "text", html: sharePointHtml(text, file) });
  };
  for (const tag of html.matchAll(TAG)) {
    if (tag.index < skipTo) {
      continue;
    }
    const [, slash, name = "", rest = ""] = tag;
    const lower = name.toLowerCase();
    if (slash) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (lower === "p" && depth === 0) {
      IMAGE_PARAGRAPH.lastIndex = tag.index;
      const image = IMAGE_PARAGRAPH.exec(html);
      if (image) {
        textUntil(tag.index);
        blocks.push(imageBlock(image[1] ?? "", file));
        start = skipTo = tag.index + image[0].length;
        continue;
      }
    }
    if (!VOID_TAGS.has(lower) && !/\/\s*$/.test(rest)) {
      depth += 1;
    }
  }
  textUntil(html.length);
  return blocks;
}

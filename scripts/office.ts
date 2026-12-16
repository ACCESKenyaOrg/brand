// Reads the facts the template tests check from an Office file (.potx, .pptx, .dotx, .docx), on
// Node's built-ins alone, and checks it for private details. It reads the parts' XML with regular
// expressions, which is enough for files Office and our scratch tools write. Errors name what's
// missing, never a value from the file.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { LOGO_PACK, type ThemeSlot } from "./brand.ts";
import { privacyProblems } from "./privacy.ts";
import { zipEntries, zipEntryBytes } from "./zip.ts";

export interface OfficeFacts {
  /** `[Content_Types].xml`'s Override for the main part (/ppt/presentation.xml or /word/document.xml). */
  mainContentType: string;
  theme: {
    name: string;
    colours: Record<ThemeSlot, string>;
    majorLatin: string;
    minorLatin: string;
    otherScripts: string[];
  };
  /**
   * Every distinct font named outside the theme: by `typeface=`, by `w:rFonts`, or by a `w:font`
   * entry in Word's font table.
   */
  fontsNamed: string[];
  /** A `ppt/fonts/` or `word/fonts/` part, `<p:embeddedFontLst>` or `<w:embedTrueTypeFonts>`. */
  embedsFonts: boolean;
  /** Every part that isn't XML: pictures, the thumbnail and anything else. */
  media: { part: string; sha256: string }[];
  /** The target of the package's `metadata/thumbnail` relationship (File → New's picture), or "". */
  thumbnail: string;
  /** Every `a:t` and `w:t`, one per line. */
  text: string;
  /** `docProps/core.xml`'s author and last editor; `docProps/app.xml`'s company, manager, template. */
  properties: {
    creator: string;
    lastModifiedBy: string;
    company: string;
    manager: string;
    template: string;
  };
  /** `p:sldSz` cx/cy in EMU, or `w:pgSz` w/h in twentieths of a point. */
  pageSize: { width: number; height: number };
  /** The slide layouts' names, in the slide masters' order (PowerPoint only). */
  layouts: string[];
  /** Every XML part. */
  parts: { name: string; text: string }[];
}

const THEME_SLOTS: readonly ThemeSlot[] = [
  "dk1",
  "lt1",
  "dk2",
  "lt2",
  "accent1",
  "accent2",
  "accent3",
  "accent4",
  "accent5",
  "accent6",
  "hlink",
  "folHlink",
];
const RUN_FONT_ATTRIBUTES = ["w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"];
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const OFFICE_DOCUMENT = `${REL}/officeDocument`;
const THEME = `${REL}/theme`;
const THUMBNAIL = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail";
// Where Office keeps authors, comments, sensitivity labels and custom properties (SharePoint's
// metadata among them): the parts that carry account, site and tenant IDs. A template needs none.
const PRIVATE_PARTS: readonly RegExp[] = [
  /^docProps\/custom\.xml$/i,
  /^customXml\//i,
  /^docMetadata\/LabelInfo\.xml$/i,
  /^ppt\/authors\.xml$/i,
  /^ppt\/commentAuthors\.xml$/i,
  /^ppt\/comments\//i,
  /^word\/people\.xml$/i,
  /^word\/comments[^/]*\.xml$/i,
];
const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (whole, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    }
    return ENTITIES[entity.toLowerCase()] ?? whole;
  });
}

/** The attributes of every start tag named `name`, in order. */
function tags(xml: string, name: string): Map<string, string>[] {
  const found: Map<string, string>[] = [];
  for (const match of xml.matchAll(new RegExp(`<${name}(?=[\\s/>])([^>]*)>`, "g"))) {
    const attributes = new Map<string, string>();
    for (const attribute of (match[1] ?? "").matchAll(
      /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
    )) {
      attributes.set(attribute[1] ?? "", decode(attribute[2] ?? attribute[3] ?? ""));
    }
    found.push(attributes);
  }
  return found;
}

/** The decoded text inside every element named `name`. */
function contents(xml: string, name: string): string[] {
  const pattern = new RegExp(`<${name}(?:\\s[^>]*)?(?:/>|>([^<]*)</${name}>)`, "g");
  return [...xml.matchAll(pattern)].map((match) => decode(match[1] ?? ""));
}

/** The inner XML of the first element named `name`, or "". */
function inner(xml: string, name: string): string {
  return xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] ?? "";
}

function relsName(part: string): string {
  return posix.join(posix.dirname(part), "_rels", `${posix.basename(part)}.rels`);
}

interface Relationship {
  id: string;
  type: string;
  target: string;
}

class Package {
  readonly xml = new Map<string, string>();
  readonly media: { part: string; sha256: string }[] = [];
  readonly names = new Set<string>();

  constructor(bytes: Uint8Array) {
    const decoder = new TextDecoder();
    for (const entry of zipEntries(bytes)) {
      if (entry.name.endsWith("/")) {
        continue;
      }
      this.names.add(entry.name);
      const content = zipEntryBytes(bytes, entry);
      if (/\.(xml|rels)$/i.test(entry.name)) {
        this.xml.set(entry.name, decoder.decode(content));
      } else {
        this.media.push({
          part: entry.name,
          sha256: createHash("sha256").update(content).digest("hex"),
        });
      }
    }
  }

  part(name: string): string {
    return this.xml.get(name) ?? "";
  }

  /** The internal relationships of `part` (or of the package, for ""), with resolved targets. */
  relationships(part: string): Relationship[] {
    const rels = this.part(part === "" ? "_rels/.rels" : relsName(part));
    return tags(rels, "Relationship")
      .filter((attributes) => attributes.get("TargetMode") !== "External")
      .map((attributes) => {
        const target = attributes.get("Target") ?? "";
        return {
          id: attributes.get("Id") ?? "",
          type: attributes.get("Type") ?? "",
          target: target.startsWith("/")
            ? target.slice(1)
            : posix.normalize(posix.join(posix.dirname(part), target)),
        };
      });
  }

  target(part: string, type: string): string | undefined {
    return this.relationships(part).find((relationship) => relationship.type === type)?.target;
  }

  /** The targets of the `r:id`s in `list` (an element of `part`), in order. */
  listed(part: string, list: string, item: string): string[] {
    const byId = new Map(this.relationships(part).map((rel) => [rel.id, rel.target]));
    return tags(inner(this.part(part), list), item).flatMap((attributes) => {
      const target = byId.get(attributes.get("r:id") ?? "");
      return target === undefined ? [] : [target];
    });
  }
}

function readTheme(xml: string): OfficeFacts["theme"] {
  const scheme = inner(xml, "a:clrScheme");
  const colours = {} as Record<ThemeSlot, string>;
  for (const slot of THEME_SLOTS) {
    const value = tags(inner(scheme, `a:${slot}`), "a:srgbClr")[0]?.get("val");
    if (value === undefined) {
      throw new Error(`Office file: theme colour ${slot} isn't an RGB value`);
    }
    colours[slot] = value.toUpperCase();
  }
  const major = inner(xml, "a:majorFont");
  const minor = inner(xml, "a:minorFont");
  const otherScripts = [major, minor].flatMap((font) =>
    [...tags(font, "a:ea"), ...tags(font, "a:cs"), ...tags(font, "a:font")]
      .map((attributes) => attributes.get("typeface") ?? "")
      .filter((typeface) => typeface !== ""),
  );
  return {
    name: tags(xml, "a:theme")[0]?.get("name") ?? "",
    colours,
    majorLatin: tags(major, "a:latin")[0]?.get("typeface") ?? "",
    minorLatin: tags(minor, "a:latin")[0]?.get("typeface") ?? "",
    otherScripts,
  };
}

function fontsIn(xml: string): string[] {
  const typefaces = [...xml.matchAll(/\stypeface\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((match) =>
    decode(match[1] ?? match[2] ?? ""),
  );
  const runFonts = tags(xml, "w:rFonts").flatMap((attributes) =>
    RUN_FONT_ATTRIBUTES.map((name) => attributes.get(name) ?? ""),
  );
  const fontTable = tags(xml, "w:font").map((attributes) => attributes.get("w:name") ?? "");
  return [...typefaces, ...runFonts, ...fontTable].filter((font) => font !== "");
}

export function inspectOffice(bytes: Uint8Array): OfficeFacts {
  const pkg = new Package(bytes);
  const main = pkg.target("", OFFICE_DOCUMENT);
  if (main === undefined || !pkg.xml.has(main)) {
    throw new Error("Office file: no main part");
  }
  const override = tags(pkg.part("[Content_Types].xml"), "Override").find(
    (attributes) => attributes.get("PartName") === `/${main}`,
  );

  // PowerPoint's slides use their master's theme; Word's document has its own.
  const masters = pkg.listed(main, "p:sldMasterIdLst", "p:sldMasterId");
  const themePart =
    (masters[0] === undefined ? undefined : pkg.target(masters[0], THEME)) ??
    pkg.target(main, THEME);
  if (themePart === undefined || !pkg.xml.has(themePart)) {
    throw new Error("Office file: no theme");
  }

  const layouts = masters.flatMap((master) =>
    pkg
      .listed(master, "p:sldLayoutIdLst", "p:sldLayoutId")
      .map((layout) => tags(pkg.part(layout), "p:cSld")[0]?.get("name") ?? ""),
  );

  const mainXml = pkg.part(main);
  const slideSize = tags(mainXml, "p:sldSz")[0];
  const pageSize = tags(mainXml, "w:pgSz").at(-1);
  const core = pkg.part("docProps/core.xml");
  const app = pkg.part("docProps/app.xml");
  const parts = [...pkg.xml].map(([name, text]) => ({ name, text }));

  return {
    mainContentType: override?.get("ContentType") ?? "",
    theme: readTheme(pkg.part(themePart)),
    fontsNamed: [
      ...new Set(parts.filter((part) => part.name !== themePart).flatMap((p) => fontsIn(p.text))),
    ].sort(),
    embedsFonts:
      [...pkg.names].some((name) => /^(ppt|word)\/fonts\//.test(name)) ||
      parts.some(
        (part) =>
          part.text.includes("<p:embeddedFontLst") ||
          /<w:embedTrueTypeFonts(?![^>]*w:val="(?:0|false|off)")/.test(part.text),
      ),
    media: pkg.media,
    thumbnail: pkg.target("", THUMBNAIL) ?? "",
    text: parts
      .flatMap((part) => [...contents(part.text, "a:t"), ...contents(part.text, "w:t")])
      .join("\n"),
    properties: {
      creator: contents(core, "dc:creator")[0] ?? "",
      lastModifiedBy: contents(core, "cp:lastModifiedBy")[0] ?? "",
      company: contents(app, "Company")[0] ?? "",
      manager: contents(app, "Manager")[0] ?? "",
      template: contents(app, "Template")[0] ?? "",
    },
    pageSize:
      slideSize === undefined
        ? {
            width: Number(pageSize?.get("w:w") ?? 0),
            height: Number(pageSize?.get("w:h") ?? 0),
          }
        : { width: Number(slideSize.get("cx")), height: Number(slideSize.get("cy")) },
    layouts,
    parts,
  };
}

/**
 * An Office file's privacy check. No part may be one where Office keeps authors, comments, labels
 * or custom properties, and every XML part is checked for emails and phones as `privacyProblems`
 * does. GUIDs elsewhere are Office's own structural IDs (fields, shapes, theme families, table
 * styles), so they're allowed. One entry per finding, named by its part; never the value found.
 */
export function officePrivacyProblems(bytes: Uint8Array): string[] {
  const pkg = new Package(bytes);
  const refused = [...pkg.names]
    .filter((name) => PRIVATE_PARTS.some((pattern) => pattern.test(name)))
    .map((name) => `${name}: a part for authors, comments, labels or custom properties`);
  const found = [...pkg.xml].flatMap(([name, text]) =>
    privacyProblems(text, { ids: false }).map((problem) => `${name}, ${problem}`),
  );
  return [...refused, ...found];
}

/** sha256 (hex) → the file's `/` path inside the pack, for every file under LOGO_PACK. */
export async function packFileHashes(): Promise<Map<string, string>> {
  const root = join(import.meta.dirname, "..", LOGO_PACK);
  const hashes = new Map<string, string>();
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) {
      continue;
    }
    const path = join(entry.parentPath, entry.name);
    const sha256 = createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
    hashes.set(sha256, path.slice(root.length + 1).replaceAll("\\", "/"));
  }
  return hashes;
}

import { createHash } from "node:crypto";

// Reads what the tests check in an email signature's HTML: fonts, colours, the embedded logo,
// links, text and scripts. The signatures are finished files with simple markup, so it reads them
// with patterns, not a full HTML parser.

export interface SignatureFacts {
  /** Every family named in a font-family, unquoted. */
  fonts: string[];
  /** Every hex colour (`#rrggbb`), lower-case. */
  colours: string[];
  /** Every `data:` image, decoded, and its width attribute ("" if it has none). */
  images: { sha256: string; width: string }[];
  /** Every href. */
  links: string[];
  /** The text, tags removed, one entry per line. */
  text: string;
  /** Whether there is a `<script>` or an `on…=` attribute. */
  scripts: boolean;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  rarr: "→",
  ndash: "–",
  mdash: "—",
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#")) {
      const hex = name[1] === "x" || name[1] === "X";
      const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

const unique = (values: string[]): string[] => [...new Set(values)];

/** A tag's attribute value, in double or single quotes. */
function attribute(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return match?.[1] ?? match?.[2];
}

const BLOCK_ENDS = /<br\b[^>]*>|<\/(?:p|div|tr|li|ol|ul|table|h[1-6])>/gi;

export function inspectSignature(html: string): SignatureFacts {
  const styles = [
    ...[...html.matchAll(/<[a-z][^>]*>/gi)].flatMap(([tag]) => attribute(tag, "style") ?? []),
    ...[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].flatMap(([, css]) => css ?? []),
  ].map(decode);
  const families = [
    ...styles.flatMap((css) => [...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)]),
    ...html.matchAll(/<font\b[^>]*\sface\s*=\s*"([^"]*)"/gi),
  ].flatMap(([, list]) => decode(list ?? "").split(","));
  const fonts = families.map((family) =>
    family
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim(),
  );

  const images = [...html.matchAll(/<img\b[^>]*>/gi)].flatMap(([tag]) => {
    const data = attribute(tag, "src")?.match(/^data:[^;,]*;base64,([\s\S]*)$/)?.[1];
    return data === undefined
      ? []
      : [
          {
            sha256: createHash("sha256").update(Buffer.from(data, "base64")).digest("hex"),
            width: attribute(tag, "width") ?? "",
          },
        ];
  });

  const text = decode(
    html
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, "")
      .replace(BLOCK_ENDS, "\n")
      .replace(/<[^>]*>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");

  return {
    fonts: unique(fonts.filter((font) => font !== "")),
    colours: unique(
      [...html.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([colour]) => colour.toLowerCase()),
    ),
    images,
    links: [...html.matchAll(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(([, double, single]) =>
      decode(double ?? single ?? ""),
    ),
    text: text.join("\n"),
    scripts: /<script\b/i.test(html) || /<[a-z][^>]*\son[a-z]+\s*=/i.test(html),
  };
}

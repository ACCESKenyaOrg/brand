import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { CANVA_KITS, LOGO_PACK, LOGO_ZIP, SWATCHES } from "../scripts/brand.ts";
import { type BuildDeps, runBuild } from "../scripts/build.ts";
import {
  chromeArgs,
  formatUpdated,
  pandocDocxArgs,
  pandocPageArgs,
  pdfReferences,
} from "../scripts/guide.ts";
import { KIT, releaseUrl } from "../scripts/kit.ts";
import { readPages } from "../scripts/pages.ts";
import type { PageModel } from "../scripts/sharepoint.ts";
import { REPOSITORY, type RunTool, ToolError, type ToolName } from "../scripts/tools.ts";

const SCRATCH = join(REPOSITORY, "dist", "build-test");
after(() => rm(SCRATCH, { recursive: true, force: true }));

const LOGO_PNG = `${LOGO_PACK}/png/acces-logo-horizontal-1024.png`;
const STACKED_PNG = `${LOGO_PACK}/png/acces-logo-stacked-1024.png`;
const SWATCH_PNG = `${SWATCHES}/leaf-orange.png`;
const CANVA_KITS_ADDRESS = "https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits";
const HOME_HTML = [
  `<p><img src="../${LOGO_PNG}" alt="The ACCES logo" /></p>`,
  `<p>See <a href="downloads.md">Downloads</a>, <a href="kit:ACCES-brand-guide.pdf">the PDF</a>, the <a href="library:Guide">Guide library</a> and the <a href="library:Canva%20kits">Canva kits</a>.</p>`,
].join("\n");
const LOGO_HTML = [
  `<p><img src="../${LOGO_PACK}/contact-sheet.png" alt="Contact sheet" /></p>`,
  `<p><img src="../${STACKED_PNG}" alt="Stacked" /></p>`,
].join("\n");
const COLOUR_HTML = [
  "<h3>Leaf Orange</h3>",
  `<p><img src="../${SWATCH_PNG}" alt="Leaf Orange swatch" /></p>`,
  "<p>Hex #da572b.</p>",
].join("\n");

interface Call {
  tool: ToolName;
  args: string[];
  cwd: string | undefined;
}

interface PdfOptions {
  pages?: number;
  mediaBox?: string;
  fonts?: string[];
}

function fakePdf({ pages = 10, mediaBox = "[0 0 612 792]", fonts }: PdfOptions): string {
  const names = fonts ?? ["AAAAAA+BricolageGrotesque-Bold", "BBBBBB+Figtree-Regular"];
  return [
    "%PDF-1.4",
    `2 0 obj\n<</Type /Pages /Count ${pages}>>\nendobj`,
    ...Array.from({ length: pages }, (_, index) => {
      return `${index + 3} 0 obj\n<</Type /Page /Parent 2 0 R /MediaBox ${mediaBox}>>\nendobj`;
    }),
    ...names.map((name) => `<</Type /FontDescriptor /FontName /${name}>>`),
    "%%EOF",
  ].join("\n");
}

const argValue = (args: string[], prefix: string): string =>
  args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) ?? "";

function fakeTools(options: { pdf?: PdfOptions; failOn?: string } = {}) {
  const calls: Call[] = [];
  const tool: RunTool = async (name, args, runOptions) => {
    calls.push({ tool: name, args, cwd: runOptions?.cwd });
    if (name === "git") {
      return { stdout: "2026-12-15\n" };
    }
    if (name === "pandoc" && args[0] === "--version") {
      return { stdout: "pandoc 3.1.3\nFeatures: +server +lua\nScripting engine: Lua 5.4\n" };
    }
    if (name === "chrome") {
      await writeFile(argValue(args, "--print-to-pdf="), fakePdf(options.pdf ?? {}));
      return { stdout: "" };
    }
    if (args.includes("--to=docx")) {
      await writeFile(argValue(args, "--output="), "a Word file");
      return { stdout: "" };
    }
    const file = args.at(-1) ?? "";
    if (file === options.failOn) {
      throw new ToolError("pandoc", 64);
    }
    const html: Record<string, string> = {
      "pages/home.md": HOME_HTML,
      "pages/logo.md": LOGO_HTML,
      "pages/colour.md": COLOUR_HTML,
    };
    return { stdout: html[file] ?? '<h2 id="x-one">One</h2>\n<p>Text.</p>' };
  };
  return { tool, calls };
}

async function build(options: Parameters<typeof fakeTools>[0] = {}) {
  await mkdir(SCRATCH, { recursive: true });
  const out = await mkdtemp(join(SCRATCH, "run-"));
  const fake = fakeTools(options);
  const lines: string[] = [];
  const deps: BuildDeps = { tool: fake.tool, log: (line) => lines.push(line), out };
  await runBuild({}, deps);
  return { out, lines, ...fake };
}

test("the build converts each page, prints the PDF, makes the Word copy and stages the kit", async () => {
  const { out, lines, calls } = await build();
  const guide = join(out, "guide");
  const pages = await readPages(join(REPOSITORY, "pages"));

  const converted = calls.filter((call) => call.args.includes("--to=html5"));
  assert.deepEqual(
    converted.map((call) => call.args),
    pages.map((page) => pandocPageArgs(page.file, page.slug)),
  );
  assert.ok(converted.every((call) => call.cwd === REPOSITORY));
  assert.ok(
    calls.some((call) => call.tool === "git" && call.args.join(" ") === "log -1 --format=%cs"),
  );

  const print = await readFile(join(guide, "print.html"), "utf8");
  assert.ok(print.includes(`Updated ${formatUpdated("2026-12-15")}`));
  assert.ok(print.includes('href="#page-downloads"'));
  assert.ok(print.includes(`href="${releaseUrl("ACCES-brand-guide.pdf")}"`));
  assert.ok(print.includes('href="https://github.com/ACCESKenyaOrg/brand/releases/latest"'));
  assert.ok(print.includes(`href="${CANVA_KITS_ADDRESS}"`));
  const picture = pdfReferences(out)({ kind: "repo", path: LOGO_PNG }, "src");
  assert.ok(print.includes(`src="${picture}"`));
  assert.ok(
    print.includes(
      `src="${pdfReferences(out)({ kind: "repo", path: `${LOGO_PACK}/svg/acces-logo-horizontal.svg` }, "src")}"`,
    ),
  );
  assert.equal(print.split("url(data:font/woff2;base64,").length - 1, 2);
  for (const page of pages) {
    assert.ok(print.includes(`<h1 id="page-${page.slug}">`), page.slug);
  }

  const chrome = calls.filter((call) => call.tool === "chrome");
  assert.equal(chrome.length, 1);
  const args = chrome[0]?.args ?? [];
  const pdfPath = join(guide, "ACCES brand guide.pdf");
  const profile = argValue(args, "--user-data-dir=");
  assert.deepEqual(args, chromeArgs(join(guide, "print.html"), pdfPath, profile));
  assert.equal(args.at(-1), pathToFileURL(join(guide, "print.html")).href);
  await assert.rejects(access(profile));

  const word = await readFile(join(guide, "word.html"), "utf8");
  assert.ok(word.includes('href="#page-downloads"'));
  assert.ok(word.includes(`href="${CANVA_KITS_ADDRESS}"`));
  assert.ok(!word.includes("@font-face"));
  const sheet = pdfReferences(out)({ kind: "repo", path: `${LOGO_PACK}/contact-sheet.png` }, "src");
  const stacked = pdfReferences(out)({ kind: "repo", path: STACKED_PNG }, "src");
  assert.ok(print.includes(`<img src="${sheet}" alt="Contact sheet" />`));
  assert.match(
    word,
    new RegExp(`<img src="${sheet}" alt="Contact sheet" width="[\\d.]+in" height="[\\d.]+in" />`),
  );
  assert.ok(print.includes(`<img src="${picture}" alt="The ACCES logo" style="width: 3.4in" />`));
  assert.ok(print.includes(`<img src="${stacked}" alt="Stacked" style="width: 1.8in" />`));
  assert.ok(word.includes(`<figure><img src="${stacked}" alt="Stacked" width="1.8in" /></figure>`));
  const swatch = pdfReferences(out)({ kind: "repo", path: SWATCH_PNG }, "src");
  assert.ok(
    print.includes(`<img src="${swatch}" alt="Leaf Orange swatch" style="width: 2.5in" />`),
  );
  assert.ok(
    word.includes(`<p><img src="${swatch}" alt="Leaf Orange swatch" width="2.5in" /></p>`),
    "a swatch is an ordinary paragraph in the Word copy",
  );
  const docx = calls.filter((call) => call.args.includes("--to=docx"));
  assert.equal(docx.length, 1);
  assert.deepEqual(
    docx[0]?.args,
    pandocDocxArgs(join(guide, "word.html"), join(guide, "ACCES brand guide.docx"), guide),
  );
  assert.equal(docx[0]?.cwd, REPOSITORY);

  const kit = (await readdir(join(out, "kit"))).sort();
  assert.deepEqual(kit, KIT.map((file) => file.release).sort());
  assert.deepEqual(
    await readFile(join(out, "kit", "ACCES-brand-guide.pdf")),
    await readFile(pdfPath),
  );
  assert.equal(await readFile(join(out, "kit", "ACCES-brand-guide.docx"), "utf8"), "a Word file");
  assert.deepEqual(
    await readFile(join(out, "kit", "acces-logo-pack.zip")),
    await readFile(join(REPOSITORY, LOGO_ZIP)),
  );

  assert.deepEqual(await readdir(out), ["guide", "kit", "preview", "sharepoint"]);
  assert.equal(lines.length > 0, true);
  assert.ok(
    lines.some((line) => /^PDF: .*, 10 pages, [\d,]+ bytes$/.test(line)),
    lines.join("\n"),
  );
  assert.ok(
    lines.some((line) => /^Word copy: .*, 11 bytes$/.test(line)),
    lines.join("\n"),
  );
  assert.ok(lines.includes("Kit: 8 files"), lines.join("\n"));
});

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("the Release kit holds none of the Canva kits, by name or by bytes", async () => {
  const { out } = await build();
  const files = await readdir(join(REPOSITORY, ...CANVA_KITS.split("/")), {
    recursive: true,
    withFileTypes: true,
  });
  const canva = files.filter((entry) => entry.isFile());
  assert.ok(canva.length > 0, "there are Canva kit files to look for");
  assert.deepEqual(
    KIT.filter((file) => file.source === CANVA_KITS || file.source.startsWith(`${CANVA_KITS}/`)),
    [],
  );

  const staged = await readdir(join(out, "kit"));
  const stagedHashes = new Set(
    await Promise.all(staged.map(async (name) => sha256(await readFile(join(out, "kit", name))))),
  );
  for (const entry of canva) {
    assert.ok(!staged.includes(entry.name), `${entry.name} isn't in the Release kit`);
    const bytes = await readFile(join(entry.parentPath, entry.name));
    assert.ok(!stagedHashes.has(sha256(bytes)), `${entry.name}'s bytes aren't in the Release kit`);
  }
});

test("the build says first which pandoc it runs", async () => {
  const { lines, calls } = await build();
  assert.equal(lines[0], "pandoc 3.1.3");
  assert.deepEqual(calls[0], { tool: "pandoc", args: ["--version"], cwd: undefined });
  assert.equal(calls.filter((call) => call.args.includes("--version")).length, 1);
});

test("the build writes the preview and the page models", async () => {
  const { out, lines } = await build();
  const sources = await readPages(join(REPOSITORY, "pages"));
  const preview = join(out, "preview");
  const fileOf = (slug: string) => (slug === "home" ? "index.html" : `${slug}.html`);

  assert.deepEqual(
    (await readdir(preview)).sort(),
    ["images", "preview.css", ...sources.map((source) => fileOf(source.slug))].sort(),
  );
  assert.equal(
    await readFile(join(preview, "preview.css"), "utf8"),
    await readFile(join(REPOSITORY, "guide", "preview.css"), "utf8"),
  );
  const pictures = [LOGO_PNG, STACKED_PNG, `${LOGO_PACK}/contact-sheet.png`, SWATCH_PNG];
  assert.deepEqual(
    (await readdir(join(preview, "images"))).sort(),
    pictures.map((path) => path.split("/").at(-1) ?? "").sort(),
  );
  for (const path of pictures) {
    assert.deepEqual(
      await readFile(join(preview, "images", path.split("/").at(-1) ?? "")),
      await readFile(join(REPOSITORY, path)),
    );
  }

  const home = await readFile(join(preview, "index.html"), "utf8");
  assert.ok(
    home.includes('<img src="images/acces-logo-horizontal-1024.png" alt="The ACCES logo">'),
  );
  assert.ok(home.includes('href="downloads.html"'));
  assert.ok(home.includes(`href="${releaseUrl("ACCES-brand-guide.pdf")}"`));
  assert.ok(home.includes('href="https://github.com/ACCESKenyaOrg/brand/releases/latest"'));
  assert.ok(home.includes(`href="${CANVA_KITS_ADDRESS}"`));
  assert.ok(!home.includes("brand:"));
  const logo = await readFile(join(preview, "logo.html"), "utf8");
  assert.ok(logo.includes('<img src="images/contact-sheet.png" alt="Contact sheet">'));
  const colour = await readFile(join(preview, "colour.html"), "utf8");
  assert.ok(colour.includes('<img src="images/leaf-orange.png" alt="Leaf Orange swatch">'));

  const json = await readFile(join(out, "sharepoint", "pages.json"), "utf8");
  const models: PageModel[] = JSON.parse(json);
  assert.deepEqual(
    models.map((model) => [model.slug, model.name, model.title, model.order]),
    sources.map((source) => [source.slug, `brand-${source.slug}.aspx`, source.title, source.order]),
  );
  assert.deepEqual(models[0]?.blocks, [
    { kind: "image", path: LOGO_PNG, alt: "The ACCES logo" },
    {
      kind: "text",
      html: `<p>See <a href="brand:page:downloads">Downloads</a>, <a href="brand:kit:ACCES-brand-guide.pdf">the PDF</a>, the <a href="brand:library:Guide">Guide library</a> and the <a href="brand:library:Canva kits">Canva kits</a>.</p>`,
    },
  ]);
  assert.deepEqual(models[1]?.blocks[0], {
    kind: "image",
    path: `${LOGO_PACK}/contact-sheet.png`,
    alt: "Contact sheet",
  });
  assert.deepEqual(models[2]?.blocks[1], {
    kind: "image",
    path: SWATCH_PNG,
    alt: "Leaf Orange swatch",
  });
  assert.ok(
    lines.includes("Preview: preview/index.html and 7 more pages, 4 pictures"),
    lines.join("\n"),
  );
  assert.ok(lines.includes("Page models: sharepoint/pages.json, 8 models"), lines.join("\n"));
});

test("a PDF without the brand fonts fails the build", async () => {
  const message = "The PDF doesn't use Bricolage Grotesque and Figtree: the fonts didn't load.";
  await assert.rejects(build({ pdf: { fonts: ["Arial-Regular"] } }), { message });
  await assert.rejects(build({ pdf: { fonts: ["AAAAAA+BricolageGrotesque-Bold"] } }), { message });
  await assert.rejects(build({ pdf: { fonts: ["BBBBBB+Figtree-Regular"] } }), { message });
});

test("a PDF with too few pages, or not on US Letter, fails the build", async () => {
  await assert.rejects(build({ pdf: { pages: 8 } }), {
    message: "The PDF has 8 pages: the guide needs at least 9.",
  });
  await assert.rejects(build({ pdf: { mediaBox: "[0 0 595 842]" } }), {
    message: "The PDF's page size is [0 0 595 842], not US Letter ([0 0 612 792]).",
  });
});

test("a pandoc failure fails the build, naming pandoc and the page", async () => {
  await assert.rejects(build({ failOn: "pages/colour.md" }), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /pandoc exited with code 64/);
    assert.match(error.message, /pages\/colour\.md/);
    return true;
  });
});

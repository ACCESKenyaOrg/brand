// `node scripts/build.ts`: turns the guide's pages into the PDF and the Word copy, stages every
// file of the brand kit in `dist/kit/`, and writes the pages' preview and SharePoint page models.

import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { LOGO_PACK } from "./brand.ts";
import {
  chromeArgs,
  fitPictures,
  formatUpdated,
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
  wordHtml,
} from "./guide.ts";
import { KIT, known } from "./kit.ts";
import { readPages, resolveRefs, toRefs } from "./pages.ts";
import { previewFile, previewPage, previewPictures } from "./preview.ts";
import { type PageModel, pageModel } from "./sharepoint.ts";
import {
  type Environment,
  failureMessage,
  onDisk,
  REPOSITORY,
  type RunTool,
  runTool,
  ToolError,
} from "./tools.ts";

export interface BuildDeps {
  tool: RunTool;
  log(line: string): void;
  /** The folder the build writes to: `dist` of the repository. */
  out: string;
}

const FEWEST_PAGES = 9;
const US_LETTER = "[0 0 612 792]";
// The folders of the repository a page may link to (the pages themselves are linked as pages).
const LINKABLE_FOLDERS = ["assets", "guide", "templates"];
const PDF_NAME = "ACCES brand guide.pdf";
const DOCX_NAME = "ACCES brand guide.docx";

/** Runs a step of the build; a tool that fails is named with the step. */
async function step<T>(name: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw error instanceof ToolError ? new Error(`${name}: ${error.message}`) : error;
  }
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

async function repositoryFiles(): Promise<string[]> {
  const files: string[] = [];
  for (const folder of LINKABLE_FOLDERS) {
    const entries = await readdir(join(REPOSITORY, folder), {
      recursive: true,
      withFileTypes: true,
    });
    for (const entry of entries.filter((item) => item.isFile())) {
      files.push(relative(REPOSITORY, join(entry.parentPath, entry.name)).split(sep).join("/"));
    }
  }
  return files;
}

/** Where a kit file's source is: in the repository, or for the two the build makes under `out`. */
function sourcePath(source: string, out: string): string {
  const made = "dist/";
  return source.startsWith(made)
    ? join(out, ...source.slice(made.length).split("/"))
    : join(REPOSITORY, ...source.split("/"));
}

async function convertPages(
  tool: RunTool,
  out: string,
): Promise<{ pages: RenderedPage[]; models: PageModel[]; updated: string }> {
  const sources = await readPages(join(REPOSITORY, "pages"));
  const set = known(
    sources.map((page) => page.slug),
    await onDisk("Listing the repository's files", repositoryFiles),
  );
  const references = pdfReferences(out);
  const pages: RenderedPage[] = [];
  const models: PageModel[] = [];
  for (const page of sources) {
    const { stdout } = await step(`Converting ${page.file}`, () =>
      tool("pandoc", pandocPageArgs(page.file, page.slug), { cwd: REPOSITORY }),
    );
    const html = toRefs(stdout, page.file, set);
    models.push(pageModel(page, html));
    pages.push({
      slug: page.slug,
      title: page.title,
      order: page.order,
      html: resolveRefs(html, references),
    });
  }
  const { stdout: date } = await step("Reading the commit's date", () =>
    tool("git", ["log", "-1", "--format=%cs"], { cwd: REPOSITORY }),
  );
  return { pages, models, updated: formatUpdated(date.trim()) };
}

/** The pages for the Word copy: logos and swatches at their printed widths, any other picture too big for a Word page smaller. */
async function wordPages(pages: RenderedPage[], guide: string): Promise<RenderedPage[]> {
  const sizes = new Map<string, PictureSize | undefined>();
  for (const src of new Set(pages.flatMap((page) => pictureSources(page.html)))) {
    if (!src.startsWith("file:")) {
      const bytes = await onDisk("Reading a picture", () =>
        readFile(resolve(guide, decodeURIComponent(src))),
      );
      sizes.set(src, pngInches(bytes));
    }
  }
  return pages.map((page) => ({
    ...page,
    html: fitPictures(sizePictures(page.html, "word"), (src) => sizes.get(src)),
  }));
}

/** The preview: a page of HTML for each page, its stylesheet, and each picture the pages show. */
async function writePreview(models: PageModel[], out: string): Promise<number> {
  const preview = join(out, "preview");
  const pictures = previewPictures(models);
  await onDisk("Making the preview folder", async () => {
    await rm(preview, { recursive: true, force: true });
    await mkdir(join(preview, "images"), { recursive: true });
  });
  for (const model of models) {
    await onDisk(`Writing the preview of ${model.slug}`, () =>
      writeFile(join(preview, previewFile(model.slug)), previewPage(model, models)),
    );
  }
  await onDisk("Copying preview.css", () =>
    copyFile(join(REPOSITORY, "guide", "preview.css"), join(preview, "preview.css")),
  );
  for (const picture of pictures) {
    await onDisk(`Copying ${picture.name}`, () =>
      copyFile(join(REPOSITORY, ...picture.path.split("/")), join(preview, "images", picture.name)),
    );
  }
  return pictures.length;
}

async function writePageModels(models: PageModel[], out: string): Promise<void> {
  const folder = join(out, "sharepoint");
  await onDisk("Writing the SharePoint page models", async () => {
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "pages.json"), `${JSON.stringify(models, null, 2)}\n`);
  });
}

export async function runBuild(_env: Environment, deps: BuildDeps): Promise<void> {
  const { tool, log, out } = deps;
  const guide = join(out, "guide");
  const printPath = join(guide, "print.html");
  const pdfPath = join(guide, PDF_NAME);
  const wordPath = join(guide, "word.html");
  const docxPath = join(guide, DOCX_NAME);

  // A run's log then shows which pandoc made the outputs: CI's isn't the one used for the previews.
  const { stdout: version } = await step("Reading pandoc's version", () =>
    tool("pandoc", ["--version"]),
  );
  log(version.split("\n")[0]?.trim() ?? "");

  const { pages, models, updated } = await convertPages(tool, out);
  log(`Converted ${plural(pages.length, "page")} with pandoc`);
  log(`Cover date: ${updated}`);

  const [css, bricolage, figtree] = await onDisk("Reading the guide's styles and fonts", () =>
    Promise.all([
      readFile(join(REPOSITORY, "guide", "print.css"), "utf8"),
      readFile(join(REPOSITORY, "guide", "fonts", "bricolage-grotesque-opsz.woff2")),
      readFile(join(REPOSITORY, "guide", "fonts", "figtree.woff2")),
    ]),
  );
  const logo = pdfReferences(out)(
    { kind: "repo", path: `${LOGO_PACK}/svg/acces-logo-horizontal.svg` },
    "src",
  );
  await onDisk("Writing print.html", async () => {
    await mkdir(guide, { recursive: true });
    await writeFile(printPath, printHtml({ pages, css, bricolage, figtree, updated, logo }));
  });

  const profile = await onDisk("Making Chrome's profile folder", () =>
    mkdtemp(join(out, "chrome-profile-")),
  );
  try {
    await step("Printing the PDF", () => tool("chrome", chromeArgs(printPath, pdfPath, profile)));
  } finally {
    await onDisk("Removing Chrome's profile folder", () =>
      rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }),
    );
  }

  const pdf = await onDisk("Reading the PDF", () => readFile(pdfPath));
  const facts = pdfFacts(pdf);
  if (facts.pages < FEWEST_PAGES) {
    throw new Error(
      `The PDF has ${plural(facts.pages, "page")}: the guide needs at least ${FEWEST_PAGES}.`,
    );
  }
  if (facts.mediaBox !== US_LETTER) {
    const size = facts.mediaBox === "" ? "missing" : facts.mediaBox;
    throw new Error(`The PDF's page size is ${size}, not US Letter (${US_LETTER}).`);
  }
  if (
    !facts.fonts.some((font) => font.includes("Bricolage")) ||
    !facts.fonts.some((font) => font.includes("Figtree"))
  ) {
    throw new Error("The PDF doesn't use Bricolage Grotesque and Figtree: the fonts didn't load.");
  }
  const fonts = [...new Set(facts.fonts.map((font) => font.replace(/^[A-Z]{6}\+/, "")))];
  log(`PDF: guide/${PDF_NAME}, ${plural(facts.pages, "page")}, ${pdf.length} bytes`);
  log(`PDF page size: ${facts.mediaBox}; fonts: ${fonts.join(", ")}`);

  const forWord = await wordPages(pages, guide);
  await onDisk("Writing word.html", () => writeFile(wordPath, wordHtml(forWord)));
  await step("Making the Word copy", () =>
    tool("pandoc", pandocDocxArgs(wordPath, docxPath, guide), { cwd: REPOSITORY }),
  );
  const docx = await onDisk("Reading the Word copy", () => stat(docxPath));
  log(`Word copy: guide/${DOCX_NAME}, ${docx.size} bytes`);

  const kit = join(out, "kit");
  await onDisk("Making the kit folder", async () => {
    await rm(kit, { recursive: true, force: true });
    await mkdir(kit, { recursive: true });
  });
  for (const file of KIT) {
    await onDisk(`Copying ${file.release}`, () =>
      copyFile(sourcePath(file.source, out), join(kit, file.release)),
    );
  }
  log(`Kit: ${plural(KIT.length, "file")}`);
  for (const file of KIT) {
    log(`  kit/${file.release}`);
  }

  const pictures = await writePreview(models, out);
  log(
    `Preview: preview/${previewFile("home")} and ${plural(models.length - 1, "more page")}, ${plural(pictures, "picture")}`,
  );
  await writePageModels(models, out);
  log(`Page models: sharepoint/pages.json, ${plural(models.length, "model")}`);
}

if (import.meta.main) {
  runBuild(process.env, { tool: runTool, log: console.log, out: join(REPOSITORY, "dist") }).catch(
    (error: unknown) => {
      console.error(failureMessage(error));
      process.exitCode = 1;
    },
  );
}

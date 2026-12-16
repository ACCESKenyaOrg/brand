// `node scripts/publish.ts`: the only code that writes to SharePoint. It runs on `main` in GitHub
// Actions, after the build, and puts the brand kit and the Canva kits in four libraries and the
// guide's pages on the site. It makes Logos, Templates and Guide if they're missing, but never
// Canva kits: the owner makes that one by hand. It never deletes, and it touches only what it made:
// a library with its marker file (or an empty one) and a page named `brand-<slug>.aspx` with its
// marker in the description. Nothing it reads, sends or prints holds a credential, and an error
// names a step and a code.
//
// The owner reads its summary after the first run (README, B5) to learn two things: whether
// Microsoft let the app make the libraries, and whether it let the app make pages.

import { appendFile, readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { CANVA_KITS, LOGO_PACK, SWATCHES } from "./brand.ts";
import {
  credentialsFromEnv,
  type DriveOps,
  type GraphCredentials,
  GraphError,
  type LibraryInfo,
  openSite,
  type SiteOps,
  siteAddress,
} from "./graph.ts";
import { KIT, LIBRARIES, type Library, libraryPathOf, repoUrl } from "./kit.ts";
import { type Block, type BrandRef, resolveRefs, sharePointPageName } from "./pages.ts";
import { pngSize } from "./png.ts";
import { PAGE_MARKER, type PageModel, type ResolvedBlock, sitePageBody } from "./sharepoint.ts";
import { type Environment, failureMessage, onDisk, REPOSITORY } from "./tools.ts";

/** The file at a library's root that says the publisher looks after it. Its text is PAGE_MARKER. */
export const MARKER_FILE = "_published-from-github.txt";

export interface PublishDeps {
  /** Signs in and opens the site. */
  open(siteUrl: string, credentials: GraphCredentials): Promise<SiteOps>;
  /** A file of the repository or of `dist/`, by its `/`-separated path from the repository's root. */
  readFile(path: string): Promise<Uint8Array>;
  log(line: string): void;
  /** Adds lines to the run's summary (GITHUB_STEP_SUMMARY), when there is one. */
  summary(lines: string[]): Promise<void>;
}

export interface PublishReport {
  libraries: { name: Library; webUrl: string; created: boolean }[];
  /** The files uploaded, not the markers: the kit's, the logo pack's, the swatches' and the Canva kits'. */
  files: number;
  pages:
    | { result: "published"; count: number }
    | { result: "refused"; status: number; code: string | null };
}

const MODELS_FILE = "dist/sharepoint/pages.json";
// SharePoint writes its own properties into these, so their stored size differs from what was sent.
const OFFICE_FILE = /\.(?:potx|dotx|docx)$/i;
const PAGES_STEP = "SharePoint pages";

/** A file to upload, with its library and its path in it. */
interface Upload {
  library: Library;
  path: string;
  bytes: Uint8Array;
}

interface Inputs {
  uploads: Upload[];
  models: PageModel[];
  /** The size in pixels of each picture the pages show, by its repository path. */
  pictures: Map<string, { width: number; height: number }>;
}

interface Claimed {
  name: Library;
  info: LibraryInfo;
  created: boolean;
  drive: DriveOps;
}

/** Microsoft refused the pages, before any was published. */
class PagesRefused extends Error {
  status: number;
  code: string | null;

  constructor(refusal: GraphError) {
    super(refusal.message);
    this.name = "PagesRefused";
    this.status = refusal.status;
    this.code = refusal.code;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isBlock = (value: unknown): value is Block =>
  isRecord(value) &&
  ((value.kind === "text" && typeof value.html === "string") ||
    (value.kind === "image" && typeof value.path === "string" && typeof value.alt === "string"));

const isModel = (value: unknown): value is PageModel =>
  isRecord(value) &&
  typeof value.slug === "string" &&
  value.name === sharePointPageName(value.slug) &&
  typeof value.title === "string" &&
  typeof value.order === "number" &&
  Array.isArray(value.blocks) &&
  value.blocks.every(isBlock);

/** "HTTP 403 accessDenied", or "HTTP 403" when Microsoft gave no code. */
const httpText = (refusal: { status: number; code: string | null }): string =>
  `HTTP ${refusal.status}${refusal.code === null ? "" : ` ${refusal.code}`}`;

function parseModels(bytes: Uint8Array): PageModel[] {
  const refusal = new Error(`${MODELS_FILE} isn't the page models the build writes.`);
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw refusal;
  }
  if (!Array.isArray(data) || data.length === 0 || !data.every(isModel)) throw refusal;
  return data;
}

/** The repository paths of the files uploaded besides the kit: the pack's, the swatches' and the Canva kits'. */
async function libraryFiles(): Promise<string[]> {
  const files: string[] = [];
  for (const folder of [LOGO_PACK, SWATCHES, CANVA_KITS]) {
    const entries = await onDisk(`Listing ${folder}`, () =>
      readdir(join(REPOSITORY, ...folder.split("/")), { recursive: true, withFileTypes: true }),
    );
    for (const entry of entries.filter((item) => item.isFile())) {
      files.push(relative(REPOSITORY, join(entry.parentPath, entry.name)).split(sep).join("/"));
    }
  }
  return files.sort();
}

/** Everything the run sends, read and checked before the first call to Microsoft. */
async function readInputs(deps: PublishDeps): Promise<Inputs> {
  const uploads: Upload[] = [];
  for (const file of KIT) {
    const bytes = await deps.readFile(`dist/kit/${file.release}`);
    uploads.push({ library: file.library, path: file.path, bytes });
  }
  const files = new Map<string, Uint8Array>();
  for (const repoPath of await libraryFiles()) {
    const place = libraryPathOf(repoPath);
    if (place === undefined) throw new Error(`${repoPath} has no place in a library.`);
    const bytes = await deps.readFile(repoPath);
    files.set(repoPath, bytes);
    uploads.push({ ...place, bytes });
  }
  const models = parseModels(await deps.readFile(MODELS_FILE));
  const pictures = new Map<string, { width: number; height: number }>();
  for (const block of models.flatMap((model) => model.blocks)) {
    if (block.kind !== "image" || pictures.has(block.path)) continue;
    const bytes = files.get(block.path);
    if (bytes === undefined) {
      throw new Error(`The picture ${block.path} isn't in the logo pack or the colour swatches.`);
    }
    try {
      pictures.set(block.path, pngSize(bytes));
    } catch (error) {
      const why = error instanceof Error ? error.message : "It can't be read.";
      throw new Error(`${block.path}: ${why}`);
    }
  }
  return { uploads, models, pictures };
}

async function makeLibrary(site: SiteOps, name: Library): Promise<LibraryInfo> {
  try {
    return await site.createLibrary(name);
  } catch (error) {
    if (error instanceof GraphError && error.status === 403) {
      throw new Error(
        `SharePoint refused to create the library "${name}" (${httpText(error)}). Make it by hand (README, B5), then run again.`,
      );
    }
    throw error;
  }
}

/**
 * Each library, made if it's missing and the publisher may make it, and the publisher's: marked, or
 * empty and then marked. One this run made is marked at once: it's the publisher's, so there's
 * nothing to look for in it. A missing library the publisher may not make stops the run before
 * anything is made, marked or uploaded.
 */
async function claimLibraries(site: SiteOps, log: (line: string) => void): Promise<Claimed[]> {
  const existing = await site.libraries();
  const byHand = LIBRARIES.find(
    ({ name, mayMake }) => !mayMake && !existing.some((library) => library.name === name),
  );
  if (byHand !== undefined) {
    throw new Error(
      `The library "${byHand.name}" isn't on the site. Make it by hand (README, B5), then run again.`,
    );
  }
  const claimed: Claimed[] = [];
  for (const { name } of LIBRARIES) {
    let info = existing.find((library) => library.name === name);
    const created = info === undefined;
    info ??= await makeLibrary(site, name);
    const drive = site.drive(info.driveId);
    if (created || !(await drive.exists(MARKER_FILE))) {
      if (!created && (await drive.hasItems())) {
        throw new Error(
          `The library "${name}" holds files the publisher didn't put there, so it won't touch it.`,
        );
      }
      await drive.upload(MARKER_FILE, new TextEncoder().encode(PAGE_MARKER), "fail");
    }
    log(`${created ? "Made" : "Found"} the library ${name}`);
    claimed.push({ name, info, created, drive });
  }
  return claimed;
}

function libraryNamed(claimed: Claimed[], name: string): Claimed {
  const found = claimed.find((library) => library.name === name);
  if (found === undefined) throw new Error(`The library "${name}" isn't open.`);
  return found;
}

/** Uploads each file over its last copy; the address of each, by `<library>/<path>`. */
async function uploadFiles(
  claimed: Claimed[],
  uploads: Upload[],
  log: (line: string) => void,
): Promise<Map<string, string>> {
  const addresses = new Map<string, string>();
  const counts = new Map<Library, number>();
  for (const { library, path, bytes } of uploads) {
    const { drive } = libraryNamed(claimed, library);
    const slash = path.lastIndexOf("/");
    if (slash > 0) await drive.ensureFolder(path.slice(0, slash));
    const item = await drive.upload(
      path,
      bytes,
      "replace",
      OFFICE_FILE.test(path) ? { sharePointMayChange: true } : {},
    );
    addresses.set(`${library}/${path}`, item.webUrl ?? (await drive.fileInfo(path)).webUrl);
    counts.set(library, (counts.get(library) ?? 0) + 1);
  }
  for (const [library, count] of counts) log(`Uploaded ${count} files to ${library}`);
  return addresses;
}

interface PageContext {
  site: SiteOps;
  claimed: Claimed[];
  addresses: Map<string, string>;
  pictures: Inputs["pictures"];
}

/** Where a reference in a page goes: its page, its library, or the file SharePoint holds. */
function referenceTo(context: PageContext): (ref: BrandRef) => string {
  const addressOf = (library: Library, path: string): string => {
    const address = context.addresses.get(`${library}/${path}`);
    if (address === undefined) throw new Error(`${library}/${path} wasn't uploaded.`);
    return address;
  };
  const siteUrl = context.site.webUrl.replace(/\/$/, "");
  return (ref) => {
    switch (ref.kind) {
      case "page":
        return `${siteUrl}/SitePages/${sharePointPageName(ref.slug)}`;
      case "library":
        return libraryNamed(context.claimed, ref.name).info.webUrl;
      case "kit": {
        const file = KIT.find((entry) => entry.release === ref.release);
        if (file === undefined) throw new Error(`${ref.release} isn't in the kit.`);
        return addressOf(file.library, file.path);
      }
      case "repo": {
        const place = libraryPathOf(ref.path);
        if (place !== undefined) return addressOf(place.library, place.path);
        const file = KIT.find((entry) => entry.source === ref.path);
        return file === undefined ? repoUrl(ref.path) : addressOf(file.library, file.path);
      }
    }
  };
}

/** A page's body for Graph, with its references resolved and each picture found in its library. */
async function pageBody(
  context: PageContext,
  model: PageModel,
  mode: "create" | "update",
): Promise<Record<string, unknown>> {
  const resolve = referenceTo(context);
  const blocks: ResolvedBlock[] = [];
  for (const block of model.blocks) {
    if (block.kind === "text") {
      blocks.push({ kind: "text", html: resolveRefs(block.html, resolve) });
      continue;
    }
    const place = libraryPathOf(block.path);
    const size = context.pictures.get(block.path);
    if (place === undefined || size === undefined) {
      throw new Error(`The picture ${block.path} isn't in the logo pack or the colour swatches.`);
    }
    const info = await libraryNamed(context.claimed, place.library).drive.fileInfo(place.path);
    blocks.push({ kind: "image", alt: block.alt, file: { ...info, ...size } });
  }
  return sitePageBody(model, blocks, mode);
}

/**
 * Creates or updates each page, and publishes it; the number published. A page of its name that
 * isn't the publisher's stops the run. A 403 before the first page is published is Microsoft
 * refusing pages (PagesRefused); after one, it's a failure.
 */
async function publishPages(
  context: PageContext,
  models: PageModel[],
  log: (line: string) => void,
): Promise<number> {
  const { site } = context;
  let published = 0;
  const guarded = async <T>(call: () => Promise<T>): Promise<T> => {
    try {
      return await call();
    } catch (error) {
      if (published === 0 && error instanceof GraphError && error.status === 403) {
        throw new PagesRefused(error);
      }
      throw error;
    }
  };

  const existing = new Map(
    (await guarded(() => site.pages())).map((page) => [page.name.toLowerCase(), page]),
  );
  const targets = models.map((model) => {
    const found = existing.get(model.name.toLowerCase());
    if (found !== undefined && !found.description.includes(PAGE_MARKER)) {
      throw new Error(
        `A page named ${model.name} exists that the publisher didn't make: rename or delete it by hand, then run again.`,
      );
    }
    return { model, id: found?.id };
  });
  // Every body is made, so every link and picture is checked, before the first page changes.
  const plans = [];
  for (const { model, id } of targets) {
    const body = await pageBody(context, model, id === undefined ? "create" : "update");
    plans.push({ model, id, body });
  }

  for (const { model, id, body } of plans) {
    let pageId: string;
    if (id === undefined) {
      pageId = await guarded(() => site.createPage(body));
    } else {
      pageId = id;
      await guarded(() => site.updatePage(id, body));
    }
    await guarded(() => site.publishPage(pageId));
    published += 1;
    log(`Published ${model.name} (${id === undefined ? "made" : "updated"})`);
  }
  return published;
}

async function run(env: Environment, deps: PublishDeps): Promise<PublishReport> {
  const siteUrl = env.SHAREPOINT_SITE_URL;
  if (!siteUrl) {
    throw new Error("Missing SHAREPOINT_SITE_URL: a repository variable, in the step's env.");
  }
  siteAddress(siteUrl);
  const credentials = credentialsFromEnv(env);
  const { uploads, models, pictures } = await readInputs(deps);

  const site = await deps.open(siteUrl, credentials);
  const claimed = await claimLibraries(site, deps.log);
  const addresses = await uploadFiles(claimed, uploads, deps.log);

  let pages: PublishReport["pages"];
  let pagesLine: string;
  try {
    const count = await publishPages({ site, claimed, addresses, pictures }, models, deps.log);
    pages = { result: "published", count };
    pagesLine = `${PAGES_STEP}: published (${count})`;
  } catch (error) {
    if (!(error instanceof PagesRefused)) throw error;
    pages = { result: "refused", status: error.status, code: error.code };
    pagesLine = `${PAGES_STEP}: refused (${httpText(error)}). Microsoft doesn't let Sites.Selected with write make pages here, so only the files were published. See README, B5.`;
  }

  const report: PublishReport = {
    libraries: claimed.map(({ name, info, created }) => ({ name, webUrl: info.webUrl, created })),
    files: uploads.length,
    pages,
  };
  const lines = [
    "## Published to SharePoint",
    "",
    "Libraries (README, B8 asks for these addresses):",
    "",
    ...report.libraries.map(
      (library) =>
        `- ${library.name}: ${library.webUrl} (${library.created ? "made by the publisher" : "already there"})`,
    ),
    "",
    `Files uploaded: ${report.files}`,
    "",
    pagesLine,
  ];
  for (const line of lines) deps.log(line);
  await deps.summary(lines);
  if (pages.result === "refused") {
    deps.log(`::notice title=${PAGES_STEP} skipped::${pagesLine}`);
  }
  return report;
}

/** Runs the publisher. A run that stops says why in its summary too, then fails. */
export async function publish(env: Environment, deps: PublishDeps): Promise<PublishReport> {
  try {
    return await run(env, deps);
  } catch (error) {
    // The summary is a courtesy: a failure to write it mustn't hide why the run stopped.
    await deps
      .summary(["## SharePoint publish stopped", "", failureMessage(error)])
      .catch(() => undefined);
    throw error;
  }
}

if (import.meta.main) {
  const deps: PublishDeps = {
    open: (siteUrl, credentials) => openSite(fetch, credentials, siteUrl),
    readFile: (path) =>
      onDisk(`Reading ${path}`, () => readFile(join(REPOSITORY, ...path.split("/")))),
    log: (line) => console.log(line),
    summary: async (lines) => {
      const file = process.env.GITHUB_STEP_SUMMARY;
      if (file)
        await onDisk("Writing the run summary", () => appendFile(file, `${lines.join("\n")}\n`));
    },
  };
  publish(process.env, deps).catch((error: unknown) => {
    console.error(failureMessage(error));
    process.exitCode = 1;
  });
}

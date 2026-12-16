import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { CANVA_KITS, LOGO_PACK, SWATCHES } from "../scripts/brand.ts";
import {
  type DriveItem,
  type DriveOps,
  GraphError,
  type LibraryInfo,
  type PageInfo,
  type SiteOps,
} from "../scripts/graph.ts";
import { KIT, type Library, libraryPathOf } from "../scripts/kit.ts";
import { sharePointPageName } from "../scripts/pages.ts";
import { pngSize } from "../scripts/png.ts";
import { MARKER_FILE, type PublishDeps, type PublishReport, publish } from "../scripts/publish.ts";
import { PAGE_MARKER, type PageModel } from "../scripts/sharepoint.ts";
import { REPOSITORY } from "../scripts/tools.ts";

const SITE = "https://acceskenya.sharepoint.com/sites/BrandGuide";
const ENV = {
  SHAREPOINT_SITE_URL: SITE,
  AZURE_TENANT_ID: "tenant-1",
  AZURE_CLIENT_ID: "client-1",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example.org/request?api=1",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
};
const SLUGS = ["home", "logo", "colour", "type", "writing", "photos", "templates", "downloads"];
const STACKED = `${LOGO_PACK}/png/acces-logo-stacked-1024.png`;
const MARK_SVG = `${LOGO_PACK}/svg/acces-logo-mark.svg`;
const SWATCH = `${SWATCHES}/leaf-orange.png`;
const CONTACT_SHEET = `${LOGO_PACK}/contact-sheet.png`;
const REFUSED_PAGES =
  "SharePoint pages: refused (HTTP 403 accessDenied). Microsoft doesn't let Sites.Selected with write make pages here, so only the files were published. See README, B5.";
const OFFICE = /\.(?:potx|dotx|docx)$/;

const text = (html: string): PageModel["blocks"][number] => ({ kind: "text", html });
const model = (slug: string, blocks = [text(`<p>The ${slug} page.</p>`)]): PageModel => ({
  slug,
  name: sharePointPageName(slug),
  title: slug,
  order: SLUGS.indexOf(slug) + 1,
  blocks,
});
const models = (): PageModel[] => SLUGS.map((slug) => model(slug));

interface Setup {
  /**
   * The libraries that are already there, with the names of the files at each one's root. An empty
   * Canva kits is always there, as the owner made it by hand, unless `missing` names it.
   */
  libraries?: Partial<Record<Library, string[]>>;
  /** Libraries the site doesn't have. */
  missing?: Library[];
  /** The pages that are already there. */
  pages?: { name: string; description: string }[];
  /** Microsoft refuses (403): to make a library, to list the pages, or to make the Nth page. */
  refuse?: { library?: true; pages?: "list" | number };
  /** A file SharePoint stores one byte short, whatever it is. */
  shortened?: string;
}

interface FakeLibrary {
  info: LibraryInfo;
  files: Map<string, Uint8Array>;
  folders: Set<string>;
  uploads: { path: string; mode: string; mayChange: boolean }[];
}

/** SharePoint as Graph's client shows it: it refuses what it refuses, and checks what it checks. */
class FakeSite implements SiteOps {
  webUrl = SITE;
  made: string[] = [];
  libs = new Map<string, FakeLibrary>();
  existingPages: PageInfo[];
  sent: { kind: "create" | "update"; body: Record<string, unknown> }[] = [];
  published: string[] = [];
  setup: Setup;
  seenLibraries = new Set<string>();
  seenPages = new Map<string, string>();
  creates = 0;
  /** Each look into a library, as `exists <name>` or `hasItems <name>`. */
  checked: string[] = [];

  constructor(setup: Setup) {
    this.setup = setup;
    const there = { "Canva kits": [], ...setup.libraries };
    for (const [name, names] of Object.entries(there)) {
      if (setup.missing?.includes(name as Library)) continue;
      const library = this.add(name);
      for (const file of names) library.files.set(file, new Uint8Array([1]));
    }
    this.existingPages = (setup.pages ?? []).map((page, index) => ({
      id: `page-old-${index}`,
      ...page,
    }));
  }

  add(name: string): FakeLibrary {
    const library: FakeLibrary = {
      info: { driveId: `drive-${name}`, name, webUrl: `${SITE}/${name}` },
      files: new Map(),
      folders: new Set(),
      uploads: [],
    };
    this.libs.set(name, library);
    return library;
  }

  library(name: string): FakeLibrary {
    const library = this.libs.get(name);
    assert.ok(library, `the library ${name} exists`);
    return library;
  }

  async libraries(): Promise<LibraryInfo[]> {
    const infos = [...this.libs.values()].map((library) => library.info);
    for (const info of infos) this.seenLibraries.add(info.driveId);
    return infos;
  }

  async createLibrary(name: string): Promise<LibraryInfo> {
    this.made.push(name);
    if (this.setup.refuse?.library) {
      throw new GraphError(`create library ${name}`, 403, "accessDenied");
    }
    const { info } = this.add(name);
    this.seenLibraries.add(info.driveId);
    return info;
  }

  drive(driveId: string): DriveOps {
    const library = [...this.libs.values()].find((entry) => entry.info.driveId === driveId);
    if (!this.seenLibraries.has(driveId) || library === undefined) {
      throw new Error("Not a library this client has listed or created");
    }
    return this.driveOps(library);
  }

  private driveOps(library: FakeLibrary): DriveOps {
    const { name } = library.info;
    const addressOf = (path: string) =>
      `${library.info.webUrl}/${path.split("/").map(encodeURIComponent).join("/")}`;
    return {
      ensureFolder: async (path) => {
        const parts = path.split("/");
        for (const index of parts.keys()) library.folders.add(parts.slice(0, index + 1).join("/"));
      },
      upload: async (path, bytes, mode, options = {}): Promise<DriveItem> => {
        const step = `upload ${name}/${path}`;
        const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
        if (folder !== "" && !library.folders.has(folder)) {
          throw new GraphError(step, 404, "itemNotFound");
        }
        if (mode === "fail" && library.files.has(path)) {
          throw new GraphError(step, 409, "nameAlreadyExists");
        }
        library.uploads.push({ path, mode, mayChange: options.sharePointMayChange === true });
        library.files.set(path, bytes);
        // SharePoint writes its properties into an Office file.
        let size = bytes.byteLength + (OFFICE.test(path) ? 11 : 0);
        if (this.setup.shortened === path) size -= 1;
        if (!options.sharePointMayChange && size !== bytes.byteLength) {
          throw new GraphError(step, 200, "badResponse", {
            detail: `${size} bytes of ${bytes.byteLength}`,
          });
        }
        return {
          name: path.split("/").at(-1) ?? path,
          isFolder: false,
          size,
          webUrl: addressOf(path),
        };
      },
      exists: async (path) => {
        this.checked.push(`exists ${name}`);
        return library.files.has(path) || library.folders.has(path);
      },
      hasItems: async () => {
        this.checked.push(`hasItems ${name}`);
        return library.files.size > 0 || library.folders.size > 0;
      },
      fileInfo: async (path) => {
        if (!library.files.has(path)) {
          throw new GraphError(`check ${name}/${path}`, 404, "itemNotFound");
        }
        return {
          webUrl: addressOf(path),
          siteId: "site-1",
          webId: "web-1",
          listId: `list-${name}`,
          listItemUniqueId: `item-${path}`,
        };
      },
    };
  }

  async pages(): Promise<PageInfo[]> {
    if (this.setup.refuse?.pages === "list") {
      throw new GraphError("list pages", 403, "accessDenied");
    }
    for (const page of this.existingPages) this.seenPages.set(page.id, page.name);
    return this.existingPages;
  }

  async createPage(body: Record<string, unknown>): Promise<string> {
    this.creates += 1;
    if (this.setup.refuse?.pages === this.creates) {
      throw new GraphError(`create page ${String(body.name)}`, 403, "accessDenied");
    }
    const id = `page-new-${this.creates}`;
    this.seenPages.set(id, String(body.name));
    this.sent.push({ kind: "create", body });
    return id;
  }

  async updatePage(id: string, body: Record<string, unknown>): Promise<void> {
    if (!this.seenPages.has(id)) throw new Error("Not a page this client has listed or created");
    this.sent.push({ kind: "update", body });
  }

  async publishPage(id: string): Promise<void> {
    const name = this.seenPages.get(id);
    if (name === undefined) throw new Error("Not a page this client has listed or created");
    this.published.push(name);
  }
}

const bytesOf = (value: string) => new TextEncoder().encode(value);

/** The repository paths of the files the publisher uploads besides the kit: the pack, the swatches and the Canva kits. */
async function libraryFiles(): Promise<string[]> {
  const files: string[] = [];
  for (const folder of [LOGO_PACK, SWATCHES, CANVA_KITS]) {
    const entries = await readdir(join(REPOSITORY, ...folder.split("/")), {
      recursive: true,
      withFileTypes: true,
    });
    for (const entry of entries.filter((item) => item.isFile())) {
      files.push(relative(REPOSITORY, join(entry.parentPath, entry.name)).split(sep).join("/"));
    }
  }
  return files.sort();
}

function harness(setup: Setup = {}, pageModels: unknown = models()) {
  const site = new FakeSite(setup);
  const log: string[] = [];
  const summaries: string[][] = [];
  const reads: string[] = [];
  const opened: string[] = [];
  const modelsFile = typeof pageModels === "string" ? pageModels : JSON.stringify(pageModels);
  const deps: PublishDeps = {
    open: async (siteUrl) => {
      opened.push(siteUrl);
      return site;
    },
    readFile: async (path) => {
      reads.push(path);
      if (path === "dist/sharepoint/pages.json") return bytesOf(modelsFile);
      if (path.startsWith("dist/kit/")) return bytesOf(`the kit file ${path}`);
      return readFile(join(REPOSITORY, ...path.split("/")));
    },
    log: (line) => log.push(line),
    summary: async (lines) => {
      summaries.push(lines);
    },
  };
  return { site, deps, log, summaries, reads, opened };
}

const allPublished = (report: PublishReport) => {
  assert.deepEqual(report.pages, { result: "published", count: 8 });
};

/** The web parts of a page's one column, as sent to Graph. */
function webPartsOf(
  page: { body: Record<string, unknown> } | undefined,
): Record<string, unknown>[] {
  assert.ok(page, "a page was sent");
  const layout = page.body.canvasLayout as {
    horizontalSections: { columns: { webparts: Record<string, unknown>[] }[] }[];
  };
  return layout.horizontalSections[0]?.columns[0]?.webparts ?? [];
}

test("a missing setting is named, and nothing is sent", async () => {
  for (const [env, message] of [
    [
      { ...ENV, SHAREPOINT_SITE_URL: undefined },
      "Missing SHAREPOINT_SITE_URL: a repository variable, in the step's env.",
    ],
    [
      { ...ENV, AZURE_TENANT_ID: undefined },
      "Missing AZURE_TENANT_ID: a repository secret, in the step's env",
    ],
  ] as const) {
    const { deps, opened, reads, summaries } = harness();
    await assert.rejects(publish(env, deps), { message });
    assert.deepEqual(opened, []);
    assert.deepEqual(reads, []);
    assert.equal(summaries.at(-1)?.at(-1), message);
  }
});

test("publishes every file and every page when SharePoint allows it", async () => {
  const { site, deps, log, summaries } = harness();
  const report = await publish(ENV, deps);
  const pack = await libraryFiles();

  allPublished(report);
  assert.equal(report.files, KIT.length + pack.length);
  assert.deepEqual(
    site.published.toSorted(),
    SLUGS.map((slug) => sharePointPageName(slug)).toSorted(),
  );
  assert.deepEqual(
    site.sent.map((page) => page.kind),
    SLUGS.map(() => "create"),
  );
  for (const file of KIT) {
    assert.ok(site.library(file.library).files.has(file.path), `${file.path} is uploaded`);
  }
  for (const path of pack) {
    const place = libraryPathOf(path);
    assert.ok(place && site.library(place.library).files.has(place.path), `${path} is uploaded`);
  }
  const everyUpload = [...site.libs.values()].flatMap((library) => library.uploads);
  assert.ok(
    everyUpload.filter((upload) => upload.path !== MARKER_FILE).every((u) => u.mode === "replace"),
  );
  assert.ok(site.library("Templates").folders.has("Email signatures"));
  assert.ok(site.library("Logos").folders.has("acces-logo-pack/png"));
  assert.ok(site.library("Guide").folders.has("colour-swatches"));
  assert.ok(site.library("Guide").files.has("colour-swatches/leaf-orange.png"));

  const lines = summaries.at(-1) ?? [];
  assert.deepEqual(summaries.length, 1);
  assert.ok(lines.includes(`- Logos: ${SITE}/Logos (made by the publisher)`));
  assert.ok(lines.includes(`- Templates: ${SITE}/Templates (made by the publisher)`));
  assert.ok(lines.includes(`- Guide: ${SITE}/Guide (made by the publisher)`));
  assert.ok(lines.includes(`- Canva kits: ${SITE}/Canva kits (already there)`));
  assert.ok(lines.includes(`Files uploaded: ${KIT.length + pack.length}`));
  assert.equal(lines.at(-1), "SharePoint pages: published (8)");
  for (const line of lines) assert.ok(log.includes(line), "the log has every summary line");
  assert.equal(
    log.some((line) => line.startsWith("::notice")),
    false,
  );
});

test("makes a missing library, and marks it", async () => {
  const { site, deps } = harness();
  const report = await publish(ENV, deps);
  assert.deepEqual(site.made, ["Logos", "Templates", "Guide"]);
  assert.deepEqual(
    report.libraries.map((library) => [library.name, library.webUrl, library.created]),
    [
      ["Logos", `${SITE}/Logos`, true],
      ["Templates", `${SITE}/Templates`, true],
      ["Guide", `${SITE}/Guide`, true],
      ["Canva kits", `${SITE}/Canva kits`, false],
    ],
  );
  assert.equal(MARKER_FILE, "_published-from-github.txt");
  for (const name of ["Logos", "Templates", "Guide", "Canva kits"]) {
    const marker = site.library(name).files.get(MARKER_FILE);
    assert.ok(marker);
    assert.equal(new TextDecoder().decode(marker), PAGE_MARKER);
  }
});

test("a library the run makes is marked at once, without looking for files in it", async () => {
  const { site, deps } = harness({
    libraries: { Templates: [MARKER_FILE], "Canva kits": [MARKER_FILE] },
  });
  allPublished(await publish(ENV, deps));
  assert.deepEqual(site.made, ["Logos", "Guide"]);
  assert.deepEqual(site.checked, ["exists Templates", "exists Canva kits"]);
  for (const name of ["Logos", "Guide"]) {
    assert.deepEqual(site.library(name).uploads[0], {
      path: MARKER_FILE,
      mode: "fail",
      mayChange: false,
    });
  }
});

test("a 403 making a library stops the run, pointing at README B5", async () => {
  const { site, deps, summaries } = harness({ refuse: { library: true } });
  const message =
    'SharePoint refused to create the library "Logos" (HTTP 403 accessDenied). Make it by hand (README, B5), then run again.';
  await assert.rejects(publish(ENV, deps), { message });
  assert.deepEqual(site.made, ["Logos"]);
  assert.equal(site.sent.length, 0);
  assert.deepEqual([...site.libs.keys()], ["Canva kits"]);
  assert.equal(summaries.at(-1)?.at(-1), message);
});

test("an empty library made by hand is marked and used", async () => {
  const { site, deps } = harness({
    libraries: { Logos: [], Templates: [MARKER_FILE], Guide: [MARKER_FILE] },
  });
  const report = await publish(ENV, deps);
  allPublished(report);
  assert.deepEqual(site.made, []);
  assert.deepEqual(
    report.libraries.map((library) => library.created),
    [false, false, false, false],
  );
  assert.equal(new TextDecoder().decode(site.library("Logos").files.get(MARKER_FILE)), PAGE_MARKER);
  // Templates and Guide already had theirs.
  assert.equal(
    site.library("Templates").uploads.some((upload) => upload.path === MARKER_FILE),
    false,
  );
});

test("a library holding files without the marker is left alone, and the run stops", async () => {
  const { site, deps, summaries } = harness({
    libraries: { Logos: [MARKER_FILE], Templates: ["notes.docx"], Guide: [] },
  });
  const message =
    "The library \"Templates\" holds files the publisher didn't put there, so it won't touch it.";
  await assert.rejects(publish(ENV, deps), { message });
  const uploads = [...site.libs.values()].flatMap((library) => library.uploads);
  assert.deepEqual(uploads, []);
  assert.equal(site.library("Templates").files.size, 1);
  assert.equal(site.sent.length, 0);
  assert.equal(summaries.at(-1)?.at(-1), message);
});

test("a missing Canva kits stops the run before anything is made, marked or uploaded", async () => {
  const message =
    'The library "Canva kits" isn\'t on the site. Make it by hand (README, B5), then run again.';
  for (const libraries of [{}, { Logos: [], Templates: [], Guide: [] }]) {
    const { site, deps, summaries } = harness({ libraries, missing: ["Canva kits"] });
    await assert.rejects(publish(ENV, deps), { message });
    assert.deepEqual(site.made, []);
    assert.deepEqual(
      [...site.libs.values()].flatMap((library) => library.uploads),
      [],
    );
    assert.deepEqual(site.sent, []);
    assert.deepEqual(site.published, []);
    assert.equal(summaries.at(-1)?.at(-1), message);
  }
});

test("an empty Canva kits made by hand is marked, and gets each kit's files at their paths", async () => {
  const { site, deps } = harness();
  allPublished(await publish(ENV, deps));
  const canva = site.library("Canva kits");
  assert.deepEqual(canva.uploads[0], { path: MARKER_FILE, mode: "fail", mayChange: false });
  assert.equal(new TextDecoder().decode(canva.files.get(MARKER_FILE)), PAGE_MARKER);

  const kits = (await libraryFiles()).filter((path) => path.startsWith(`${CANVA_KITS}/`));
  const paths = kits.map((path) => path.slice(`${CANVA_KITS}/`.length));
  assert.ok(paths.includes("Instagram kit/acces-instagram-kit-steps.pdf"));
  assert.ok(paths.includes("Instagram kit/acces-instagram-kit-files.zip"));
  assert.deepEqual([...canva.files.keys()].sort(), [MARKER_FILE, ...paths].sort());
  for (const [index, path] of kits.entries()) {
    const sent = await readFile(join(REPOSITORY, ...path.split("/")));
    assert.deepEqual(canva.files.get(paths[index] ?? ""), sent, path);
  }
  assert.ok(canva.folders.has("Instagram kit"));
  assert.equal(
    canva.uploads
      .filter((upload) => upload.path !== MARKER_FILE)
      .every((u) => u.mode === "replace"),
    true,
  );
});

test("a Canva kits library holding files without the marker is left alone, and the run stops", async () => {
  const { site, deps, summaries } = harness({
    libraries: {
      Logos: [MARKER_FILE],
      Templates: [MARKER_FILE],
      Guide: [MARKER_FILE],
      "Canva kits": ["notes.docx"],
    },
  });
  const message =
    "The library \"Canva kits\" holds files the publisher didn't put there, so it won't touch it.";
  await assert.rejects(publish(ENV, deps), { message });
  assert.deepEqual(site.library("Canva kits").uploads, []);
  assert.equal(site.library("Canva kits").files.size, 1);
  assert.equal(summaries.at(-1)?.at(-1), message);
});

test("a page with one of its names but not its marker is left alone, and the run stops", async () => {
  const { site, deps } = harness({
    pages: [
      { name: "brand-home.aspx", description: PAGE_MARKER },
      { name: "brand-logo.aspx", description: "Made by hand" },
    ],
  });
  await assert.rejects(publish(ENV, deps), {
    message:
      "A page named brand-logo.aspx exists that the publisher didn't make: rename or delete it by hand, then run again.",
  });
  assert.deepEqual(site.sent, []);
  assert.deepEqual(site.published, []);
});

test("a page with its name and its marker is the publisher's, and is updated", async () => {
  const { site, deps } = harness({
    pages: [
      { name: "brand-home.aspx", description: PAGE_MARKER },
      { name: "Meeting notes.aspx", description: "" },
    ],
  });
  allPublished(await publish(ENV, deps));
  const [update, ...created] = site.sent;
  assert.equal(update?.kind, "update");
  assert.equal(update?.body.title, "home");
  assert.deepEqual(Object.keys(update?.body ?? {}).sort(), [
    "@odata.type",
    "canvasLayout",
    "description",
    "showComments",
    "showRecommendedPages",
    "title",
    "titleArea",
  ]);
  assert.equal(created.length, 7);
  assert.ok(created.every((page) => page.kind === "create" && typeof page.body.name === "string"));
  assert.equal(site.published.length, 8);
  assert.equal(site.published.filter((name) => name === "brand-home.aspx").length, 1);
});

for (const [when, refuse] of [
  ["listing the pages", "list"],
  ["the first page", 1],
] as const) {
  test(`a 403 on ${when} publishes the files only, and says so`, async () => {
    const { site, deps, log, summaries } = harness({ refuse: { pages: refuse } });
    const report = await publish(ENV, deps);
    const pack = await libraryFiles();
    assert.deepEqual(report.pages, { result: "refused", status: 403, code: "accessDenied" });
    assert.equal(report.files, KIT.length + pack.length);
    assert.deepEqual(site.published, []);
    assert.ok(site.library("Guide").files.has("ACCES brand guide.pdf"));
    assert.equal(summaries.at(-1)?.at(-1), REFUSED_PAGES);
    assert.ok(summaries.at(-1)?.includes(`- Logos: ${SITE}/Logos (made by the publisher)`));
    assert.ok(log.includes(REFUSED_PAGES));
    assert.ok(log.includes(`::notice title=SharePoint pages skipped::${REFUSED_PAGES}`));
  });
}

test("a 403 after a page was published fails the run", async () => {
  const { site, deps, summaries } = harness({ refuse: { pages: 3 } });
  await assert.rejects(publish(ENV, deps), (error: unknown) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 403);
    assert.equal(error.step, "create page brand-colour.aspx");
    return true;
  });
  assert.deepEqual(site.published, ["brand-home.aspx", "brand-logo.aspx"]);
  assert.equal(summaries.at(-1)?.at(-1), "create page brand-colour.aspx: HTTP 403 (accessDenied)");
});

test("Office files may come back changed; every other file's size is checked", async () => {
  const { site, deps } = harness();
  allPublished(await publish(ENV, deps));
  const uploads = [...site.libs.values()].flatMap((library) =>
    library.uploads.filter((upload) => upload.path !== MARKER_FILE),
  );
  assert.deepEqual(
    uploads
      .filter((upload) => upload.mayChange)
      .map((upload) => upload.path)
      .sort(),
    [
      "ACCES Foundation letterhead.dotx",
      "ACCES brand guide.docx",
      "ACCES letterhead.dotx",
      "ACCES presentation.potx",
    ],
  );
  assert.ok(uploads.filter((upload) => !OFFICE.test(upload.path)).every((u) => !u.mayChange));

  const short = harness({ shortened: "acces-logo-pack.zip" });
  await assert.rejects(publish(ENV, short.deps), (error: unknown) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.step, "upload Logos/acces-logo-pack.zip");
    assert.equal(error.code, "badResponse");
    return true;
  });
  assert.equal(short.site.sent.length, 0);
});

test("images in pages are named by SharePoint's IDs and their PNG size", async () => {
  const withImage = model("logo", [
    text("<p>Before.</p>"),
    { kind: "image", path: STACKED, alt: "Stacked logo" },
    text("<p>After.</p>"),
  ]);
  const { site, deps } = harness({}, [withImage]);
  const report = await publish(ENV, deps);
  assert.deepEqual(report.pages, { result: "published", count: 1 });

  const parts = webPartsOf(site.sent[0]);
  assert.equal(parts.length, 3);
  const size = pngSize(await readFile(join(REPOSITORY, ...STACKED.split("/"))));
  assert.deepEqual(size, { width: 1024, height: 966 });
  const data = parts[1]?.data as {
    properties: Record<string, unknown>;
    serverProcessedContent: { imageSources: { value: string }[] };
  };
  assert.deepEqual(data.properties, {
    imageSourceType: 2,
    altText: "Stacked logo",
    siteid: "site-1",
    webid: "web-1",
    listid: "list-Logos",
    uniqueid: "item-acces-logo-pack/png/acces-logo-stacked-1024.png",
    imgWidth: 1024,
    imgHeight: 966,
    fixAspectRatio: false,
    captionText: "",
    alignment: "Center",
  });
  assert.equal(
    data.serverProcessedContent.imageSources[0]?.value,
    "/sites/BrandGuide/Logos/acces-logo-pack/png/acces-logo-stacked-1024.png",
  );
});

test("a swatch in a page is found in the Guide library, by SharePoint's IDs and its PNG size", async () => {
  const withSwatch = model("colour", [{ kind: "image", path: SWATCH, alt: "Leaf Orange swatch" }]);
  const { site, deps } = harness({}, [withSwatch]);
  await publish(ENV, deps);
  const data = webPartsOf(site.sent[0])[0]?.data as {
    properties: Record<string, unknown>;
    serverProcessedContent: { imageSources: { value: string }[] };
  };
  assert.equal(data.properties.listid, "list-Guide");
  assert.equal(data.properties.uniqueid, "item-colour-swatches/leaf-orange.png");
  assert.equal(data.properties.imgWidth, 600);
  assert.equal(data.properties.imgHeight, 90);
  assert.equal(
    data.serverProcessedContent.imageSources[0]?.value,
    "/sites/BrandGuide/Guide/colour-swatches/leaf-orange.png",
  );
});

test("a picture that isn't a PNG is named by its path, before anything is sent", async () => {
  const { deps, opened } = harness({}, [
    model("logo", [{ kind: "image", path: MARK_SVG, alt: "The mark" }]),
  ]);
  await assert.rejects(publish(ENV, deps), {
    message: `${MARK_SVG}: A picture isn't a PNG.`,
  });
  assert.deepEqual(opened, []);
});

test("links go to the pages, the libraries and the files SharePoint holds", async () => {
  const links = [
    '<a href="brand:page:colour">Colour</a>',
    '<a href="brand:kit:ACCES-brand-guide.pdf">the PDF</a>',
    '<a href="brand:kit:ACCES-email-signature.html">a signature</a>',
    '<a href="brand:library:Templates">Templates</a>',
    '<a href="brand:library:Canva kits">Canva kits</a>',
    `<a href="brand:repo:${CONTACT_SHEET}">the sheet</a>`,
    '<a href="brand:repo:templates/ACCES letterhead.dotx">the letterhead</a>',
    '<a href="brand:repo:guide/print.css">the print styles</a>',
    '<a href="https://www.acceskenya.org">the website</a>',
  ];
  const { site, deps } = harness({}, [model("home", [text(`<p>${links.join(" ")}</p>`)])]);
  await publish(ENV, deps);
  const html = String(webPartsOf(site.sent[0])[0]?.innerHtml);
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(hrefs, [
    `${SITE}/SitePages/brand-colour.aspx`,
    `${SITE}/Guide/ACCES%20brand%20guide.pdf`,
    `${SITE}/Templates/Email%20signatures/ACCES%20email%20signature.html`,
    `${SITE}/Templates`,
    `${SITE}/Canva kits`,
    `${SITE}/Logos/acces-logo-pack/contact-sheet.png`,
    `${SITE}/Templates/ACCES%20letterhead.dotx`,
    "https://github.com/ACCESKenyaOrg/brand/blob/main/guide/print.css",
    "https://www.acceskenya.org",
  ]);
});

test("page models that aren't the build's are refused before anything is sent", async () => {
  for (const bad of [
    "not json",
    [],
    [{ ...model("home"), name: "Home.aspx" }],
    [{ ...model("home"), blocks: [{ kind: "image", path: STACKED }] }],
  ]) {
    const { deps, opened } = harness({}, bad);
    await assert.rejects(publish(ENV, deps), {
      message: "dist/sharepoint/pages.json isn't the page models the build writes.",
    });
    assert.deepEqual(opened, []);
  }
});

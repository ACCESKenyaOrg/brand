// Every downloadable file of the brand kit: its name in the GitHub Release, its place in the
// SharePoint libraries, and where the build finds it. Also the addresses where people outside ACCES
// find the same files.

import { CANVA_KITS, LOGO_PACK, SWATCHES } from "./brand.ts";
import type { Known } from "./pages.ts";

export type Library = "Logos" | "Templates" | "Guide" | "Canva kits";

export interface KitFile {
  /** The file's name in the GitHub Release: no spaces. */
  release: string;
  /** Never `Canva kits`: those files go only to their own library, not into the Release kit. */
  library: Exclude<Library, "Canva kits">;
  /** The file's path in its library, as SharePoint shows it. */
  path: string;
  /** The file's path in the repository, or under `dist/` for the two files the build makes. */
  source: string;
}

export const KIT: readonly KitFile[] = [
  {
    release: "ACCES-brand-guide.pdf",
    library: "Guide",
    path: "ACCES brand guide.pdf",
    source: "dist/guide/ACCES brand guide.pdf",
  },
  {
    release: "ACCES-brand-guide.docx",
    library: "Guide",
    path: "ACCES brand guide.docx",
    source: "dist/guide/ACCES brand guide.docx",
  },
  {
    release: "acces-logo-pack.zip",
    library: "Logos",
    path: "acces-logo-pack.zip",
    source: "assets/logos/acces-logo-pack.zip",
  },
  {
    release: "ACCES-presentation.potx",
    library: "Templates",
    path: "ACCES presentation.potx",
    source: "templates/ACCES presentation.potx",
  },
  {
    release: "ACCES-letterhead.dotx",
    library: "Templates",
    path: "ACCES letterhead.dotx",
    source: "templates/ACCES letterhead.dotx",
  },
  {
    release: "ACCES-Foundation-letterhead.dotx",
    library: "Templates",
    path: "ACCES Foundation letterhead.dotx",
    source: "templates/ACCES Foundation letterhead.dotx",
  },
  {
    release: "ACCES-email-signature.html",
    library: "Templates",
    path: "Email signatures/ACCES email signature.html",
    source: "templates/ACCES email signature.html",
  },
  {
    release: "ACCES-Foundation-email-signature.html",
    library: "Templates",
    path: "Email signatures/ACCES Foundation email signature.html",
    source: "templates/ACCES Foundation email signature.html",
  },
];

const SITE_ADDRESS = "https://acceskenya.sharepoint.com/sites/BrandGuide";

/**
 * The libraries of the Brand Guide site. `mayMake` says whether the publisher makes the library
 * when it's missing; the owner makes any other by hand. `outside` is the address where people
 * outside ACCES find the same files, or null for a library whose files we don't offer outside
 * ACCES.
 */
export const LIBRARIES: readonly { name: Library; mayMake: boolean; outside: string | null }[] = [
  {
    name: "Logos",
    mayMake: true,
    outside: "https://github.com/ACCESKenyaOrg/brand/tree/main/assets/logos",
  },
  {
    name: "Templates",
    mayMake: true,
    outside: "https://github.com/ACCESKenyaOrg/brand/tree/main/templates",
  },
  {
    name: "Guide",
    mayMake: true,
    outside: "https://github.com/ACCESKenyaOrg/brand/releases/latest",
  },
  { name: "Canva kits", mayMake: false, outside: null },
];

/**
 * Where a link to a library goes in the PDF, the Word copy and the preview: where people outside
 * ACCES find its files or, for a library whose files we don't offer outside ACCES, the library on
 * the site.
 */
export function outsideAddress(name: string): string {
  const library = LIBRARIES.find((entry) => entry.name === name);
  if (library === undefined) {
    throw new Error(`${name} isn't one of the libraries`);
  }
  return library.outside ?? `${SITE_ADDRESS}/${encodeURIComponent(library.name)}`;
}

export function releaseUrl(release: string): string {
  return `https://github.com/ACCESKenyaOrg/brand/releases/latest/download/${release}`;
}

/** The address of a file on `main`, each part of its path URL-encoded. */
export function repoUrl(path: string): string {
  const parts = path.split("/").map(encodeURIComponent);
  return `https://github.com/ACCESKenyaOrg/brand/blob/main/${parts.join("/")}`;
}

/**
 * Where a file goes in the libraries: a pack file in Logos, under `acces-logo-pack/`; a colour
 * swatch in Guide, under `colour-swatches/`; a Canva kit's file in Canva kits, at its path in the
 * kits' folder. Nothing else has a place.
 */
export function libraryPathOf(repoPath: string): { library: Library; path: string } | undefined {
  const places: { folder: string; library: Library; under: string }[] = [
    { folder: LOGO_PACK, library: "Logos", under: "acces-logo-pack/" },
    { folder: SWATCHES, library: "Guide", under: "colour-swatches/" },
    { folder: CANVA_KITS, library: "Canva kits", under: "" },
  ];
  for (const { folder, library, under } of places) {
    const prefix = `${folder}/`;
    if (repoPath.startsWith(prefix) && repoPath.length > prefix.length) {
      return { library, path: `${under}${repoPath.slice(prefix.length)}` };
    }
  }
  return undefined;
}

/** What the pages' links may point at. */
export function known(pages: readonly string[], repoFiles: readonly string[]): Known {
  return {
    pages: new Set(pages),
    kit: new Set(KIT.map((file) => file.release)),
    libraries: new Set(LIBRARIES.map((library) => library.name)),
    files: new Set(repoFiles),
  };
}

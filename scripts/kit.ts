// Every downloadable file of the brand kit: its name in the GitHub Release, its place in the
// SharePoint libraries, and where the build finds it. Also the addresses where people outside ACCES
// find the same files.

import { LOGO_PACK } from "./brand.ts";
import type { Known } from "./pages.ts";

export type Library = "Logos" | "Templates" | "Guide";

export interface KitFile {
  /** The file's name in the GitHub Release: no spaces. */
  release: string;
  library: Library;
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

/** The libraries, each with the address where people outside ACCES find the same files. */
export const LIBRARIES: readonly { name: Library; outside: string }[] = [
  { name: "Logos", outside: "https://github.com/ACCESKenyaOrg/brand/tree/main/assets/logos" },
  { name: "Templates", outside: "https://github.com/ACCESKenyaOrg/brand/tree/main/templates" },
  { name: "Guide", outside: "https://github.com/ACCESKenyaOrg/brand/releases/latest" },
];

export function releaseUrl(release: string): string {
  return `https://github.com/ACCESKenyaOrg/brand/releases/latest/download/${release}`;
}

/** The address of a file on `main`, each part of its path URL-encoded. */
export function repoUrl(path: string): string {
  const parts = path.split("/").map(encodeURIComponent);
  return `https://github.com/ACCESKenyaOrg/brand/blob/main/${parts.join("/")}`;
}

/** Where a pack file goes in the libraries: Logos, under `acces-logo-pack/`. Nothing else has a place. */
export function libraryPathOf(repoPath: string): { library: Library; path: string } | undefined {
  const prefix = `${LOGO_PACK}/`;
  if (!repoPath.startsWith(prefix) || repoPath.length === prefix.length) {
    return undefined;
  }
  return { library: "Logos", path: `acces-logo-pack/${repoPath.slice(prefix.length)}` };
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

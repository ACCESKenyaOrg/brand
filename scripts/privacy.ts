import { readdir } from "node:fs/promises";
import { extname, join } from "node:path";

const OFFICE_EMAIL = "info@acceskenya.org";
const OFFICE_PHONE_DIGITS = new Set(["16046884880", "6046884880"]);
const IMAGE_WEB_PART_TYPE = "d1d91016-032f-456d-98a4-721247c305e8";

const EMAIL = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?<!\w)\+?1?[ .-]?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)|\+\d(?: *\d){7,}/g;
const ID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

const SKIPPED_PATHS = new Set([
  ".git",
  "node_modules",
  "dist",
  "docs/superpowers",
  ".superpowers",
  ".copilot",
  ".impeccable",
  "guide/fonts",
  "package-lock.json",
]);
const TEXT_EXTENSIONS = new Set([
  ".md",
  ".ts",
  ".json",
  ".jsonc",
  ".yml",
  ".yaml",
  ".css",
  ".html",
  ".txt",
  ".toml",
]);
const TEXT_NAMES = new Set([".gitignore", ".gitattributes", ".nvmrc"]);

/**
 * One entry per finding, as `line N: <what>`. The value found is never in the entry. `ids: false`
 * leaves GUIDs out, for Office files, whose GUIDs are structural (see `officePrivacyProblems`).
 */
export function privacyProblems(text: string, { ids = true }: { ids?: boolean } = {}): string[] {
  const problems: string[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const at = `line ${index + 1}: `;
    for (const match of line.matchAll(EMAIL)) {
      if (match[0].toLowerCase() !== OFFICE_EMAIL) {
        problems.push(`${at}an email address other than ${OFFICE_EMAIL}`);
      }
    }
    for (const match of line.matchAll(PHONE)) {
      if (!OFFICE_PHONE_DIGITS.has(match[0].replace(/\D/g, ""))) {
        problems.push(`${at}a phone number other than +1 604 688 4880`);
      }
    }
    for (const match of ids ? line.matchAll(ID) : []) {
      if (match[0].toLowerCase() !== IMAGE_WEB_PART_TYPE) {
        problems.push(`${at}an ID that isn't a Microsoft web part type`);
      }
    }
  }
  return problems;
}

/** Repository-relative `/` paths of the text files the privacy scan reads. */
export async function repositoryTextFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  async function walk(folder: string): Promise<void> {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      if (SKIPPED_PATHS.has(path)) {
        continue;
      }
      if (entry.isDirectory()) {
        await walk(path);
      } else if (
        entry.isFile() &&
        (TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase()) || TEXT_NAMES.has(entry.name))
      ) {
        files.push(path);
      }
    }
  }
  await walk("");
  return files.sort();
}

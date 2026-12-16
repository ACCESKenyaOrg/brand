import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { privacyProblems, repositoryTextFiles } from "../scripts/privacy.ts";

const ROOT = join(import.meta.dirname, "..");

test("an email address other than info@acceskenya.org is a problem", () => {
  assert.deepEqual(privacyProblems("Write to info@acceskenya.org\nor jane.doe" + "@gmail.com"), [
    "line 2: an email address other than info@acceskenya.org",
  ]);
});

test("a phone number other than the office's is a problem", () => {
  assert.deepEqual(privacyProblems("Call +1 604 688 4880, tel:+16046884880."), []);
  assert.deepEqual(privacyProblems("Call 604-555" + "-0199\nor +254 712" + " 345 678"), [
    "line 1: a phone number other than +1 604 688 4880",
    "line 2: a phone number other than +1 604 688 4880",
  ]);
});

test("an ID is a problem unless it's the Image web part's type", () => {
  assert.deepEqual(privacyProblems("d1d91016-032f-456d-98a4-721247c305e8"), []);
  assert.deepEqual(privacyProblems("site 0264cabe-6b92-450a" + "-b162-b0c3d54fe5e8"), [
    "line 1: an ID that isn't a Microsoft web part type",
  ]);
});

test("charity numbers, GitHub IDs and commit SHAs aren't phone numbers", () => {
  const text =
    "13983 1770 RR0001\n88659 4670 RR0001\n1498590631\n3d3c42e5aac5ba805825da76410c181273ba90b1";
  assert.deepEqual(privacyProblems(text), []);
});

test("no file in the repository holds private details", async () => {
  const files = await repositoryTextFiles(ROOT);
  assert.ok(files.includes("scripts/privacy.ts"), "the scan reads the code");
  assert.ok(!files.includes("package-lock.json"), "the scan skips package-lock.json");
  assert.deepEqual(
    files.filter((file) => file.split("/").includes("node_modules")),
    [],
  );
  for (const file of files) {
    assert.deepEqual(privacyProblems(await readFile(join(ROOT, file), "utf8")), [], file);
  }
});

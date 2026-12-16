import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { MICROSOFT_365_LOGOS, rawUrl } from "../scripts/brand.ts";

const ROOT = join(import.meta.dirname, "..");
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("Microsoft 365's theme loads the top-bar logos from these exact addresses", async () => {
  for (const { path, setting } of MICROSOFT_365_LOGOS) {
    const file = await readFile(join(ROOT, path)).catch(() => Buffer.alloc(0));
    assert.ok(
      file.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE),
      `${path} is missing or moved: Microsoft 365's theme loads it from ${rawUrl(path)} (its "${setting}"), so it must stay at that exact path.`,
    );
  }
});

test("the addresses given to Microsoft 365 don't change", () => {
  assert.deepEqual(
    MICROSOFT_365_LOGOS.map(({ path }) => rawUrl(path)),
    [
      "https://raw.githubusercontent.com/ACCESKenyaOrg/brand/main/assets/microsoft-365/acces-m365-topbar-logo.png",
      "https://raw.githubusercontent.com/ACCESKenyaOrg/brand/main/assets/microsoft-365/acces-m365-topbar-logo-dark-mode.png",
    ],
  );
});

test("an address is each part of the path, URL-encoded", () => {
  assert.equal(
    rawUrl("assets/a b/c#d.png"),
    "https://raw.githubusercontent.com/ACCESKenyaOrg/brand/main/assets/a%20b/c%23d.png",
  );
});

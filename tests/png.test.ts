import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { LOGO_PACK } from "../scripts/brand.ts";
import { pngSize } from "../scripts/png.ts";
import { REPOSITORY } from "../scripts/tools.ts";

test("reads a PNG's size in pixels", async () => {
  const bytes = await readFile(
    join(REPOSITORY, LOGO_PACK, "png", "acces-logo-horizontal-1024.png"),
  );
  assert.equal(pngSize(bytes).width, 1024);
});

test("refuses a file that isn't a PNG", () => {
  assert.throws(() => pngSize(new TextEncoder().encode("<svg></svg> and more text, not a PNG")), {
    message: "A picture isn't a PNG.",
  });
});

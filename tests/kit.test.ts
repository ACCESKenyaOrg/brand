import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { CANVA_KITS, LOGO_PACK, SWATCHES } from "../scripts/brand.ts";
import {
  KIT,
  known,
  LIBRARIES,
  libraryPathOf,
  outsideAddress,
  releaseUrl,
  repoUrl,
} from "../scripts/kit.ts";
import { REPOSITORY } from "../scripts/tools.ts";

test("every kit file's source is in the repository, except the two the build makes", async () => {
  const made = KIT.filter((file) => file.source.startsWith("dist/")).map((file) => file.release);
  assert.deepEqual(made, ["ACCES-brand-guide.pdf", "ACCES-brand-guide.docx"]);
  for (const file of KIT.filter((entry) => !entry.source.startsWith("dist/"))) {
    await access(join(REPOSITORY, file.source));
  }
});

test("release names are unique and have no spaces", () => {
  const releases = KIT.map((file) => file.release);
  assert.equal(new Set(releases).size, releases.length);
  for (const release of releases) {
    assert.doesNotMatch(release, /\s/);
  }
  const places = KIT.map((file) => `${file.library}/${file.path}`);
  assert.equal(new Set(places).size, places.length);
  assert.ok(KIT.every((file) => LIBRARIES.some((library) => library.name === file.library)));
});

test("a pack file belongs in Logos under acces-logo-pack/; the ZIP, templates and Microsoft 365's logos have no library path", () => {
  assert.deepEqual(libraryPathOf(`${LOGO_PACK}/svg/acces-logo-mark.svg`), {
    library: "Logos",
    path: "acces-logo-pack/svg/acces-logo-mark.svg",
  });
  assert.deepEqual(libraryPathOf(`${LOGO_PACK}/README.md`), {
    library: "Logos",
    path: "acces-logo-pack/README.md",
  });
  assert.equal(libraryPathOf("assets/logos/acces-logo-pack.zip"), undefined);
  assert.equal(libraryPathOf(`${LOGO_PACK}-old/svg/acces-logo-mark.svg`), undefined);
  assert.equal(libraryPathOf(LOGO_PACK), undefined);
  assert.equal(libraryPathOf("templates/ACCES letterhead.dotx"), undefined);
  assert.equal(libraryPathOf("assets/microsoft-365/acces-m365-topbar-logo.png"), undefined);
});

test("a swatch belongs in Guide under colour-swatches/, and no other file of assets/colours has a place", () => {
  assert.deepEqual(libraryPathOf(`${SWATCHES}/leaf-orange.png`), {
    library: "Guide",
    path: "colour-swatches/leaf-orange.png",
  });
  assert.equal(libraryPathOf(SWATCHES), undefined);
  assert.equal(libraryPathOf(`${SWATCHES}/`), undefined);
  assert.equal(libraryPathOf("assets/colours-old/leaf-orange.png"), undefined);
});

test("a Canva kit's file belongs in Canva kits at its path inside assets/canva-kits/", () => {
  assert.deepEqual(libraryPathOf(`${CANVA_KITS}/Instagram kit/acces-instagram-kit-steps.pdf`), {
    library: "Canva kits",
    path: "Instagram kit/acces-instagram-kit-steps.pdf",
  });
  assert.equal(libraryPathOf(CANVA_KITS), undefined);
  assert.equal(libraryPathOf(`${CANVA_KITS}/`), undefined);
  assert.equal(libraryPathOf("assets/canva-kits-old/Instagram kit/steps.pdf"), undefined);
});

test("Canva kits is only on the Brand Guide site: the publisher may not make it, and it has no outside address", () => {
  assert.deepEqual(
    LIBRARIES.find((library) => library.name === "Canva kits"),
    { name: "Canva kits", mayMake: false, outside: null },
  );
  assert.deepEqual(
    LIBRARIES.filter((library) => library.name !== "Canva kits").map((library) => library.mayMake),
    [true, true, true],
  );
  assert.equal(
    outsideAddress("Canva kits"),
    "https://acceskenya.sharepoint.com/sites/BrandGuide/Canva%20kits",
  );
  assert.equal(outsideAddress("Guide"), "https://github.com/ACCESKenyaOrg/brand/releases/latest");
  assert.throws(() => outsideAddress("Elsewhere"), /Elsewhere/);
});

test("people outside ACCES find the same files on GitHub", () => {
  assert.equal(
    releaseUrl("ACCES-brand-guide.pdf"),
    "https://github.com/ACCESKenyaOrg/brand/releases/latest/download/ACCES-brand-guide.pdf",
  );
  assert.equal(
    repoUrl("templates/ACCES letterhead.dotx"),
    "https://github.com/ACCESKenyaOrg/brand/blob/main/templates/ACCES%20letterhead.dotx",
  );
  assert.deepEqual(
    LIBRARIES.map((library) => [library.name, library.outside]),
    [
      ["Logos", "https://github.com/ACCESKenyaOrg/brand/tree/main/assets/logos"],
      ["Templates", "https://github.com/ACCESKenyaOrg/brand/tree/main/templates"],
      ["Guide", "https://github.com/ACCESKenyaOrg/brand/releases/latest"],
      ["Canva kits", null],
    ],
  );
});

test("the known set lists the pages, the kit, the libraries and the files", () => {
  const set = known(["home", "logo"], ["templates/ACCES letterhead.dotx"]);
  assert.deepEqual([...set.pages], ["home", "logo"]);
  assert.deepEqual(
    [...set.kit],
    KIT.map((file) => file.release),
  );
  assert.deepEqual([...set.libraries], ["Logos", "Templates", "Guide", "Canva kits"]);
  assert.deepEqual([...set.files], ["templates/ACCES letterhead.dotx"]);
});

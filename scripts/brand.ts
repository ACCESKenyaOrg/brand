// The brand's fixed values, copied from DESIGN.md, PRODUCT.md and the logo pack's README. Code and
// tests read them from here, so a value is written once.

export const PALETTE: readonly { name: string; hex: string; use: string }[] = [
  {
    name: "Leaf Orange",
    hex: "#da572b",
    use: "The brand orange: giving buttons and large accents, never small text.",
  },
  {
    name: "Deep Leaf",
    hex: "#b4441e",
    use: "Orange darkened for small text: every text link and small orange word.",
  },
  {
    name: "Soft Leaf",
    hex: "#f1a07f",
    use: "Orange for small text on charcoal, and only there.",
  },
  {
    name: "Brand Charcoal",
    hex: "#414042",
    use: "All type, the secondary button, the focus ring and the footer ground.",
  },
  {
    name: "Charcoal Pressed",
    hex: "#2c2b2d",
    use: "The charcoal button's hover.",
  },
  {
    name: "Warm Slate",
    hex: "#5e4f49",
    use: "Meta text: dates, captions and hints. A warm grey-brown, never a neutral grey.",
  },
  {
    name: "Paper",
    hex: "#ffffff",
    use: "The page ground and every docked panel.",
  },
  {
    name: "Peach 50",
    hex: "#fdf1ea",
    use: "The lightest band: hero and story bands, block quotes and hover fills.",
  },
  {
    name: "Peach 100",
    hex: "#fbe3d6",
    use: "The task band behind the donate and thank-you intros, and text selection.",
  },
  {
    name: "Peach 200",
    hex: "#f6ccb6",
    use: "The deepest tint, for shapes and hairlines. It never holds text.",
  },
];

/**
 * The logo's own colours, named as the pack's README names them: the leaf's fade from the top, then
 * the tree and wordmark. Nothing else's.
 */
export const LOGO_COLOURS: readonly { name: string; hex: string }[] = [
  { name: "Leaf fade 1", hex: "#cf512f" },
  { name: "Leaf fade 2", hex: "#d26037" },
  { name: "Leaf fade 3", hex: "#dc7e56" },
  { name: "Leaf fade 4", hex: "#e49470" },
  { name: "Tree and wordmark", hex: "#181617" },
];

export type ThemeSlot =
  | "dk1"
  | "lt1"
  | "dk2"
  | "lt2"
  | "accent1"
  | "accent2"
  | "accent3"
  | "accent4"
  | "accent5"
  | "accent6"
  | "hlink"
  | "folHlink";

/** The Office theme's colours, upper-case hex without `#`. */
export const OFFICE_THEME: Readonly<Record<ThemeSlot, string>> = {
  dk1: "414042",
  lt1: "FFFFFF",
  dk2: "5E4F49",
  lt2: "FDF1EA",
  accent1: "DA572B",
  accent2: "B4441E",
  accent3: "F6CCB6",
  accent4: "FBE3D6",
  accent5: "F1A07F",
  accent6: "2C2B2D",
  hlink: "B4441E",
  folHlink: "5E4F49",
};

export const CONTACT = {
  address: "PO Box 44986 RPO Ocean Park, Surrey, BC V4A 9L1",
  phone: "+1 604 688 4880",
  email: "info@acceskenya.org",
  web: "www.acceskenya.org",
};

export const CHARITY = {
  society: "13983 1770 RR0001",
  foundation: "88659 4670 RR0001",
};

/**
 * The top-bar logos in Microsoft 365's theme. The theme loads them from `rawUrl(path)`, so they
 * stay at these exact paths. `setting` is the theme's name for the slot.
 */
export const MICROSOFT_365_LOGOS: readonly { path: string; setting: string }[] = [
  { path: "assets/microsoft-365/acces-m365-topbar-logo.png", setting: "Default logo" },
  { path: "assets/microsoft-365/acces-m365-topbar-logo-dark-mode.png", setting: "Alternate logo" },
];

/** The public address of a file on `main`, each part of the path URL-encoded. */
export function rawUrl(path: string): string {
  const parts = path.split("/").map(encodeURIComponent);
  return `https://raw.githubusercontent.com/ACCESKenyaOrg/brand/main/${parts.join("/")}`;
}

export const LOGO_PACK = "assets/logos/acces-logo-pack";
export const LOGO_ZIP = "assets/logos/acces-logo-pack.zip";

/**
 * The folder of the Canva kits, one folder for each kit, named as SharePoint shows it. Each holds
 * the kit's PDF of steps and its ZIP of files, under the names they were delivered with. The kits
 * go only to the Canva kits library, never to the GitHub Release.
 */
export const CANVA_KITS = "assets/canva-kits";

/** The folder of the colour swatches: one PNG for each colour of the Colour page. */
export const SWATCHES = "assets/colours";

/** The repository path of a colour's swatch: "Leaf Orange" is `assets/colours/leaf-orange.png`. */
export function swatchFile(name: string): string {
  return `${SWATCHES}/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
}

/** The pack README's ten lockups. `file` is the name of the pack's files, without an extension. */
export const LOCKUPS: readonly { number: number; name: string; file: string; smallest: string }[] =
  [
    { number: 1, name: "ACCES underneath", file: "acces-logo-stacked", smallest: "60 px / 16 mm" },
    {
      number: 2,
      name: "ACCES to the right",
      file: "acces-logo-horizontal",
      smallest: "140 px / 37 mm",
    },
    {
      number: 3,
      name: "Full name underneath",
      file: "acces-logo-name-stacked",
      smallest: "150 px / 40 mm",
    },
    {
      number: 4,
      name: "Full name to the right",
      file: "acces-logo-name-horizontal",
      smallest: "210 px / 56 mm",
    },
    {
      number: 5,
      name: "ACCES est. 1993",
      file: "acces-logo-est1993-stacked",
      smallest: "120 px / 32 mm",
    },
    {
      number: 6,
      name: "ACCES and tagline",
      file: "acces-logo-tagline-horizontal",
      smallest: "330 px / 87 mm",
    },
    { number: 7, name: "Faded leaf, no words", file: "acces-logo-mark", smallest: "48 px / 13 mm" },
    {
      number: 8,
      name: "Flat leaf, no words",
      file: "acces-logo-mark-flat",
      smallest: "16 px (screen icons only)",
    },
    {
      number: 9,
      name: "ACCES Foundation underneath",
      file: "acces-logo-foundation-stacked",
      smallest: "140 px / 37 mm",
    },
    {
      number: 10,
      name: "ACCES Foundation to the right",
      file: "acces-logo-foundation-horizontal",
      smallest: "170 px / 45 mm",
    },
  ];

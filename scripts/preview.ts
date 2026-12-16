// The pages' HTML preview: how the guide's pages will read on the Brand Guide site in SharePoint,
// for the owner to look at before anything publishes.

import { escapeHtml } from "./guide.ts";
import { LIBRARIES, releaseUrl, repoUrl } from "./kit.ts";
import { type BrandRef, resolveRefs } from "./pages.ts";
import type { PageModel } from "./sharepoint.ts";

const NO_SCRIPTS = "script-src 'none'; object-src 'none'";

/** The file of a page in the preview: the home page is `index.html`. */
export const previewFile = (slug: string) => (slug === "home" ? "index.html" : `${slug}.html`);

const pictureName = (path: string) => path.split("/").at(-1) ?? path;

/** Where each reference goes in the preview: its own pages, the latest release, GitHub, its pictures. */
function previewReference(ref: BrandRef, attribute: "href" | "src"): string {
  switch (ref.kind) {
    case "page":
      return previewFile(ref.slug);
    case "kit":
      return releaseUrl(ref.release);
    case "library": {
      const library = LIBRARIES.find((entry) => entry.name === ref.name);
      if (library === undefined) {
        throw new Error(`${ref.name} isn't one of the libraries`);
      }
      return library.outside;
    }
    case "repo":
      return attribute === "src"
        ? `images/${encodeURIComponent(pictureName(ref.path))}`
        : repoUrl(ref.path);
  }
}

/**
 * Each picture the pages show once, with the name it has in the preview's `images` folder. Two
 * pictures with one name would hide each other, so that's refused.
 */
export function previewPictures(pages: PageModel[]): { name: string; path: string }[] {
  const pictures = new Map<string, string>();
  for (const block of pages.flatMap((page) => page.blocks)) {
    if (block.kind !== "image") {
      continue;
    }
    const name = pictureName(block.path);
    const other = pictures.get(name);
    if (other !== undefined && other !== block.path) {
      throw new Error(`Two pictures of the guide are both called ${name}.`);
    }
    pictures.set(name, block.path);
  }
  return [...pictures].map(([name, path]) => ({ name, path }));
}

/** The preview of one page, with the list of every page above its title; `preview.css` styles it. */
export function previewPage(page: PageModel, pages: PageModel[]): string {
  const list = [...pages]
    .sort((a, b) => a.order - b.order)
    .map((entry) => {
      const current = entry.slug === page.slug ? ' aria-current="page"' : "";
      return `<li><a href="${previewFile(entry.slug)}"${current}>${escapeHtml(entry.title)}</a></li>`;
    })
    .join("\n");
  const blocks = page.blocks
    .map((block) =>
      block.kind === "text"
        ? `<div class="text">\n${resolveRefs(block.html, previewReference)}\n</div>`
        : `<figure class="image"><img src="${previewReference({ kind: "repo", path: block.path }, "src")}" alt="${escapeHtml(block.alt)}"></figure>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${NO_SCRIPTS}">
<title>Preview: ${escapeHtml(page.title)}</title>
<link rel="stylesheet" href="preview.css">
</head>
<body>
<nav aria-label="Pages of the guide">
<ul>
${list}
</ul>
</nav>
<main>
<h1>${escapeHtml(page.title)}</h1>
${blocks}
</main>
</body>
</html>
`;
}

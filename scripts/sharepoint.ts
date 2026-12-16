// The pages as SharePoint holds them: a model of each page the build writes, and the body the
// publisher sends to Microsoft Graph once it knows where each picture is.

import { randomUUID } from "node:crypto";
import { type Block, sharePointPageName, splitBlocks } from "./pages.ts";

/** A page in `dist/sharepoint/pages.json`. Text blocks keep their `brand:` references. */
export interface PageModel {
  slug: string;
  name: string;
  title: string;
  order: number;
  blocks: Block[];
}

export const PAGE_MARKER =
  "Published from GitHub (ACCESKenyaOrg/brand). Changes made here are replaced at the next publish.";

/** A picture in a SharePoint library, as Graph names it, with its size in pixels. */
export interface PageFile {
  webUrl: string;
  siteId: string;
  webId: string;
  listId: string;
  listItemUniqueId: string;
  width: number;
  height: number;
}

export type ResolvedBlock =
  | { kind: "text"; html: string }
  | { kind: "image"; alt: string; file: PageFile };

const IMAGE_WEB_PART = "d1d91016-032f-456d-98a4-721247c305e8";

/** The model of a page from its HTML with `brand:` references (see `toRefs`). */
export function pageModel(
  page: { slug: string; file: string; title: string; order: number },
  html: string,
): PageModel {
  return {
    slug: page.slug,
    name: sharePointPageName(page.slug),
    title: page.title,
    order: page.order,
    blocks: splitBlocks(html, page.file),
  };
}

function webPart(block: ResolvedBlock): Record<string, unknown> {
  if (block.kind === "text") {
    return {
      "@odata.type": "#microsoft.graph.textWebPart",
      id: randomUUID(),
      innerHtml: block.html,
    };
  }
  const { file } = block;
  return {
    "@odata.type": "#microsoft.graph.standardWebPart",
    id: randomUUID(),
    webPartType: IMAGE_WEB_PART,
    data: {
      dataVersion: "1.9",
      description: "Show an image on your page",
      title: "Image",
      properties: {
        imageSourceType: 2,
        altText: block.alt,
        siteid: file.siteId,
        webid: file.webId,
        listid: file.listId,
        uniqueid: file.listItemUniqueId,
        imgWidth: file.width,
        imgHeight: file.height,
        fixAspectRatio: false,
        captionText: "",
        alignment: "Center",
      },
      serverProcessedContent: {
        imageSources: [{ key: "imageSource", value: new URL(file.webUrl).pathname }],
        customMetadata: [
          {
            key: "imageSource",
            value: {
              siteid: file.siteId,
              webid: file.webId,
              listid: file.listId,
              uniqueid: file.listItemUniqueId,
              width: String(file.width),
              height: String(file.height),
            },
          },
        ],
      },
    },
  };
}

/**
 * The body of Graph's "create a page" (`create`) or "update a page" (`update`): the page's name is
 * only for a new page. The blocks are the model's, with every reference resolved and every picture
 * found in its library.
 */
export function sitePageBody(
  model: PageModel,
  blocks: ResolvedBlock[],
  mode: "create" | "update",
): Record<string, unknown> {
  return {
    "@odata.type": "#microsoft.graph.sitePage",
    ...(mode === "create" ? { name: model.name } : {}),
    title: model.title,
    description: PAGE_MARKER,
    pageLayout: "article",
    showComments: false,
    showRecommendedPages: false,
    titleArea: {
      layout: "plain",
      showAuthor: false,
      showPublishedDate: false,
      textAlignment: "left",
      title: model.title,
    },
    canvasLayout: {
      horizontalSections: [
        {
          layout: "oneColumn",
          id: "1",
          emphasis: "none",
          columns: [{ id: "1", width: 12, webparts: blocks.map(webPart) }],
        },
      ],
    },
  };
}

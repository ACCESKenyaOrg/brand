import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PAGE_MARKER,
  type PageFile,
  pageModel,
  type ResolvedBlock,
  sitePageBody,
} from "../scripts/sharepoint.ts";

const STACKED = "assets/logos/acces-logo-pack/png/acces-logo-stacked-1024.png";
const FILE: PageFile = {
  webUrl:
    "https://acceskenya.sharepoint.com/sites/BrandGuide/Logos/acces-logo-pack/png/acces-logo-stacked-1024.png",
  siteId: "site-1",
  webId: "web-1",
  listId: "list-1",
  listItemUniqueId: "item-1",
  width: 1024,
  height: 1280,
};
const HTML = [
  '<h2 id="colour-one">One</h2>',
  '<p>See <a href="brand:page:logo">Logo</a> and <a href="brand:kit:acces-logo-pack.zip">the pack</a>.</p>',
  `<p><img src="brand:repo:${STACKED}" alt="Stacked" /></p>`,
  "<p>The end.</p>",
].join("\n");
const SOURCE = { slug: "colour", file: "pages/colour.md", title: "Colour", order: 3 };
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const resolved: ResolvedBlock[] = [
  { kind: "text", html: '<h2>One</h2>\n<p>See <a href="https://example.org/logo">Logo</a>.</p>' },
  { kind: "image", alt: "Stacked", file: FILE },
  { kind: "text", html: "<p>The end.</p>" },
];

type Part = Record<string, unknown>;
const webParts = (body: Record<string, unknown>): Part[] => {
  const sections = (body.canvasLayout as { horizontalSections: Part[] }).horizontalSections;
  const columns = (sections[0]?.columns ?? []) as { webparts: Part[] }[];
  return columns[0]?.webparts ?? [];
};

test("a page model has its SharePoint name, title, order and blocks", () => {
  assert.deepEqual(pageModel(SOURCE, HTML), {
    slug: "colour",
    name: "brand-colour.aspx",
    title: "Colour",
    order: 3,
    blocks: [
      {
        kind: "text",
        html: '<h2>One</h2>\n<p>See <a href="brand:page:logo">Logo</a> and <a href="brand:kit:acces-logo-pack.zip">the pack</a>.</p>',
      },
      { kind: "image", path: STACKED, alt: "Stacked" },
      { kind: "text", html: "<p>The end.</p>" },
    ],
  });
});

test("a page body is one column of text and image web parts, in order", () => {
  const body = sitePageBody(pageModel(SOURCE, HTML), resolved, "create");
  assert.equal(body["@odata.type"], "#microsoft.graph.sitePage");
  assert.equal(body.name, "brand-colour.aspx");
  assert.equal(body.title, "Colour");
  assert.equal(body.description, PAGE_MARKER);
  assert.equal(
    PAGE_MARKER,
    "Published from GitHub (ACCESKenyaOrg/brand). Changes made here are replaced at the next publish.",
  );
  assert.equal(body.pageLayout, "article");
  assert.equal(body.showComments, false);
  assert.equal(body.showRecommendedPages, false);
  assert.deepEqual(body.titleArea, {
    layout: "plain",
    showAuthor: false,
    showPublishedDate: false,
    textAlignment: "left",
    title: "Colour",
  });

  const sections = (body.canvasLayout as { horizontalSections: Part[] }).horizontalSections;
  assert.equal(sections.length, 1);
  assert.equal(sections[0]?.layout, "oneColumn");
  assert.equal(sections[0]?.id, "1");
  assert.equal(sections[0]?.emphasis, "none");
  const columns = sections[0]?.columns as { id: string; width: number; webparts: Part[] }[];
  assert.equal(columns.length, 1);
  assert.equal(columns[0]?.id, "1");
  assert.equal(columns[0]?.width, 12);

  const parts = webParts(body);
  assert.equal(parts.length, 3);
  assert.equal(parts[0]?.["@odata.type"], "#microsoft.graph.textWebPart");
  assert.equal(parts[0]?.innerHtml, resolved[0]?.kind === "text" ? resolved[0].html : "");
  assert.equal(parts[1]?.webPartType, "d1d91016-032f-456d-98a4-721247c305e8");
  assert.equal(parts[2]?.["@odata.type"], "#microsoft.graph.textWebPart");
  assert.equal(parts[2]?.innerHtml, "<p>The end.</p>");
  const ids = parts.map((part) => part.id);
  assert.ok(ids.every((id) => typeof id === "string" && GUID.test(id)));
  assert.equal(new Set(ids).size, 3);
});

test("an image web part names its file by SharePoint's IDs and its size", () => {
  const body = sitePageBody(pageModel(SOURCE, HTML), resolved, "create");
  const image = webParts(body)[1];
  assert.deepEqual(image, {
    "@odata.type": "#microsoft.graph.standardWebPart",
    id: image?.id,
    webPartType: "d1d91016-032f-456d-98a4-721247c305e8",
    data: {
      dataVersion: "1.9",
      description: "Show an image on your page",
      title: "Image",
      properties: {
        imageSourceType: 2,
        altText: "Stacked",
        siteid: "site-1",
        webid: "web-1",
        listid: "list-1",
        uniqueid: "item-1",
        imgWidth: 1024,
        imgHeight: 1280,
        fixAspectRatio: false,
        captionText: "",
        alignment: "Center",
      },
      serverProcessedContent: {
        imageSources: [
          {
            key: "imageSource",
            value: "/sites/BrandGuide/Logos/acces-logo-pack/png/acces-logo-stacked-1024.png",
          },
        ],
        customMetadata: [
          {
            key: "imageSource",
            value: {
              siteid: "site-1",
              webid: "web-1",
              listid: "list-1",
              uniqueid: "item-1",
              width: "1024",
              height: "1280",
            },
          },
        ],
      },
    },
  });
});

test("an update body holds only the fields Graph lets an update change", () => {
  const model = pageModel(SOURCE, HTML);
  const update = sitePageBody(model, resolved, "update");
  assert.deepEqual(Object.keys(update).sort(), [
    "@odata.type",
    "canvasLayout",
    "description",
    "showComments",
    "showRecommendedPages",
    "title",
    "titleArea",
  ]);
  const create = sitePageBody(model, resolved, "create");
  assert.equal(create.name, "brand-colour.aspx");
  assert.equal(create.pageLayout, "article");
  assert.equal(update["@odata.type"], "#microsoft.graph.sitePage");
  assert.equal(update.title, "Colour");
  assert.equal(update.description, PAGE_MARKER);
  assert.deepEqual(update.titleArea, create.titleArea);
  assert.equal(webParts(update).length, 3);
});

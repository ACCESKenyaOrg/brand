// Microsoft Graph over `fetch`, with no SDK: signing in with GitHub's token, the brand site's
// libraries and files, and its pages. Nothing here deletes or moves anything, and nothing replaces
// a file or page unless asked to by name. An error names the step, the HTTP status (0 for none)
// and at most a code: the service's own, a sign-in error's AADSTS number, or a system code. Never
// a header or body that was sent, and every credential the client holds is redacted from it
// before it's made.
import { setTimeout as delay } from "node:timers/promises";
import type { PageFile } from "./sharepoint.ts";
import type { Environment } from "./tools.ts";

export type Fetch = typeof fetch;

export interface GraphCredentials {
  tenantId: string;
  clientId: string;
  /** Only when there's no GitHub token. */
  clientSecret?: string;
  /** GitHub's ACTIONS_ID_TOKEN_REQUEST_URL and ACTIONS_ID_TOKEN_REQUEST_TOKEN. */
  oidcRequestUrl?: string;
  oidcRequestToken?: string;
}

export interface GraphErrorOptions {
  /** More about the failure: an AADSTS number, a system code, or two sizes. */
  detail?: string | null;
  /** Credential values, each replaced by [redacted] wherever it appears, before the error exists. */
  secrets?: Iterable<string>;
}

/**
 * A failed step: its HTTP status (0 when no answer came) and a code: the service's own,
 * "network", "badResponse" (a 2xx that isn't what the step needs) or "interrupted" (a body that
 * broke off).
 */
export class GraphError extends Error {
  status: number;
  step: string;
  code: string | null;

  constructor(
    step: string,
    status: number,
    code: string | null = null,
    options: GraphErrorOptions = {},
  ) {
    // Longest first, so a value that holds another is taken out whole.
    const secrets = [...(options.secrets ?? [])]
      .filter((secret) => secret !== "")
      .sort((a, b) => b.length - a.length);
    const redact = (text: string): string =>
      secrets.reduce((clean, secret) => clean.replaceAll(secret, "[redacted]"), text);
    const safeStep = redact(step);
    const safeCode = code === null ? null : redact(code);
    const said = [safeCode, options.detail ?? null].filter((part) => part !== null);
    const what = status === 0 ? "no answer" : `HTTP ${status}`;
    super(redact(`${safeStep}: ${what}${said.length === 0 ? "" : ` (${said.join(", ")})`}`));
    this.name = "GraphError";
    this.step = safeStep;
    this.status = status;
    this.code = safeCode;
  }
}

export interface DriveItem {
  name: string;
  isFolder: boolean;
  size: number;
  webUrl?: string;
}

/** How an upload may end. */
export interface UploadOptions {
  /**
   * SharePoint may store other bytes than were sent, as it does for an Office file (its document
   * parser writes the library's properties in): the stored size isn't compared with what was
   * sent, so the caller must check the copy itself. The answer must still be a file.
   */
  sharePointMayChange?: true;
}

/** Paths are relative to the library's root, `/`-separated, with no empty, `.` or `..` part. */
export interface DriveOps {
  /** Makes each missing folder of the path. */
  ensureFolder(path: string): Promise<void>;
  /**
   * "fail" leaves an existing file as it is and rejects with a 409. Unless `options` says
   * SharePoint may change the file, the stored file must be as many bytes as were sent.
   */
  upload(
    path: string,
    bytes: Uint8Array,
    mode: "fail" | "replace",
    options?: UploadOptions,
  ): Promise<DriveItem>;
  /** Whether the file or folder is there: only a 404 means it isn't. */
  exists(path: string): Promise<boolean>;
  /** Whether the library holds anything at its root. */
  hasItems(): Promise<boolean>;
  /** A file's address and SharePoint IDs; the caller adds the picture's size. */
  fileInfo(path: string): Promise<Omit<PageFile, "width" | "height">>;
}

export interface LibraryInfo {
  driveId: string;
  name: string;
  webUrl: string;
}

export interface PageInfo {
  id: string;
  name: string;
  description: string;
}

export interface SiteOps {
  webUrl: string;
  /** The site's document libraries. */
  libraries(): Promise<LibraryInfo[]>;
  createLibrary(name: string): Promise<LibraryInfo>;
  /** For a library this client has listed or created. */
  drive(driveId: string): DriveOps;
  /** The site's pages. */
  pages(): Promise<PageInfo[]>;
  /** The new page's ID; the body names the page. */
  createPage(body: Record<string, unknown>): Promise<string>;
  /** For a page this client has listed or created. */
  updatePage(id: string, body: Record<string, unknown>): Promise<void>;
  /** For a page this client has listed or created. */
  publishPage(id: string): Promise<void>;
}

export interface SiteOptions {
  sleep?: (ms: number) => Promise<void>;
}

/** An upload session's part: 32 × 320 KiB, as Graph asks, and under its 60 MiB limit. */
export const CHUNK_BYTES = 10_485_760;

const GRAPH = "https://graph.microsoft.com/v1.0";
const AUDIENCE = "api%3A%2F%2FAzureADTokenExchange";
const SCOPE = "https://graph.microsoft.com/.default";
const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
const CONFLICT = "@microsoft.graph.conflictBehavior";
const RETRIED = new Set([429, 503, 504]);
const RETRIES = 5;
const LONGEST_WAIT_MS = 60_000;
const SITE_PATH = /^\/(sites|teams)\/([A-Za-z0-9][A-Za-z0-9_.-]*)\/?$/;
// A service's code is passed on only when it looks like one, so it can't carry a message.
const SERVICE_CODE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
// Microsoft's sign-in numbers run to seven digits (AADSTS7000215): a shorter match would name
// another error.
const AADSTS = /\bAADSTS\d{5,7}\b/;
const SYSTEM_CODE = /^E[A-Z0-9_]{1,30}$/;
// An ID from Graph that goes into an address: nothing that could end a path segment.
const GRAPH_ID = /^[^/?#%\s]+$/;
const JSON_HEADERS = { "Content-Type": "application/json" };
const UNKNOWN_LIBRARY = "Not a library this client has listed or created";
const UNKNOWN_PAGE = "Not a page this client has listed or created";

/** What a client holds while it works: its `fetch`, and every credential value it has seen. */
interface Client {
  fetch: Fetch;
  secrets: Set<string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isGraphId = (value: unknown): value is string =>
  typeof value === "string" && GRAPH_ID.test(value);

const nonEmpty = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** An https address from Graph, or null. */
function webAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/** A GraphError with every credential the client holds taken out. */
const failure = (
  client: Client,
  step: string,
  status: number,
  code: string | null,
  detail: string | null = null,
): GraphError => new GraphError(step, status, code, { detail, secrets: client.secrets });

/** Text as JSON, or undefined when it isn't. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Best effort: a body that errors or never lets go mustn't hold up a retry. */
function discard(response: Response): void {
  response.body?.cancel().catch(() => undefined);
}

/**
 * A failed answer as a GraphError, with its status: Graph's `error.code` or a token endpoint's
 * `error` and, only from Microsoft's sign-in (`fromSignIn`), the AADSTS number in its description.
 * Never a message or description, which can echo what was sent. A body that breaks off is
 * "interrupted".
 */
async function refused(
  client: Client,
  step: string,
  response: Response,
  fromSignIn = false,
): Promise<GraphError> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return failure(client, step, response.status, "interrupted");
  }
  const body = parseJson(text);
  if (!isRecord(body)) return failure(client, step, response.status, null);
  const raw = isRecord(body.error) ? body.error.code : body.error;
  // Outside Microsoft's sign-in an AADSTS "code" is only echoed text.
  const code =
    typeof raw === "string" && SERVICE_CODE.test(raw) && (fromSignIn || !/^AADSTS/i.test(raw))
      ? raw
      : null;
  const description = fromSignIn ? body.error_description : undefined;
  const number = typeof description === "string" ? (AADSTS.exec(description)?.[0] ?? null) : null;
  return failure(client, step, response.status, code, number);
}

/** A network error's system code (ECONNRESET, say), never its message. */
function systemCode(error: unknown): string | null {
  for (const candidate of [error instanceof Error ? error.cause : undefined, error]) {
    const code = isRecord(candidate) ? candidate.code : undefined;
    if (typeof code === "string" && SYSTEM_CODE.test(code)) return code;
  }
  return null;
}

/** One request; when no answer comes, a GraphError with status 0. */
async function send(
  client: Client,
  step: string,
  url: string,
  init: RequestInit,
): Promise<Response> {
  // Called unbound, as `fetch` expects.
  const { fetch } = client;
  try {
    return await fetch(url, init);
  } catch (error) {
    throw failure(client, step, 0, "network", systemCode(error));
  }
}

/** One request, without retries: the answer when it's 2xx, else a GraphError. */
async function sendOnce(
  client: Client,
  step: string,
  url: string,
  init: RequestInit,
  fromSignIn = false,
): Promise<Response> {
  const response = await send(client, step, url, init);
  if (response.ok) return response;
  throw await refused(client, step, response, fromSignIn);
}

/** A 2xx answer's JSON, with its status when the body breaks off or isn't JSON. */
async function answerOf(client: Client, step: string, response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    throw failure(client, step, response.status, "interrupted");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw failure(client, step, response.status, "badResponse");
  }
}

/** A string field the step needs from a 2xx answer. */
async function field(
  client: Client,
  step: string,
  response: Response,
  name: string,
): Promise<string> {
  const body = await answerOf(client, step, response);
  const value = isRecord(body) ? body[name] : undefined;
  if (typeof value !== "string" || value === "")
    throw failure(client, step, response.status, "badResponse");
  return value;
}

/** Signs in, keeping every credential value it sends or gets in `client.secrets`. */
async function signIn(client: Client, credentials: GraphCredentials): Promise<string> {
  const { tenantId, clientId, clientSecret, oidcRequestUrl, oidcRequestToken } = credentials;
  for (const value of [clientSecret, oidcRequestToken]) if (value) client.secrets.add(value);
  const form = new URLSearchParams({
    client_id: clientId,
    scope: SCOPE,
    grant_type: "client_credentials",
  });
  if (oidcRequestUrl && oidcRequestToken) {
    const step = "GitHub's token";
    const response = await sendOnce(client, step, `${oidcRequestUrl}&audience=${AUDIENCE}`, {
      headers: { Authorization: `bearer ${oidcRequestToken}` },
    });
    const assertion = await field(client, step, response, "value");
    client.secrets.add(assertion);
    form.set("client_assertion_type", ASSERTION_TYPE);
    form.set("client_assertion", assertion);
  } else if (clientSecret) {
    form.set("client_secret", clientSecret);
  } else {
    throw new Error("Microsoft sign-in needs GitHub's token (id-token: write) or a client secret");
  }
  const step = "Microsoft sign-in";
  const url = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
  const response = await sendOnce(
    client,
    step,
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    },
    true,
  );
  const token = await field(client, step, response, "access_token");
  client.secrets.add(token);
  return token;
}

/**
 * A token for Graph: GitHub's token for Microsoft's audience, sent to Microsoft as the client
 * assertion. Without GitHub's token request, the client secret.
 */
export async function graphToken(fetch: Fetch, credentials: GraphCredentials): Promise<string> {
  return signIn({ fetch, secrets: new Set() }, credentials);
}

/** `https://HOST/sites/NAME` (or `/teams/NAME`) as Graph's site address, `HOST:/sites/NAME`. */
export function siteAddress(siteUrl: string): string {
  const problem = new Error(
    "The SharePoint site's address must be https://NAME.sharepoint.com/sites/SITE (or /teams/SITE)",
  );
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    throw problem;
  }
  const match = SITE_PATH.exec(url.pathname);
  if (
    match === null ||
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".sharepoint.com") ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== "" ||
    url.search !== "" ||
    url.hash !== ""
  )
    throw problem;
  return `${url.hostname}:/${match[1]}/${match[2]}`;
}

/** A path's parts; "" is the library's root. */
function parts(path: string): string[] {
  if (path === "") return [];
  const split = path.split("/");
  if (split.some((part) => part === "" || part === "." || part === ".."))
    throw new Error(`Not a path in the library: ${JSON.stringify(path)}`);
  return split;
}

/** Every character but letters, digits and `-_.~` escaped, so a name can't end Graph's path. */
const escapePart = (part: string): string =>
  encodeURIComponent(part).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** The item at `path` in the drive, by Graph's path syntax, then `suffix` (`/content`, say). */
export function itemUrl(driveId: string, path: string, suffix = ""): string {
  const escaped = parts(path).map(escapePart);
  const root = `${GRAPH}/drives/${driveId}/root`;
  if (escaped.length === 0) return `${root}${suffix}`;
  return `${root}:/${escaped.join("/")}${suffix === "" ? "" : `:${suffix}`}`;
}

/** A driveItem from Graph's answer, or null without the name and size every item has. */
function toItem(raw: unknown): DriveItem | null {
  if (!isRecord(raw) || typeof raw.name !== "string" || typeof raw.size !== "number") return null;
  const item: DriveItem = { name: raw.name, isFolder: isRecord(raw.folder), size: raw.size };
  if (typeof raw.webUrl === "string") item.webUrl = raw.webUrl;
  return item;
}

/** A library from a drive in Graph's answer, or null without what every drive has. */
function toLibrary(raw: unknown): LibraryInfo | null {
  if (!isRecord(raw)) return null;
  const name = nonEmpty(raw.name);
  const webUrl = webAddress(raw.webUrl);
  if (!isGraphId(raw.id) || name === null || webUrl === null) return null;
  return { driveId: raw.id, name, webUrl };
}

/** A page from Graph's answer; a page without a description has an empty one. */
function toPage(raw: unknown): PageInfo | null {
  if (!isRecord(raw)) return null;
  const name = nonEmpty(raw.name);
  const description = raw.description ?? "";
  if (!isGraphId(raw.id) || name === null || typeof description !== "string") return null;
  return { id: raw.id, name, description };
}

/** Retry-After's seconds, else 1, 2, 4… seconds; never more than a minute. */
function waitMs(retryAfter: string | null, retry: number): number {
  const asked = retryAfter?.trim() ?? "";
  const seconds = /^\d+$/.test(asked) ? Number(asked) : 2 ** retry;
  return Math.min(seconds * 1000, LONGEST_WAIT_MS);
}

/**
 * Signs in, finds the site, and gives the operations on it and its libraries. Every Graph call
 * carries the token, waits and retries a 429, 503 or 504 (as Retry-After asks, else doubling from
 * 1 s; at most five times), and gets a new token once on a 401. A step's name holds a library's or
 * page's name, never its ID: the job's log is public.
 */
export async function openSite(
  fetch: Fetch,
  credentials: GraphCredentials,
  siteUrl: string,
  options: SiteOptions = {},
): Promise<SiteOps> {
  const address = siteAddress(siteUrl);
  const sleep = options.sleep ?? ((ms: number) => delay(ms));
  const client: Client = { fetch, secrets: new Set() };
  let token = await signIn(client, credentials);

  /** A Graph call, or with `signed` false a call to an upload session's address (no token). */
  const request = async (
    step: string,
    url: string,
    init: RequestInit = {},
    signed = true,
  ): Promise<Response> => {
    let renewed = false;
    for (let retry = 0; ; ) {
      const headers = new Headers(init.headers);
      if (signed) headers.set("Authorization", `Bearer ${token}`);
      const response = await send(client, step, url, { ...init, headers });
      if (response.ok) return response;
      if (signed && response.status === 401 && !renewed) {
        discard(response);
        renewed = true;
        token = await signIn(client, credentials);
      } else if (RETRIED.has(response.status) && retry < RETRIES) {
        discard(response);
        await sleep(waitMs(response.headers.get("Retry-After"), retry));
        retry += 1;
      } else {
        throw await refused(client, step, response);
      }
    }
  };

  const itemOf = async (step: string, response: Response): Promise<DriveItem> => {
    const item = toItem(await answerOf(client, step, response));
    if (item === null) throw failure(client, step, response.status, "badResponse");
    return item;
  };

  /** The `id` of a 2xx answer, which goes into later addresses. */
  const idOf = async (step: string, response: Response): Promise<string> => {
    const id = await field(client, step, response, "id");
    if (!GRAPH_ID.test(id)) throw failure(client, step, response.status, "badResponse");
    return id;
  };

  /** Every value of a list, following each page of the answer. */
  const allOf = async <T>(
    step: string,
    url: string,
    convert: (raw: unknown) => T | null,
  ): Promise<T[]> => {
    const values: T[] = [];
    let response = await request(step, url);
    for (;;) {
      const { status } = response;
      const page = await answerOf(client, step, response);
      if (!isRecord(page) || !Array.isArray(page.value))
        throw failure(client, step, status, "badResponse");
      for (const raw of page.value) {
        const value = convert(raw);
        if (value === null) throw failure(client, step, status, "badResponse");
        values.push(value);
      }
      const next = page["@odata.nextLink"];
      if (next === undefined) return values;
      // The token goes nowhere but Graph.
      if (typeof next !== "string" || !next.startsWith(`${GRAPH}/`))
        throw failure(client, step, status, "badResponse");
      response = await request(step, next);
    }
  };

  const opening = await request("open site", `${GRAPH}/sites/${address}?$select=id,webUrl`);
  const opened = await answerOf(client, "open site", opening);
  const siteId = isRecord(opened) ? opened.id : undefined;
  const siteWebUrl = isRecord(opened) ? webAddress(opened.webUrl) : null;
  if (!isGraphId(siteId) || siteWebUrl === null)
    throw failure(client, "open site", opening.status, "badResponse");
  const siteBase = `${GRAPH}/sites/${siteId}`;

  // What a step is called by: the names of the libraries and pages this client has seen, by ID.
  const libraryNames = new Map<string, string>();
  const pageNames = new Map<string, string>();
  const drives = new Map<string, DriveOps>();

  const driveOps = (driveId: string, library: string): DriveOps => {
    // Folders made or found by this drive: nothing here deletes one, so they stay.
    const folders = new Set<string>();

    /** A non-empty file through an upload session: the answer to its last part. */
    const uploadInParts = async (
      step: string,
      path: string,
      bytes: Uint8Array,
      mode: "fail" | "replace",
    ): Promise<Response> => {
      const created = await request(step, itemUrl(driveId, path, "/createUploadSession"), {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ item: { [CONFLICT]: mode } }),
      });
      const session = await answerOf(client, step, created);
      const uploadUrl = isRecord(session) ? session.uploadUrl : undefined;
      // The session's address carries its own short-lived credential.
      if (typeof uploadUrl === "string") client.secrets.add(uploadUrl);
      if (typeof uploadUrl !== "string" || !uploadUrl.startsWith("https://"))
        throw failure(client, step, created.status, "badResponse");
      const total = bytes.byteLength;
      for (let start = 0; ; start += CHUNK_BYTES) {
        const end = Math.min(start + CHUNK_BYTES, total);
        const answer = await request(
          step,
          uploadUrl,
          {
            method: "PUT",
            headers: { "Content-Range": `bytes ${start}-${end - 1}/${total}` },
            // A copy of one part: `fetch` takes no view of memory that could be shared.
            body: bytes.slice(start, end),
          },
          false,
        );
        if (end === total) return answer;
        discard(answer);
      }
    };

    const createFolder = async (parent: string, name: string, folder: string): Promise<void> => {
      const step = `create folder ${library}/${folder}`;
      const response = await request(step, itemUrl(driveId, parent, "/children"), {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name, folder: {}, [CONFLICT]: "fail" }),
      });
      await itemOf(step, response);
      folders.add(folder);
    };

    return {
      async ensureFolder(path) {
        const names = parts(path);
        for (const [index, name] of names.entries()) {
          const folder = names.slice(0, index + 1).join("/");
          if (folders.has(folder)) continue;
          try {
            await createFolder(names.slice(0, index).join("/"), name, folder);
          } catch (error) {
            if (!(error instanceof GraphError && error.status === 409)) throw error;
            const step = `check folder ${library}/${folder}`;
            const existing = await request(
              step,
              `${itemUrl(driveId, folder)}?$select=name,size,folder`,
            );
            // A file of that name isn't a folder: the 409 stands.
            if (!(await itemOf(step, existing)).isFolder) throw error;
            folders.add(folder);
          }
        }
      },

      async upload(path, bytes, mode, options = {}) {
        const step = `upload ${library}/${path}`;
        const answer =
          bytes.byteLength === 0
            ? // An upload session can't take 0 bytes.
              await request(step, `${itemUrl(driveId, path, "/content")}?${CONFLICT}=${mode}`, {
                method: "PUT",
                headers: { "Content-Type": "application/octet-stream" },
                body: new Uint8Array(),
              })
            : await uploadInParts(step, path, bytes, mode);
        const item = await itemOf(step, answer);
        if (options.sharePointMayChange) {
          // Without a size to compare, the answer must at least be a file.
          if (item.isFolder) throw failure(client, step, answer.status, "badResponse");
        } else if (item.size !== bytes.byteLength)
          throw failure(
            client,
            step,
            answer.status,
            "badResponse",
            `${item.size} bytes of ${bytes.byteLength}`,
          );
        return item;
      },

      async exists(path) {
        const step = `check ${library}/${path}`;
        let response: Response;
        try {
          response = await request(step, `${itemUrl(driveId, path)}?$select=name,size,folder`);
        } catch (error) {
          if (error instanceof GraphError && error.status === 404) return false;
          throw error;
        }
        await itemOf(step, response);
        return true;
      },

      async hasItems() {
        const step = `check ${library}`;
        const response = await request(step, `${itemUrl(driveId, "", "/children")}?$top=1`);
        const page = await answerOf(client, step, response);
        if (!isRecord(page) || !Array.isArray(page.value))
          throw failure(client, step, response.status, "badResponse");
        return page.value.length > 0;
      },

      async fileInfo(path) {
        const step = `check ${library}/${path}`;
        const response = await request(
          step,
          `${itemUrl(driveId, path)}?$select=webUrl,sharepointIds`,
        );
        const answer = await answerOf(client, step, response);
        const ids = isRecord(answer) ? answer.sharepointIds : undefined;
        const found = {
          webUrl: isRecord(answer) ? webAddress(answer.webUrl) : null,
          siteId: isRecord(ids) ? nonEmpty(ids.siteId) : null,
          webId: isRecord(ids) ? nonEmpty(ids.webId) : null,
          listId: isRecord(ids) ? nonEmpty(ids.listId) : null,
          listItemUniqueId: isRecord(ids) ? nonEmpty(ids.listItemUniqueId) : null,
        };
        const { webUrl, siteId, webId, listId, listItemUniqueId } = found;
        if (
          webUrl === null ||
          siteId === null ||
          webId === null ||
          listId === null ||
          listItemUniqueId === null
        )
          throw failure(client, step, response.status, "badResponse");
        return { webUrl, siteId, webId, listId, listItemUniqueId };
      },
    };
  };

  const pageName = (id: string): string => {
    const name = pageNames.get(id);
    if (name === undefined) throw new Error(UNKNOWN_PAGE);
    return name;
  };

  return {
    webUrl: siteWebUrl,

    async libraries() {
      const found = await allOf(
        "list libraries",
        `${siteBase}/drives?$select=id,name,webUrl`,
        toLibrary,
      );
      for (const library of found) libraryNames.set(library.driveId, library.name);
      return found;
    },

    async createLibrary(name) {
      const step = `create library ${name}`;
      const created = await request(step, `${siteBase}/lists`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ displayName: name, list: { template: "documentLibrary" } }),
      });
      const listId = await idOf(step, created);
      const response = await request(
        step,
        `${siteBase}/lists/${listId}/drive?$select=id,name,webUrl`,
      );
      const library = toLibrary(await answerOf(client, step, response));
      if (library === null) throw failure(client, step, response.status, "badResponse");
      libraryNames.set(library.driveId, library.name);
      return library;
    },

    drive(driveId) {
      const library = libraryNames.get(driveId);
      if (library === undefined) throw new Error(UNKNOWN_LIBRARY);
      let ops = drives.get(driveId);
      if (ops === undefined) {
        ops = driveOps(driveId, library);
        drives.set(driveId, ops);
      }
      return ops;
    },

    async pages() {
      const found = await allOf(
        "list pages",
        `${siteBase}/pages/microsoft.graph.sitePage?$select=id,name,description`,
        toPage,
      );
      for (const page of found) pageNames.set(page.id, page.name);
      return found;
    },

    async createPage(body) {
      const name = nonEmpty(body.name);
      if (name === null) throw new Error("A new page needs a name");
      const step = `create page ${name}`;
      const response = await request(step, `${siteBase}/pages`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
      });
      const id = await idOf(step, response);
      pageNames.set(id, name);
      return id;
    },

    async updatePage(id, body) {
      const step = `update page ${pageName(id)}`;
      const response = await request(step, `${siteBase}/pages/${id}/microsoft.graph.sitePage`, {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify(body),
      });
      discard(response);
    },

    async publishPage(id) {
      const step = `publish page ${pageName(id)}`;
      const response = await request(
        step,
        `${siteBase}/pages/${id}/microsoft.graph.sitePage/publish`,
        { method: "POST" },
      );
      discard(response);
    },
  };
}

/**
 * The credentials from the job's environment: AZURE_TENANT_ID and AZURE_CLIENT_ID, then GitHub's
 * token request when the job has `id-token: write`, else AZURE_CLIENT_SECRET. An error names the
 * missing variable, never a value. An empty variable counts as missing.
 */
export function credentialsFromEnv(env: Environment): GraphCredentials {
  const read = (name: string): string | undefined => env[name] || undefined;
  const need = (name: string): string => {
    const value = read(name);
    if (value === undefined)
      throw new Error(`Missing ${name}: a repository secret, in the step's env`);
    return value;
  };
  const tenantId = need("AZURE_TENANT_ID");
  const clientId = need("AZURE_CLIENT_ID");
  const oidcRequestUrl = read("ACTIONS_ID_TOKEN_REQUEST_URL");
  const oidcRequestToken = read("ACTIONS_ID_TOKEN_REQUEST_TOKEN");
  if (oidcRequestUrl !== undefined && oidcRequestToken !== undefined)
    return { tenantId, clientId, oidcRequestUrl, oidcRequestToken };
  const clientSecret = read("AZURE_CLIENT_SECRET");
  if (clientSecret !== undefined) return { tenantId, clientId, clientSecret };
  throw new Error(
    "Missing GitHub's token for Microsoft: give the job `permissions: id-token: write` " +
      "(or set AZURE_CLIENT_SECRET, if the owner chose a client secret)",
  );
}

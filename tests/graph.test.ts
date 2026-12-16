import assert from "node:assert/strict";
import { test } from "node:test";
import type { Fetch, GraphCredentials } from "../scripts/graph.ts";
import {
  CHUNK_BYTES,
  credentialsFromEnv,
  GraphError,
  graphToken,
  itemUrl,
  openSite,
  siteAddress,
} from "../scripts/graph.ts";

const GRAPH = "https://graph.microsoft.com/v1.0";
const SITE = "https://acceskenya.sharepoint.com/sites/BrandGuide";
const SITE_ID = "acceskenya.sharepoint.com,site-1,web-1";
const SIGN_IN = "https://login.microsoftonline.com/test-tenant/oauth2/v2.0/token";
const OIDC: GraphCredentials = {
  tenantId: "test-tenant",
  clientId: "test-client",
  oidcRequestUrl: "https://token.actions.test/idtoken?api-version=2.0",
  oidcRequestToken: "test-request-token",
};
const GITHUB_TOKEN_URL = `${OIDC.oidcRequestUrl}&audience=api%3A%2F%2FAzureADTokenExchange`;
const SECRET: GraphCredentials = {
  tenantId: "test-tenant",
  clientId: "test-client",
  clientSecret: "test-secret",
};
const UPLOAD_URL =
  "https://acceskenya.sharepoint.com/sites/BrandGuide/_api/v2.0/drives/d1/items/x/uploadSession?guid=g&tempauth=test-tempauth";
const IDS = {
  siteId: "sp-site-1",
  webId: "sp-web-1",
  listId: "sp-list-1",
  listItemUniqueId: "sp-item-1",
  listItemId: "3",
};
const LIBRARY = { id: "d1", name: "Guide", webUrl: `${SITE}/Guide` };
// Every value a credential could take in these tests: none may appear in an error.
const CREDENTIALS = /test-secret|test-request-token|test-id-token|test-token|test-tempauth/;

interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: RequestInit["body"];
}

/** A fake `fetch` that records each request and answers from a script, in order. */
const scripted = (...answers: (Response | Error)[]) => {
  const calls: Call[] = [];
  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({
      url: String(input),
      method,
      headers: new Headers(init.headers),
      body: init.body,
    });
    const answer = answers.shift();
    if (answer === undefined) throw new Error(`unexpected request: ${method} ${String(input)}`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { calls, fetch: fetch as Fetch };
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers });
const failure = (status: number, code?: string, headers: Record<string, string> = {}) =>
  json(code ? { error: { code, message: "Bearer test-token was refused" } } : {}, status, headers);
const microsoftToken = (token = "test-token") =>
  json({ access_token: token, token_type: "Bearer", expires_in: 3599 });
const githubToken = (token = "test-id-token") => json({ value: token });
const site = (id = SITE_ID) => json({ id, webUrl: SITE });

/** A site opened with a client secret; `calls` holds only what came after opening. */
const opened = async (...answers: (Response | Error)[]) => {
  const fake = scripted(microsoftToken(), site(), ...answers);
  const sleeps: number[] = [];
  const ops = await openSite(fake.fetch, SECRET, SITE, {
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  fake.calls.length = 0;
  return { ops, calls: fake.calls, sleeps };
};

/** The Guide library of an opened site: found by listing, as the publisher finds it. */
const inLibrary = async (...answers: (Response | Error)[]) => {
  const found = await opened(json({ value: [LIBRARY] }), ...answers);
  await found.ops.libraries();
  found.calls.length = 0;
  return { ...found, drive: found.ops.drive("d1") };
};

const form = (call: Call | undefined) =>
  Object.fromEntries(new URLSearchParams(String(call?.body)));
const sent = (call: Call | undefined): unknown => JSON.parse(String(call?.body));
const leaks = (error: unknown) =>
  error instanceof Error &&
  CREDENTIALS.test(JSON.stringify({ ...error, message: error.message, stack: error.stack }));
const bad = (step: string, status: number) => (error: unknown) => {
  assert.ok(error instanceof GraphError);
  assert.equal(error.step, step);
  assert.equal(error.status, status);
  assert.equal(error.code, "badResponse");
  assert.equal(error.cause, undefined);
  return true;
};

test("GitHub's token is exchanged for Microsoft's", async () => {
  // A client secret beside GitHub's token is never sent.
  for (const credentials of [OIDC, { ...OIDC, clientSecret: "test-secret" }]) {
    const { calls, fetch } = scripted(githubToken(), microsoftToken());
    assert.equal(await graphToken(fetch, credentials), "test-token");
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.method, "GET");
    assert.equal(calls[0]?.url, GITHUB_TOKEN_URL);
    assert.equal(calls[0]?.headers.get("Authorization"), "bearer test-request-token");
    assert.equal(calls[1]?.method, "POST");
    assert.equal(calls[1]?.url, SIGN_IN);
    assert.equal(calls[1]?.headers.get("Content-Type"), "application/x-www-form-urlencoded");
    assert.equal(calls[1]?.headers.has("Authorization"), false);
    assert.deepEqual(form(calls[1]), {
      client_id: "test-client",
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
      client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      client_assertion: "test-id-token",
    });
  }
});

test("a client secret is used only when there's no GitHub token", async () => {
  const { calls, fetch } = scripted(microsoftToken());
  assert.equal(await graphToken(fetch, SECRET), "test-token");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.method, "POST");
  assert.equal(calls[0]?.url, SIGN_IN);
  assert.deepEqual(form(calls[0]), {
    client_id: "test-client",
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
    client_secret: "test-secret",
  });
});

test("missing credentials name the variable, never a value", () => {
  const named = (name: RegExp) => (error: unknown) =>
    error instanceof Error && name.test(error.message) && !/test-/.test(error.message);
  const ids = { AZURE_TENANT_ID: "test-tenant", AZURE_CLIENT_ID: "test-client" };
  const github = {
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.actions.test/idtoken?api-version=2.0",
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: "test-request-token",
  };
  assert.throws(() => credentialsFromEnv({}), named(/AZURE_TENANT_ID/));
  assert.throws(
    () => credentialsFromEnv({ AZURE_TENANT_ID: "test-tenant" }),
    named(/AZURE_CLIENT_ID/),
  );
  // GitHub leaves a secret it doesn't have empty.
  assert.throws(
    () => credentialsFromEnv({ ...ids, AZURE_TENANT_ID: "" }),
    named(/AZURE_TENANT_ID/),
  );
  for (const env of [
    ids,
    { ...ids, AZURE_CLIENT_SECRET: "" },
    { ...ids, ACTIONS_ID_TOKEN_REQUEST_URL: github.ACTIONS_ID_TOKEN_REQUEST_URL },
  ]) {
    assert.throws(
      () => credentialsFromEnv(env),
      (error: unknown) =>
        named(/`permissions: id-token: write`/)(error) &&
        error instanceof Error &&
        !/secret/i.test(error.message),
    );
  }
  assert.deepEqual(credentialsFromEnv({ ...ids, ...github, AZURE_CLIENT_SECRET: "test-secret" }), {
    tenantId: "test-tenant",
    clientId: "test-client",
    oidcRequestUrl: github.ACTIONS_ID_TOKEN_REQUEST_URL,
    oidcRequestToken: "test-request-token",
  });
  assert.deepEqual(credentialsFromEnv({ ...ids, AZURE_CLIENT_SECRET: "test-secret" }), {
    tenantId: "test-tenant",
    clientId: "test-client",
    clientSecret: "test-secret",
  });
});

test("an error never repeats a credential", async () => {
  const refused = () =>
    json(
      {
        error: "invalid_client",
        error_description: "AADSTS7000215: Invalid client secret provided: test-secret",
        error_codes: [7000215],
        test_assertion: "test-id-token test-request-token",
      },
      400,
    );
  for (const [credentials, answers] of [
    [SECRET, [refused()]],
    [OIDC, [githubToken(), refused()]],
  ] as const) {
    const { fetch } = scripted(...answers);
    await assert.rejects(graphToken(fetch, credentials), (error) => {
      assert.ok(error instanceof GraphError);
      assert.equal(error.status, 400);
      assert.equal(error.step, "Microsoft sign-in");
      assert.match(error.message, /AADSTS7000215/);
      assert.equal(leaks(error), false, error.message);
      return true;
    });
  }

  const github = scripted(json({ message: "test-request-token is not valid" }, 403));
  await assert.rejects(graphToken(github.fetch, OIDC), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 403);
    assert.equal(error.step, "GitHub's token");
    assert.equal(leaks(error), false, error.message);
    return true;
  });

  // Graph's own code comes back, never its message; a "code" that isn't one is left out.
  const { ops } = await opened(
    failure(403, "accessDenied"),
    json({ error: { code: "Bearer test-token", message: "test-token" } }, 400),
  );
  await assert.rejects(ops.libraries(), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 403);
    assert.match(error.message, /accessDenied/);
    assert.equal(leaks(error), false, error.message);
    return true;
  });
  await assert.rejects(ops.pages(), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 400);
    assert.equal(error.code, null);
    assert.equal(leaks(error), false, error.message);
    return true;
  });
});

test("a credential-shaped code is never repeated", async () => {
  // Fakes shaped like a service's code, so only redaction keeps them out.
  const secret: GraphCredentials = { ...SECRET, clientSecret: "testsecretvalue" };
  const shown = (error: unknown, value: string) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 400);
    assert.equal(error.code, "[redacted]");
    assert.equal(error.message.includes(value), false, error.message);
    assert.match(error.message, /\(\[redacted\]\)$/);
    return true;
  };
  const signIn = scripted(json({ error: "testsecretvalue" }, 400));
  await assert.rejects(graphToken(signIn.fetch, secret), (error) =>
    shown(error, "testsecretvalue"),
  );

  const github = { ...OIDC, oidcRequestToken: "testrequesttoken" };
  const asked = scripted(json({ error: "testrequesttoken" }, 400));
  await assert.rejects(graphToken(asked.fetch, github), (error) =>
    shown(error, "testrequesttoken"),
  );
  const exchanged = scripted(
    githubToken("testidtokenvalue"),
    json({ error: "testidtokenvalue" }, 400),
  );
  await assert.rejects(graphToken(exchanged.fetch, github), (error) =>
    shown(error, "testidtokenvalue"),
  );

  // The access token, the one it replaced, and the secret, all later in the run.
  const { fetch } = scripted(
    microsoftToken("testaccesstoken"),
    site(),
    failure(401, "InvalidAuthenticationToken"),
    microsoftToken("testnewtoken"),
    failure(400, "testaccesstoken"),
    failure(400, "testnewtoken"),
    failure(400, "testsecretvalue"),
  );
  const ops = await openSite(fetch, secret, SITE);
  for (const value of ["testaccesstoken", "testnewtoken", "testsecretvalue"]) {
    await assert.rejects(ops.pages(), (error) => shown(error, value));
  }
});

test("only the AADSTS number of a sign-in error is kept", async () => {
  const federated =
    "AADSTS70021: No matching federated identity record found for presented assertion. " +
    "Assertion Issuer: 'https://token.actions.githubusercontent.com'. Assertion Subject: " +
    "'repo:ACCESKenyaOrg@365297173/brand@1498590631:ref:refs/heads/main'. Trace ID: " +
    "trace-1 Correlation ID: correlation-1 Timestamp: 2026-12-20 10:17:00Z";
  for (const [error, description, message] of [
    ["invalid_request", federated, "Microsoft sign-in: HTTP 400 (invalid_request, AADSTS70021)"],
    // Seven digits: not cut to AADSTS700021, which is another error.
    [
      "invalid_client",
      "AADSTS7000215: Invalid client secret provided. Trace ID: trace-1",
      "Microsoft sign-in: HTTP 401 (invalid_client, AADSTS7000215)",
    ],
    ["invalid_client", "Trace ID: trace-1", "Microsoft sign-in: HTTP 401 (invalid_client)"],
  ]) {
    const status = error === "invalid_request" ? 400 : 401;
    const { fetch } = scripted(
      json(
        { error, error_description: description, error_codes: [70021], trace_id: "trace-1" },
        status,
      ),
    );
    await assert.rejects(graphToken(fetch, SECRET), (thrown) => {
      assert.ok(thrown instanceof GraphError);
      assert.equal(thrown.message, message);
      assert.equal(thrown.code, error);
      return true;
    });
  }

  // Only Microsoft's sign-in gives one: anywhere else, an AADSTS number is text, and left out,
  // even as a code.
  const github = scripted(
    json({ error: "invalid_request", error_description: federated }, 400),
    json({ error: "aadsts70021" }, 400),
  );
  for (const message of [
    "GitHub's token: HTTP 400 (invalid_request)",
    "GitHub's token: HTTP 400",
  ]) {
    await assert.rejects(graphToken(github.fetch, OIDC), (thrown) => {
      assert.ok(thrown instanceof GraphError);
      assert.equal(thrown.message, message);
      return true;
    });
  }
  const echoed = (code: string) =>
    json({ error: { code, message: federated }, error_description: federated }, 400);
  const { ops, drive } = await inLibrary(
    echoed("accessDenied"),
    json({ uploadUrl: UPLOAD_URL }),
    echoed("invalidRange"),
    echoed("AADSTS70021"),
  );
  for (const [message, call] of [
    ["list libraries: HTTP 400 (accessDenied)", () => ops.libraries()],
    [
      "upload Guide/a.txt: HTTP 400 (invalidRange)",
      () => drive.upload("a.txt", new Uint8Array(1), "fail"),
    ],
    ["list pages: HTTP 400", () => ops.pages()],
  ] as const) {
    await assert.rejects(call(), (thrown) => {
      assert.ok(thrown instanceof GraphError);
      assert.equal(thrown.message, message);
      return true;
    });
  }
});

test("a network failure names only a system code", async () => {
  const { drive } = await inLibrary(
    json({ uploadUrl: UPLOAD_URL }),
    new TypeError(`fetch failed: ${UPLOAD_URL}`, {
      cause: Object.assign(new Error(`read ECONNRESET ${UPLOAD_URL}`), { code: "ECONNRESET" }),
    }),
    new TypeError("fetch failed", {
      cause: Object.assign(new Error(`socket closed ${UPLOAD_URL}`), { code: "UND_ERR_SOCKET" }),
    }),
  );
  await assert.rejects(drive.upload("a.txt", new Uint8Array(1), "fail"), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 0);
    assert.equal(error.code, "network");
    assert.equal(error.message, "upload Guide/a.txt: no answer (network, ECONNRESET)");
    assert.equal(error.cause, undefined);
    assert.equal(leaks(error), false, error.message);
    return true;
  });
  // A code that isn't a system one is left out.
  await assert.rejects(drive.exists("a.txt"), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.message, "check Guide/a.txt: no answer (network)");
    return true;
  });
});

test("an answer that isn't what the step needs keeps its status", async () => {
  const unparsed = scripted(microsoftToken(), new Response("{", { status: 200 }));
  await assert.rejects(openSite(unparsed.fetch, SECRET, SITE), bad("open site", 200));
  const noAddress = scripted(microsoftToken(), json({ id: SITE_ID }));
  await assert.rejects(openSite(noAddress.fetch, SECRET, SITE), bad("open site", 200));
  const noToken = scripted(json({ token_type: "Bearer" }));
  await assert.rejects(graphToken(noToken.fetch, SECRET), bad("Microsoft sign-in", 200));

  const { ops } = await opened(
    json({ value: "not a list" }),
    json({ value: [{ id: "d1", name: "Guide" }] }),
    json({ displayName: "Guide" }, 201),
    json({ id: "list-1" }, 201),
    json({ name: "Guide" }),
    json({ value: [{ id: "page-1", description: "" }] }),
    json({ value: [{ id: "page-1", name: "brand-home.aspx", description: 5 }] }),
    json({ name: "brand-home.aspx" }, 201),
  );
  await assert.rejects(ops.libraries(), bad("list libraries", 200));
  await assert.rejects(ops.libraries(), bad("list libraries", 200));
  await assert.rejects(ops.createLibrary("Guide"), bad("create library Guide", 201));
  await assert.rejects(ops.createLibrary("Guide"), bad("create library Guide", 200));
  await assert.rejects(ops.pages(), bad("list pages", 200));
  await assert.rejects(ops.pages(), bad("list pages", 200));
  await assert.rejects(
    ops.createPage({ name: "brand-home.aspx" }),
    bad("create page brand-home.aspx", 201),
  );

  const { drive } = await inLibrary(
    json({ uploadUrl: "http://acceskenya.sharepoint.com/upload" }),
    json({ value: "not a list" }),
    json({ name: "logo.svg" }),
    json({ webUrl: `${SITE}/Guide/logo.svg` }),
    json({ webUrl: "http://acceskenya.sharepoint.com/Guide/logo.svg", sharepointIds: IDS }),
  );
  await assert.rejects(
    drive.upload("a.txt", new Uint8Array(1), "fail"),
    bad("upload Guide/a.txt", 200),
  );
  await assert.rejects(drive.hasItems(), bad("check Guide", 200));
  await assert.rejects(drive.exists("logo.svg"), bad("check Guide/logo.svg", 200));
  await assert.rejects(drive.fileInfo("logo.svg"), bad("check Guide/logo.svg", 200));
  await assert.rejects(drive.fileInfo("logo.svg"), bad("check Guide/logo.svg", 200));
});

test("an ID that could end an address is refused", async () => {
  const early = scripted(microsoftToken(), json({ id: "a/b", webUrl: SITE }));
  await assert.rejects(openSite(early.fetch, SECRET, SITE), bad("open site", 200));

  const { ops } = await opened(
    json({ value: [{ id: "a?b", name: "Guide", webUrl: `${SITE}/Guide` }] }),
    json({ id: "a#b" }, 201),
    json({ id: "a%2Fb" }, 201),
    json({ value: [{ id: "a b", name: "brand-home.aspx", description: "" }] }),
    json({ id: "a/b" }, 201),
  );
  await assert.rejects(ops.libraries(), bad("list libraries", 200));
  await assert.rejects(ops.createLibrary("Guide"), bad("create library Guide", 201));
  await assert.rejects(ops.createLibrary("Guide"), bad("create library Guide", 201));
  await assert.rejects(ops.pages(), bad("list pages", 200));
  await assert.rejects(
    ops.createPage({ name: "brand-home.aspx" }),
    bad("create page brand-home.aspx", 201),
  );
});

test("a body that breaks off keeps its status", async () => {
  const breaking = (status = 200) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"error":'));
          controller.error(new Error(`connection reset: ${UPLOAD_URL}`));
        },
      }),
      { status },
    );
  const interrupted = (message: string) => (error: unknown) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.message, message);
    assert.equal(error.code, "interrupted");
    assert.equal(error.cause, undefined);
    return true;
  };
  const { ops } = await opened(
    breaking(),
    // An error's body too, after the last retry as much as at once.
    breaking(400),
    ...[1, 2, 3, 4, 5].map(() => failure(503)),
    breaking(503),
  );
  await assert.rejects(ops.libraries(), interrupted("list libraries: HTTP 200 (interrupted)"));
  await assert.rejects(ops.pages(), interrupted("list pages: HTTP 400 (interrupted)"));
  await assert.rejects(ops.libraries(), interrupted("list libraries: HTTP 503 (interrupted)"));

  const signIn = scripted(breaking(400));
  await assert.rejects(
    graphToken(signIn.fetch, SECRET),
    interrupted("Microsoft sign-in: HTTP 400 (interrupted)"),
  );
});

test("a site's address", () => {
  assert.equal(siteAddress(SITE), "acceskenya.sharepoint.com:/sites/BrandGuide");
  assert.equal(siteAddress(`${SITE}/`), "acceskenya.sharepoint.com:/sites/BrandGuide");
  assert.equal(
    siteAddress("https://acceskenya.sharepoint.com/teams/x"),
    "acceskenya.sharepoint.com:/teams/x",
  );
  for (const wrong of [
    "http://acceskenya.sharepoint.com/sites/BrandGuide",
    `${SITE}/Shared%20Documents/notes.docx`,
    "https://acceskenya.sharepoint.com/:w:/r/sites/BrandGuide/_layouts/15/Doc.aspx?sourcedoc=x",
    "https://example.com/sites/BrandGuide",
    "https://acceskenya.sharepoint.com.example.com/sites/BrandGuide",
    "https://acceskenya.sharepoint.com/",
    `${SITE}?web=1`,
    "https://user:test-secret" + "@acceskenya.sharepoint.com/sites/BrandGuide",
    "BrandGuide",
  ]) {
    assert.throws(
      () => siteAddress(wrong),
      (error) => error instanceof Error && !/test-secret/.test(error.message),
      wrong,
    );
  }
});

test("every part of a path is escaped", () => {
  assert.equal(
    itemUrl("d1", "Brand templates/a#b%c.potx", "/content"),
    `${GRAPH}/drives/d1/root:/Brand%20templates/a%23b%25c.potx:/content`,
  );
  // A colon would end Graph's path, a question mark start a query.
  assert.equal(
    itemUrl("d1", "svg/it's (1)?:x+y&z.svg"),
    `${GRAPH}/drives/d1/root:/svg/it%27s%20%281%29%3F%3Ax%2By%26z.svg`,
  );
  assert.equal(itemUrl("d1", "", "/children"), `${GRAPH}/drives/d1/root/children`);
  for (const wrong of ["a/../b", "./a", "..", "a//b", "/a", "a/"]) {
    assert.throws(() => itemUrl("d1", wrong), Error, wrong);
  }
});

test("opening the site", async () => {
  const { calls, fetch } = scripted(microsoftToken(), site());
  const ops = await openSite(fetch, SECRET, `${SITE}/`);
  assert.equal(ops.webUrl, SITE);
  assert.deepEqual(
    calls.slice(1).map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      [
        "GET",
        `${GRAPH}/sites/acceskenya.sharepoint.com:/sites/BrandGuide?$select=id,webUrl`,
        "Bearer test-token",
      ],
    ],
  );

  // A site address that isn't one is refused before anything is sent.
  const early = scripted();
  await assert.rejects(openSite(early.fetch, SECRET, "https://example.com/sites/x"));
  assert.equal(early.calls.length, 0);
});

test("lists the site's libraries, following every page of the answer", async () => {
  const next = `${GRAPH}/sites/${SITE_ID}/drives?$select=id,name,webUrl&$skiptoken=p2`;
  const { ops, calls } = await opened(
    json({
      value: [{ id: "d1", name: "Logos", webUrl: `${SITE}/Logos` }],
      "@odata.nextLink": next,
    }),
    json({
      value: [
        { id: "d2", name: "Templates", webUrl: `${SITE}/Templates` },
        { id: "d3", name: "Documents", webUrl: `${SITE}/Shared%20Documents` },
      ],
    }),
    json({ value: [], "@odata.nextLink": "https://elsewhere.test/next" }),
  );
  assert.deepEqual(await ops.libraries(), [
    { driveId: "d1", name: "Logos", webUrl: `${SITE}/Logos` },
    { driveId: "d2", name: "Templates", webUrl: `${SITE}/Templates` },
    { driveId: "d3", name: "Documents", webUrl: `${SITE}/Shared%20Documents` },
  ]);
  assert.deepEqual(
    calls.map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      ["GET", `${GRAPH}/sites/${SITE_ID}/drives?$select=id,name,webUrl`, "Bearer test-token"],
      ["GET", next, "Bearer test-token"],
    ],
  );

  // The token never goes anywhere but Graph.
  await assert.rejects(ops.libraries(), bad("list libraries", 200));
  assert.equal(calls.length, 3);
});

test("creates a document library, then finds its drive", async () => {
  const { ops, calls } = await opened(
    json({ id: "list-1", displayName: "Guide", list: { template: "documentLibrary" } }, 201),
    json(LIBRARY),
  );
  assert.deepEqual(await ops.createLibrary("Guide"), {
    driveId: "d1",
    name: "Guide",
    webUrl: `${SITE}/Guide`,
  });
  assert.deepEqual(
    calls.map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      ["POST", `${GRAPH}/sites/${SITE_ID}/lists`, "Bearer test-token"],
      [
        "GET",
        `${GRAPH}/sites/${SITE_ID}/lists/list-1/drive?$select=id,name,webUrl`,
        "Bearer test-token",
      ],
    ],
  );
  assert.equal(calls[0]?.headers.get("Content-Type"), "application/json");
  assert.deepEqual(sent(calls[0]), {
    displayName: "Guide",
    list: { template: "documentLibrary" },
  });
  // The new library's operations are ready, without listing the site again.
  assert.doesNotThrow(() => ops.drive("d1"));

  const refused = await opened(failure(403, "accessDenied"));
  await assert.rejects(
    refused.ops.createLibrary("Guide"),
    (error) =>
      error instanceof GraphError &&
      error.message === "create library Guide: HTTP 403 (accessDenied)",
  );
});

test("operations are only for a library the client has listed or created", async () => {
  const { ops, calls } = await opened();
  assert.throws(
    () => ops.drive("d9"),
    (error) => error instanceof Error && !error.message.includes("d9"),
  );
  assert.equal(calls.length, 0);
});

test("checks whether a file exists, and whether a library holds anything", async () => {
  const { drive, calls } = await inLibrary(
    json({ name: "logo.svg", size: 5, file: {} }),
    failure(404, "itemNotFound"),
    failure(403, "accessDenied"),
    json({ value: [{ name: "svg" }] }),
    json({ value: [] }),
    failure(403, "accessDenied"),
  );
  assert.equal(await drive.exists("svg/the logo.svg"), true);
  assert.equal(await drive.exists("svg/missing.svg"), false);
  // Only a 404 means "not there".
  await assert.rejects(
    drive.exists("svg/other.svg"),
    (error) =>
      error instanceof GraphError &&
      error.message === "check Guide/svg/other.svg: HTTP 403 (accessDenied)",
  );
  assert.equal(await drive.hasItems(), true);
  assert.equal(await drive.hasItems(), false);
  await assert.rejects(
    drive.hasItems(),
    (error) =>
      error instanceof GraphError && error.message === "check Guide: HTTP 403 (accessDenied)",
  );
  assert.deepEqual(
    calls.map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      [
        "GET",
        `${GRAPH}/drives/d1/root:/svg/the%20logo.svg?$select=name,size,folder`,
        "Bearer test-token",
      ],
      [
        "GET",
        `${GRAPH}/drives/d1/root:/svg/missing.svg?$select=name,size,folder`,
        "Bearer test-token",
      ],
      [
        "GET",
        `${GRAPH}/drives/d1/root:/svg/other.svg?$select=name,size,folder`,
        "Bearer test-token",
      ],
      ["GET", `${GRAPH}/drives/d1/root/children?$top=1`, "Bearer test-token"],
      ["GET", `${GRAPH}/drives/d1/root/children?$top=1`, "Bearer test-token"],
      ["GET", `${GRAPH}/drives/d1/root/children?$top=1`, "Bearer test-token"],
    ],
  );
});

test("reads a file's SharePoint IDs and address", async () => {
  const { drive, calls } = await inLibrary(
    json({ webUrl: `${SITE}/Guide/svg/logo.svg`, sharepointIds: IDS }),
    json({ webUrl: `${SITE}/Guide/svg/logo.svg`, sharepointIds: { ...IDS, webId: "" } }),
    json({ webUrl: `${SITE}/Guide/svg/logo.svg` }),
    failure(404, "itemNotFound"),
  );
  assert.deepEqual(await drive.fileInfo("svg/logo.svg"), {
    webUrl: `${SITE}/Guide/svg/logo.svg`,
    siteId: "sp-site-1",
    webId: "sp-web-1",
    listId: "sp-list-1",
    listItemUniqueId: "sp-item-1",
  });
  assert.equal(calls[0]?.method, "GET");
  assert.equal(calls[0]?.url, `${GRAPH}/drives/d1/root:/svg/logo.svg?$select=webUrl,sharepointIds`);
  assert.equal(calls[0]?.headers.get("Authorization"), "Bearer test-token");

  await assert.rejects(drive.fileInfo("svg/logo.svg"), bad("check Guide/svg/logo.svg", 200));
  await assert.rejects(drive.fileInfo("svg/logo.svg"), bad("check Guide/svg/logo.svg", 200));
  await assert.rejects(
    drive.fileInfo("svg/nothing.svg"),
    (error) => error instanceof GraphError && error.status === 404,
  );
});

test("lists pages, following every page of the answer", async () => {
  const next = `${GRAPH}/sites/${SITE_ID}/pages/microsoft.graph.sitePage?$select=id,name,description&$skiptoken=p2`;
  const { ops, calls } = await opened(
    json({
      value: [{ id: "page-1", name: "brand-home.aspx", description: "Published from GitHub" }],
      "@odata.nextLink": next,
    }),
    json({
      value: [
        { id: "page-2", name: "Home.aspx", description: null },
        { id: "page-3", name: "News.aspx" },
      ],
    }),
  );
  assert.deepEqual(await ops.pages(), [
    { id: "page-1", name: "brand-home.aspx", description: "Published from GitHub" },
    { id: "page-2", name: "Home.aspx", description: "" },
    { id: "page-3", name: "News.aspx", description: "" },
  ]);
  assert.deepEqual(
    calls.map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      [
        "GET",
        `${GRAPH}/sites/${SITE_ID}/pages/microsoft.graph.sitePage?$select=id,name,description`,
        "Bearer test-token",
      ],
      ["GET", next, "Bearer test-token"],
    ],
  );
});

test("creates, updates and publishes a page at Graph's addresses", async () => {
  const body = {
    "@odata.type": "#microsoft.graph.sitePage",
    name: "brand-logo.aspx",
    title: "Logo",
  };
  const update = { "@odata.type": "#microsoft.graph.sitePage", title: "Logo" };
  const { ops, calls } = await opened(
    json({ value: [{ id: "page-1", name: "brand-home.aspx", description: "" }] }),
    json({ id: "page-2", name: "brand-logo.aspx" }, 201),
    json({ id: "page-1" }),
    new Response(null, { status: 204 }),
    new Response(null, { status: 204 }),
  );
  await ops.pages();
  assert.equal(await ops.createPage(body), "page-2");
  await ops.updatePage("page-1", update);
  await ops.publishPage("page-2");
  await ops.publishPage("page-1");
  const pages = `${GRAPH}/sites/${SITE_ID}/pages`;
  assert.deepEqual(
    calls.slice(1).map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      ["POST", pages, "Bearer test-token"],
      ["PATCH", `${pages}/page-1/microsoft.graph.sitePage`, "Bearer test-token"],
      ["POST", `${pages}/page-2/microsoft.graph.sitePage/publish`, "Bearer test-token"],
      ["POST", `${pages}/page-1/microsoft.graph.sitePage/publish`, "Bearer test-token"],
    ],
  );
  assert.equal(calls[1]?.headers.get("Content-Type"), "application/json");
  assert.deepEqual(sent(calls[1]), body);
  assert.equal(calls[2]?.headers.get("Content-Type"), "application/json");
  assert.deepEqual(sent(calls[2]), update);
  assert.equal(calls[3]?.body, undefined);

  // A page the client hasn't listed or created isn't touched.
  for (const act of [() => ops.updatePage("page-9", update), () => ops.publishPage("page-9")]) {
    await assert.rejects(
      act(),
      (error) => error instanceof Error && !error.message.includes("page-9"),
    );
  }
  assert.equal(calls.length, 5);
  await assert.rejects(ops.createPage({ title: "No name" }));
  assert.equal(calls.length, 5);
});

test("a refusal names the step and its status, and no credential", async () => {
  const { ops, calls } = await opened(
    failure(403, "accessDenied"),
    json({ id: "page-1" }, 201),
    failure(403, "accessDenied"),
    failure(409, "nameAlreadyExists"),
  );
  await assert.rejects(ops.createPage({ name: "brand-home.aspx" }), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.step, "create page brand-home.aspx");
    assert.equal(error.status, 403);
    assert.equal(error.code, "accessDenied");
    assert.equal(error.message, "create page brand-home.aspx: HTTP 403 (accessDenied)");
    assert.equal(leaks(error), false, error.message);
    return true;
  });
  await ops.createPage({ name: "brand-home.aspx" });
  await assert.rejects(
    ops.updatePage("page-1", {}),
    (error) =>
      error instanceof GraphError &&
      error.message === "update page brand-home.aspx: HTTP 403 (accessDenied)",
  );
  await assert.rejects(
    ops.publishPage("page-1"),
    (error) =>
      error instanceof GraphError &&
      error.message === "publish page brand-home.aspx: HTTP 409 (nameAlreadyExists)",
  );
  assert.equal(calls.length, 4);
});

test("a folder is never replaced", async () => {
  const { drive, calls } = await inLibrary(
    failure(409, "nameAlreadyExists"),
    json({ name: "images", size: 5, folder: { childCount: 1 } }),
    json({ name: "logos", size: 0, folder: {} }, 201),
    json({ name: "svg", size: 0, folder: {} }, 201),
    json({ name: "small", size: 0, folder: {} }, 201),
  );
  await drive.ensureFolder("images/logos/svg");
  assert.deepEqual(
    calls.map((call) => [call.method, call.url]),
    [
      ["POST", `${GRAPH}/drives/d1/root/children`],
      ["GET", `${GRAPH}/drives/d1/root:/images?$select=name,size,folder`],
      ["POST", `${GRAPH}/drives/d1/root:/images:/children`],
      ["POST", `${GRAPH}/drives/d1/root:/images/logos:/children`],
    ],
  );
  assert.deepEqual(sent(calls[0]), {
    name: "images",
    folder: {},
    "@microsoft.graph.conflictBehavior": "fail",
  });
  assert.equal(calls[0]?.headers.get("Content-Type"), "application/json");
  for (const call of calls.filter((c) => c.method === "POST")) {
    assert.equal(
      (sent(call) as Record<string, unknown>)["@microsoft.graph.conflictBehavior"],
      "fail",
    );
  }
  // Folders already made or found aren't asked for again.
  await drive.ensureFolder("images/logos/svg/small");
  assert.deepEqual(
    calls.slice(4).map((call) => [call.method, call.url]),
    [["POST", `${GRAPH}/drives/d1/root:/images/logos/svg:/children`]],
  );

  // A file of the folder's name isn't a folder.
  const file = await inLibrary(
    failure(409, "nameAlreadyExists"),
    json({ name: "images", size: 3, file: {} }),
  );
  await assert.rejects(
    file.drive.ensureFolder("images"),
    (error) => error instanceof GraphError && error.status === 409,
  );

  const refused = await inLibrary(failure(403, "accessDenied"));
  await assert.rejects(
    refused.drive.ensureFolder("images/logos"),
    (error) =>
      error instanceof GraphError &&
      error.message === "create folder Guide/images: HTTP 403 (accessDenied)",
  );
  await assert.rejects(refused.drive.ensureFolder("a//b"), Error);
});

test("a large file goes up in 10 MiB parts", async () => {
  const total = 26_214_400;
  const bytes = new Uint8Array(total);
  bytes[0] = 1;
  bytes[CHUNK_BYTES] = 2;
  bytes[2 * CHUNK_BYTES] = 3;
  const { drive, calls } = await inLibrary(
    json({ uploadUrl: UPLOAD_URL, expirationDateTime: "2026-12-21T00:00:00Z" }),
    json({ nextExpectedRanges: ["10485760-"] }, 202),
    json({ nextExpectedRanges: ["20971520-"] }, 202),
    json({ name: "big.bin", size: total, file: {} }, 201),
  );
  assert.deepEqual(await drive.upload("pdf/big.bin", bytes, "fail"), {
    name: "big.bin",
    isFolder: false,
    size: total,
  });
  assert.equal(calls[0]?.method, "POST");
  assert.equal(calls[0]?.url, `${GRAPH}/drives/d1/root:/pdf/big.bin:/createUploadSession`);
  assert.equal(calls[0]?.headers.get("Authorization"), "Bearer test-token");
  assert.deepEqual(sent(calls[0]), { item: { "@microsoft.graph.conflictBehavior": "fail" } });
  assert.deepEqual(
    calls.slice(1).map((call) => {
      const body = call.body instanceof Uint8Array ? call.body : new Uint8Array();
      return [
        call.method,
        call.url,
        call.headers.get("Content-Range"),
        call.headers.has("Authorization"),
        body.byteLength,
        body[0],
      ];
    }),
    [
      ["PUT", UPLOAD_URL, "bytes 0-10485759/26214400", false, 10_485_760, 1],
      ["PUT", UPLOAD_URL, "bytes 10485760-20971519/26214400", false, 10_485_760, 2],
      ["PUT", UPLOAD_URL, "bytes 20971520-26214399/26214400", false, 5_242_880, 3],
    ],
  );

  const short = await inLibrary(
    json({ uploadUrl: UPLOAD_URL }),
    json({ nextExpectedRanges: ["10485760-"] }, 202),
    json({ nextExpectedRanges: ["20971520-"] }, 202),
    json({ name: "big.bin", size: total - 1, file: {} }, 201),
  );
  await assert.rejects(short.drive.upload("pdf/big.bin", bytes, "fail"), (error) => {
    assert.ok(error instanceof GraphError);
    assert.equal(error.status, 201);
    assert.equal(error.code, "badResponse");
    assert.match(error.message, /26214399 bytes of 26214400/);
    return true;
  });
});

test("an upload SharePoint may change takes the stored size, but still needs the item", async () => {
  const sentBytes = new Uint8Array(30_419);
  const stored = () => json({ name: "ACCES presentation.potx", size: 31_002, file: {} }, 201);
  const strict = await inLibrary(json({ uploadUrl: UPLOAD_URL }), stored());
  await assert.rejects(
    strict.drive.upload("ACCES presentation.potx", sentBytes, "replace"),
    (error) => {
      assert.ok(error instanceof GraphError);
      assert.equal(error.code, "badResponse");
      assert.match(error.message, /31002 bytes of 30419/);
      return true;
    },
  );

  const { drive } = await inLibrary(json({ uploadUrl: UPLOAD_URL }), stored());
  const options = { sharePointMayChange: true } as const;
  assert.deepEqual(await drive.upload("ACCES presentation.potx", sentBytes, "replace", options), {
    name: "ACCES presentation.potx",
    isFolder: false,
    size: 31_002,
  });

  const notAnItem = await inLibrary(json({ uploadUrl: UPLOAD_URL }), json({}, 201));
  await assert.rejects(
    notAnItem.drive.upload("ACCES presentation.potx", sentBytes, "replace", options),
    (error) => error instanceof GraphError && error.code === "badResponse" && error.status === 201,
  );

  // Without a size to compare, the answer must at least be a file.
  const folder = await inLibrary(
    json({ uploadUrl: UPLOAD_URL }),
    json({ name: "g.potx", size: 30_419, folder: { childCount: 0 } }, 201),
  );
  await assert.rejects(
    folder.drive.upload("ACCES presentation.potx", sentBytes, "replace", options),
    (error) => error instanceof GraphError && error.code === "badResponse" && error.status === 201,
  );
});

test("an empty file goes up whole", async () => {
  const { drive, calls } = await inLibrary(json({ name: "empty.txt", size: 0, file: {} }, 201));
  assert.deepEqual(await drive.upload("notes/empty.txt", new Uint8Array(), "fail"), {
    name: "empty.txt",
    isFolder: false,
    size: 0,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.method, "PUT");
  assert.equal(
    calls[0]?.url,
    `${GRAPH}/drives/d1/root:/notes/empty.txt:/content?@microsoft.graph.conflictBehavior=fail`,
  );
  assert.equal(calls[0]?.headers.get("Authorization"), "Bearer test-token");
});

test("replace is asked for by name", async () => {
  const { drive, calls } = await inLibrary(
    json({ uploadUrl: UPLOAD_URL }),
    json({ name: "ACCES letterhead.dotx", size: 5, file: {} }, 200),
    json({ name: "empty.txt", size: 0, file: {} }, 200),
  );
  await drive.upload("Letter heads/ACCES letterhead.dotx", new Uint8Array(5), "replace");
  assert.equal(
    calls[0]?.url,
    `${GRAPH}/drives/d1/root:/Letter%20heads/ACCES%20letterhead.dotx:/createUploadSession`,
  );
  assert.deepEqual(sent(calls[0]), { item: { "@microsoft.graph.conflictBehavior": "replace" } });
  // A small file still goes through the session, in one part.
  assert.equal(calls[1]?.headers.get("Content-Range"), "bytes 0-4/5");
  await drive.upload("Letter heads/empty.txt", new Uint8Array(), "replace");
  assert.equal(
    calls[2]?.url,
    `${GRAPH}/drives/d1/root:/Letter%20heads/empty.txt:/content?@microsoft.graph.conflictBehavior=replace`,
  );
  await assert.rejects(drive.upload("a/../b", new Uint8Array(1), "replace"), Error);
});

test("SharePoint is given the time it asks for", async () => {
  const asked = await opened(
    failure(429, "activityLimitReached", { "Retry-After": "2" }),
    json({ value: [] }),
  );
  assert.deepEqual(await asked.ops.libraries(), []);
  assert.deepEqual(asked.sleeps, [2000]);
  assert.equal(asked.calls.length, 2);

  const busy = await opened(...[1, 2, 3, 4, 5].map(() => failure(503)), json({ value: [] }));
  assert.deepEqual(await busy.ops.libraries(), []);
  assert.deepEqual(busy.sleeps, [1000, 2000, 4000, 8000, 16000]);

  const down = await opened(...[1, 2, 3, 4, 5, 6].map(() => failure(503, "serviceNotAvailable")));
  await assert.rejects(
    down.ops.libraries(),
    (error) => error instanceof GraphError && error.status === 503,
  );
  assert.equal(down.calls.length, 6);
  assert.deepEqual(down.sleeps, [1000, 2000, 4000, 8000, 16000]);

  // A 504 too; a wait is never more than a minute; an upload's part is sent again, still unsigned.
  const parts = await inLibrary(
    json({ uploadUrl: UPLOAD_URL }),
    failure(504, undefined, { "Retry-After": "120" }),
    json({ name: "a.txt", size: 1, file: {} }, 201),
  );
  await parts.drive.upload("a.txt", new Uint8Array(1), "fail");
  assert.deepEqual(parts.sleeps, [60_000]);
  assert.deepEqual(
    parts.calls
      .slice(1)
      .map((call) => [
        call.url,
        call.headers.get("Content-Range"),
        call.headers.has("Authorization"),
      ]),
    [
      [UPLOAD_URL, "bytes 0-0/1", false],
      [UPLOAD_URL, "bytes 0-0/1", false],
    ],
  );
});

test("a token that expires mid-run is renewed once", async () => {
  const drives = `${GRAPH}/sites/${SITE_ID}/drives?$select=id,name,webUrl`;
  const { calls, fetch } = scripted(
    githubToken(),
    microsoftToken(),
    site(),
    failure(401, "InvalidAuthenticationToken"),
    githubToken("test-id-token-2"),
    microsoftToken("test-token-2"),
    json({ value: [] }),
    json({ value: [] }),
    failure(401, "InvalidAuthenticationToken"),
    githubToken("test-id-token-3"),
    microsoftToken("test-token-3"),
    failure(401, "InvalidAuthenticationToken"),
  );
  const ops = await openSite(fetch, OIDC, SITE, { sleep: async () => {} });
  calls.length = 0;

  assert.deepEqual(await ops.libraries(), []);
  assert.deepEqual(
    calls.map((call) => [call.method, call.url, call.headers.get("Authorization")]),
    [
      ["GET", drives, "Bearer test-token"],
      ["GET", GITHUB_TOKEN_URL, "bearer test-request-token"],
      ["POST", SIGN_IN, null],
      ["GET", drives, "Bearer test-token-2"],
    ],
  );
  assert.equal(form(calls[2]).client_assertion, "test-id-token-2");

  // The new token is kept.
  assert.deepEqual(await ops.libraries(), []);
  assert.equal(calls[4]?.headers.get("Authorization"), "Bearer test-token-2");

  // A second 401 in a row isn't retried.
  await assert.rejects(
    ops.libraries(),
    (error) => error instanceof GraphError && error.status === 401,
  );
  assert.equal(calls.length, 9);
});

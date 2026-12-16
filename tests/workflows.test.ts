// The workflows, read as text (there's no YAML package): pins, permissions, time limits, who gets
// GitHub's sign-in token, the Microsoft values and the right to write the repository, and the
// scripts, which take every value from `env:` and never expand an expression. The reader knows the
// forms these workflows use; a form it can't read fails the check rather than slip by.
import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { credentialsFromEnv } from "../scripts/graph.ts";

const ROOT = join(import.meta.dirname, "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const INSTALL = /\b(?:npm|npx|pnpm|yarn|corepack|bun)\b/;
const DIGEST = "sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667";
// Built in parts, so these don't read as template placeholders.
const expr = (body: string) => ["$", "{{ ", body, " }}"].join("");
const RELEASE_IF =
  "(github.event_name == 'push' || github.event_name == 'workflow_dispatch') && " +
  "github.ref == 'refs/heads/main'";
const PUBLISH_IF = `${RELEASE_IF} && vars.SHAREPOINT_SITE_URL != ''`;

interface Workflow {
  file: string;
  lines: string[];
}

/** Every workflow, as its lines; the three this repository has are among them. */
async function workflows(): Promise<Workflow[]> {
  const files = (await readdir(WORKFLOWS)).filter((file) => file.endsWith(".yml")).sort();
  for (const file of ["brand.yml", "checks.yml", "workflow-lint.yml"]) {
    assert.ok(files.includes(file), file);
  }
  return Promise.all(
    files.map(async (file) => ({
      file,
      lines: (await readFile(join(WORKFLOWS, file), "utf8")).split(/\r?\n/),
    })),
  );
}

async function workflowNamed(file: string): Promise<Workflow> {
  const found = (await workflows()).find((one) => one.file === file);
  assert.ok(found !== undefined, file);
  return found;
}

const indentOf = (line: string) => line.length - line.trimStart().length;
const isContent = (line: string) => line.trim() !== "" && !line.trimStart().startsWith("#");
/** A key's line without its comment: `jobs: # all of them` is `jobs:`. Only for keys. */
const bare = (line: string) => line.replace(/\s+#.*$/, "").trimEnd();

/** The lines nested under the one at `index`: up to the next at `keyIndent` (its own) or less. */
function under(lines: string[], index: number, keyIndent = indentOf(lines[index] ?? "")): string[] {
  const nested: string[] = [];
  for (const line of lines.slice(index + 1)) {
    if (isContent(line) && indentOf(line) <= keyIndent) break;
    nested.push(line);
  }
  return nested;
}

const RUN = /^(\s*)(?:-(\s+))?run:(?:\s+(.*))?$/;
// A `run` key the reader doesn't take: quoted, spaced before its colon, or in a flow mapping.
const OTHER_RUN = /^\s*(?:-\s+)?(?:"run"|'run'|run\s+):|[{,]\s*["']?run["']?\s*:/;
// A literal block, with a chomping indicator or a comment at most.
const LITERAL = /^\|[-+]?(?:\s+#.*)?$/;
// Not one line's script: a folded block, a block with an indentation indicator, an alias, an
// anchor or a tag.
const NOT_ONE_LINE = /^[|>*&!]/;

/**
 * Each `run:` script: a one-line value, or a `|` block's lines, by indentation. Any other form (a
 * value continued on the next line, a folded block, an alias, a run key it can't read) fails.
 */
function scripts(lines: string[], where = "a workflow"): string[] {
  const found: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!isContent(line)) continue;
    const match = RUN.exec(line);
    if (match === null) {
      if (OTHER_RUN.test(line))
        assert.fail(`${where}: a run: the check can't read: ${line.trim()}`);
      continue;
    }
    // On a `- run:` line, the key is in from the dash by the dash and the space after it.
    const keyIndent = (match[1] ?? "").length + (match[2] === undefined ? 0 : 1 + match[2].length);
    const value = (match[3] ?? "").trim();
    const nested = under(lines, index, keyIndent);
    if (LITERAL.test(value)) {
      found.push(nested.join("\n"));
      index += nested.length;
      continue;
    }
    if (NOT_ONE_LINE.test(value) || nested.some(isContent)) {
      assert.fail(`${where}: a run: that isn't one line or a | block: ${line.trim()}`);
    }
    found.push(value);
  }
  return found;
}

/** Each job's lines, by its ID: the keys two in under `jobs:`. Anything else there fails. */
function jobs(lines: string[], where = "a workflow"): Map<string, string[]> {
  const start = lines.findIndex((line) => bare(line) === "jobs:");
  assert.notEqual(start, -1, `${where} has jobs`);
  const body = under(lines, start);
  const found = new Map<string, string[]>();
  body.forEach((line, index) => {
    if (!isContent(line) || indentOf(line) > 2) return;
    const id = /^ {2}([A-Za-z_][A-Za-z0-9_-]*):$/.exec(bare(line))?.[1];
    if (id === undefined) assert.fail(`${where}: a job the check can't read: ${line.trim()}`);
    found.set(id, under(body, index));
  });
  assert.ok(found.size > 0, `${where} has jobs`);
  return found;
}

function jobNamed(workflow: Workflow, id: string): string[] {
  const job = jobs(workflow.lines, workflow.file).get(id);
  assert.ok(job !== undefined, `${workflow.file} has a job ${id}`);
  return job;
}

/** A job's own key (`if`, `needs`, `timeout-minutes`): its value, without a comment. */
function jobKey(job: string[], key: string): string | undefined {
  for (const line of job) {
    const match = /^ {4}([A-Za-z-]+):(.*)$/.exec(line);
    if (match?.[1] === key) return (match[2] ?? "").replace(/\s#.*$/, "").trim();
  }
  return undefined;
}

/** What a job asks for under `permissions:`, as written; an inline form fails. */
function permissionsOf(job: string[], where: string): string[] {
  const at = job.findIndex((line) => /^ {4}permissions:/.test(line));
  assert.notEqual(at, -1, `${where} asks for its permissions`);
  assert.equal(jobKey(job, "permissions"), "", `${where}: permissions the check can't read`);
  return under(job, at)
    .filter(isContent)
    .map((line) => bare(line).trim());
}

// A list item's dash: followed by whitespace, or by nothing.
const DASH = /^\s*-(\s|$)/;

/**
 * Each step of a job, as its lines: from its dash under `steps:` to the next. A step written as a
 * flow mapping (`- { uses: … }`) fails.
 */
function steps(job: string[], where = "a job"): string[][] {
  const start = job.findIndex((line) => /^\s*steps:$/.test(bare(line)));
  if (start === -1) return [];
  const list = under(job, start);
  const first = list.find(isContent);
  if (first === undefined || !DASH.test(first)) {
    assert.fail(`${where}: steps the check can't read`);
  }
  const dash = indentOf(first);
  const found = list.flatMap((line, index) =>
    DASH.test(line) && indentOf(line) === dash ? [[line, ...under(list, index)]] : [],
  );
  for (const [head = ""] of found) {
    if (/^\s*-\s+[{[]/.test(head)) assert.fail(`${where}: a step the check can't read: ${head}`);
  }
  return found;
}

/**
 * The column of a step's own keys: just after its dash and the space after it when a key
 * follows there, else that of the first line below that isn't blank or a comment. A comment
 * after the dash gives no column.
 */
function keyColumn(step: string[]): number | undefined {
  const head = /^(\s*)-(\s+)(.*)$/.exec(step[0] ?? "");
  const rest = head?.[3] ?? "";
  if (head !== null && rest !== "" && !rest.startsWith("#")) {
    return (head[1] ?? "").length + 1 + (head[2] ?? "").length;
  }
  const below = step.slice(1).find(isContent);
  return below === undefined ? undefined : indentOf(below);
}

/** A step's own key (`name`, `uses`, `run`, `if`, `id`): its value, without a comment. */
function stepKey(step: string[], key: string): string | undefined {
  const own = keyColumn(step);
  if (own === undefined) return undefined;
  for (const line of step) {
    const match = /^(\s*)(?:-(\s+))?([A-Za-z-]+):(.*)$/.exec(line);
    if (match === null) continue;
    const column = (match[1] ?? "").length + (match[2] === undefined ? 0 : 1 + match[2].length);
    if (column === own && match[3] === key) {
      return (match[4] ?? "").replace(/\s#.*$/, "").trim();
    }
  }
  return undefined;
}

/** What a step holds under its own `with:` or `env:`: each `name: value`, without a comment. */
function entries(step: string[], section: "with" | "env"): string[] {
  const own = keyColumn(step);
  const at = step.findIndex(
    (line) => indentOf(line) === own && bare(line).trim() === `${section}:`,
  );
  if (at === -1) return [];
  return under(step, at)
    .filter(isContent)
    .map((line) => line.replace(/\s#.*$/, "").trim());
}

function stepNamed(job: string[], name: string): string[] {
  const found = steps(job).find((step) => stepKey(step, "name") === name);
  assert.ok(found !== undefined, `a step named ${name}`);
  return found;
}

const usesAction = (step: string[], action: string) =>
  stepKey(step, "uses")?.startsWith(`actions/${action}@`) === true;

/** Each `docker run` (or `docker container run`) in a script, however it's spaced or continued. */
function dockerRuns(script: string): string[] {
  const joined = script.replace(/\\\r?\n/g, " ");
  return [...joined.matchAll(/\bdocker\s+(?:container\s+)?run\b[^\n;&|]*/g)].map((m) => m[0]);
}

/** Every `uses:` is GitHub's own action, and names a commit and its tag; every image, its digest. */
function checkPins(file: string, lines: string[]): { actions: number; images: number } {
  let actions = 0;
  let images = 0;
  for (const line of lines) {
    const uses = /^\s*(?:-\s+)?uses:\s*(\S+)/.exec(line)?.[1];
    if (uses === undefined) continue;
    actions += 1;
    assert.match(uses, /^actions\/[a-z-]+@[0-9a-f]{40}$/, `${file}: ${line.trim()}`);
    assert.match(line, /\s# v\d/, `${file}: the tag, in a comment: ${line.trim()}`);
  }
  for (const script of scripts(lines, file)) {
    for (const command of dockerRuns(script)) {
      images += 1;
      assert.match(
        command,
        /\S@sha256:[0-9a-f]{64}(\s|$)/,
        `${file}: an image without its digest: ${command}`,
      );
    }
  }
  return { actions, images };
}

/** Each job's time limit, and each checkout's `persist-credentials: false`. */
function checkJobs(file: string, lines: string[]): number {
  let checkouts = 0;
  for (const [id, job] of jobs(lines, file)) {
    assert.ok(
      job.some((line) => /^ {4}timeout-minutes: [1-9]\d*$/.test(bare(line))),
      `${file}: job ${id} has a time limit`,
    );
    for (const step of steps(job, `${file}: job ${id}`)) {
      if (!usesAction(step, "checkout")) continue;
      checkouts += 1;
      assert.ok(
        step.some((line) => /^\s*persist-credentials: false$/.test(bare(line))),
        `${file}: job ${id}'s checkout keeps no token`,
      );
    }
  }
  return checkouts;
}

/** True when a line grants `name: write`, with the key or the value quoted or not. */
const grantsWrite = (line: string, name: string) =>
  new RegExp(`(?:^|[\\s{,])(["']?)${name}\\1\\s*:\\s*(["']?)write\\2(?=[\\s,}]|$)`).test(line);

/** Each job, as `file: id`, that grants `name: write`. */
function holders(all: Workflow[], name: string): string[] {
  return all.flatMap(({ file, lines }) =>
    [...jobs(lines, file)]
      .filter(([, job]) => job.some((line) => isContent(line) && grantsWrite(line, name)))
      .map(([id]) => `${file}: ${id}`),
  );
}

/** The lines nested under an `on:` event, trimmed; `undefined` when the workflow lacks it. */
function trigger(lines: string[], event: string): string[] | undefined {
  const on = under(
    lines,
    lines.findIndex((line) => bare(line) === "on:"),
  );
  const at = on.findIndex((line) => bare(line) === `  ${event}:`);
  if (at === -1) return undefined;
  return under(on, at)
    .filter(isContent)
    .map((line) => line.trim());
}

/** The events a workflow runs on: the keys one in under `on:`. */
function events(lines: string[]): string[] {
  const start = lines.findIndex((line) => bare(line) === "on:");
  assert.notEqual(start, -1, "a workflow runs on something");
  return under(lines, start)
    .filter((line) => isContent(line) && indentOf(line) === 2)
    .map((line) => bare(line).trim().replace(/:$/, ""));
}

test("every action is pinned to a full commit SHA, and the image to a digest", async () => {
  let actions = 0;
  let images = 0;
  for (const { file, lines } of await workflows()) {
    const seen = checkPins(file, lines);
    actions += seen.actions;
    images += seen.images;
  }
  assert.ok(actions > 0 && images > 0, "the check saw an action and an image");
});

test("each workflow starts with no permissions, and each job asks for its own", async () => {
  for (const { file, lines } of await workflows()) {
    assert.deepEqual(
      lines.filter((line) => line.startsWith("permissions:")).map(bare),
      ["permissions: {}"],
      file,
    );
    for (const [id, job] of jobs(lines, file)) {
      const asked = permissionsOf(job, `${file}: job ${id}`);
      assert.ok(asked.length > 0, `${file}: job ${id} asks for something`);
      for (const line of asked) assert.match(line, /^[a-z-]+: (?:read|write)$/, `${file}: ${id}`);
    }
  }
});

test("each job has a time limit, and checkout never keeps its token", async () => {
  let checkouts = 0;
  for (const { file, lines } of await workflows()) checkouts += checkJobs(file, lines);
  assert.ok(checkouts > 0, "the check saw a checkout");
});

test("no script expands an expression", async () => {
  let count = 0;
  for (const { file, lines } of await workflows()) {
    for (const script of scripts(lines, file)) {
      count += 1;
      assert.ok(script.trim() !== "", `${file}: a run: script is empty`);
      assert.ok(!script.includes("${{"), `${file}: ${script}`);
    }
  }
  assert.ok(count > 0, "the check saw a script");
});

test("each workflow has its name and runs only on pushes, pull requests and requests", async () => {
  const names = {
    "brand.yml": "Publish the brand guide",
    "checks.yml": "Checks",
    "workflow-lint.yml": "Workflow lint",
  };
  for (const { file, lines } of await workflows()) {
    const name = lines.find((line) => line.startsWith("name:"));
    assert.equal(bare(name ?? ""), `name: ${names[file as keyof typeof names]}`, file);
    // Never pull_request_target or workflow_run, which run with a repository's trust on a PR's code.
    assert.deepEqual(events(lines).sort(), ["pull_request", "push", "workflow_dispatch"], file);
  }
});

test("Publish the brand guide builds on every run, and only main's runs publish", async () => {
  const brand = await workflowNamed("brand.yml");
  const paths = [
    "paths:",
    '- "pages/**"',
    '- "assets/**"',
    '- "templates/**"',
    '- "guide/**"',
    '- "scripts/**"',
    '- "package.json"',
    '- ".nvmrc"',
    '- ".github/workflows/brand.yml"',
  ];
  assert.deepEqual(trigger(brand.lines, "pull_request"), paths);
  assert.deepEqual(trigger(brand.lines, "push"), ["branches:", "- main", ...paths]);
  assert.deepEqual(trigger(brand.lines, "workflow_dispatch"), []);

  // A pull request's run never cancels main's, which may be publishing.
  const concurrency = brand.lines.findIndex((line) => bare(line) === "concurrency:");
  assert.deepEqual(
    under(brand.lines, concurrency)
      .filter(isContent)
      .map((line) => line.trim()),
    [
      `group: brand-${expr("github.ref")}`,
      `cancel-in-progress: ${expr("github.ref != 'refs/heads/main'")}`,
    ],
  );

  assert.deepEqual([...jobs(brand.lines).keys()], ["build", "publish", "release"]);
  assert.equal(jobKey(jobNamed(brand, "build"), "if"), undefined, "the build always runs");
});

test("Checks runs on every push to main, pull request and request, with no credentials", async () => {
  const checks = await workflowNamed("checks.yml");
  assert.deepEqual(trigger(checks.lines, "push"), ["branches:", "- main"]);
  assert.deepEqual(trigger(checks.lines, "pull_request"), []);
  assert.deepEqual(trigger(checks.lines, "workflow_dispatch"), []);
  assert.deepEqual([...jobs(checks.lines).keys()], ["verify"]);

  const verify = jobNamed(checks, "verify");
  assert.deepEqual(permissionsOf(verify, "verify"), ["contents: read"]);
  assert.deepEqual(scripts(verify), ["npm ci --ignore-scripts", "npm run verify"]);
  assert.ok(
    !checks.lines.some((line) => /\b(?:secrets|vars)\./.test(line)),
    "no secret or setting",
  );

  const manifest = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.equal(typeof manifest.scripts?.verify, "string", "package.json has a verify script");
});

test("Workflow lint runs when a workflow changes, and on request", async () => {
  const lint = await workflowNamed("workflow-lint.yml");
  assert.deepEqual(trigger(lint.lines, "push"), ["paths:", '- ".github/workflows/**"']);
  assert.deepEqual(trigger(lint.lines, "pull_request"), ["paths:", '- ".github/workflows/**"']);
  assert.deepEqual(trigger(lint.lines, "workflow_dispatch"), []);
  const [command] = scripts(jobNamed(lint, "actionlint"));
  assert.ok(command?.includes(`rhysd/actionlint:1.7.12@${DIGEST}`), "the pinned actionlint image");
});

test("only the publish job can ask for GitHub's sign-in token, and only its Publish step gets the Microsoft values", async () => {
  const all = await workflows();
  assert.deepEqual(holders(all, "id-token"), ["brand.yml: publish"]);
  const mentions = all.flatMap(({ lines }) =>
    lines.filter((line) => isContent(line) && line.includes("id-token")),
  );
  assert.equal(mentions.length, 1, "no other mention of the sign-in token");

  const brand = await workflowNamed("brand.yml");
  const publish = jobNamed(brand, "publish");
  assert.deepEqual(permissionsOf(publish, "publish"), ["contents: read", "id-token: write"]);
  const step = stepNamed(publish, "Publish");
  assert.equal(stepKey(step, "run"), "node scripts/publish.ts");
  await access(join(ROOT, "scripts", "publish.ts"));
  assert.deepEqual(entries(step, "env"), [
    `AZURE_TENANT_ID: ${expr("secrets.AZURE_TENANT_ID")}`,
    `AZURE_CLIENT_ID: ${expr("secrets.AZURE_CLIENT_ID")}`,
    `SHAREPOINT_SITE_URL: ${expr("vars.SHAREPOINT_SITE_URL")}`,
  ]);

  // The step has all the publisher needs to sign in: its values, and GitHub's own for the job.
  const names = entries(step, "env").map((line) => line.split(":")[0] ?? "");
  assert.doesNotThrow(() =>
    credentialsFromEnv({
      ...Object.fromEntries(names.map((name) => [name, "test-secret"])),
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.actions.test/idtoken?api-version=2.0",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "test-token",
    }),
  );

  // The secrets go to that step alone: not the workflow, any job or any other step.
  const secrets = (lines: string[]) =>
    lines.filter((line) => isContent(line) && /\bsecrets\b/.test(line));
  assert.equal(secrets(step).length, 2);
  for (const { file, lines } of all) {
    assert.deepEqual(secrets(lines), file === "brand.yml" ? secrets(step) : [], file);
  }
  // The site's address goes to it and to the job's condition: nowhere else.
  const settings = brand.lines
    .filter((line) => isContent(line) && /\bvars\b/.test(line))
    .map((line) => line.trim());
  assert.deepEqual(settings, [
    `if: ${PUBLISH_IF}`,
    `SHAREPOINT_SITE_URL: ${expr("vars.SHAREPOINT_SITE_URL")}`,
  ]);
});

test("only the release job can write the repository's contents", async () => {
  const all = await workflows();
  assert.deepEqual(holders(all, "contents"), ["brand.yml: release"]);
  const writes = all.flatMap(({ lines }) =>
    lines.filter((line) => isContent(line) && /:\s*["']?write["']?\s*(?:#.*)?$/.test(line)),
  );
  assert.deepEqual(writes.map((line) => line.trim()).sort(), [
    "contents: write",
    "id-token: write",
  ]);

  const brand = await workflowNamed("brand.yml");
  const release = jobNamed(brand, "release");
  assert.deepEqual(permissionsOf(release, "release"), ["contents: write"]);
  // It runs no repository code: the kit it posts comes from the build's artifact.
  assert.ok(
    steps(release).every((step) => usesAction(step, "download-artifact") || stepKey(step, "run")),
  );
  assert.ok(!steps(release).some((step) => usesAction(step, "checkout")), "no checkout");
  assert.ok(!steps(release).some((step) => usesAction(step, "setup-node")), "no Node");

  const step = stepNamed(release, "Release");
  assert.deepEqual(entries(step, "env"), [
    `GH_TOKEN: ${expr("github.token")}`,
    `GH_REPO: ${expr("github.repository")}`,
    `COMMIT: ${expr("github.sha")}`,
  ]);
  const [script = ""] = scripts(step);
  assert.ok(script.trimStart().startsWith("set -euo pipefail\n"), "it stops at the first failure");
  assert.ok(script.includes("kit/* --clobber"), "a day's second run replaces the day's files");
  assert.ok(script.includes('--target "$COMMIT"'), "a new release is made from this commit");
});

test("publish and release run only on main, pushed or asked for; publish only once SharePoint is set up", async () => {
  const brand = await workflowNamed("brand.yml");
  const publish = jobNamed(brand, "publish");
  const release = jobNamed(brand, "release");
  assert.equal(jobKey(publish, "if"), PUBLISH_IF);
  assert.equal(jobKey(release, "if"), RELEASE_IF);
  // Both follow the build, and neither waits for the other: a SharePoint refusal never holds the
  // release back.
  assert.equal(jobKey(publish, "needs"), "build");
  assert.equal(jobKey(release, "needs"), "build");
});

test("the build, publish and release jobs install no packages", async () => {
  const brand = await workflowNamed("brand.yml");
  let count = 0;
  for (const [id, job] of jobs(brand.lines, "brand.yml")) {
    for (const script of scripts(job, `brand.yml: job ${id}`)) {
      count += 1;
      assert.doesNotMatch(script, INSTALL, `job ${id}: ${script}`);
    }
    // Node's own cache would run npm; the version file is all setup-node is given.
    for (const step of steps(job, `brand.yml: job ${id}`)) {
      if (usesAction(step, "setup-node")) {
        assert.deepEqual(entries(step, "with"), ["node-version-file: .nvmrc"], `job ${id}`);
      }
    }
  }
  assert.ok(count > 0, "the check saw a script");
  await access(join(ROOT, ".nvmrc"));
});

test("the build keeps the kit, the previews and the page models, and what it runs comes first", async () => {
  const brand = await workflowNamed("brand.yml");
  const build = jobNamed(brand, "build");
  assert.deepEqual(permissionsOf(build, "build"), ["contents: read"]);
  const all = steps(build);

  // The tools, then the build, then what it made.
  assert.deepEqual(
    all.map((step) => stepKey(step, "run")).filter((run) => run !== undefined),
    [
      "sudo apt-get update && sudo apt-get install --yes --no-install-recommends pandoc",
      "sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0",
      "node scripts/build.ts",
    ],
  );
  await access(join(ROOT, "scripts", "build.ts"));
  const built = all.indexOf(stepNamed(build, "Build"));
  const uploads = all.filter((step) => usesAction(step, "upload-artifact"));
  assert.deepEqual(
    uploads.map((step) => entries(step, "with").sort()),
    [
      ["if-no-files-found: error", "name: brand-kit", "path: dist/kit/"],
      ["if-no-files-found: error", "name: pages-preview", "path: dist/preview/"],
      ["if-no-files-found: error", "name: sharepoint-pages", "path: dist/sharepoint/"],
    ],
  );
  for (const step of uploads) {
    assert.ok(all.indexOf(step) > built, "kept after the build");
    assert.equal(stepKey(step, "if"), undefined, "kept whenever the build succeeded");
  }

  // The publisher and the release take back what the build kept, where they read it.
  const taken = (id: string) =>
    steps(jobNamed(brand, id))
      .filter((step) => usesAction(step, "download-artifact"))
      .map((step) => entries(step, "with").sort());
  assert.deepEqual(taken("publish"), [
    ["name: brand-kit", "path: dist/kit"],
    ["name: sharepoint-pages", "path: dist/sharepoint"],
  ]);
  assert.deepEqual(taken("release"), [["name: brand-kit", "path: kit"]]);
});

test("a long step stops before its job does, so the steps after it still run", async () => {
  const brand = await workflowNamed("brand.yml");
  const limits = (id: string, name: string) => {
    const job = jobNamed(brand, id);
    return [
      Number(stepKey(stepNamed(job, name), "timeout-minutes")),
      Number(jobKey(job, "timeout-minutes")),
    ];
  };
  assert.deepEqual(limits("build", "Build"), [10, 15]);
  assert.equal(jobKey(jobNamed(brand, "publish"), "timeout-minutes"), "20");
  assert.equal(jobKey(jobNamed(brand, "release"), "timeout-minutes"), "10");
});

// The reader's own regression cases, as inline YAML.

test("a script continued past its line, folded or in a flow mapping fails the check", () => {
  const refused = [
    ["      - run: echo one", `          ${expr("github.ref")}`],
    ["      - name: Plain, continued", "        run:", `          echo ${expr("github.ref")}`],
    ["      - run: >", `          echo ${expr("github.ref")}`],
    ["      - run: *script"],
    [`      - { name: Flow, run: "echo ${expr("github.ref")}" }`],
  ];
  for (const lines of refused) assert.throws(() => scripts(lines), /can't read|isn't one line/);
  assert.deepEqual(
    scripts([
      "      - run: node scripts/build.ts",
      "      - name: Two lines",
      "        run: | # a block",
      "          echo one",
      "          echo two",
      "        env:",
      "          A: b",
    ]),
    ["node scripts/build.ts", "          echo one\n          echo two"],
  );
});

test("a comment after a job's key doesn't hide the job from its checks", () => {
  const lines = [
    "permissions: {}",
    "jobs: # two",
    "  lint:",
    "    timeout-minutes: 10",
    "  build: # the long one",
    "    permissions:",
    "      contents: read",
    "    steps: # in order",
    "      - run: echo one",
  ];
  assert.deepEqual([...jobs(lines).keys()], ["lint", "build"]);
  assert.throws(() => checkJobs("inline", lines), /job build has a time limit/);
  assert.throws(
    () => jobs(["jobs:", "  lint:", "    timeout-minutes: 10", "  ? odd", "    : key"]),
    /a job the check can't read/,
  );
});

test("a permissions block that isn't written out, or asks for nothing, fails the check", () => {
  const job = (...permissions: string[]) => ["    timeout-minutes: 10", ...permissions];
  assert.throws(
    () => permissionsOf(job("    permissions: { contents: read }"), "inline"),
    /can't read/,
  );
  assert.throws(() => permissionsOf(job(), "inline"), /asks for its permissions/);
  assert.deepEqual(
    permissionsOf(job("    permissions: # its own", "      contents: read # to build"), "inline"),
    ["contents: read"],
  );
});

test("extra whitespace doesn't hide a Docker invocation", () => {
  const unpinned = [
    ["      - run: docker  run --rm alpine:3.20"],
    ["      - run: docker\tcontainer   run --rm alpine:3.20"],
    ["      - run: |", "          docker \\", "            run --rm alpine:3.20"],
  ];
  for (const lines of unpinned) {
    assert.equal(scripts(lines).flatMap(dockerRuns).length, 1, lines.join("\n"));
    assert.throws(() => checkPins("inline", lines), /without its digest/);
  }
  assert.doesNotThrow(() =>
    checkPins("inline", [
      `      - run: docker   run --rm rhysd/actionlint:1.7.12@${DIGEST} -color`,
    ]),
  );
});

test("an action that isn't GitHub's own, or isn't pinned to a commit, fails the check", () => {
  const checkout = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
  assert.throws(
    () => checkPins("inline", ["      - uses: actions/checkout@v7 # v7"]),
    /checkout@v7/,
  );
  assert.throws(
    () => checkPins("inline", [`      - uses: someone/else@${checkout.split("@")[1]} # v1`]),
    /someone\/else/,
  );
  assert.throws(() => checkPins("inline", [`      - uses: ${checkout}`]), /the tag, in a comment/);
  assert.deepEqual(checkPins("inline", [`      - uses: ${checkout} # v7.0.1`]), {
    actions: 1,
    images: 0,
  });
});

test("a quoted or inline write permission is still seen as a write", () => {
  for (const line of [
    "      id-token: write",
    "      id-token: 'write'",
    '      "id-token": "write"',
    '    permissions: { contents: read, id-token: "write" }',
  ]) {
    assert.ok(grantsWrite(line, "id-token"), line);
  }
  for (const line of ["      id-token: read", "      id-token: 'none'", "      contents: write"]) {
    assert.ok(!grantsWrite(line, "id-token"), line);
  }
  const job = ["jobs:", "  publish:", "    permissions: { id-token: write }"];
  assert.deepEqual(holders([{ file: "inline.yml", lines: job }], "id-token"), [
    "inline.yml: publish",
  ]);
});

test("a run: or uses: key spaced from its dash is read, and refused when it can't be", () => {
  assert.throws(
    () => scripts(["      -  run: >", `          echo ${expr("github.ref")}`]),
    /isn't one line/,
  );
  assert.throws(() => scripts([`      -\t{ run: "echo ${expr("github.ref")}" }`]), /can't read/);
  assert.deepEqual(scripts([`      -   run: echo ${expr("github.ref")}`]), [
    `echo ${expr("github.ref")}`,
  ]);
  assert.deepEqual(
    scripts(["      -  run: |", "           echo one", "      - run: node scripts/build.ts"]),
    ["           echo one", "node scripts/build.ts"],
  );
  assert.throws(
    () => checkPins("inline", ["      -  uses: actions/checkout@v7"]),
    /actions\/checkout@v7/,
  );
  const unkept = [
    "jobs:",
    "  build:",
    "    timeout-minutes: 15",
    "    steps:",
    "      -  uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    "         with:",
    "           fetch-depth: 1",
  ];
  assert.throws(() => checkJobs("inline", unkept), /checkout keeps no token/);
});

test("a step that opens with a comment, or nothing, after its dash is still read", () => {
  const checkout = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1";
  const job = (dash: string, ...more: string[]) => [
    "jobs:",
    "  build:",
    "    timeout-minutes: 15",
    "    steps:",
    "      - name: Before it",
    "        run: echo one",
    dash,
    `        uses: ${checkout}`,
    "        with:",
    ...more,
  ];
  for (const dash of ["      -   # checkout", "      -", "      -  "]) {
    assert.throws(
      () => checkJobs("inline", job(dash, "          fetch-depth: 1")),
      /checkout keeps no token/,
      JSON.stringify(dash),
    );
    assert.equal(checkJobs("inline", job(dash, "          persist-credentials: false")), 1);
  }
  assert.throws(
    () => checkJobs("inline", job(`      - { uses: ${checkout.split(" ")[0]} }`).slice(0, 7)),
    /a step the check can't read/,
  );
});

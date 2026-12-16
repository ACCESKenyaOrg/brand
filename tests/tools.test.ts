import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import {
  failureMessage,
  onDisk,
  REPOSITORY,
  runTool,
  ToolError,
  toolCommand,
  toolError,
} from "../scripts/tools.ts";

const MISSING = join(REPOSITORY, "no-such-folder-for-this-test", "logo.svg");

test("a failed tool is named with its exit code, and nothing it printed", async () => {
  await assert.rejects(
    runTool("git", ["rev-parse", "--verify", "no-such-revision-for-this-test"]),
    (error: unknown) => {
      assert.ok(error instanceof ToolError);
      assert.equal(error.tool, "git");
      assert.equal(error.exitCode, 128);
      assert.equal(error.message, "git exited with code 128");
      return true;
    },
  );
});

test("a tool that didn't finish is named with its system code or signal, if it has one", () => {
  const missing = toolError("pandoc", { code: "ENOENT" });
  assert.equal(missing.message, "pandoc didn't finish (ENOENT)");
  assert.equal(missing.exitCode, null);
  assert.equal(missing.stopped, "ENOENT");
  assert.equal(
    toolError("chrome", { signal: "SIGTERM" }).message,
    "chrome didn't finish (SIGTERM)",
  );
  assert.equal(
    toolError("git", { code: "spawn C:\\somewhere\\git.exe failed" }).message,
    "git didn't finish",
  );
  assert.equal(toolError("git", { code: 1 }).message, "git exited with code 1");
});

test("PANDOC and CHROME choose the commands", () => {
  assert.equal(toolCommand("pandoc", {}), "pandoc");
  assert.equal(toolCommand("chrome", {}), "google-chrome");
  assert.equal(toolCommand("git", {}), "git");
  assert.equal(toolCommand("pandoc", { PANDOC: "C:\\tools\\pandoc.exe" }), "C:\\tools\\pandoc.exe");
  assert.equal(toolCommand("chrome", { CHROME: "/opt/chrome" }), "/opt/chrome");
  assert.equal(toolCommand("pandoc", { PANDOC: "" }), "pandoc");
  assert.equal(toolCommand("git", { PANDOC: "/a", CHROME: "/b" }), "git");
});

test("a failed file operation names the operation and its system code, never the path", async () => {
  await assert.rejects(
    onDisk("Reading the logo", () => readFile(MISSING)),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "Reading the logo failed (ENOENT).");
      return true;
    },
  );
  assert.equal(await onDisk("Reading", () => Promise.resolve(7)), 7);
});

test("a system error is printed as its code alone, and any other error as its message", async () => {
  const system = await readFile(MISSING).catch((error: unknown) => error);
  assert.equal(failureMessage(system), "A file operation failed (ENOENT).");
  assert.equal(failureMessage(new ToolError("pandoc", 64)), "pandoc exited with code 64");
  assert.equal(failureMessage("text"), "The build failed.");
});

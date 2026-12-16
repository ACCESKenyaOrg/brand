// The command-line tools the build runs: pandoc, Chrome and git. Each runs without a shell, so no
// argument is ever read as shell syntax. A failure names the tool and its exit code or, when it
// didn't finish, the system code or signal. Nothing the tool printed goes in it: a line of output
// can hold a path of the runner or a value from a file.

import { type ExecFileOptions, execFile } from "node:child_process";
import { join } from "node:path";

/** A job's environment, as the scripts read it: any variable may be missing. */
export type Environment = Readonly<Record<string, string | undefined>>;

export type ToolName = "pandoc" | "chrome" | "git";
export type RunTool = (
  tool: ToolName,
  args: string[],
  options?: { cwd?: string },
) => Promise<{ stdout: string }>;

/** The repository's root, where package.json is. */
export const REPOSITORY = join(import.meta.dirname, "..");
const OUTPUT_BYTES = 64 * 1024 * 1024;
// A tool that hasn't finished by then is stopped, so a stuck Chrome can't hold a job for hours.
const MOST_MILLISECONDS = 10 * 60 * 1000;
// A system code (ENOENT, ERR_CHILD_PROCESS_STDIO_MAXBUFFER) or a signal (SIGTERM).
const SYSTEM_CODE = /^[A-Z][A-Z0-9_]{1,40}$/;
const SYSTEM_FILE_CODE = /^E[A-Z0-9_]{1,40}$/;

/** The command for a tool: PANDOC and CHROME choose theirs, and git is always `git`. */
export function toolCommand(tool: ToolName, env: Environment): string {
  switch (tool) {
    case "pandoc":
      return env.PANDOC || "pandoc";
    case "chrome":
      return env.CHROME || "google-chrome";
    case "git":
      return "git";
  }
}

/**
 * A tool that failed: its exit code (null when it didn't run or was stopped, with the system code
 * or signal in `stopped`). The message holds these alone, and never anything the tool printed.
 */
export class ToolError extends Error {
  tool: ToolName;
  exitCode: number | null;
  /** When the tool didn't finish: the system code (ENOENT) or signal (SIGTERM), if known. */
  stopped: string;

  constructor(tool: ToolName, exitCode: number | null, stopped = "") {
    const what = exitCode === null ? "didn't finish" : `exited with code ${exitCode}`;
    super(`${tool} ${what}${stopped === "" ? "" : ` (${stopped})`}`);
    this.name = "ToolError";
    this.tool = tool;
    this.exitCode = exitCode;
    this.stopped = stopped;
  }
}

/** The ToolError for a failed run: the exit code or, when the tool didn't finish, its system code. */
export function toolError(
  tool: ToolName,
  failure: { code?: unknown; signal?: unknown },
): ToolError {
  if (typeof failure.code === "number") {
    return new ToolError(tool, failure.code);
  }
  const why = [failure.code, failure.signal].filter(
    (part): part is string => typeof part === "string" && SYSTEM_CODE.test(part),
  );
  return new ToolError(tool, null, why.join(", "));
}

/** Runs a tool, without a shell. */
export const runTool: RunTool = (tool, args, options = {}) => {
  const settings: ExecFileOptions & { encoding: "utf8" } = {
    encoding: "utf8",
    maxBuffer: OUTPUT_BYTES,
    timeout: MOST_MILLISECONDS,
    windowsHide: true,
  };
  if (options.cwd !== undefined) {
    settings.cwd = options.cwd;
  }
  return new Promise((resolve, reject) => {
    execFile(toolCommand(tool, process.env), args, settings, (error, stdout) => {
      if (error === null) {
        resolve({ stdout });
      } else {
        reject(toolError(tool, error));
      }
    });
  });
};

/** The system code of a failed file operation (ENOENT), or null. */
function systemCode(error: unknown): string | null {
  if (!(error instanceof Error) || !("code" in error)) {
    return null;
  }
  return typeof error.code === "string" && SYSTEM_FILE_CODE.test(error.code) ? error.code : null;
}

/**
 * A file operation, whose failure names the operation and the system code, never the path: a
 * path would show where the job keeps its work.
 */
export async function onDisk<T>(operation: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const code = systemCode(error);
    throw new Error(`${operation} failed${code === null ? "" : ` (${code})`}.`);
  }
}

/** What the entry prints for a failure: its message, or for a system error its code alone. */
export function failureMessage(error: unknown): string {
  if (error instanceof Error && "syscall" in error) {
    return `A file operation failed (${systemCode(error) ?? "no code"}).`;
  }
  // Every other error names a step and a code, never a credential or path.
  return error instanceof Error ? error.message : "The build failed.";
}

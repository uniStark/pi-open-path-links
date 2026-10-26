/**
 * pi-open-path-links
 *
 * Turns bare file paths in pi's transcript into clickable links:
 *   - click the path  -> open the file with the OS default application
 *   - click the 📂    -> open the containing directory in the file manager
 *
 * Why two targets instead of `Cmd` vs `Cmd+Shift`: OSC 8 hyperlinks carry a
 * single URL and the application never learns which modifier was held, so a
 * modifier-dependent behaviour is not expressible. Two adjacent links give the
 * same reachability without leaving the terminal.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirOf, expandPath, linkifyPaths } from "./linkify.js";

export interface OpenPathLinksOptions {
  /** Show the folder glyph link. Default: true */
  folderLink?: boolean;
  /** Glyph for the folder link. Default: "📂" */
  folderGlyph?: string;
}

/** Platform command that opens a file with the default application. */
export function openCommand(abs: string): [string, string[]] {
  if (process.platform === "darwin") return ["open", [abs]];
  if (process.platform === "win32") return ["cmd", ["/c", "start", "", abs]];
  return ["xdg-open", [abs]];
}

/** Platform command that reveals a file in the file manager. */
export function revealCommand(abs: string): [string, string[]] {
  if (process.platform === "darwin") return ["open", ["-R", abs]];
  if (process.platform === "win32") return ["explorer", [`/select,${abs}`]];
  return ["xdg-open", [dirOf(abs)]];
}

/** Platform command that opens a directory in the file manager. */
export function openDirCommand(abs: string): [string, string[]] {
  if (process.platform === "darwin") return ["open", [abs]];
  if (process.platform === "win32") return ["explorer", [abs]];
  return ["xdg-open", [abs]];
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    try {
      const child = spawn(cmd, args, { detached: true, stdio: "ignore" });
      child.on("error", reject);
      child.unref();
      // Detached spawn resolves immediately; failure to launch surfaces via 'error'.
      setTimeout(() => resolvePromise(), 0);
    } catch (err) {
      reject(err);
    }
  });
}

export default function (pi: any, options: OpenPathLinksOptions = {}) {
  if (process.env.PI_OPEN_PATH_LINKS === "0") return;

  let cwd = process.cwd();
  const syncCwd = (ctx: any) => {
    if (ctx?.cwd) cwd = ctx.cwd;
  };

  pi.on?.("session_start", (_e: unknown, ctx: any) => syncCwd(ctx));
  pi.on?.("before_agent_start", (_e: unknown, ctx: any) => syncCwd(ctx));

  // 1) Linkify assistant + user markdown.
  pi.registerMarkdownTransformer?.((markdown: string) =>
    linkifyPaths(markdown, {
      cwd,
      showFolderLink: options.folderLink !== false,
      folderGlyph: options.folderGlyph,
    }),
  );

  const target = (raw: string): string | undefined => {
    const trimmed = String(raw ?? "").trim().replace(/^<|>$/g, "");
    if (!trimmed) return undefined;
    return expandPath(trimmed, cwd);
  };

  const fail = (ctx: any, abs: string) =>
    ctx?.ui?.notify?.(`Path not found: ${abs}`, "error");

  // 2) /open <path> — default application
  pi.registerCommand?.("open", {
    description: "Open a file with the default application (/open <path>)",
    handler: async (args: string, ctx: any) => {
      syncCwd(ctx);
      const abs = target(args);
      if (!abs) return ctx?.ui?.notify?.("Usage: /open <path>", "warning");
      if (!existsSync(abs)) return fail(ctx, abs);
      const [cmd, argv] = openCommand(abs);
      try {
        await run(cmd, argv);
        ctx?.ui?.notify?.(`Opening: ${abs}`, "info");
      } catch (err) {
        ctx?.ui?.notify?.(`Failed to open: ${String(err)}`, "error");
      }
    },
  });

  // 3) /reveal <path> — file manager, selecting the file
  pi.registerCommand?.("reveal", {
    description: "Reveal a file in the file manager (/reveal <path>)",
    handler: async (args: string, ctx: any) => {
      syncCwd(ctx);
      const abs = target(args);
      if (!abs) return ctx?.ui?.notify?.("Usage: /reveal <path>", "warning");
      if (!existsSync(abs)) return fail(ctx, abs);
      const [cmd, argv] = revealCommand(abs);
      try {
        await run(cmd, argv);
        ctx?.ui?.notify?.(`Revealed: ${abs}`, "info");
      } catch (err) {
        ctx?.ui?.notify?.(`Failed to reveal: ${String(err)}`, "error");
      }
    },
  });

  // 4) /opendir <path> — file manager, opening the directory
  pi.registerCommand?.("opendir", {
    description: "Open a file's directory in the file manager (/opendir <path|dir>)",
    handler: async (args: string, ctx: any) => {
      syncCwd(ctx);
      const abs = target(args);
      if (!abs) return ctx?.ui?.notify?.("Usage: /opendir <path|dir>", "warning");
      if (!existsSync(abs)) return fail(ctx, abs);
      let dir = abs;
      try {
        const { statSync } = await import("node:fs");
        if (statSync(abs).isFile()) dir = dirOf(abs);
      } catch {
        /* keep abs */
      }
      const [cmd, argv] = openDirCommand(dir);
      try {
        await run(cmd, argv);
        ctx?.ui?.notify?.(`Opening directory: ${dir}`, "info");
      } catch (err) {
        ctx?.ui?.notify?.(`Failed to open directory: ${String(err)}`, "error");
      }
    },
  });
}

export { linkifyPaths, expandPath, dirOf } from "./linkify.js";

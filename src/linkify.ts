/**
 * Pure path-link helpers — no pi / no side effects, fully unit-testable.
 */
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Candidate path pattern.
 *
 * Supports `./`, `../`, `~/` and absolute prefixes, plus Unicode (CJK) names.
 * Requires at least one separator and a file extension, which keeps bare tokens
 * like `AGENTS.md`, version strings like `v1.2.3` and URL fragments untouched.
 *
 * Both `/` and `\` are accepted as separators, and a `C:` drive prefix is
 * recognised, so Windows paths written in either style are linkified as well.
 * A `\` immediately before the match is rejected, which keeps UNC paths
 * (`\\server\share\a.md`) from being matched as a partial relative path.
 */
export const PATH_RE =
  /(?<![\w@.\-/:)\]>\\])((?:[A-Za-z]:[\\/]|~[\\/]|[\\/]|\.{1,2}[\\/])?[\p{L}\p{N}@.+\-]+(?:[\\/][\p{L}\p{N}@.+\-]+)*\.[A-Za-z][A-Za-z0-9]{0,9})(?![\w\-\/\\])/gu;

/** Anything with an explicit scheme is not a local path. */
export const REJECT_PREFIX = /^(?:https?|ftp|file|ssh|git|npm|mailto|data):/i;

/** A candidate needs at least one separator (either style) to be a path. */
const HAS_SEPARATOR = /[\\/]/;

/** Drive-letter prefix, e.g. `D:` — absolute even without a separator check. */
const HAS_DRIVE = /^[A-Za-z]:/;

export interface LinkifyOptions {
  cwd: string;
  /** Directory-icon link ("open containing folder"). Default: true. */
  showFolderLink?: boolean;
  /** Glyph used for the folder link. Default: "📂". */
  folderGlyph?: string;
  /** Injectable for tests. */
  exists?: (abs: string) => boolean;
  isFile?: (abs: string) => boolean;
}

/** Expand `~/`, `~\`, `./`, `../` and absolute paths into an absolute path. */
export function expandPath(candidate: string, cwd: string): string {
  const expanded = candidate.startsWith("~/") || candidate.startsWith("~\\")
    ? resolve(homedir(), candidate.slice(2))
    : candidate;
  return isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
}

/**
 * Directory part of an absolute path.
 *
 * Uses `dirname` so Windows backslash paths split correctly; slicing on `/`
 * returned the drive root for every Windows path.
 */
export function dirOf(abs: string): string {
  return dirname(abs);
}

/**
 * Escape the label so the Markdown renderer shows the path verbatim: a raw `\`
 * in link text would otherwise be consumed as an escape character for the next
 * punctuation character (e.g. the `\.` in `dir\.git`).
 */
function labelOf(candidate: string): string {
  return candidate.replace(/\\/g, "\\\\");
}

/**
 * Rewrite every *existing file* path in a Markdown document into:
 *
 *   [original/path.md](file:///abs/original/path.md) [📂](file:///abs/dir)
 *
 * - The first link opens the file with the OS default application.
 * - The second link opens the containing directory in the file manager.
 *
 * Code fences, inline code and existing link targets are left untouched.
 */
export function linkifyPaths(markdown: string, options: LinkifyOptions): string {
  const exists = options.exists ?? ((p: string) => existsSync(p));
  const isFile = options.isFile ?? ((p: string) => statSync(p).isFile());
  const showFolderLink = options.showFolderLink !== false;
  const folderGlyph = options.folderGlyph ?? "📂";

  if (!markdown || !markdown.includes(".")) return markdown;

  // 1) Protect regions that must not be rewritten.
  const stash: string[] = [];
  const stashIt = (s: string): string => {
    stash.push(s);
    return `\u0000${stash.length - 1}\u0000`;
  };

  let text = markdown
    .replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm, (m) => stashIt(m))
    .replace(/`[^`\n]+`/g, (m) => stashIt(m))
    // existing markdown links / images: stash the WHOLE construct so the
    // visible link text is not re-linkified
    .replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, (m) => stashIt(m));

  // 2) Linkify existing files only.
  text = text.replace(PATH_RE, (raw: string, captured: string) => {
    const candidate = captured.trim();
    if (!candidate) return raw;
    if (!HAS_SEPARATOR.test(candidate) && !HAS_DRIVE.test(candidate)) return raw;
    if (REJECT_PREFIX.test(candidate)) return raw;

    const abs = expandPath(candidate, options.cwd);
    let ok = false;
    try {
      ok = exists(abs) && isFile(abs);
    } catch {
      ok = false;
    }
    if (!ok) return raw;

    const fileUrl = pathToFileURL(abs).href;
    const fileLink = `[${labelOf(candidate)}](${fileUrl})`;
    if (!showFolderLink) return fileLink;

    const folderUrl = pathToFileURL(dirOf(abs)).href;
    return `${fileLink} [${folderGlyph}](${folderUrl})`;
  });

  // 3) Restore protected regions.
  return text.replace(/\u0000(\d+)\u0000/g, (_m, i) => stash[Number(i)] ?? "");
}

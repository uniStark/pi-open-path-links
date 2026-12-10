# Changelog

## 0.1.1 — 2026-12-10

Windows path fixes.

- Linkify drive-letter paths (`D:/projects/a.md`) and backslash-separated paths
  (`D:\projects\a.md`, `src\a.ts`). The candidate regex only accepted `/` and
  rejected a `:` before the path, so Windows paths were never rewritten.
- Fix the `📂` link on Windows: `dirOf()` sliced on `/`, which never occurs in a
  Windows path, so it returned `/` and every folder link opened the drive root.
- Escape `\` in the link label so the Markdown renderer does not consume it as
  an escape character (`foo\.bar` was displayed as `foo.bar`).
- Make the test fixtures platform-independent and add Windows coverage.
- UNC paths (`\\server\share\a.md`) are left untouched; paths containing
  spaces remain unsupported, since a space splits the pattern.

## 0.1.0 — 2026-10-26

Initial release.

- Linkify bare file paths in the pi transcript into OSC 8 hyperlinks.
  - Click the path: open the file with the OS default application.
  - Click the `📂` glyph: open the containing directory in the file manager.
- Only paths that exist on disk are rewritten; code fences, inline code,
  existing links, URLs and version-like tokens are left untouched.
- Supports `~`, relative (resolved against the session cwd) and absolute paths,
  including Unicode (CJK) file names.
- Commands: `/open`, `/reveal`, `/opendir`.
- `PI_OPEN_PATH_LINKS=0` disables the extension.

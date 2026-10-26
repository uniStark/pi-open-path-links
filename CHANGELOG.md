# Changelog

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

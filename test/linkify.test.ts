import { test } from "node:test";
import assert from "node:assert/strict";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { linkifyPaths, expandPath, dirOf, PATH_RE, REJECT_PREFIX } from "../src/linkify.ts";

// Fixtures are built with `resolve` and matched by suffix, so the suite makes no
// assumption about the host separator or drive letter.
const cwd = resolve("/work/project");
const at = (rel: string) => resolve(cwd, rel);
const url = (abs: string) => pathToFileURL(abs).href;
const slash = (p: string) => p.replace(/\\/g, "/");

const known = ["/docs/playbooks/handover.md", "/src/a.ts", "/notes.md"];
const exists = (p: string) => known.some((suffix) => slash(p).endsWith(suffix));
const isFile = exists;
const opts = { cwd, exists, isFile };

test("linkifies an existing relative path", () => {
  const out = linkifyPaths("see docs/playbooks/handover.md now", opts);
  assert.equal(
    out,
    `see [docs/playbooks/handover.md](${url(at("docs/playbooks/handover.md"))}) [📂](${url(at("docs/playbooks"))}) now`,
  );
});

test("appends a folder link for the containing directory", () => {
  const out = linkifyPaths("see docs/playbooks/handover.md", opts);
  assert.ok(out.endsWith(`[📂](${url(at("docs/playbooks"))})`), out);
});

test("folder link can be disabled", () => {
  const out = linkifyPaths("see docs/playbooks/handover.md", { ...opts, showFolderLink: false });
  assert.ok(!out.includes("📂"));
});

test("leaves non-existent paths untouched", () => {
  const input = "see docs/playbooks/missing.md";
  assert.equal(linkifyPaths(input, opts), input);
});

test("leaves bare file names untouched (no directory separator)", () => {
  const input = "read AGENTS.md first";
  assert.equal(linkifyPaths(input, opts), input);
});

test("does not touch inline code", () => {
  const input = "run `cat docs/playbooks/handover.md`";
  assert.equal(linkifyPaths(input, opts), input);
});

test("does not touch fenced code blocks", () => {
  const input = "```bash\ncat docs/playbooks/handover.md\n```";
  assert.equal(linkifyPaths(input, opts), input);
});

test("does not double-wrap existing markdown links", () => {
  const input = "[docs/playbooks/handover.md](https://example.com/x.md)";
  assert.equal(linkifyPaths(input, opts), input);
});

test("ignores URLs", () => {
  const input = "visit https://github.com/o/r/blob/main/docs/a.md";
  assert.equal(linkifyPaths(input, opts), input);
});

test("ignores version-like tokens", () => {
  const input = "bump to v1.2.3 then check lib/foo.ts";
  assert.equal(linkifyPaths(input, opts), input);
});

test("linkifies absolute and ~ paths", () => {
  const absPath = at("src/a.ts");
  const abs = linkifyPaths(`see ${absPath}`, opts);
  assert.ok(abs.includes(`](${url(absPath)})`), abs);
  const home = linkifyPaths("see ~/notes.md", opts);
  assert.match(home, /\[📂\]/);
});

test("handles multiple paths in one line", () => {
  const out = linkifyPaths("read src/a.ts and docs/playbooks/handover.md", opts);
  assert.equal((out.match(/📂/g) ?? []).length, 2);
});

test("expandPath handles ~, relative and absolute", () => {
  assert.ok(isAbsolute(expandPath("docs/x.md", cwd)));
  const absPath = at("x.md");
  assert.equal(expandPath(absPath, cwd), absPath);
  assert.equal(expandPath("~/x.md", cwd), resolve(homedir(), "x.md"));
});

test("dirOf returns the parent directory", () => {
  assert.equal(dirOf(at("a/b/c.md")), at("a/b"));
});

test("regex rejects scheme-prefixed strings", () => {
  assert.equal(REJECT_PREFIX.test("https://x/y.md"), true);
  assert.equal(REJECT_PREFIX.test("docs/y.md"), false);
  PATH_RE.lastIndex = 0;
});

test("CJK file names are supported", () => {
  const out = linkifyPaths("见 ~/Desktop/说明文档.md", {
    cwd,
    exists: (p) => p.endsWith("说明文档.md"),
    isFile: () => true,
  });
  assert.match(out, /说明文档\.md/);
  assert.match(out, /file:\/\//);
});

// ---------- Windows path support ----------

test("PATH_RE accepts drive-letter paths with either separator", () => {
  for (const input of ["D:/projects/demo/AGENTS.md", "D:\\projects\\demo\\AGENTS.md"]) {
    PATH_RE.lastIndex = 0;
    assert.equal(PATH_RE.exec(input)?.[1], input);
  }
});

test("PATH_RE accepts backslash-separated relative paths", () => {
  for (const input of ["src\\a.ts", "..\\demo\\AGENTS.md"]) {
    PATH_RE.lastIndex = 0;
    assert.equal(PATH_RE.exec(input)?.[1], input);
  }
});

const onWindows = process.platform === "win32" ? false : "windows-only path semantics";

test("dirOf splits Windows paths", { skip: onWindows }, () => {
  assert.equal(dirOf("D:\\projects\\demo\\src\\a.ts"), "D:\\projects\\demo\\src");
});

test("folder link points at the directory, never at the drive root", { skip: onWindows }, () => {
  const out = linkifyPaths("see D:\\projects\\demo\\src\\a.ts", opts);
  assert.equal(
    out,
    "see [D:\\\\projects\\\\demo\\\\src\\\\a.ts](file:///D:/projects/demo/src/a.ts) [📂](file:///D:/projects/demo/src)",
  );
});

test("backslash relative path is linkified", () => {
  const out = linkifyPaths("see docs\\playbooks\\handover.md", opts);
  assert.ok(out.includes("(file:///"), out);
  assert.match(out, /\[📂\]/);
});

test("UNC paths are left alone", () => {
  const input = "\\\\server\\share\\a.md";
  PATH_RE.lastIndex = 0;
  assert.equal(PATH_RE.exec(input), null);
  // exists() always true, so a link would be produced if the path matched at all
  assert.equal(linkifyPaths(input, { cwd, exists: () => true, isFile: () => true }), input);
});

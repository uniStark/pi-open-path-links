import { test } from "node:test";
import assert from "node:assert/strict";
import { linkifyPaths, expandPath, dirOf, PATH_RE, REJECT_PREFIX } from "../src/linkify.ts";

const cwd = "/work/project";
const files = new Set([
  "/work/project/docs/playbooks/handover.md",
  "/work/project/src/a.ts",
  "/home/u/notes.md",
]);
const exists = (p: string) => files.has(p);
const isFile = (p: string) => files.has(p);
const opts = { cwd, exists, isFile };

test("linkifies an existing relative path", () => {
  const out = linkifyPaths("see docs/playbooks/handover.md now", opts);
  assert.match(out, /\[docs\/playbooks\/handover\.md\]\(file:\/\/\/work\/project\/docs\/playbooks\/handover\.md\)/);
});

test("appends a folder link for the containing directory", () => {
  const out = linkifyPaths("see docs/playbooks/handover.md", opts);
  assert.match(out, /\[📂\]\(file:\/\/\/work\/project\/docs\/playbooks\)/);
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
  const abs = linkifyPaths("see /work/project/src/a.ts", opts);
  assert.match(abs, /\[src\/a\.ts\]|\[\/work\/project\/src\/a\.ts\]/);
  const home = linkifyPaths("see ~/notes.md", {
    cwd,
    exists: (p) => p.endsWith("/notes.md"),
    isFile: () => true,
  });
  assert.match(home, /\[📂\]/);
});

test("handles multiple paths in one line", () => {
  const out = linkifyPaths("read src/a.ts and docs/playbooks/handover.md", opts);
  assert.equal((out.match(/📂/g) ?? []).length, 2);
});

test("expandPath handles ~, relative and absolute", () => {
  assert.ok(expandPath("docs/x.md", cwd).startsWith("/"));
  assert.ok(expandPath("/abs/x.md", cwd) === "/abs/x.md");
  assert.ok(expandPath("~/x.md", cwd).includes("/x.md"));
});

test("dirOf returns the parent directory", () => {
  assert.equal(dirOf("/a/b/c.md"), "/a/b");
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

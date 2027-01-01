import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

async function runCli(args) {
  try {
    const result = await execFileAsync(process.execPath, [cliPath, ...args], {
      encoding: "utf8",
    });
    return { ...result, exitCode: 0 };
  } catch (error) {
    return {
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
      exitCode: error.code,
    };
  }
}

test("CLI match, JSON output, and lint exit codes work end to end", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "glossary-match-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const validPath = join(directory, "valid.json");
  const invalidPath = join(directory, "invalid.json");
  await writeFile(
    validPath,
    JSON.stringify({
      entries: [
        { id: "dragon", aliases: ["黒龍"], translations: { en: "Black Dragon" } },
        {
          id: "hunt",
          aliases: ["黒龍討伐戦"],
          translations: { en: "Black Dragon Hunt" },
        },
      ],
    }),
  );
  await writeFile(
    invalidPath,
    JSON.stringify({ entries: [{ id: "", aliases: [], translations: {} }] }),
  );

  const match = await runCli([
    "match",
    "--glossary",
    validPath,
    "--text",
    "黒龍討伐戦",
    "--locale",
    "en",
  ]);
  assert.equal(match.exitCode, 0);
  assert.match(match.stdout, /Terms:\n- 黒龍討伐戦 → Black Dragon Hunt/);
  assert.match(match.stdout, /Suppressed: 黒龍 \(contained by 黒龍討伐戦\)/);

  const json = await runCli([
    "match",
    "--glossary",
    validPath,
    "--text",
    "黒龍討伐戦",
    "--json",
  ]);
  const parsed = JSON.parse(json.stdout);
  assert.equal(json.exitCode, 0);
  assert.equal(parsed.matches[0].entry.id, "hunt");
  assert.equal(parsed.suppressed[0].reason, "contained-by-longer-term");
  assert.deepEqual(parsed.conflicts, []);

  const warningOnly = await runCli(["lint", "--glossary", validPath]);
  assert.equal(warningOnly.exitCode, 0);
  assert.match(warningOnly.stdout, /WARNING nested-alias/);

  const lintError = await runCli(["lint", "--glossary", invalidPath, "--json"]);
  assert.equal(lintError.exitCode, 1);
  assert.ok(JSON.parse(lintError.stdout).some(({ severity }) => severity === "error"));

  const usageError = await runCli(["match", "--glossary", validPath]);
  assert.equal(usageError.exitCode, 2);
  assert.match(usageError.stderr, /--text is required/);

  const unknownArgument = await runCli([
    "match",
    "--glossary",
    validPath,
    "--text",
    "黒龍",
    "--unknown",
  ]);
  assert.equal(unknownArgument.exitCode, 2);
  assert.match(unknownArgument.stderr, /Unknown argument: --unknown/);
});

test("treats option values by position, so -h can be text", async () => {
  const glossaryPath = fileURLToPath(new URL("../examples/glossary.json", import.meta.url));
  const asText = await runCli(["match", "--glossary", glossaryPath, "--text", "-h"]);
  assert.equal(asText.exitCode, 0);
  assert.equal(asText.stdout, "No glossary terms matched.\n");

  const help = await runCli(["match", "--glossary", glossaryPath, "--text", "黒龍", "-h"]);
  assert.equal(help.exitCode, 0);
  assert.match(help.stdout, /^glossary-match\n\nUsage:/);
});

test("accepts --flag=value, including text that starts with --", async () => {
  const glossaryPath = fileURLToPath(new URL("../examples/glossary.json", import.meta.url));
  const result = await runCli(["match", `--glossary=${glossaryPath}`, "--text=--黒龍"]);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /- 黒龍 → Black Dragon/);

  const separate = await runCli(["match", "--glossary", glossaryPath, "--text", "--黒龍"]);
  assert.equal(separate.exitCode, 2);
  assert.match(separate.stderr, /--text requires a value/);

  const duplicate = await runCli(["match", "--glossary", glossaryPath, "--text=a", "--text", "b"]);
  assert.match(duplicate.stderr, /--text may only be specified once/);
});

test("labels overlap conflicts in the text output", async () => {
  const { mkdtemp, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = await mkdtemp(join(tmpdir(), "glossary-overlap-"));
  const path = join(dir, "glossary.json");
  await writeFile(path, JSON.stringify({ entries: [
    { id: "dragon-hunt", aliases: ["黒龍討伐"], translations: { en: "Black Dragon Raid" } },
    { id: "battle", aliases: ["討伐戦"], translations: { en: "Subjugation Battle" } },
  ] }));

  const result = await runCli(["match", "--glossary", path, "--text", "黒龍討伐戦"]);
  assert.equal(result.exitCode, 0);
  assert.match(result.stdout, /Conflict \(overlap\): \[0, 5\) matches dragon-hunt, battle/);
});

test("CLI reports excluded occurrences and rejects invalid excludes", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "glossary-match-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "glossary.json");
  const entry = { id: "tile", aliases: ["タイル"], translations: { en: "Tile" } };

  await writeFile(path, JSON.stringify({ entries: [{ ...entry, excludes: ["スタイル"] }] }));
  const matched = await runCli(["match", "--glossary", path, "--text", "スタイル"]);
  assert.equal(matched.exitCode, 0);
  assert.match(matched.stdout, /No glossary terms matched\.\nExcluded: タイル \(inside スタイル\)/);

  await writeFile(path, JSON.stringify({ entries: [{ ...entry, excludes: "スタイル" }] }));
  assert.equal((await runCli(["lint", "--glossary", path])).exitCode, 2);
});

test("CLI reports lower-priority occurrences and rejects a non-numeric priority", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "glossary-match-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "glossary.json");
  const write = (priority) => writeFile(path, JSON.stringify({
    entries: [
      { id: "executive", aliases: ["幹部"], translations: { en: "Executive" } },
      { id: "officer", aliases: ["幹部"], translations: { en: "Officer" }, priority },
    ],
  }));

  await write(10);
  const matched = await runCli(["match", "--glossary", path, "--text", "幹部"]);
  assert.equal(matched.exitCode, 0);
  assert.equal(
    matched.stdout,
    "Terms:\n- 幹部 → Officer\nSuppressed: 幹部 [executive] (lower priority than officer)\n",
  );

  await write("10");
  const rejected = await runCli(["match", "--glossary", path, "--text", "幹部"]);
  assert.equal(rejected.exitCode, 2);
  assert.match(rejected.stderr, /priority/);
});

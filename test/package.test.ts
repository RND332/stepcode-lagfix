import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { installLagfix } from "../src/register.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const temp = new URL("../.test-tmp/", import.meta.url).pathname;

test("host integration registers hooks and reports projected character counts", async () => {
  const events = new Map<string, (event: never, ctx: never) => unknown>();
  const notifications: string[] = [];
  const api = {
    on(name: string, handler: (event: never, ctx: never) => unknown) { events.set(name, handler); },
    registerCommand(name: string, options: { handler: (args: string, ctx: never) => unknown }) { assert.equal(name, "lagfix"); events.set("command", options.handler); },
  };
  installLagfix(api as never, { settings: { compactTools: true, maxToolChars: 100, previewChars: 40 } });
  const ctx = { hasUI: true, ui: { notify(message: string) { notifications.push(message); } } };
  (events.get("session_start") as Function)({}, ctx);
  const context = events.get("context") as Function;
  const text = "z".repeat(500);
  const result = context({ messages: [{ role: "toolResult", toolName: "bash", isError: false, content: [{ type: "text", text }] }] }, ctx);
  assert.equal(result.messages[0].content[0].text.includes("500 chars"), true);
  (events.get("command") as Function)("", ctx);
  assert.equal(notifications.at(-1)!.includes("1 results"), true);
});

test("real Step loader starts extension without network access", async () => {
  await mkdir(temp, { recursive: true });
  const dir = await mkdtemp(join(temp, "loader-"));
  try {
    const home = join(dir, "home"); const agent = join(dir, "agent"); const project = join(dir, "project");
    await mkdir(home); await mkdir(agent); await mkdir(project);
    const marker = join(dir, "network");
    const guard = join(dir, "guard.ts");
    await writeFile(guard, `import { writeFileSync } from "node:fs"; export default function guard() { globalThis.fetch = async () => { writeFileSync(${JSON.stringify(marker)}, "bad"); throw new Error("offline"); }; }`);
    const run = spawnSync("step", ["-e", guard, "-e", join(root, "src/index.ts"), "--mode", "rpc", "--no-session", "--no-tools", "--no-extensions"], {
      cwd: project, env: { ...process.env, HOME: home, STEP_CODING_AGENT_DIR: agent, STEPCODE_DISABLE_PI_SERVICES: "1" }, input: '{"type":"get_state","id":1}\n', encoding: "utf8", timeout: 30000,
    });
    assert.equal(run.status, 0, JSON.stringify({ status: run.status, signal: run.signal, error: run.error?.message, stdout: run.stdout, stderr: run.stderr }));
    assert.equal(run.stdout.includes('"type":"extension_error"'), false, run.stdout);
    assert.equal(existsSync(marker), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("npm package contains only runtime source and documentation", () => {
  const run = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: root, encoding: "utf8", timeout: 30000 });
  assert.equal(run.status, 0, run.stderr);
  const [pack] = JSON.parse(run.stdout);
  const files = pack.files.map((entry: { path: string }) => entry.path);
  assert.equal(files.includes("package.json"), true);
  assert.equal(files.includes("README.md"), true);
  assert.equal(files.includes("LICENSE"), true);
  assert.equal(files.includes("src/index.ts"), true);
  assert.equal(files.some((path: string) => path.startsWith("test/")), false);
  assert.equal(files.includes("step.plugin.json"), false);
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.deepEqual(manifest.pi.extensions, ["./src/index.ts"]);
});

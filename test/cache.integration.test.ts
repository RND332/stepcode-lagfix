import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { type TestContext } from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const temp = new URL("../.test-tmp/", import.meta.url).pathname;

test("real multi-turn provider requests retain an identical historical prefix", { timeout: 45000 }, async (t: TestContext) => {
  await mkdir(temp, { recursive: true });
  const dir = await mkdtemp(join(temp, "cache-"));
  const bodies: Array<{ messages: Array<{ role: string; content: unknown }> }> = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    bodies.push(JSON.parse(raw) as { messages: Array<{ role: string; content: unknown }> });
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ id: "chatcmpl-test", object: "chat.completion.chunk", created: 1, model: "lagfix-mock", choices: [{ index: 0, delta: { role: "assistant", content: "Acknowledged." }, finish_reason: null }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ id: "chatcmpl-test", object: "chat.completion.chunk", created: 1, model: "lagfix-mock", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 5000, completion_tokens: 3, total_tokens: 5003, prompt_tokens_details: { cached_tokens: 1000 } } })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address !== null && typeof address !== "string");
  let child: ChildProcessWithoutNullStreams | undefined;
  let output = "";
  let errors = "";
  const signal = AbortSignal.timeout(45000);
  const waitFor = (predicate: () => boolean) => {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    const cleanup = () => {
      child!.stdout.off("data", check);
      child!.off("exit", onExit);
      signal.removeEventListener("abort", onAbort);
    };
    const check = () => {
      if (!predicate()) return;
      cleanup();
      resolve();
    };
    const onExit = (code: number | null) => {
      cleanup();
      reject(new Error(`Step exited ${code}\n${output}\n${errors}`));
    };
    const onAbort = () => {
      cleanup();
      reject(new Error(`Timed out waiting for Step RPC\n${output}\n${errors}`));
    };
    if (signal.aborted) return Promise.reject(new Error(`Timed out waiting for Step RPC\n${output}\n${errors}`));
    child!.stdout.on("data", check);
    child!.on("exit", onExit);
    signal.addEventListener("abort", onAbort, { once: true });
    check();
    return promise;
  };
  t.after(async () => {
    signal.dispatchEvent(new Event("abort"));
    if (child && child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      try { process.kill(-child.pid, "SIGKILL"); } catch {}
      await exited;
    }
    child?.stdin.destroy();
    child?.stdout.destroy();
    child?.stderr.destroy();
    server.closeAllConnections();
    const closed = Promise.withResolvers<void>();
    server.close(() => closed.resolve());
    await closed.promise;
    await rm(dir, { recursive: true, force: true });
  });
  const agent = join(dir, "agent");
    const sessionDir = join(dir, "sessions");
    await mkdir(agent);
    await mkdir(sessionDir);
    const entries: unknown[] = [{ type: "session", version: 3, id: "11111111-1111-7111-8111-111111111111", timestamp: new Date().toISOString(), cwd: dir, dateContext: "runtime" }];
    let parent: string | null = null;
    const append = (entry: Record<string, unknown>) => {
      const id = Math.random().toString(16).slice(2, 10);
      entries.push({ ...entry, id, parentId: parent, timestamp: new Date().toISOString() });
      parent = id;
    };
    append({ type: "model_change", provider: "lagfix-mock", modelId: "mock" });
    append({ type: "thinking_level_change", thinkingLevel: "off" });
    append({ type: "message", message: { role: "user", content: "Inspect the history.", timestamp: Date.now() } });
    for (let i = 0; i < 12; i++) {
      const id = `call_${i}`;
      append({ type: "message", message: { role: "assistant", content: [{ type: "toolCall", id, name: "bash", arguments: { command: "printf output" } }], api: "openai-completions", provider: "lagfix-mock", model: "mock", usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "toolUse", timestamp: Date.now() } });
      append({ type: "message", message: { role: "toolResult", toolCallId: id, toolName: "bash", isError: false, content: [{ type: "text", text: `${i}:${"x".repeat(20000)}\nlast line ${i}` }], timestamp: Date.now() } });
    }
    append({ type: "message", message: { role: "assistant", content: [{ type: "text", text: "History ready." }], api: "openai-completions", provider: "lagfix-mock", model: "mock", usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop", timestamp: Date.now() } });
    const sessionPath = join(sessionDir, "synthetic.jsonl");
    await writeFile(sessionPath, entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
    const providerPath = join(dir, "provider.ts");
    await writeFile(providerPath, `export default function(pi) { pi.registerProvider("lagfix-mock", { name: "Lagfix Mock", baseUrl: "http://127.0.0.1:${address.port}/v1", apiKey: "local", api: "openai-completions", models: [{ id: "mock", name: "Mock", reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 128000, maxTokens: 1024 }] }); }`);
    child = spawn("step", ["--mode", "rpc", "--no-extensions", "--no-tools", "--no-skills", "--no-context-files", "--resume", sessionPath, "-e", providerPath, "-e", join(root, "src/index.ts")], {
      cwd: dir,
      env: { ...process.env, HOME: join(dir, "home"), STEP_CODING_AGENT_DIR: agent, STEPCODE_DISABLE_PI_SERVICES: "1" },
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { errors += chunk; });
    child.stdin.write('{"type":"get_state","id":1}\n');
    await waitFor(() => output.includes('"command":"get_state"'));
    child.stdin.write('{"type":"prompt","message":"First follow-up","id":"p1"}\n');
    await waitFor(() => bodies.length === 1);
    await waitFor(() => (output.match(/"type":"agent_end"/g) ?? []).length >= 1);
    child.stdin.write('{"type":"get_session_stats","id":"stats"}\n');
    await waitFor(() => output.includes('"command":"get_session_stats"'));
    const stats = output.split("\n").filter((line) => line.includes('"command":"get_session_stats"')).at(-1)!;
    const response = JSON.parse(stats) as { data: { tokens: { cacheRead: number; input: number } } };
    assert.equal(response.data.tokens.cacheRead, 1000);
    assert.equal(response.data.tokens.input > 0, true);
    const firstBody = bodies[0]!;
    assert.equal(firstBody.messages.some((message) => JSON.stringify(message).includes("lagfix: oversized tool output projected")), true);
    assert.equal(JSON.stringify(firstBody).includes("x".repeat(20000)), false);
    child.stdin.write('{"type":"prompt","message":"Second follow-up","id":"p2"}\n');
    await waitFor(() => bodies.length === 2);
    assert.deepEqual(bodies[1]!.messages.slice(0, firstBody.messages.length), firstBody.messages);
    assert.equal(output.includes('"type":"extension_error"'), false, output);
});

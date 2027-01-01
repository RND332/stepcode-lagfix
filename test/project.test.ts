import assert from "node:assert/strict";
import test from "node:test";
import { projectContext } from "../src/project.ts";
import { previewToolResult } from "../src/preview.ts";
import { defaultSettings, parseSettings } from "../src/settings.ts";
import type { MessageLike } from "../src/history.ts";

const large = "x".repeat(20000);
const messages: MessageLike[] = [
  { role: "user", content: "Keep this intact" },
  { role: "assistant", content: [{ type: "text", text: large }] },
  { role: "toolResult", toolCallId: "a", toolName: "bash", isError: false, content: [{ type: "text", text: large }] },
  { role: "toolResult", toolCallId: "b", toolName: "bash", isError: true, content: [{ type: "text", text: large }] },
  { role: "toolResult", toolCallId: "c", toolName: "read", isError: false, content: [{ type: "text", text: large }, { type: "image", data: "AA==" }] },
  { role: "toolResult", toolCallId: "d", toolName: "read", isError: false, content: [{ type: "text", text: "short" }] },
];

test("projection is deterministic and preserves protected content and originals", () => {
  const first = projectContext(messages, defaultSettings);
  const second = projectContext(messages, defaultSettings);
  assert.deepEqual(first, second);
  assert.equal(first.stats.projected, 1);
  assert.equal(first.messages[0], messages[0]);
  assert.equal(first.messages[1], messages[1]);
  assert.equal(first.messages[3], messages[3]);
  assert.equal(first.messages[4], messages[4]);
  assert.equal(first.messages[5], messages[5]);
  assert.equal(messages[2]!.content instanceof Array, true);
  assert.equal((messages[2]!.content as Array<{ text: string }>)[0]!.text.length, 20000);
  assert.equal(JSON.stringify(first.messages[2]).includes("Full output is in the session transcript"), true);
});

test("appending a turn leaves every prior projected message byte-identical", () => {
  const before = projectContext(messages, defaultSettings).messages;
  const extended = [...messages, { role: "user" as const, content: "next" }, { role: "toolResult" as const, isError: false as const, content: [{ type: "text" as const, text: "y".repeat(9000) }] }];
  const after = projectContext(extended, defaultSettings).messages;
  assert.deepEqual(after.slice(0, before.length), before);
});

test("disabled projection returns unchanged messages without scanning", () => {
  const input = [{ role: "toolResult", content: [{ type: "text", text: large }], isError: false }];
  const result = projectContext(input, { ...defaultSettings, compactTools: false });
  assert.deepEqual(result.messages, input);
  assert.equal(result.stats.projected, 0);
});

test("failed and chunkable results remain complete", () => {
  const input: MessageLike[] = [
    { role: "toolResult", toolName: "bash", isError: false, content: [{ type: "text", text: `${"x".repeat(20000)}\nexit code: 1` }] },
    { role: "toolResult", toolName: "read_file", isError: false, content: [{ type: "text", text: large }] },
  ];
  const result = projectContext(input, defaultSettings);
  assert.equal(result.stats.projected, 0);
  assert.equal(result.messages[0], input[0]);
  assert.equal(result.messages[1], input[1]);
});

test("preview retains head tail and diagnostic lines within budget", () => {
  const input: MessageLike = { role: "toolResult", toolName: "bash", isError: false, content: [{ type: "text", text: `HEAD\n${"x".repeat(20000)}\nAssertionError: expected true\nTAIL` }] };
  const result = projectContext([input], { ...defaultSettings, maxToolChars: 16000, previewChars: 1200 });
  const text = JSON.stringify(result.messages[0]);
  assert.equal(text.includes("HEAD"), true);
  assert.equal(text.includes("TAIL"), true);
  assert.equal(text.includes("AssertionError: expected true"), true);
});

test("long diagnostic lines cannot displace the final failure line", () => {
  const content = [{ type: "text", text: `${"HEAD\n"}${"e".repeat(3000)}ERROR: ${"d".repeat(3000)}\n${"x".repeat(20000)}\nFINAL_FAILURE: connection refused` }];
  const preview = previewToolResult(content, 1200);
  assert.equal(preview.text.length <= 1200, true);
  assert.equal(preview.text.endsWith("FINAL_FAILURE: connection refused"), true);
});

test("settings validate malformed values and unsafe bounds", () => {
  assert.deepEqual(parseSettings("{}"), defaultSettings);
  assert.equal(parseSettings('{"maxToolChars":8000,"previewChars":300}').maxToolChars, 8000);
  for (const invalid of ["null", "[]", '{"compactTools":1}', '{"maxToolChars":-1}', '{"previewChars":5000}', '{"previewChars":5000,"maxToolChars":4000}']) {
    assert.throws(() => parseSettings(invalid), invalid);
  }
});

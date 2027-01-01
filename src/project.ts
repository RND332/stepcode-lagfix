import type { MessageLike } from "./history.ts";
import { previewToolResult } from "./preview.ts";
import type { LagfixSettings } from "./settings.ts";

export interface ProjectionStats {
  messages: number;
  projected: number;
  beforeChars: number;
  afterChars: number;
}

function inspectContent(content: unknown): { chars: number; images: number } {
  if (typeof content === "string") return { chars: content.length, images: 0 };
  if (!Array.isArray(content)) return { chars: 0, images: 0 };
  let chars = 0;
  let images = 0;
  for (const block of content) {
    if (block !== null && typeof block === "object") {
      const value = block as Record<string, unknown>;
      if (value.type === "text" && typeof value.text === "string") chars += value.text.length;
      if (value.type === "image") images++;
    }
  }
  return { chars, images };
}

function looksLikeFailure(message: MessageLike): boolean {
  if (message.isError !== false) return true;
  const tool = message.toolName;
  if (typeof tool === "string" && ["read", "read_file", "list_directory", "ls", "find", "find_files", "grep", "search_files"].includes(tool)) return true;
  let tail = "";
  for (const block of Array.isArray(message.content) ? message.content : []) {
    if (block !== null && typeof block === "object") {
      const value = block as Record<string, unknown>;
      if (value.type === "text" && typeof value.text === "string") tail = (tail + value.text.slice(-12000)).slice(-12000);
    }
  }
  return /(?:^|\n)(?:exit code: [1-9]\d*|Error:|FAILED|panic:|Traceback|Exception|npm ERR!|AssertionError)/m.test(tail);
}

/**
 * Deterministic request-only projection. A given tool result always produces
 * identical bytes, so appending turns cannot invalidate the provider prefix.
 * Canonical session entries are never mutated. Chunkable reads, images and
 * likely failures remain complete.
 */
export function projectContext(messages: readonly MessageLike[], settings: LagfixSettings): { messages: MessageLike[]; stats: ProjectionStats } {
  const stats: ProjectionStats = { messages: messages.length, projected: 0, beforeChars: 0, afterChars: 0 };
  if (!settings.compactTools || messages.length === 0) {
    for (const message of messages) stats.beforeChars += inspectContent(message.content).chars;
    stats.afterChars = stats.beforeChars;
    return { messages: [...messages], stats };
  }
  const output = new Array<MessageLike>(messages.length);
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]!;
    const size = inspectContent(message.content);
    stats.beforeChars += size.chars;
    if (message.role !== "toolResult" || size.chars <= settings.maxToolChars || !Array.isArray(message.content) || size.images > 0 || looksLikeFailure(message)) {
      stats.afterChars += size.chars;
      output[i] = message;
      continue;
    }
    const preview = previewToolResult(message.content, settings.previewChars);
    const marker = `[lagfix: oversized tool output projected; ${preview.originalChars.toLocaleString("en-US")} chars. Full output is in the session transcript. Re-run with narrower output if needed.]\n`;
    output[i] = { ...message, content: [{ type: "text", text: marker + preview.text }] };
    stats.afterChars += marker.length + preview.text.length;
    stats.projected++;
  }
  return { messages: output, stats };
}

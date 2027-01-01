export interface Preview {
  readonly text: string;
  readonly images: number;
  readonly blocks: number;
  readonly originalChars: number;
}

/** Preserve head, tail and diagnostic lines within one deterministic budget. */
export function previewToolResult(content: readonly unknown[], budget: number): Preview {
  let originalChars = 0;
  let images = 0;
  let blocks = 0;
  let head = "";
  let tail = "";
  const salient: string[] = [];
  const headBudget = Math.floor(budget * 0.4);
  const tailBudget = Math.floor(budget * 0.35);
  let salientChars = 0;
  for (const raw of content) {
    if (raw === null || typeof raw !== "object") continue;
    const block = raw as Record<string, unknown>;
    if (block.type === "text") {
      const text = typeof block.text === "string" ? block.text : "";
      originalChars += text.length;
      blocks++;
      if (head.length < headBudget) head += text.slice(0, headBudget - head.length);
      if (tailBudget > 0) tail = (tail + text).slice(-tailBudget);
      const pattern = /^.*(?:error|fail|panic|traceback|exception|warning|exit code|stack trace|\.\w+:\d+|\.\w+\(\d+).*$/gim;
      for (const match of text.matchAll(pattern)) {
        const diagnosticBudget = Math.max(0, budget - headBudget - tailBudget);
        const remaining = diagnosticBudget - salientChars - 1;
        if (remaining <= 0 || salient.length >= 20) break;
        const line = match[0].slice(0, Math.min(300, remaining));
        salient.push(line);
        salientChars += line.length + 1;
      }
    } else if (block.type === "image") {
      images++;
      blocks++;
    }
  }
  const ellipsis = " … ";
  const tailText = tail.trimStart();
  const tailSuffix = tailText ? ellipsis + tailText.slice(-Math.max(0, tailBudget)) : "";
  const prefixBudget = Math.max(0, budget - tailSuffix.length);
  const headText = head.trimEnd().slice(0, Math.min(headBudget, prefixBudget));
  let diagnostics = salient.length > 0 ? `[diagnostics]\n${salient.join("\n")}` : "";
  const separator = headText && diagnostics ? ellipsis : "";
  const diagnosticBudget = Math.max(0, prefixBudget - headText.length - separator.length);
  if (diagnostics.length > diagnosticBudget) diagnostics = diagnostics.slice(0, diagnosticBudget);
  return { text: headText + separator + diagnostics + tailSuffix, images, blocks, originalChars };
}

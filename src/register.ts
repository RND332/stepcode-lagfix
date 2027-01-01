import type { ExtensionAPI, ExtensionContext, MessageLike } from "@step-harness/coding-agent";
import { projectContext } from "./project.ts";
import type { LagfixSettings } from "./settings.ts";

export interface LagfixInstallOptions {
  readonly settings: LagfixSettings;
  readonly disabledReason?: string;
}

function isMessage(value: unknown): value is MessageLike {
  return value !== null && typeof value === "object";
}

export function installLagfix(pi: ExtensionAPI, options: LagfixInstallOptions): void {
  const settings = options.settings;
  let ready = false;
  let last = "";
  pi.on("session_start", (_event, ctx) => {
    ready = true;
    if (ctx.hasUI) {
      ctx.ui.notify(settings.compactTools
        ? `lagfix: tool outputs over ${settings.maxToolChars} chars use stable request previews`
        : `lagfix disabled: ${options.disabledReason ?? "compactTools=false"}`, settings.compactTools ? "info" : "error");
    }
  });
  pi.on("session_shutdown", () => {
    ready = false;
  });
  pi.on("context", (event) => {
    if (!ready) return undefined;
    const messages = event.messages.filter(isMessage);
    const result = projectContext(messages, settings);
    if (result.stats.projected === 0) return undefined;
    last = `${result.stats.projected} results, ${result.stats.beforeChars.toLocaleString("en-US")} → ${result.stats.afterChars.toLocaleString("en-US")} chars`;
    return { messages: result.messages };
  });
  pi.registerCommand("lagfix", {
    description: "Show deterministic request compaction status",
    handler: async (_args, ctx: ExtensionContext) => {
      ctx.ui.notify(last ? `lagfix: ${last}` : "lagfix: no oversized tool outputs in the last request", "info");
    },
  });
}

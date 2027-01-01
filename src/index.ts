import type { ExtensionAPI } from "@step-harness/coding-agent";
import { createLagfixHost } from "./host.ts";
import { defaultSettings } from "./settings.ts";
import { installLagfix } from "./register.ts";

export default async function lagfix(pi: ExtensionAPI): Promise<void> {
  try {
    installLagfix(pi, { settings: await createLagfixHost().readSettings() });
  } catch (error) {
    installLagfix(pi, {
      settings: { ...defaultSettings, compactTools: false },
      disabledReason: error instanceof Error ? error.message : String(error),
    });
  }
}

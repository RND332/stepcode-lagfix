import { getAgentDir } from "@step-harness/coding-agent";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { defaultSettings, parseSettings, type LagfixSettings } from "./settings.ts";

export interface LagfixHost {
  readonly settingsPath: string;
  readSettings(): Promise<LagfixSettings>;
}

export function createLagfixHost(): LagfixHost {
  const settingsPath = join(getAgentDir(), "lagfix.json");
  return {
    settingsPath,
    async readSettings() {
      try {
        return parseSettings(await readFile(settingsPath, "utf8"));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return { ...defaultSettings };
        throw error;
      }
    },
  };
}


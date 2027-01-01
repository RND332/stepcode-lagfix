export interface LagfixSettings {
  /** Project oversized successful tool text in outgoing requests only. */
  compactTools: boolean;
  /** Keep tool results at or below this character count complete. */
  maxToolChars: number;
  /** Maximum preview characters per oversized tool result. */
  previewChars: number;
}

export const defaultSettings: LagfixSettings = {
  compactTools: true,
  maxToolChars: 16000,
  previewChars: 1200,
};

export function parseSettings(text: string): LagfixSettings {
  const value: unknown = JSON.parse(text);
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("settings must be an object");
  const input = value as Record<string, unknown>;
  const settings = { ...defaultSettings };
  if (input.compactTools !== undefined) {
    if (typeof input.compactTools !== "boolean") throw new Error("compactTools must be boolean");
    settings.compactTools = input.compactTools;
  }
  for (const key of ["maxToolChars", "previewChars"] as const) {
    if (input[key] !== undefined) {
      const n = input[key];
      if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) throw new Error(`${key} must be a non-negative integer`);
      settings[key] = n;
    }
  }
  if (settings.previewChars > 4000 || settings.previewChars > settings.maxToolChars) throw new Error("previewChars must be <= 4000 and <= maxToolChars");
  return settings;
}

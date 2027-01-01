declare module "@step-harness/coding-agent" {
  export interface MessageLike {
    role?: unknown;
    content?: unknown;
    toolName?: unknown;
    toolCallId?: unknown;
    isError?: unknown;
    timestamp?: unknown;
  }
  export interface ContextEvent {
    messages: MessageLike[];
  }
  export interface ExtensionAPI {
    on(name: "session_start", handler: (event: unknown, ctx: ExtensionContext) => unknown): void;
    on(name: "session_shutdown", handler: (event: unknown, ctx: ExtensionContext) => unknown): void;
    on(name: "context", handler: (event: ContextEvent, ctx: ExtensionContext) => unknown): void;
    registerCommand(name: string, options: { description: string; handler: (args: string, ctx: ExtensionContext) => unknown }): void;
  }
  export interface ExtensionContext {
    cwd: string;
    mode: string;
    hasUI: boolean;
    ui: { notify(message: string, kind: string): void };
  }
  export function getAgentDir(): string;
}

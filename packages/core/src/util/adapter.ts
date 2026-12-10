import { Action } from './action.js'
import { SilkweaveContext } from './context.js'

export interface SilkweaveOptions {
  name: string
  description: string
  version: string
  /**
   * MCP server `instructions` sent in the `initialize` / `server/discover`
   * result - server-wide usage rules for the host to put in the model's
   * context (e.g. "call Status first", "ask before destructive actions").
   * Honored by every MCP adapter (`stdio`, `http`, `mcpTransport`, `edge`,
   * nestjs `mcp()`, nextjs `app.mcp()`); ignored by non-MCP adapters. When
   * skills are also served, the skills pointer is appended after this text.
   */
  instructions?: string
  /**
   * Run the dev-time action linter on `start()` (warns about missing/short tool
   * descriptions and undescribed input params - mistakes that degrade agent
   * tool-use). Warnings go to stderr via `console.warn`. Default `true`; set
   * `false` to silence in production.
   */
  lint?: boolean
}

export interface Adapter {
  context: SilkweaveContext
  allActions?: boolean
  start(actions: Action[]): Promise<void>
  stop(): Promise<void>
}

export type AdapterGenerator = (options: SilkweaveOptions, baseContext: SilkweaveContext) => Adapter

export type AdapterFactory<T = void> = (options: T) => AdapterGenerator

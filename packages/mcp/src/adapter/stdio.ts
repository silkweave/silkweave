import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio, type StdioServerHandle } from '@modelcontextprotocol/server/stdio'
import {
  AdapterFactory,
  OnToolCall,
  Skill,
  SkillDefinition,
  validateActionDisposition,
  assertZodV4Schemas
} from '@silkweave/core'
import { serverInstructions } from '../handlers/mcpServer.js'
import { registerTools } from '../handlers/registerTools.js'
import { prepareSkills } from '../handlers/skills.js'

export interface StdioAdapterOptions {
  /** Telemetry hook invoked once per tool call (fire-and-forget). */
  onToolCall?: OnToolCall
  /**
   * Agent skills to serve: `skill://` file resources + `ListSkills`/`GetSkill`
   * tools + a server-instructions pointer. Requires `@silkweave/skills`
   * (optional peer); resolved once at start.
   */
  skills?: (Skill | SkillDefinition)[]
  /** EXPERIMENTAL: also serve the SEP-2640 draft extension (`skills/list`/`skills/get` + capability). */
  skillsExtension?: boolean
  /**
   * Also serve 2025-era MCP clients (the `initialize` handshake) on the same
   * connection. Off by default: Silkweave speaks protocol
   * 2026-07-28 only, and a 2025-only client gets the SDK's
   * unsupported-protocol-version error. Enable it for hosts that have not
   * moved to 2026-07-28 yet (older Claude Code versions, v1 SDK clients).
   */
  legacy?: boolean
}

export const stdio: AdapterFactory<StdioAdapterOptions | void> = (adapterOptions) => {
  return (options, baseContext) => {
    const context = baseContext.fork({ adapter: 'stdio' })
    let handle: StdioServerHandle | undefined
    return {
      context,
      start: async (actions) => {
        // Skills resolve async (file reads + digests), so they are prepared
        // here rather than in the generator - instructions are ctor-only.
        const serving = await prepareSkills(adapterOptions?.skills, { extension: adapterOptions?.skillsExtension })
        const all = serving ? [...actions, ...serving.actions] : actions
        all.forEach(assertZodV4Schemas)
        all.forEach(validateActionDisposition)
        // serveStdio may call the factory more than once (a discarded
        // `server/discover` probe, then the connection), so build per call.
        const instructions = serverInstructions(options.instructions, serving?.instructions)
        const factory = () => {
          const server = new McpServer(
            {
              name: options.name,
              description: options.description,
              version: options.version
            },
            {
              capabilities: { tools: {}, logging: {}, ...(serving ? { resources: {} } : {}) },
              ...(instructions ? { instructions } : {})
            }
          )
          registerTools(server, all, context, {
            logStream: false,
            onToolCall: adapterOptions?.onToolCall,
            serverInfo: { name: options.name, version: options.version }
          })
          serving?.register(server)
          return server
        }
        // Build one instance eagerly so a registration error (e.g. two action
        // names colliding as the same PascalCase tool) rejects start() as it
        // did before, instead of surfacing on the first handshake as an
        // opaque internal error. serveStdio's factory is lazy.
        await factory().close()
        // Protocol 2026-07-28; 2025-era clients (the initialize handshake) only
        // with the `legacy` opt-in. Errors go to stderr - stdout is the
        // protocol channel - since serveStdio reports only via onerror.
        handle = serveStdio(factory, {
          legacy: adapterOptions?.legacy ? 'serve' : 'reject',
          onerror: (error) => console.error('MCP stdio error:', error)
        })
      },
      stop: async () => {
        await handle?.close()
      }
    }
  }
}

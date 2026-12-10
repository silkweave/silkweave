import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { createContext, type Action } from '@silkweave/core'
import { fileURLToPath } from 'url'
import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { stdio } from './stdio.js'

function action(name: string): Action {
  return { name, description: `${name} action`, input: z.object({}), run: async () => ({ ok: true }) } as Action
}

const fixture = fileURLToPath(new URL('./fixtures/stdioServer.ts', import.meta.url))

// Spawn the real stdio adapter (tsx, source conditions) and read the
// instructions the initialize/discover handshake delivered.
async function instructionsOver(env: Record<string, string>): Promise<string | undefined> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', '--conditions=@silkweave/source', fixture],
    env: { ...(process.env as Record<string, string>), ...env },
    stderr: 'ignore'
  })
  const client = new Client(
    { name: 'stdio-test', version: '0.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } }
  )
  try {
    await client.connect(transport)
    return client.getInstructions()
  } finally {
    await client.close()
  }
}

describe('stdio', () => {
  it('rejects start() when two actions collide on the same tool name', async () => {
    const adapter = stdio()({ name: 'test', description: 'test', version: '0.0.0' }, createContext())
    await expect(adapter.start([action('foo-bar'), action('foo_bar')])).rejects.toThrow(/FooBar/)
  })

  it('sends no instructions by default', async () => {
    expect(await instructionsOver({})).toBeUndefined()
  }, 30_000)

  it('sends the server instructions', async () => {
    expect(await instructionsOver({ INSTRUCTIONS: 'Call Status first.' })).toBe('Call Status first.')
  }, 30_000)

  it('joins server instructions and the skills pointer, server text first', async () => {
    const text = await instructionsOver({ INSTRUCTIONS: 'Call Status first.', WITH_SKILLS: '1' })
    expect(text?.startsWith('Call Status first.\n\n')).toBe(true)
    expect(text).toContain('deploy-checklist')
  }, 30_000)
})

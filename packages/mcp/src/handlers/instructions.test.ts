import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createContext, defineSkill, type Action, type SilkweaveOptions } from '@silkweave/core'
import express from 'express'
import { type Server } from 'http'
import { type AddressInfo } from 'net'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { serverInstructions } from './mcpServer.js'
import { mcpTransport, type McpTransportOptions } from './transport.js'

const hello = {
  name: 'hello',
  description: 'Say hello to the caller',
  input: z.object({}),
  run: async () => ({ ok: true })
} as Action

const skills = [
  defineSkill({
    files: { 'SKILL.md': '---\nname: deploy-checklist\ndescription: Walk the release checklist\n---\n\n# Deploy\n' }
  })
]

const servers: Server[] = []

afterEach(() => {
  servers.splice(0).forEach((server) => server.close())
})

async function instructionsOver(
  identity: Partial<SilkweaveOptions>,
  options: McpTransportOptions = {},
  headers: Record<string, string> = {}
): Promise<string | undefined> {
  const app = express()
  const transport = mcpTransport(
    { name: 'instructions', description: 'test', version: '0.0.0', ...identity },
    createContext({ adapter: 'http' }),
    [hello],
    options
  )
  await transport.ready
  app.post('/mcp', express.json(), transport.post)
  const server = app.listen(0)
  servers.push(server)
  const url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`)
  const client = new Client({ name: 'test', version: '0.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } })
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }))
  const text = client.getInstructions()
  await client.close()
  return text
}

describe('serverInstructions', () => {
  it('joins own text first, skips empty parts, and is undefined when nothing applies', () => {
    expect(serverInstructions()).toBeUndefined()
    expect(serverInstructions('  ', '')).toBeUndefined()
    expect(serverInstructions('Own.', undefined)).toBe('Own.')
    expect(serverInstructions(undefined, 'Skills.')).toBe('Skills.')
    expect(serverInstructions('Own.\n', 'Skills.')).toBe('Own.\n\nSkills.')
  })
})

describe('server instructions over HTTP', () => {
  it('sends none by default', async () => {
    expect(await instructionsOver({})).toBeUndefined()
  })

  it('sends the server instructions', async () => {
    expect(await instructionsOver({ instructions: 'Call Status first.' })).toBe('Call Status first.')
  })

  it('joins server instructions and the skills pointer, server text first', async () => {
    const text = await instructionsOver({ instructions: 'Call Status first.' }, { skills })
    expect(text?.startsWith('Call Status first.\n\n')).toBe(true)
    expect(text).toContain('deploy-checklist')
  })

  it('keeps the server text when a filter hides the skills', async () => {
    const filterActions: McpTransportOptions['filterActions'] = (all, request) =>
      request.headers['x-role'] === 'insider' ? all : all.filter((action) => !action.tags?.includes('silkweave/skills'))
    expect(await instructionsOver({ instructions: 'Call Status first.' }, { skills, filterActions })).toBe(
      'Call Status first.'
    )
    expect(
      await instructionsOver({ instructions: 'Call Status first.' }, { skills, filterActions }, { 'x-role': 'insider' })
    ).toContain('deploy-checklist')
  })
})

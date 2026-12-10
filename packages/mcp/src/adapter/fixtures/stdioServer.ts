// Spawned by stdio.test.ts: a real stdio adapter configured from env vars.
import { defineSkill, silkweave, type Action } from '@silkweave/core'
import { z } from 'zod/v4'
import { stdio } from '../stdio.js'

const hello = {
  name: 'hello',
  description: 'Say hello to the caller',
  input: z.object({}),
  run: async () => ({ ok: true })
} as Action

const skills = process.env.WITH_SKILLS
  ? [
      defineSkill({
        files: {
          'SKILL.md': '---\nname: deploy-checklist\ndescription: Walk the release checklist\n---\n\n# Deploy\n'
        }
      })
    ]
  : undefined

await silkweave({
  name: 'stdio-fixture',
  description: 'stdio fixture',
  version: '0.0.0',
  lint: false,
  instructions: process.env.INSTRUCTIONS || undefined
})
  .adapter(stdio({ skills }))
  .action(hello)
  .start()

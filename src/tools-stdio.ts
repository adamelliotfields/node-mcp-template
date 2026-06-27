#!/usr/bin/env node

import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'

import { registerWorkspaceTools } from './lib/tools.ts'

const ROOT = process.cwd()
let roots = [ROOT]

async function listRoots(server: McpServer, workspaceRoot: string): Promise<string[]> {
  if (!server.server.getClientCapabilities()?.roots) {
    return [await realpath(workspaceRoot)]
  }

  const { roots } = await server.server.listRoots()
  const nextRoots = await Promise.all(
    roots
      .filter((root) => root.uri.startsWith('file://'))
      .map((root) => realpath(fileURLToPath(root.uri)))
  )

  return nextRoots.length > 0 ? nextRoots : [await realpath(workspaceRoot)]
}

const server = new McpServer({
  name: 'mcp-tools',
  version: '0.1.0'
})

async function refreshRoots() {
  roots = await listRoots(server, ROOT)
}

async function confirmDestructiveCommand(command: string, cwd: string) {
  if (!server.server.getClientCapabilities()?.elicitation) {
    throw new Error(
      'This command requires confirmation, but the client does not support elicitation'
    )
  }

  const result = await server.server.elicitInput({
    mode: 'form',
    message: `Confirm execution of a potentially destructive shell command in ${cwd}.`,
    requestedSchema: {
      type: 'object',
      properties: {
        confirm: {
          type: 'boolean',
          title: 'Run command',
          description: `Run: ${command}`
        }
      },
      required: ['confirm']
    }
  })

  if (result.action !== 'accept' || result.content?.confirm !== true) {
    throw new Error('Command execution was not confirmed')
  }
}

registerWorkspaceTools(server, {
  workspaceRoot: ROOT,
  getRoots: () => roots,
  confirmDestructiveCommand,
  includeManualConfirmation: true
})

async function main() {
  server.server.setNotificationHandler('notifications/roots/list_changed', async () => {
    await refreshRoots()
  })
  await server.connect(new StdioServerTransport())
  await refreshRoots()
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})

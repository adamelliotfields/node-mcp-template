#!/usr/bin/env node

import { realpath } from 'node:fs/promises'
import { serve } from '@hono/node-server'
import { createMcpHonoApp } from '@modelcontextprotocol/hono'
import { McpServer, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server'

import { registerWorkspaceTools } from './lib/tools.ts'

const ROOT = process.env.TOOLS_MCP_ROOT ?? process.cwd()
const PORT = Number.parseInt(process.env.TOOLS_MCP_PORT ?? '3000', 10)
const TOKEN = process.env.TOOLS_MCP_TOKEN ?? 'secret'
const roots = [await realpath(ROOT)]

function stringify(value: unknown): string {
  return JSON.stringify(
    value,
    (_, entry) => (typeof entry === 'bigint' ? entry.toString() : entry),
    2
  )
}

function unauthorized() {
  return new Response(
    stringify({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized' },
      id: null
    }),
    {
      status: 401,
      headers: {
        'content-type': 'application/json',
        'www-authenticate': 'Bearer'
      }
    }
  )
}

function isAuthorized(request: Request, token: string): boolean {
  return request.headers.get('authorization') === `Bearer ${token}`
}

function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: 'mcp-tools-http', version: '0.1.0' },
    {
      instructions:
        'Stateless HTTP workspace tools server protected by a Bearer token. Paths are resolved inside the process working directory.'
    }
  )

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
    confirmDestructiveCommand
  })

  return server
}

const app = createMcpHonoApp()

app.use('/mcp', async (context, next) => {
  if (!isAuthorized(context.req.raw, TOKEN)) return unauthorized()
  await next()
})

app.all('/mcp', async (context) => {
  if (context.req.method !== 'POST') {
    return context.json(
      {
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Method not allowed' },
        id: null
      },
      405
    )
  }

  const requestServer = createMcpServer()
  const requestTransport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  })

  await requestServer.connect(requestTransport)
  return requestTransport.handleRequest(context.req.raw, {
    parsedBody: (context as { get: (key: string) => unknown }).get('parsedBody')
  })
})

const httpServer = serve({ fetch: app.fetch, port: PORT }, () => {
  console.error(`Listening at http://localhost:${PORT}/mcp`)
})

process.on('SIGINT', () => {
  httpServer.close()
  process.exit(0)
})

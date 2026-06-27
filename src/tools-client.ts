#!/usr/bin/env node

import { stdin as input, stdout as output } from 'node:process'
import { createInterface } from 'node:readline/promises'
import { pathToFileURL } from 'node:url'
import { Client, type ElicitRequest } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

function contentText(content: unknown): string {
  if (typeof content !== 'object' || content === null || !('text' in content)) return ''
  return String(content.text)
}

function textContent(content: unknown): string {
  if (!Array.isArray(content)) return ''
  return content.map(contentText).filter(Boolean).join('\n')
}

function usage(): string {
  return [
    'Usage:',
    '  node src/tools-client.ts list_tools',
    '  node src/tools-client.ts <tool-name> [json-arguments]',
    '',
    'Examples:',
    '  node src/tools-client.ts read_file \'{"path":"package.json"}\'',
    '  node src/tools-client.ts glob_search \'{"pattern":"src/**/*.ts"}\'',
    '  node src/tools-client.ts exec_shell \'{"command":"pwd"}\''
  ].join('\n')
}

function parseArguments() {
  const [name = 'list_tools', jsonArguments = '{}'] = process.argv.slice(2)

  try {
    return {
      listTools: name === 'list_tools',
      toolName: name,
      toolArguments: JSON.parse(jsonArguments) as Record<string, unknown>
    }
  } catch (error) {
    throw new Error(
      `Invalid JSON arguments: ${error instanceof Error ? error.message : String(error)}\n\n${usage()}`
    )
  }
}

async function confirm(message: string): Promise<boolean> {
  const readline = createInterface({ input, output })

  try {
    const answer = await readline.question(`${message}\nRun command? [y/N] `)
    return ['y', 'yes'].includes(answer.trim().toLowerCase())
  } finally {
    readline.close()
  }
}

const client = new Client(
  {
    name: 'mcp-tools-client',
    version: '0.1.0'
  },
  {
    capabilities: {
      roots: { listChanged: true },
      elicitation: { form: {} }
    }
  }
)

client.setRequestHandler('roots/list', () => ({
  roots: [
    {
      uri: pathToFileURL(process.cwd()).href,
      name: 'workspace'
    }
  ]
}))

client.setRequestHandler('elicitation/create', async (request) => {
  const params = (request as ElicitRequest).params

  if (params.mode && params.mode !== 'form') {
    throw new Error(`Unsupported elicitation mode: ${params.mode}`)
  }

  return {
    action: 'accept' as const,
    content: {
      confirm: await confirm(params.message)
    }
  }
})

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['src/tools-stdio.ts'],
  cwd: process.cwd(),
  stderr: 'inherit'
})

try {
  const { listTools, toolName, toolArguments } = parseArguments()

  await client.connect(transport)

  if (listTools) {
    const { tools } = await client.listTools()

    for (const tool of tools) {
      console.log(`${tool.name}${tool.description ? ` - ${tool.description}` : ''}`)
    }

    process.exitCode = 0
  } else {
    const result = await client.callTool({
      name: toolName,
      arguments: toolArguments
    })
    const text = textContent(result.content)

    if (text) {
      console.log(text)
    } else {
      console.log(JSON.stringify(result, null, 2))
    }

    if (result.isError) {
      process.exitCode = 1
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await client.close()
}

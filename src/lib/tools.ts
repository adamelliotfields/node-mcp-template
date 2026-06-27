import { execFile, spawn } from 'node:child_process'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

const execFileAsync = promisify(execFile)
const defaultTimeoutMs = 30000
const defaultMaxOutputBytes = 1024 * 1024
const maxTimeoutMs = 120000
const maxOutputBytes = 10 * 1024 * 1024

type RunResult = {
  stdout: string
  stderr: string
  exitCode: number | null
  signal: NodeJS.Signals | null
  timedOut: boolean
  stdoutTruncated: boolean
  stderrTruncated: boolean
}

type RegisterWorkspaceToolsOptions = {
  workspaceRoot: string
  getRoots: () => string[]
  confirmDestructiveCommand: (command: string, cwd: string) => Promise<void>
  includeManualConfirmation?: boolean
}

/** Builds a text tool result with optional structured content. */
export function textResult(text: string, structuredContent: Record<string, unknown> = {}) {
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent
  }
}

/** Converts unknown thrown values into readable error messages. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Builds a model-visible domain error result for failed tool calls. */
export function errorResult(error: unknown, structuredContent: Record<string, unknown> = {}) {
  const message = errorMessage(error)
  return {
    ...textResult(message, { ...structuredContent, error: message }),
    isError: true
  }
}

/** Checks whether a canonical path is contained by a filesystem root. */
export function isInsideRoot(inputPath: string, root: string): boolean {
  return inputPath === root || inputPath.startsWith(`${root}${path.sep}`)
}

/** Resolves existing path segments so boundary checks account for symlinks. */
export async function canonicalizeForBoundary(inputPath: string): Promise<string> {
  try {
    return await realpath(inputPath)
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === 'ENOENT' || error.code === 'ENOTDIR')
    ) {
      return path.join(
        await canonicalizeForBoundary(path.dirname(inputPath)),
        path.basename(inputPath)
      )
    }
    throw error
  }
}

/** Detects command failures that mean a search completed with no matches. */
export function isNoMatches(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 1 &&
    'stderr' in error &&
    error.stderr === ''
  )
}

/** Runs a command with stdin input and captures stdout, stderr, and exit code. */
async function execFileWithInput(command: string, args: string[], input: string, cwd: string) {
  return new Promise<{ stdout: string; stderr: string; exitCode: number }>((resolve, reject) => {
    const child = spawn(command, args, { cwd })
    let stdout = ''
    let stderr = ''

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', reject)
    child.on('close', (exitCode) => resolve({ stdout, stderr, exitCode: exitCode ?? 0 }))
    child.stdin.end(input)
  })
}

/** Appends process output without exceeding the configured byte limit. */
export function appendChunk(current: string, chunk: Buffer, maxBytes: number) {
  const currentBytes = Buffer.byteLength(current)
  const remaining = maxBytes - currentBytes

  if (remaining <= 0) {
    return { text: current, truncated: true }
  }

  if (chunk.byteLength <= remaining) {
    return { text: current + chunk.toString('utf8'), truncated: false }
  }

  return { text: current + chunk.subarray(0, remaining).toString('utf8'), truncated: true }
}

/** Heuristically identifies shell commands that may mutate important state. */
export function commandLooksDestructive(command: string): boolean {
  return /(^|[;&|()\s])(?:sudo\s+)?(rm\b|rmdir\b|mv\b|cp\b|chmod\b|chown\b|git\s+(clean|reset|checkout|restore|push)\b|npm\s+(publish|unpublish)\b)/.test(
    command
  )
}

/** Runs a shell command with timeout, process-group cleanup, and output caps. */
function runShell(command: string, cwd: string, timeoutMs: number, maxOutputBytes: number) {
  return new Promise<RunResult>((resolve, reject) => {
    const child = spawn(command, {
      cwd,
      detached: process.platform !== 'win32',
      shell: true,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    let stdoutTruncated = false
    let stderrTruncated = false
    let timedOut = false
    let closed = false
    const killProcess = (signal: NodeJS.Signals) => {
      if (process.platform === 'win32') {
        child.kill(signal)
        return
      }

      try {
        if (child.pid) process.kill(-child.pid, signal)
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'ESRCH') {
          throw error
        }
      }
    }

    const timeout = setTimeout(() => {
      timedOut = true
      killProcess('SIGTERM')
      setTimeout(() => {
        if (!closed) killProcess('SIGKILL')
      }, 1000).unref()
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => {
      const next = appendChunk(stdout, chunk, maxOutputBytes)
      stdout = next.text
      stdoutTruncated ||= next.truncated
    })
    child.stderr.on('data', (chunk: Buffer) => {
      const next = appendChunk(stderr, chunk, maxOutputBytes)
      stderr = next.text
      stderrTruncated ||= next.truncated
    })
    child.on('error', reject)
    child.on('close', (exitCode, signal) => {
      closed = true
      clearTimeout(timeout)
      resolve({ stdout, stderr, exitCode, signal, timedOut, stdoutTruncated, stderrTruncated })
    })
  })
}

/** Registers workspace filesystem, search, edit, diff, and shell tools. */
export function registerWorkspaceTools(server: McpServer, options: RegisterWorkspaceToolsOptions) {
  const { workspaceRoot, getRoots, confirmDestructiveCommand, includeManualConfirmation } = options

  async function resolveWorkspacePath(inputPath: string): Promise<string> {
    const resolved = path.resolve(workspaceRoot, inputPath)
    const canonical = await canonicalizeForBoundary(resolved)

    if (!getRoots().some((root) => isInsideRoot(canonical, root))) {
      throw new Error(`Path escapes filesystem roots: ${inputPath}`)
    }

    return resolved
  }

  function relativeToWorkspace(inputPath: string): string {
    return path.relative(workspaceRoot, inputPath) || '.'
  }

  server.registerTool(
    'read_file',
    {
      title: 'Read file',
      description: 'Read a UTF-8 text file from the workspace.',
      inputSchema: z.object({ path: z.string().describe('Workspace-relative file path') })
    },
    async ({ path: filePath }) => {
      try {
        const resolved = await resolveWorkspacePath(filePath)
        const text = await readFile(resolved, 'utf8')
        return textResult(text, { path: relativeToWorkspace(resolved), text })
      } catch (error) {
        return errorResult(error, { path: filePath })
      }
    }
  )

  server.registerTool(
    'glob_search',
    {
      title: 'Glob search',
      description: 'List workspace files matching a glob pattern using fd.',
      inputSchema: z.object({
        pattern: z.string().describe('Glob pattern, for example src/**/*.ts'),
        path: z.string().default('.').describe('Workspace-relative directory to search')
      })
    },
    async ({ pattern, path: searchPath }) => {
      try {
        const resolved = await resolveWorkspacePath(searchPath)
        const { stdout } = await execFileAsync(
          'fd',
          ['--type', 'file', '--glob', pattern, resolved],
          {
            cwd: workspaceRoot
          }
        )
        const files = stdout
          .trim()
          .split('\n')
          .filter(Boolean)
          .map((filePath) => relativeToWorkspace(path.resolve(filePath)))
        return textResult(files.join('\n'), { files })
      } catch (error) {
        if (isNoMatches(error)) {
          return textResult('', { files: [] })
        }
        return errorResult(error, { path: searchPath, pattern })
      }
    }
  )

  server.registerTool(
    'grep_search',
    {
      title: 'Grep search',
      description: 'Search workspace file contents using ripgrep regular expressions.',
      inputSchema: z.object({
        pattern: z.string().describe('Regular expression to search for'),
        path: z.string().default('.').describe('Workspace-relative file or directory to search'),
        include: z.string().optional().describe('Optional glob include filter, for example *.ts')
      })
    },
    async ({ pattern, path: searchPath, include }) => {
      try {
        const resolved = await resolveWorkspacePath(searchPath)
        const args = ['--line-number', '--with-filename', '--color', 'never']
        if (include) {
          args.push('-g', include)
        }
        args.push(pattern, resolved)
        const { stdout } = await execFileAsync('rg', args, { cwd: workspaceRoot })
        const matches = stdout.trim().split('\n').filter(Boolean)
        return textResult(matches.join('\n'), { matches })
      } catch (error) {
        if (isNoMatches(error)) {
          return textResult('', { matches: [] })
        }
        return errorResult(error, { path: searchPath, pattern })
      }
    }
  )

  server.registerTool(
    'write_file',
    {
      title: 'Write file',
      description:
        'Write a UTF-8 text file in the workspace, creating parent directories as needed.',
      inputSchema: z.object({
        path: z.string().describe('Workspace-relative file path'),
        content: z.string().describe('File content to write')
      })
    },
    async ({ path: filePath, content }) => {
      try {
        const resolved = await resolveWorkspacePath(filePath)
        await mkdir(path.dirname(resolved), { recursive: true })
        await writeFile(resolved, content, 'utf8')
        return textResult(`Wrote ${relativeToWorkspace(resolved)}`, {
          path: relativeToWorkspace(resolved)
        })
      } catch (error) {
        return errorResult(error, { path: filePath })
      }
    }
  )

  server.registerTool(
    'edit_file',
    {
      title: 'Edit file',
      description: 'Replace an exact text occurrence in a workspace file.',
      inputSchema: z.object({
        path: z.string().describe('Workspace-relative file path'),
        oldText: z.string().describe('Exact text to replace'),
        newText: z.string().describe('Replacement text'),
        replaceAll: z
          .boolean()
          .default(false)
          .describe('Replace all occurrences instead of just one')
      })
    },
    async ({ path: filePath, oldText, newText, replaceAll }) => {
      try {
        const resolved = await resolveWorkspacePath(filePath)
        const original = await readFile(resolved, 'utf8')
        if (!original.includes(oldText)) {
          throw new Error(`Text not found in ${filePath}`)
        }
        const updated = replaceAll
          ? original.split(oldText).join(newText)
          : original.replace(oldText, newText)
        await writeFile(resolved, updated, 'utf8')
        return textResult(`Edited ${relativeToWorkspace(resolved)}`, {
          path: relativeToWorkspace(resolved)
        })
      } catch (error) {
        return errorResult(error, { path: filePath })
      }
    }
  )

  server.registerTool(
    'apply_diff',
    {
      title: 'Apply diff',
      description: 'Apply a unified diff to workspace files using git apply.',
      inputSchema: z.object({ diff: z.string().describe('Unified diff content') })
    },
    async ({ diff }) => {
      try {
        const { stdout, stderr, exitCode } = await execFileWithInput(
          'git',
          ['apply', '--whitespace=nowarn', '-'],
          diff,
          getRoots()[0] ?? workspaceRoot
        )
        if (exitCode === 0) {
          return textResult(stdout || stderr || 'Applied diff', { stdout, stderr })
        }
        return {
          ...textResult(stdout || stderr, { stdout, stderr, exitCode }),
          isError: true
        }
      } catch (error) {
        return errorResult(error)
      }
    }
  )

  server.registerTool(
    'exec_shell',
    {
      title: 'Execute shell command',
      description:
        'Run a shell command in a workspace-relative directory and return captured output.',
      inputSchema: z.object({
        command: z.string().describe('Shell command to execute'),
        cwd: z.string().default('.').describe('Workspace-relative working directory'),
        timeoutMs: z.number().int().positive().max(maxTimeoutMs).default(defaultTimeoutMs),
        maxOutputBytes: z
          .number()
          .int()
          .positive()
          .max(maxOutputBytes)
          .default(defaultMaxOutputBytes),
        ...(includeManualConfirmation ? { requireConfirmation: z.boolean().default(false) } : {})
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true
      }
    },
    async (args) => {
      const { command, cwd, timeoutMs, maxOutputBytes } = args
      const requireConfirmation = 'requireConfirmation' in args && args.requireConfirmation === true

      try {
        const resolvedCwd = await resolveWorkspacePath(cwd)

        if (requireConfirmation || commandLooksDestructive(command)) {
          await confirmDestructiveCommand(command, cwd)
        }

        const result = await runShell(command, resolvedCwd, timeoutMs, maxOutputBytes)
        const isError = result.exitCode !== 0 || result.timedOut

        return {
          ...textResult(result.stdout || result.stderr, result),
          isError
        }
      } catch (error) {
        return errorResult(error, { cwd, command })
      }
    }
  )
}

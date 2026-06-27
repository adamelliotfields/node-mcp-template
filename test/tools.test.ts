import assert from 'node:assert/strict'
import { mkdir, mkdtemp, realpath, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  appendChunk,
  canonicalizeForBoundary,
  commandLooksDestructive,
  errorMessage,
  errorResult,
  isInsideRoot,
  isNoMatches,
  textResult
} from '../src/lib/tools.ts'

describe('textResult', () => {
  it('returns text content with structured content', () => {
    assert.deepEqual(textResult('hello', { value: 1 }), {
      content: [{ type: 'text', text: 'hello' }],
      structuredContent: { value: 1 }
    })
  })

  it('defaults structured content to an empty object', () => {
    assert.deepEqual(textResult('hello'), {
      content: [{ type: 'text', text: 'hello' }],
      structuredContent: {}
    })
  })
})

describe('errorMessage', () => {
  it('formats Error and non-Error values', () => {
    assert.equal(errorMessage(new Error('boom')), 'boom')
    assert.equal(errorMessage('plain failure'), 'plain failure')
    assert.equal(errorMessage(42), '42')
  })
})

describe('errorResult', () => {
  it('returns an error tool result with merged structured content', () => {
    assert.deepEqual(errorResult(new Error('boom'), { path: 'file.txt' }), {
      content: [{ type: 'text', text: 'boom' }],
      structuredContent: { path: 'file.txt', error: 'boom' },
      isError: true
    })
  })
})

describe('isInsideRoot', () => {
  it('accepts the root itself and descendants only', () => {
    const root = path.join(path.sep, 'tmp', 'workspace')

    assert.equal(isInsideRoot(root, root), true)
    assert.equal(isInsideRoot(path.join(root, 'src', 'index.ts'), root), true)
    assert.equal(isInsideRoot(`${root}-other`, root), false)
    assert.equal(isInsideRoot(path.join(path.sep, 'tmp'), root), false)
  })
})

describe('canonicalizeForBoundary', () => {
  it('resolves existing paths', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'tools-test-'))
    const nested = path.join(directory, 'nested')
    await mkdir(nested)

    assert.equal(await canonicalizeForBoundary(nested), await realpath(nested))
  })

  it('preserves missing suffix after real existing parent', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'tools-test-'))
    const missing = path.join(directory, 'missing', 'file.txt')

    assert.equal(await canonicalizeForBoundary(missing), missing)
  })

  it('resolves symlinked parent segments', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'tools-test-'))
    const target = path.join(directory, 'target')
    const link = path.join(directory, 'link')
    await mkdir(target)
    await writeFile(path.join(target, 'file.txt'), 'content')
    await symlink(target, link)

    assert.equal(
      await canonicalizeForBoundary(path.join(link, 'missing.txt')),
      path.join(await realpath(target), 'missing.txt')
    )
  })
})

describe('isNoMatches', () => {
  it('detects ripgrep and fd no-match failures', () => {
    assert.equal(isNoMatches({ code: 1, stderr: '' }), true)
    assert.equal(isNoMatches({ code: 1, stderr: 'failed' }), false)
    assert.equal(isNoMatches({ code: 2, stderr: '' }), false)
    assert.equal(isNoMatches(new Error('failed')), false)
  })
})

describe('appendChunk', () => {
  it('appends within the byte limit', () => {
    assert.deepEqual(appendChunk('ab', Buffer.from('cd'), 4), {
      text: 'abcd',
      truncated: false
    })
  })

  it('truncates chunks that exceed the byte limit', () => {
    assert.deepEqual(appendChunk('ab', Buffer.from('cdef'), 4), {
      text: 'abcd',
      truncated: true
    })
  })

  it('marks output truncated when already at the byte limit', () => {
    assert.deepEqual(appendChunk('abcd', Buffer.from('ef'), 4), {
      text: 'abcd',
      truncated: true
    })
  })
})

describe('commandLooksDestructive', () => {
  it('flags mutating shell commands', () => {
    assert.equal(commandLooksDestructive('rm file.txt'), true)
    assert.equal(commandLooksDestructive('sudo rm file.txt'), true)
    assert.equal(commandLooksDestructive('git reset --hard'), true)
    assert.equal(commandLooksDestructive('npm publish'), true)
    assert.equal(commandLooksDestructive('ls && chmod 600 secret'), true)
  })

  it('ignores read-only commands and substrings', () => {
    assert.equal(commandLooksDestructive('ls -la'), false)
    assert.equal(commandLooksDestructive('git status'), false)
    assert.equal(commandLooksDestructive('npm test'), false)
    assert.equal(commandLooksDestructive('echo remove'), false)
  })
})

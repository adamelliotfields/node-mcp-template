import { builtinModules } from 'node:module'
import { join } from 'node:path'

import { defineConfig } from 'rolldown'

const NAME = 'mcp-tools'

export default defineConfig({
  input: 'src/tools-stdio.ts',
  platform: 'node',
  output: {
    file: join('dist', `${NAME}.cjs`),
    format: 'cjs'
  },
  external: [
    // exclude node built-ins
    ...builtinModules,
    ...builtinModules.map((m) => `node:${m}`)
  ],
  resolve: {
    extensions: ['.ts', '.js', '.json', '.node']
  }
})

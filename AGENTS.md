# node-mcp-template

This is a template for building stdio and Streamable HTTP Model Context Protocol servers in Node.js using TypeScript.

## Tree

```sh
.
├── AGENTS.md
├── README.md
├── biome.json
├── notes
│   └── *.md
├── package.json
├── rolldown.config.ts
├── src
│   └── *.ts
├── test
│   └── *.test.ts
└── tsconfig.json
```

## Formatting

Use StandardJS style:

```yaml
printWidth: 100
tabWidth: 2
useTabs: false
semi: false
singleQuote: true
quoteProps: as-needed
trailingComma: none
bracketSpacing: true
objectWrap: preserve
arrowParens: always
```

## TypeScript

Use `npm run check` to check for TypeScript errors. Use `tsgo` not `tsc` otherwise.

Local relative imports between TypeScript source files must include the `.ts` extension, e.g. `./lib/tools.ts`.

## Linting

Use `npm run lint:fix` to automatically fix errors with Biome.

## Testing

Use `npm run test` to run tests with `node --test`. Write tests in `./test/*.test.ts` using `node:test` and `node:assert/strict`.

## Building

Use `npm run build` to strip types and bundle with Rolldown.

## Notes

Search `./notes/*.md` as a reference for building production servers using best practices.

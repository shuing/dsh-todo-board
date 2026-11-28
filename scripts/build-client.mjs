/**
 * Zero-dependency client bundle assembler.
 *
 * Concatenates `src/client/*.js` in lexical order inside the single
 * `window.__ModuleLoader__.load(...)` envelope required by DSH, stamps `BUILD`
 * from `package.json`, writes `client/client.js`, and checks syntax.
 */

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIR = join(ROOT, 'src', 'client')
const OUT_FILE = join(ROOT, 'client', 'client.js')
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

const files = readdirSync(SRC_DIR)
  .filter((name) => name.endsWith('.js'))
  .sort()

if (files.length === 0) {
  throw new Error('No source files found in ' + SRC_DIR)
}

const chunks = files.map((file) => {
  const body = readFileSync(join(SRC_DIR, file), 'utf8')
    .replace(/__DSHTB_VERSION__/g, PKG.version)
    .trimEnd()
  return '// ===== ' + file + ' =====\n' + body
})

const output = [
  'window.__ModuleLoader__.load({ id: "dsh-todo-board", factory: (require) => {',
  'var module = { exports: {} }; var exports = module.exports;',
  "'use strict'",
  '',
  'const React = require(\'react\')',
  'const h = React.createElement',
  '',
  chunks.join('\n\n'),
  '',
  'return module.exports;',
  '} });',
  '',
].join('\n')

writeFileSync(OUT_FILE, output, 'utf8')
execFileSync(process.execPath, ['--check', OUT_FILE], { stdio: 'inherit' })
console.log('built client/client.js (' + files.length + ' modules, v' + PKG.version + ', ' + output.length + ' bytes)')

/**
 * Parity check: the README template vs. exported PLAN_TEMPLATE.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLAN_TEMPLATE } from '../lib/index.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
const heading = readme.indexOf('### 复制这段给模型')
assert.ok(heading >= 0, 'the README still has the "复制这段给模型" section')

const fence = readme.indexOf('```', heading)
assert.ok(fence > heading, 'and a fenced block under it')
const open = readme.indexOf('\n', fence)
const close = readme.indexOf('```', open)
assert.ok(close > open, 'and the block is closed')

const documented = readme.slice(open + 1, close).replace(/\r\n/g, '\n').replace(/\n$/, '')
assert.equal(
  documented,
  PLAN_TEMPLATE,
  'the README template and PLAN_TEMPLATE are the same text, character for character.',
)

assert.ok(
  readFileSync(join(ROOT, 'lib', 'tool.js'), 'utf8').includes('PLAN_TEMPLATE,'),
  'the skill body interpolates PLAN_TEMPLATE rather than restating it',
)

console.log(
  'template OK — README and PLAN_TEMPLATE agree (' + PLAN_TEMPLATE.split('\n').length + ' lines)',
)

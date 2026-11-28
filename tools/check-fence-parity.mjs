/**
 * Parity check: our restated browser-trust fence (`lib/http.js`) vs. the
 * harness's own (`dsh-client-connection@0.2.2+`).
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { requestRejection } from '../lib/http.js'

const CONNECTION =
  process.env.DSHTB_CONNECTION ??
  'C:/Users/XIAO/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-client-connection/lib/index.js'

let harnessSource
try {
  harnessSource = readFileSync(CONNECTION, 'utf8')
} catch (err) {
  console.error('SKIP: the harness connection package is not reachable at ' + CONNECTION)
  console.error('      set DSHTB_CONNECTION to its lib/index.js to run this check.')
  process.exit(0)
}

function extractOptional(source, name) {
  const start = source.indexOf('function ' + name + '(')
  if (start < 0) return ''
  const end = source.indexOf('\n}', start)
  assert.ok(end > start, 'found the end of ' + name)
  return source.slice(start, end + 2) + '\n'
}

function extract(source, name) {
  const code = extractOptional(source, name)
  assert.ok(code !== '', 'found ' + name + ' in the harness source')
  return code
}

const harnessIsTrusted = new Function(
  extract(harnessSource, 'header$1') +
    extract(harnessSource, 'isLoopbackHostname') +
    extract(harnessSource, 'parseAuthority') +
    extract(harnessSource, 'canonicalAuthority') +
    extract(harnessSource, 'isTrustedAuthority') +
    extractOptional(harnessSource, 'isBindAddressAuthority') +
    extractOptional(harnessSource, 'isSameAuthorityOrigin') +
    extract(harnessSource, 'isTrustedApiRequest') +
    '; return isTrustedApiRequest',
)()

const CASES = [
  { host: '127.0.0.1:3080' },
  { host: '127.0.0.1' },
  { host: 'localhost:3080' },
  { host: 'localhost' },
  { host: 'LOCALHOST:3080' },
  { host: '[::1]:3080' },
  { host: '127.0.0.2:3080' },
  { host: '127.255.255.255' },
  { host: '128.0.0.1' },
  { host: '192.168.1.50:3080' },
  { host: '127.0.0.1.example.com' },
  { host: 'evil.example' },
  { host: '0x7f.0.0.1' },
  { host: '127.1' },
  { host: '127.0.0.1:80' },
  { host: '127.0.0.1:080' },
  { host: 'not a host at all' },
  { host: '' },
  { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' },
  { host: '127.0.0.1:3080', origin: 'http://evil.example' },
  { host: '127.0.0.1:3080', origin: 'https://127.0.0.1:3080' },
  { host: '127.0.0.1:443', origin: 'https://127.0.0.1' },
  { host: '127.0.0.1:80', origin: 'http://127.0.0.1' },
  { host: '127.0.0.1:3080', origin: 'not a url' },
  { host: '127.0.0.1:3080', 'sec-fetch-site': 'cross-site' },
  { host: '127.0.0.1:3080', 'sec-fetch-site': 'same-origin' },
  { host: '127.0.0.1:3080', 'sec-fetch-site': 'none' },
]

const TRUSTED_SETS = [[], ['harness.internal'], ['harness.internal:9000']]
const BIND_HOSTS = [undefined, '192.168.1.50']

let compared = 0
for (const bindHost of BIND_HOSTS) {
  for (const trusted of TRUSTED_SETS) {
    for (const testCase of CASES) {
      const headers = { host: testCase.host }
      if (testCase.origin !== undefined) headers.origin = testCase.origin
      if (testCase['sec-fetch-site'] !== undefined) headers['sec-fetch-site'] = testCase['sec-fetch-site']

      const harnessAllows = harnessIsTrusted({ headers }, trusted, bindHost, 'http:')
      const oursAllows = requestRejection({ headers }, trusted, bindHost, 'http:') === undefined
      compared += 1
      assert.equal(
        oursAllows,
        harnessAllows,
        'fence agrees for ' +
          JSON.stringify({ trusted, bindHost, headers }) +
          ' (harness=' + harnessAllows + ', ours=' + oursAllows + ')',
      )
    }
  }
}

console.log(
  'parity  OK — our fence agrees with the harness on all ' + compared +
    ' host/bindHost/origin/fetch-metadata cases',
)

// Confirm `connection.requestRejection` still performs BOTH Host/Origin and browserAuth checks.
const admitStart = harnessSource.indexOf('admit(request) {')
const rrStart = harnessSource.indexOf('requestRejection(request) {')
const gateSlice =
  admitStart >= 0
    ? harnessSource.slice(admitStart, admitStart + 600)
    : harnessSource.slice(rrStart, rrStart + 600)
assert.ok(gateSlice.includes('isTrusted('), 'harness gate still checks Host/Origin trust')
assert.ok(gateSlice.includes('browserAuth'), 'harness gate still checks browser session authentication')
console.log('parity  OK — harness connection.requestRejection still enforces both trust & browserAuth')

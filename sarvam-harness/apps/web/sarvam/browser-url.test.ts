import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDevServerUrl, parseAddress } from './src/browser-url.ts'

const app = 'http://127.0.0.1:4500'
const url = (input: string) => { const result = parseAddress(input, app); return result.ok ? result.target.url : result.reason }

test('bare local addresses are http dev servers, other bare names https', () => {
  assert.equal(url('localhost:5173'), 'http://localhost:5173/')
  assert.equal(url('[::1]:8000/a'), 'http://[::1]:8000/a')
  assert.equal(url('http://0.0.0.0:3000'), 'http://localhost:3000/')
  assert.equal(url('example.com'), 'https://example.com/')
})

test('refuses the harness origin under every loopback name, and other schemes', () => {
  for (const input of ['127.0.0.1:4500', 'localhost:4500/api', 'http://[::1]:4500', '0.0.0.0:4500', 'http://app.localhost:4500', 'http://127.1:4500', 'http://[::ffff:127.0.0.1]:4500']) {
    assert.equal(url(input), 'application-origin', input)
  }
  assert.equal(url('javascript:alert(1)'), 'protocol')
  assert.equal(url('file:///etc/passwd'), 'protocol')
  assert.equal(url('http://user:pw@example.com'), 'credentials')
})

test('recognises dev server URLs', () => {
  assert.ok(isDevServerUrl('http://localhost:3000/x'))
  assert.ok(!isDevServerUrl('https://localhost.evil.com'))
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { outOfCredits } from './src/account.ts'
import { appCommandOf, appCommands, applySuggestion, defaultPick, withoutMention, mentionMatches, mentionQuery, slashMatches, slashQuery, type Suggestion } from './src/composer-menu.ts'

const item = (name: string, kind: Suggestion['kind']): Suggestion => ({ name, kind, description: '' })

test('detects slash and mention tokens', () => {
  assert.equal(slashQuery('/Com'), 'com')
  assert.equal(slashQuery('/plan now'), undefined)
  assert.equal(mentionQuery('@'), '')
  assert.equal(mentionQuery('see @src/a'), 'src/a')
  assert.equal(mentionQuery('see @"my dir/a'), 'my dir/a')
  assert.equal(mentionQuery('see @"my dir/" '), undefined)
  assert.equal(mentionQuery('me@example'), undefined)
})

test('offers app commands for the screen and yields to Host names', () => {
  const names = appCommands({ panel: () => {}, newChat: () => {} }, [item('files', 'skill')]).map(entry => entry.name)
  assert.deepEqual(names, ['context', 'terminal', 'changes', 'computer', 'new'])
  assert.deepEqual(appCommands({ chooseFolder: () => {} }, []).map(entry => entry.name), ['folder'])
})

test('shows every slash match in group order', () => {
  const many = Array.from({ length: 12 }, (_, n) => item(`s${n}`, 'skill'))
  const found = slashMatches([...many, item('as', 'command'), item('set', 'command'), item('news', 'app')], 's')
  assert.equal(found.length, 15)
  assert.deepEqual(found.slice(0, 4).map(entry => entry.name), ['news', 'set', 'as', 's0'])
  assert.equal(defaultPick(found, 'as'), 2)
  assert.equal(defaultPick(found, 's'), 0)
})

test('matches only a fully typed app command', () => {
  const items = [item('new', 'app'), item('plan', 'command')]
  assert.equal(appCommandOf('/new ', items)?.name, 'new')
  assert.equal(appCommandOf('/ne', items), undefined)
  assert.equal(appCommandOf('/plan', items), undefined)
})

test('orders plugins before files and caps files', () => {
  const plugins = [item('Notion', 'plugin'), item('Manage plugins…', 'manage')]
  const files = Array.from({ length: 30 }, (_, n) => item(`f${n}`, 'file'))
  assert.equal(mentionMatches(plugins, files, '').length, 22)
  assert.deepEqual(mentionMatches(plugins, [item('src', 'directory')], 'src').map(entry => entry.name), ['src'])
})

test('replaces the token', () => {
  assert.equal(applySuggestion('ask @no', item('Notion', 'plugin')), 'ask [Use the Notion plugin] ')
  assert.equal(applySuggestion('@gi', item('github', 'server')), '[Use the github tool server] ')
  assert.equal(applySuggestion('read @my', item('my file.md', 'file')), 'read @"my file.md" ')
  assert.equal(applySuggestion('read @"my d', item('my dir', 'directory')), 'read @"my dir/" ')
  assert.equal(applySuggestion('read @', item('$&.ts', 'file')), 'read @$&.ts ')
  assert.equal(applySuggestion('/pl', item('plan', 'command')), '/plan ')
})

test('never defaults to the row that leaves the page', () => {
  assert.equal(defaultPick([item('Manage plugins…', 'manage')], undefined), -1)
  assert.equal(defaultPick([item('Manage plugins…', 'manage'), item('a.ts', 'file')], undefined), 1)
  assert.equal(withoutMention('ping me @'), 'ping me ')
})

test('reports exhausted credits only for payment failures', () => {
  for (const message of ['402 status code (no body)', 'HTTP 402', 'Request failed with status code 402', 'insufficient_quota']) assert.equal(outOfCredits(message), true, message)
  for (const message of ['parse error at line 402', 'read 4020 bytes', 'rate limit 429', undefined]) assert.equal(outOfCredits(message), false, String(message))
})

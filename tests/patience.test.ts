import assert from 'node:assert/strict'
import test from 'node:test'
import { patience } from '../web/patience.js'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const page = (hidden: boolean) => Object.assign(new EventTarget(), { hidden })

test('the time to answer counts only while the page is seen', async () => {
  const tab = page(true)
  let late = 0
  const stop = patience(30, () => late++, tab as any)
  await wait(80)
  assert.equal(late, 0)
  tab.hidden = false
  tab.dispatchEvent(new Event('visibilitychange'))
  await wait(80)
  assert.equal(late, 1)
  stop()
})
test('a waiting that has ended is never late', async () => {
  let late = 0
  const tab = page(false)
  patience(30, () => late++, tab as any)()
  tab.dispatchEvent(new Event('visibilitychange'))
  await wait(80)
  assert.equal(late, 0)
})

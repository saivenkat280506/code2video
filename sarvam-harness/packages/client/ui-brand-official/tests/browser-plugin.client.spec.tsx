// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import { HarnessBrandMark, HarnessBrandName, HarnessHeroBrandMark } from '../src/client/Brand.tsx'
import { en, zh, ja, es, fr, de, ru, pt } from '../src/client/locales.ts'
import { apply as hostApply } from '../src/index.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const HOLES = [
  'sidebar.brand.mark',
  'sidebar.brand.name',
  'conversation.hero.footer',
] as const

const HERO_HOLE = 'conversation.hero.brand.mark'

async function bench(declare = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const register = vi.fn(() => () => {})
  ctx.reflect.provide('locale', { register, bind: () => (key: keyof typeof en) => en[key] })
  const slots = ctx.get('slots') as SlotRegistry
  const declareHoles = () => slots.register({
    name: 'root',
    children: Object.fromEntries([...HOLES, HERO_HOLE].map(name => [name, {
      kind: name === 'conversation.hero.footer' ? 'list' : 'single',
      scope: 'root',
    }])),
  } as never, () => null)
  const disposeHoles = declare ? declareHoles() : undefined
  return { ctx, slots, declareHoles, disposeHoles, register }
}

describe('official browser-brand plugin', () => {
  it('registers one authenticated Studio route on the host', () => {
    const register = vi.fn(() => () => {})
    hostApply({ webServer: { register }, effect: (run: () => unknown) => run() } as never)
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ path: '/studio/sarvam', auth: 'required' }))
  })

  it('requires the slot registry and the dictionaries', () => {
    expect(inject).toEqual(['slots', 'locale'])
  })

  it('registers every shipped language with the same keys', async () => {
    const subject = await bench()
    await subject.ctx.plugin({ inject: [...inject], apply }).await()
    expect(subject.register).toHaveBeenCalledWith('harnessStudio', { zh, en, ja, es, fr, de, ru, pt })
    for (const dictionary of [en, ja, es, fr, de, ru, pt]) expect(Object.keys(dictionary)).toEqual(Object.keys(zh))
  })

  it('keeps local sidebar branding and provides the same blank-home feedback', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'local')
    const subject = await bench()
    await subject.ctx.plugin({ inject: [...inject], apply }).await()
    expect(subject.slots.entries('sidebar.brand.mark')).toHaveLength(0)
    expect(subject.slots.entries('sidebar.brand.name')).toHaveLength(0)
    expect(subject.slots.entries('conversation.hero.footer')).toHaveLength(1)
    expect(subject.slots.entries(HERO_HOLE)).toHaveLength(1)
  })

  it('fills declarations before or after apply and removes every occupant on teardown', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const before = await bench()
    const fiber = before.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)
    expect(before.slots.entries(HERO_HOLE)).toHaveLength(1)

    before.disposeHoles?.()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)
    expect(before.slots.entries(HERO_HOLE)).toHaveLength(0)
    before.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)
    expect(before.slots.entries(HERO_HOLE)).toHaveLength(1)

    await fiber.dispose()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)
    expect(before.slots.entries(HERO_HOLE)).toHaveLength(0)

    const after = await bench(false)
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(0)
    expect(after.slots.entries(HERO_HOLE)).toHaveLength(0)
    after.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(1)
    expect(after.slots.entries(HERO_HOLE)).toHaveLength(1)
  })

  it('registers the home starters, the Explore page and an empty hero mark', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const subject = await bench()
    const fiber = subject.ctx.plugin({ inject: [...inject], apply })
    try {
      await fiber.await()
      const [entry] = subject.slots.entries('conversation.hero.footer')
      expect(entry?.options.id).toBe('home-starters')
      expect(entry?.inject).toBeTypeOf('function')
      expect(subject.slots.entries(HERO_HOLE)).toHaveLength(1)
    } finally {
      await fiber.dispose()
    }
  })

  it('renders the product name, a rail-only sidebar glyph and no home mark', () => {
    const name = render(<HarnessBrandName {...{ t: (key: keyof typeof en) => en[key] } as ComponentProps<typeof HarnessBrandName>} />)
    expect(name.getByText('Sarvam Harness')).toBeTruthy()
    expect(name.getByText('powered by Sarvam AI')).toBeTruthy()
    name.unmount()
    const rail = render(<HarnessBrandMark />)
    expect(rail.container.querySelector('[data-rail-only] svg')).not.toBeNull()
    rail.unmount()
    expect(render(<HarnessHeroBrandMark />).container.childElementCount).toBe(0)
  })
})

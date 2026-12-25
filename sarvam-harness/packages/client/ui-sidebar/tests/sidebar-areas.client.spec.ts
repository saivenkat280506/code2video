import { describe, expect, it } from 'vitest'
import { areaOf, SIDEBAR_AREAS } from '../src/client/areas.ts'
import { en, zh } from '../src/client/locales.ts'

describe('sidebar areas', () => {
  it('places each page in the area that claims it, and the rest with the agent', () => {
    expect([null, 'schedules', 'studio-speech', 'explore', 'plugins'].map(areaOf))
      .toEqual(['agent', 'agent', 'studio', 'explore', 'extend'])
  })

  it('names every area in the dictionaries', () => {
    for (const area of SIDEBAR_AREAS) {
      expect(en[area.label]).toBeTruthy()
      expect(zh[area.label]).toBeTruthy()
    }
  })
})

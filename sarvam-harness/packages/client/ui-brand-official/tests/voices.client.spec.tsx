// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { en } from '../src/client/locales.ts'
import { VoicesPage } from '../src/client/studio/VoicesPage.tsx'
import type { Voice, VoiceStore } from '../src/client/studio/voice-store.ts'

const dictionary: Record<string, string> = en
const t: ComponentProps<typeof VoicesPage>['t'] = (key, values) => {
  const name = values?.['name']
  return (dictionary[key] ?? key).replace('{name}', typeof name === 'string' ? name : '')
}

const clip: Voice = { id: 'a', name: 'Narrator', use: 'audiobooks', gender: 'female', favourite: false, audio: new Blob(['x']) }

const storeOf = (saved: Voice[]) => ({
  load: vi.fn<VoiceStore['load']>().mockResolvedValue(saved),
  put: vi.fn<VoiceStore['put']>().mockResolvedValue(),
  remove: vi.fn<VoiceStore['remove']>().mockResolvedValue(),
})

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:clip')
  URL.revokeObjectURL = vi.fn()
})
afterEach(cleanup)

it('starts empty and saves an added audio file', async () => {
  const store = storeOf([])
  render(<VoicesPage t={t} store={store} />)
  expect(screen.getByText(en['voices.empty'])).toBeTruthy()
  const file = new File(['x'], 'my-take.mp3', { type: 'audio/mpeg' })
  fireEvent.drop(screen.getByText(en['voices.add']), { dataTransfer: { files: [file] } })
  expect(screen.getByDisplayValue('my-take')).toBeTruthy()
  await waitFor(() => { expect(store.put).toHaveBeenCalledWith(expect.objectContaining({ name: 'my-take', audio: file })) })
})

it('plays, features, filters and removes a saved voice', async () => {
  const store = storeOf([clip])
  const view = render(<VoicesPage t={t} store={store} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Play Narrator' }))
  expect(view.container.querySelector('audio')?.getAttribute('src')).toBe('blob:clip')
  fireEvent.click(screen.getByRole('button', { name: 'Favourite Narrator' }))
  expect(screen.queryByText(en['voices.featured.empty'])).toBeNull()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } })
  expect(screen.getByText(en['voices.none'])).toBeTruthy()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Remove Narrator' }))
  expect(store.remove).toHaveBeenCalledWith('a')
  expect(view.container.querySelector('audio')).toBeNull()
})

it('says so when the browser cannot keep voices', async () => {
  const store = storeOf([])
  store.load.mockRejectedValue(new Error('blocked'))
  render(<VoicesPage t={t} store={store} />)
  expect(await screen.findByText(en['voices.unsaved'])).toBeTruthy()
})

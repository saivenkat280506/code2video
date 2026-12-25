// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ExplorePage } from '../src/client/ExplorePage.tsx'
import { HomeStarters } from '../src/client/HomeStarters.tsx'
import { en } from '../src/client/locales.ts'

const dictionary: Record<string, string> = en
const t: ComponentProps<typeof ExplorePage>['t'] = key => dictionary[key] ?? key

afterEach(cleanup)

it('starts a conversation from a capability card and leads to connectors', () => {
  const startWith = vi.fn()
  const openPanel = vi.fn()
  render(<ExplorePage {...{ t, startWith, openPanel }} />)
  fireEvent.click(screen.getByRole('button', { name: new RegExp(en['cap.web.title']) }))
  expect(startWith).toHaveBeenCalledExactlyOnceWith(en['cap.web.prompt'])
  fireEvent.click(screen.getByRole('button', { name: new RegExp(en['cap.tools.title']) }))
  expect(openPanel).toHaveBeenCalledExactlyOnceWith('plugins')
})

it('narrows the cards to one kind of work', () => {
  render(<ExplorePage {...{ t, startWith: vi.fn(), openPanel: vi.fn() }} />)
  fireEvent.click(screen.getByRole('button', { name: en['explore.filter.research'] }))
  expect(screen.getByRole('button', { name: new RegExp(en['cap.web.title']) })).toBeTruthy()
  expect(screen.queryByRole('button', { name: new RegExp(en['cap.files.title']) })).toBeNull()
  expect(screen.queryByRole('button', { name: new RegExp(en['cap.tools.title']) })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: en['explore.filter.all'] }))
  expect(screen.getByRole('button', { name: new RegExp(en['cap.tools.title']) })).toBeTruthy()
})

it('offers four starters on the home', () => {
  const startWith = vi.fn()
  render(<HomeStarters {...{ t, startWith }} />)
  expect(screen.getAllByRole('button')).toHaveLength(4)
  fireEvent.click(screen.getByRole('button', { name: en['cap.files.title'] }))
  expect(startWith).toHaveBeenCalledExactlyOnceWith(en['cap.files.prompt'])
})

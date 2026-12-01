import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { queryClient } from '../api/queryClient'
import { renderForTest } from './jobs/renderForTest'
import { Layout } from './Layout'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  getActions: vi.fn().mockResolvedValue({ items: [], total: 0 }),
}))
Object.defineProperty(window, 'matchMedia', {
  writable: true, value: vi.fn(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })),
})

afterEach(() => { cleanup(); queryClient.clear() })

// Game details lives under Gameday, so the header and the nav both say where you are.
it('titles Game details as Gameday and marks Gameday as the current page', () => {
  renderForTest(
    <Routes><Route element={<Layout />}><Route path="gameday/game/:eventId" element={<p>Game</p>} /></Route></Routes>,
    '/gameday/game/evt-1?week=7',
  )
  const nav = screen.getAllByRole('navigation', { name: 'Main navigation' })[0]
  expect(within(nav).getByRole('link', { name: 'Gameday' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getAllByText('Gameday').length).toBeGreaterThan(1)
  expect(screen.queryByText('Move overview')).toBeNull()
})

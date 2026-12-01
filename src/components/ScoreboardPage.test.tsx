import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ScoreboardPage } from './ScoreboardPage'
import { ApiError, getScoreboard } from '../api/client'
import { queryClient } from '../api/queryClient'
import { CONFIG_STORAGE_KEY } from '../hooks/useDraftConfig'
import { scoreboardFixture } from './scoreboard/fixtures'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ApiError: actual.ApiError,
    getCurrentWeek: vi.fn().mockResolvedValue({ week: 7 }),
    getScoreboard: vi.fn(),
  }
})
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn(() => ({
    matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })),
})

const appDefaults = queryClient.getDefaultOptions()

beforeEach(() => {
  queryClient.setDefaultOptions({ ...appDefaults, queries: { ...appDefaults.queries, retry: false } })
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ league_id: '123', team_id: '7', season: 2026, mode: 'live' }))
  vi.mocked(getScoreboard).mockResolvedValue(scoreboardFixture())
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  queryClient.clear()
  queryClient.setDefaultOptions(appDefaults)
  localStorage.clear()
})

function start() {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={['/scoreboard?week=7']}>
        <Routes>
          <Route path="/scoreboard" element={<ScoreboardPage />} />
        </Routes>
      </MemoryRouter>
    </MantineProvider>,
  )
}

it('shows our matchup first, linked to the Matchup page', async () => {
  start()
  const yours = within(await screen.findByRole('region', { name: 'Your matchup' }))
  expect(yours.getByText('Gridiron Gang')).toBeTruthy()
  expect(yours.getByRole('link', { name: 'Open matchup' }).getAttribute('href')).toBe('/gameday?week=7')
  const league = within(screen.getByRole('region', { name: /League Matchups/ }))
  expect(league.queryByText('Gridiron Gang')).toBeNull()
  expect(league.queryByRole('link', { name: 'Open matchup' })).toBeNull()
})

it('links every other matchup to Gameday read-only, home team first, but not a bye', async () => {
  start()
  const league = within(await screen.findByRole('region', { name: /League Matchups/ }))
  expect(league.getByRole('link', { name: 'Open matchup: Red Zone Raiders vs Pigskin Prophets' }).getAttribute('href'))
    .toBe('/gameday?week=7&team=3')
  expect(league.getAllByRole('link', { name: /^Open matchup: / })).toHaveLength(3)
  const bye = league.getByRole('article', { name: 'Fourth and Forever: bye week' })
  expect(within(bye).queryByRole('link')).toBeNull()
})

it('shows a dash, not 0.0, for a team that has not scored', async () => {
  start()
  const card = await screen.findByRole('article', { name: 'Blitz Brigade vs Sunday Scaries' })
  expect(within(card).getAllByText('—')).toHaveLength(1)
  expect(within(card).queryByText('0.0')).toBeNull()
})

it('falls back to initials when a logo fails to load', async () => {
  start()
  const card = await screen.findByRole('article', { name: /^Touchdown Turtles vs/ })
  const img = card.querySelector('img')
  expect(img).not.toBeNull()
  fireEvent.error(img!)
  expect(within(card).getByText('TT')).toBeTruthy()
})

it('offers Retry when the scoreboard fails to load', async () => {
  vi.mocked(getScoreboard).mockRejectedValue(new ApiError(504, 'ESPN request timed out'))
  start()
  expect(await screen.findByText('Scores unavailable')).toBeTruthy()
  vi.mocked(getScoreboard).mockResolvedValue(scoreboardFixture())
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('region', { name: 'Your matchup' })).toBeTruthy()
})

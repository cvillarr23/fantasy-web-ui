import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { GamedayPage } from './GamedayPage'
import { ApiError, getCurrentWeek, getLineupRoster, getMatchup, getScoreboard } from '../api/client'
import { queryClient } from '../api/queryClient'
import { CONFIG_STORAGE_KEY } from '../hooks/useDraftConfig'
import { matchupFixture } from './matchup/fixtures'
import { scoreboardFixture } from './scoreboard/fixtures'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  getMatchup: vi.fn(), getScoreboard: vi.fn(), getCurrentWeek: vi.fn(), getLineupRoster: vi.fn(),
  getMatchupFeed: vi.fn().mockResolvedValue({ items: [] }), getRecentNews: vi.fn().mockResolvedValue({ has_news_24h: {} }),
  getRosterDeficits: vi.fn().mockResolvedValue({ season: 2026, week: 7, roster_snapshot: 'current', teams: {} }),
  getByeOutlook: vi.fn().mockRejectedValue(new Error('off')), getTeamNames: vi.fn().mockResolvedValue({}),
  getLivePlayers: vi.fn().mockResolvedValue({ players: {} }),
}))

beforeEach(() => {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ league_id: '123', team_id: '7', season: 2026, mode: 'live' }))
  vi.mocked(getCurrentWeek).mockResolvedValue({ week: 7 })
  vi.mocked(getScoreboard).mockResolvedValue(scoreboardFixture())
  vi.mocked(getLineupRoster).mockResolvedValue({ starters: [], bench: [] })
  // As core returns it for team_id=4: the requested team is `our_team`.
  const theirs = matchupFixture()
  vi.mocked(getMatchup).mockResolvedValue({
    ...theirs,
    our_team: { ...theirs.opponent, team: { ...theirs.opponent.team, name: 'Pigskin Prophets' } },
    opponent: { ...theirs.our_team, team: { ...theirs.our_team.team, name: 'Red Zone Raiders' } },
  })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); queryClient.clear() })

function start(url: string) {
  return render(<MantineProvider><MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/gameday" element={<GamedayPage />} />
  </Routes></MemoryRouter></MantineProvider>)
}

it('opens another team\'s matchup read-only, with Home and Away from the scoreboard', async () => {
  start('/gameday?week=7&team=4')
  expect(await screen.findByRole('region', { name: 'Away: Pigskin Prophets' })).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Home: Red Zone Raiders' })).toBeTruthy()
  expect(getMatchup).toHaveBeenCalledWith(2026, 7, '4')
  expect(screen.getByText('Pigskin Prophets win chance', { exact: false })).toBeTruthy()
  // Read-only: none of our lineup tools.
  expect(screen.queryByRole('heading', { name: 'Set your lineup' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Submit lineup changes' })).toBeNull()
  expect(screen.queryByLabelText('Lineup checks')).toBeNull()
  expect(getLineupRoster).not.toHaveBeenCalled()
  const note = screen.getByRole('note')
  expect(note.textContent).toMatch(/Viewing the matchup for Pigskin Prophets\. It's read-only/)
  expect(within(note).getByRole('link', { name: 'Back to your matchup' }).getAttribute('href')).toBe('/gameday?week=7')
})

it('treats our own team id as our page', async () => {
  vi.mocked(getMatchup).mockResolvedValue(matchupFixture())
  start('/gameday?week=7&team=7')
  expect(await screen.findByRole('heading', { name: 'Set your lineup' })).toBeTruthy()
  expect(getMatchup).toHaveBeenCalledWith(2026, 7)
  expect(screen.queryByRole('note')).toBeNull()
})

it('says when the team has a bye', async () => {
  vi.mocked(getMatchup).mockRejectedValue(new ApiError(404, 'No matchup'))
  start('/gameday?week=7&team=9')
  expect(await screen.findByText(/has a bye in week 7: no opponent/)).toBeTruthy()
})

it('says when the team has no matchup at all', async () => {
  vi.mocked(getMatchup).mockRejectedValue(new ApiError(404, 'Unknown team'))
  start('/gameday?week=7&team=99')
  expect(await screen.findByText(/No matchup for this team in week 7/)).toBeTruthy()
})

it('offers Retry when the matchup fails', async () => {
  vi.mocked(getMatchup).mockRejectedValue(new Error('ESPN timed out'))
  start('/gameday?week=7&team=4')
  expect(await screen.findByText(/Couldn't load this matchup/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
})

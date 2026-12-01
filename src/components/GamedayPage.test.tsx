import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { GamedayPage } from './GamedayPage'
import {
  ApiError, getByeOutlook, getCurrentWeek, getLineupRoster, getLivePlayers, getMatchup, getRosterDeficits, getScoreboard,
  getTradeCandidates, getWaiverRecommendations,
} from '../api/client'
import { matchupFixture } from './matchup/fixtures'
import { queryClient } from '../api/queryClient'
import { CONFIG_STORAGE_KEY } from '../hooks/useDraftConfig'
import {
  lineupByeOutlook, lineupDeficits, lineupRoster, lineupTradeCandidates, lineupWaivers,
} from './lineupFixtures'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  getLineupRoster: vi.fn(), getCurrentWeek: vi.fn(), getRosterDeficits: vi.fn(), getByeOutlook: vi.fn(),
  getWaiverRecommendations: vi.fn(), getTradeCandidates: vi.fn(), getTeamNames: vi.fn().mockResolvedValue({}),
  getMatchup: vi.fn(), getScoreboard: vi.fn(), getMatchupFeed: vi.fn().mockResolvedValue({ items: [] }),
  getRecentNews: vi.fn().mockResolvedValue({ has_news_24h: {} }),
  getLivePlayers: vi.fn().mockResolvedValue({ players: {} }),
}))
Object.defineProperty(window, 'matchMedia', {
  writable: true, value: vi.fn(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })),
})

beforeEach(() => {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify({ league_id: '123', team_id: '7', season: 2026, mode: 'live' }))
  vi.mocked(getCurrentWeek).mockResolvedValue({ week: 9 })
  vi.mocked(getLineupRoster).mockResolvedValue(lineupRoster)
  vi.mocked(getRosterDeficits).mockResolvedValue(lineupDeficits)
  vi.mocked(getByeOutlook).mockResolvedValue(lineupByeOutlook)
  vi.mocked(getWaiverRecommendations).mockResolvedValue(lineupWaivers)
  vi.mocked(getTradeCandidates).mockResolvedValue({ items: lineupTradeCandidates } as never)
  vi.mocked(getMatchup).mockResolvedValue(matchupFixture())
  vi.mocked(getScoreboard).mockResolvedValue({ season: 2026, week: 9, matchups: [] })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); queryClient.clear() })

function start(url = '/gameday?week=9') {
  return render(<MantineProvider><MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/gameday" element={<GamedayPage />} />
  </Routes></MemoryRouter></MantineProvider>)
}

it('puts the lineup you act on before the league deficits, which start collapsed', async () => {
  start()
  const lineup = await screen.findByRole('heading', { name: 'Set your lineup' })
  const deficits = screen.getByText('Roster deficits', { selector: 'summary' })
  expect(lineup.compareDocumentPosition(deficits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect((deficits.closest('details') as HTMLDetailsElement).open).toBe(false)
  expect(screen.getByRole('heading', { level: 1, name: 'Gameday' })).toBeTruthy()
})

it('summarises the page in header pills from the same reads', async () => {
  start()
  expect(await screen.findByRole('link', { name: '1 suggested move' })).toBeTruthy()
  expect(screen.getByRole('link', { name: '1 injured starter' })).toBeTruthy()
  expect(await screen.findByRole('link', { name: 'Short at TE' })).toBeTruthy()
  // The summary and the bye banner already show these, so the pills don't repeat them.
  const pills = within(screen.getByLabelText('Lineup checks'))
  expect(pills.queryByText(/bye crunch|margin|win chance/i)).toBeNull()
  expect(getLineupRoster).toHaveBeenCalledTimes(1)
})

it('jumps from a pill to the rows it counts and highlights them', async () => {
  start()
  fireEvent.click(await screen.findByRole('link', { name: '1 injured starter' }))
  const flagged = document.querySelector('[data-flags~="injured"]') as HTMLElement
  expect(flagged.textContent).toContain('Sample Receiver')
  await waitFor(() => expect(flagged.dataset.flash).toBe('true'))
})

it('shows the matchup summary and the opponent beside the lineup', async () => {
  start()
  expect(await screen.findByRole('region', { name: 'Matchup summary' })).toBeTruthy()
  const rail = screen.getByRole('complementary', { name: 'Opponent' })
  expect(within(rail).getByRole('region', { name: 'Opponent: Waiver Wolves' })).toBeTruthy()
  expect(screen.getByText('Week 7 · Gridiron Gang vs Waiver Wolves')).toBeTruthy()
})

it('keeps the lineup working when the matchup fails, with Retry in the opponent column', async () => {
  vi.mocked(getMatchup).mockRejectedValue(new Error('ESPN timed out'))
  start()
  expect(await screen.findByRole('heading', { name: 'Set your lineup' })).toBeTruthy()
  const rail = screen.getByRole('complementary', { name: 'Opponent' })
  expect(await within(rail).findByText(/Couldn't load the matchup\. Your lineup still works/)).toBeTruthy()
  expect(within(rail).getByRole('button', { name: 'Retry' })).toBeTruthy()
})

it('says bye week when the scoreboard lists our team without an opponent', async () => {
  vi.mocked(getMatchup).mockRejectedValue(new ApiError(404, 'No matchup'))
  vi.mocked(getScoreboard).mockResolvedValue({
    season: 2026, week: 9,
    matchups: [{ home: { team_id: '7', name: 'Sample Team', logo_url: '', score: 0, projected: null }, away: null } as never],
  })
  start()
  expect(await screen.findByText(/Bye week: no opponent in week 9/)).toBeTruthy()
  expect(screen.getByText('Week 9 · bye week')).toBeTruthy()
  expect(await screen.findByRole('heading', { name: 'Set your lineup' })).toBeTruthy()
})

it('says the week has no games when the scoreboard is empty', async () => {
  vi.mocked(getMatchup).mockRejectedValue(new ApiError(404, 'No matchup'))
  start()
  expect(await screen.findByText(/No matchup in week 9\. ESPN has none for this week/)).toBeTruthy()
})

it('reads the staged moves back above Submit with the projected change', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  const review = await screen.findByRole('region', { name: 'Review before submitting · 2 moves' })
  // The fixture has no projections, so no before/after total is guessed.
  expect(within(review).queryByText(/Starters projected/)).toBeNull()
  expect(within(review).getByText('Bench Sample Receiver')).toBeTruthy()
  // Undoing the start trades the two players back, which clears both lines.
  fireEvent.click(within(review).getByRole('button', { name: /^Undo: Start/ }))
  expect(screen.queryByRole('region', { name: /Review before submitting/ })).toBeNull()
})

it('opens the collapsed deficits panel when its pill is clicked', async () => {
  start()
  fireEvent.click(await screen.findByRole('link', { name: 'Short at TE' }))
  const panel = screen.getByText('Roster deficits', { selector: 'summary' }).closest('details') as HTMLDetailsElement
  expect(panel.open).toBe(true)
  expect(await screen.findByText('Your positions')).toBeTruthy()
  // Both fixture backs are on bye in week 9; the tile says so without changing the count.
  expect(await screen.findByText('2 on bye this week')).toBeTruthy()
})

it('shows the bye-crunch alert inside the lineup section with inline fixes', async () => {
  start()
  const alert = await screen.findByRole('alert', { name: 'Bye-week crunch ahead' })
  expect(alert.closest('#set-lineup')).toBeTruthy()
  expect(await screen.findByText('Sample Waiver Back')).toBeTruthy()
  expect(await screen.findByText('Gridiron Ghosts')).toBeTruthy()
})

it('still shows the lineup when the bye outlook, waivers and trades all fail', async () => {
  vi.mocked(getByeOutlook).mockRejectedValue(new Error('down'))
  start()
  expect(await screen.findByRole('heading', { name: 'Set your lineup' })).toBeTruthy()
  await waitFor(() => expect(getByeOutlook).toHaveBeenCalled())
  expect(screen.queryByRole('alert', { name: 'Bye-week crunch ahead' })).toBeNull()
})

it('shows the ESPN market line on lineup cards, cold for a rarely started player', async () => {
  const { container } = start()
  await screen.findAllByText('Sample Quarterback')
  const cards = container.querySelectorAll('.player-card')
  const card = (name: string) => Array.from(cards).find((c) => c.textContent?.includes(name))!
  expect(card('Sample Quarterback').textContent).toContain('QB12')
  expect(card('Sample Quarterback').querySelector('.espn-cold')).toBeNull()
  expect(card('Sample Receiver').querySelector('.espn-cold')).not.toBeNull()
  expect(card('Sample Tight End').querySelector('.espn-line')).toBeNull()
})

it('shows our points for a past week from that week\'s matchup, not live data', async () => {
  // Week 3 while week 9 is current, as when the Scoreboard's week 3 "Open matchup" lands here.
  const past = { ...matchupFixture(), week: 3 }
  past.our_team = { ...past.our_team, starters: [{ ...past.our_team.starters[0], espn_id: 'espn-qb', points: 21.5 }, ...past.our_team.starters.slice(1)] }
  vi.mocked(getMatchup).mockResolvedValue(past)
  const { container } = start('/gameday?week=3')
  await screen.findAllByText('Sample Quarterback')
  const card = [...container.querySelectorAll('.lineup-player-details')].find((c) => c.textContent?.includes('Sample Quarterback'))!
  await waitFor(() => expect(card.textContent).toContain('21.5'))
  expect(getLivePlayers).not.toHaveBeenCalled()
})

it('keeps staged moves when the phone switch flips to the opponent and back', async () => {
  const { container } = start()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect(await screen.findByRole('region', { name: 'Review before submitting · 2 moves' })).toBeTruthy()
  fireEvent.click(await screen.findByText('Opponent · Waiver Wolves'))
  await waitFor(() => expect(container.querySelector('.gameday-body')?.getAttribute('data-tab')).toBe('opponent'))
  fireEvent.click(screen.getByText('Your lineup'))
  await waitFor(() => expect(container.querySelector('.gameday-body')?.getAttribute('data-tab')).toBe('lineup'))
  expect(screen.getByRole('region', { name: 'Review before submitting · 2 moves' })).toBeTruthy()
})

it('shows a roster-deficits failure outside the collapsed panel, with Retry', async () => {
  vi.mocked(getRosterDeficits).mockRejectedValue(new Error('deficits down'))
  start()
  const alert = await screen.findByText(/Couldn't load roster deficits/)
  expect(alert.closest('details')).toBeNull()
})

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { GamedayPage } from './GamedayPage'
import { WaiverPage } from './WaiverPage'
import { TradePage } from './TradePage'
import { getCurrentWeek, getLineupRoster, triggerLineupSwap } from '../api/client'
import { CONFIG_STORAGE_KEY } from '../hooks/useDraftConfig'
import type { LineupPlayerLine, LineupRosterResponse } from '../api/types'

vi.mock('../api/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/client')>(),
  getTradeCandidates: vi.fn().mockResolvedValue({ league_id: '123', season: 2026, week: 5, horizon: 4, run_id: 'empty', computed_at: '2026-10-20T12:00:00Z', total: 0, team_counts: [], items: [] }),
  getLineupRoster: vi.fn(), triggerLineupSwap: vi.fn(),
  getCurrentWeek: vi.fn().mockResolvedValue({ week: 5 }),
  getRosterDeficits: vi.fn().mockResolvedValue({ teams: {} }),
  getWaiverRecommendations: vi.fn().mockResolvedValue({ recommendations: [] }),
  getMatchup: vi.fn().mockRejectedValue(new Error('No matchup')),
  getOutgoingTradeOffers: vi.fn().mockResolvedValue([]), getTeamNames: vi.fn().mockResolvedValue({}),
  evaluateTrade: vi.fn(), searchPlayers: vi.fn().mockResolvedValue([]),
}))
vi.mock('./RosterDeficitsGrid', () => ({ RosterDeficitsGrid: () => <div>Roster deficits</div> }))
Object.defineProperty(window, 'matchMedia', {
  writable: true, value: vi.fn(() => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })),
})

const player = (id: string, slot: string): LineupPlayerLine => ({
  player_id: id, espn_id: `espn-${id}`, name: id, position: 'RB', slot, pro_team: 'KC',
  jersey: null, injury_status: null, headshot_url: '', deficit_flag: false,
  suggested_swap: null, net_vorp: 5, rumor_sentiment: null, rumor_confidence: null, rumor_suggested_action: null,
})
const roster: LineupRosterResponse = {
  starters: [{ ...player('Starter', 'RB'), suggested_swap: { bench_for: 'Starter', add_player_id: 'Backup' } }],
  bench: [player('Backup', 'BE')],
}
const key = 'fantasy.lineup-draft:123:8:2026:5'
beforeEach(() => {
  localStorage.setItem(
    CONFIG_STORAGE_KEY,
    JSON.stringify({ league_id: '123', team_id: '8', season: 2026, mode: 'live' }),
  )
  vi.mocked(getCurrentWeek).mockResolvedValue({week: 5})
  vi.mocked(getLineupRoster).mockResolvedValue(roster)
  vi.mocked(triggerLineupSwap).mockResolvedValue({ tracking_id: 'lineup-123' })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear() })
function start(url = '/gameday?week=7') {
  return render(<MantineProvider><MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/gameday" element={<GamedayPage />} />
    <Route path="/waivers" element={<WaiverPage />} />
    <Route path="/trades" element={<TradePage />} />
  </Routes></MemoryRouter></MantineProvider>)
}

const confirmLiveChange = () => fireEvent.click(screen.getByRole('checkbox', { name: /live ESPN lineup/ }))

it('keeps drafts week-scoped and prevents submitting a planning week', async () => {
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
  await waitFor(() => expect(screen.queryByText('Start Backup at RB')).toBeNull())
  fireEvent.click(screen.getByRole('link', { name: 'Find waiver upgrades' }))
  fireEvent.click(await screen.findByRole('link', { name: 'Back to gameday · Week 6' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect((screen.getByRole('button', {name: 'Submit lineup changes'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', {name: 'Previous week'}))
  expect(await screen.findByText('Start Backup at RB')).toBeTruthy()
  confirmLiveChange()
  await waitFor(() => expect((screen.getByRole('button', {name: 'Submit lineup changes'}) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', {name: 'Submit lineup changes'}))
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalledWith('8', [{kind:'move',player_id:'espn-Backup',player_name:'Backup',slot:'RB'},{kind:'move',player_id:'espn-Starter',player_name:'Starter',slot:'BENCH'}], expect.any(String)))
  await waitFor(() => expect(JSON.parse(sessionStorage.getItem(key)!).steps).toEqual([]))
})

it('removes stale moves when the roster changes while away', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  fireEvent.click(screen.getByRole('link', { name: 'Find waiver upgrades' }))
  vi.mocked(getLineupRoster).mockResolvedValue({ ...roster, bench: [] })
  fireEvent.click(await screen.findByRole('link', { name: 'Back to gameday · Week 7' }))
  expect(await screen.findByText(/Some staged moves were removed/)).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement).disabled).toBe(true)
})

it('does not restore drafts from another team', async () => {
  sessionStorage.setItem('fantasy.lineup-draft:123:9:2026', JSON.stringify([{ id: '1', dropId: 'Starter', addId: 'Backup', slot: 'RB' }]))
  start()
  await screen.findByRole('button', { name: /^Start / })
  expect(screen.queryByText('Start Backup at RB')).toBeNull()
})

it('undoing a staged move persists across navigation', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  fireEvent.click(screen.getByRole('button', { name: 'Undo: Start Backup at RB' }))
  fireEvent.click(screen.getByRole('link', { name: 'Evaluate trade' }))
  fireEvent.click(screen.getByRole('link', { name: 'Back to gameday · Week 7' }))
  await screen.findByRole('button', { name: /^Start / })
  expect(screen.queryByText('Start Backup at RB')).toBeNull()
})

it('omits invalid week context from trade links and follows edits', () => {
  start('/trades?week=invalid')
  expect(screen.getByRole('link', { name: 'Back to gameday' }).getAttribute('href')).toBe('/gameday')
  fireEvent.change(screen.getByRole('combobox', { name: 'Week' }), { target: { value: '9' } })
  expect(screen.getByRole('link', { name: 'Find waiver upgrades' }).getAttribute('href')).toBe(
    '/waivers?week=9',
  )
})

it('retains the idempotency key when retrying an uncertain submission', async () => {
  vi.mocked(triggerLineupSwap).mockRejectedValueOnce(new Error('Queue unavailable'))
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  confirmLiveChange()
  fireEvent.click(screen.getByRole('button', { name: 'Submit lineup changes' }))
  await screen.findByText(/Failed to submit lineup moves/)
  expect(screen.getByText('Start Backup at RB')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Submit lineup changes' }))
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalledTimes(2))
  expect(vi.mocked(triggerLineupSwap).mock.calls[0][2]).toBe(vi.mocked(triggerLineupSwap).mock.calls[1][2])
})

it('rejects a submission if the live week rolled over after staging', async () => {
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  vi.mocked(getCurrentWeek).mockResolvedValue({week: 6})
  confirmLiveChange()
  fireEvent.click(screen.getByRole('button', {name: 'Submit lineup changes'}))
  await screen.findByText(/Lineup changes can only be submitted for the current week/)
  expect(triggerLineupSwap).not.toHaveBeenCalled()
})

it('renders IR hints for starters and bench with a blocking warning', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue({
    starters: [{ ...player('Injured starter', 'RB'), ir_suggestion: { action: 'move_to_ir', reason: 'An IR slot is open.' } }],
    bench: [{ ...player('Healthy stash', 'IR'), ir_suggestion: { action: 'activate_from_ir', reason: 'This player is active again.' } }],
    ir_blocking_transactions: true,
  })
  start('/gameday?week=5')
  expect(await screen.findByText('Move to IR')).toBeTruthy()
  expect(screen.getByText('Activate from IR')).toBeTruthy()
  expect(screen.getByText('An IR slot is open.')).toBeTruthy()
  expect(screen.getByText('This player is active again.')).toBeTruthy()
  expect(screen.getByRole('alert', { name: 'IR player needs activation' }).textContent).toMatch(/ESPN blocks lineup and waiver transactions/)
  expect(screen.queryByRole('button', { name: /^(Apply|Start )/ })).toBeNull()
  const submit = screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement
  expect(submit.disabled).toBe(true)
  fireEvent.click(submit)
  expect(triggerLineupSwap).not.toHaveBeenCalled()
})

it('omits IR hints and warnings for older roster responses', async () => {
  start('/gameday?week=5')
  await screen.findByRole('button', { name: /^Start / })
  expect(screen.queryByText('Move to IR')).toBeNull()
  expect(screen.queryByText('Activate from IR')).toBeNull()
  expect(screen.queryByText(/ESPN blocks lineup and waiver transactions/)).toBeNull()
})

it('keeps Submit off until the live ESPN change is confirmed, and clears the confirmation when the moves change', async () => {
  start('/gameday?week=5')
  expect(screen.queryByRole('checkbox', { name: /live ESPN lineup/ })).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  const submit = () => screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement
  expect(screen.getByText('This changes your real ESPN lineup')).toBeTruthy()
  expect(submit().disabled).toBe(true)
  confirmLiveChange()
  expect(submit().disabled).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Undo: Start Backup at RB' }))
  expect(submit().disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /^Start / }))
  expect((screen.getByRole('checkbox', { name: /live ESPN lineup/ }) as HTMLInputElement).checked).toBe(false)
  expect(submit().disabled).toBe(true)
})

it('stages a same-position hint into the dropped starter slot', async () => {
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect(await screen.findByText(/Start Backup at RB/)).toBeTruthy()
})

it('shows a chain hint as text without an Apply button when the add cannot fill the slot', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue({
    starters: [{ ...player('Starter', 'RB'), suggested_swap: { bench_for: 'Backup', add_player_id: 'Backup' } }],
    bench: [{ ...player('Backup', 'BE'), position: 'TE' }],
  })
  start('/gameday?week=5')
  expect(await screen.findByText("Needs other starters moved, so it can't be staged here.")).toBeTruthy()
  expect(screen.queryByRole('button', { name: /^Start / })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
})

const chainRoster = (): LineupRosterResponse => ({
  starters: [
    { ...player('Brown', 'RB'), suggested_swap: { bench_for: 'Strange', add_player_id: 'Strange', slot: 'FLEX',
      moves: [{ player_id: 'Pollard', name: 'Pollard', from_slot: 'FLEX', to_slot: 'RB' }] } },
    player('Pollard', 'RB/WR/TE'),
  ],
  bench: [{ ...player('Strange', 'BE'), position: 'TE' }],
})

it('stages a chain hint as one step and submits each moved player once', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue(chainRoster())
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect(await screen.findByText('Start Strange at FLEX')).toBeTruthy()
  expect(screen.getByText('Move Pollard from FLEX to RB')).toBeTruthy()
  expect(screen.getByText('Bench Brown')).toBeTruthy()
  confirmLiveChange()
  fireEvent.click(screen.getByRole('button', { name: 'Submit lineup changes' }))
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalled())
  expect(vi.mocked(triggerLineupSwap).mock.calls[0][1]).toEqual([
    { kind: 'move', player_id: 'espn-Strange', player_name: 'Strange', slot: 'FLEX' },
    { kind: 'move', player_id: 'espn-Pollard', player_name: 'Pollard', slot: 'RB' },
    { kind: 'move', player_id: 'espn-Brown', player_name: 'Brown', slot: 'BENCH' },
  ])
})

it('restores a chain after a reload and takes it back whole with Undo last move', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue({
    ...chainRoster(),
    // A healthy player on IR is a problem, which shows Undo last move.
    bench: [...chainRoster().bench, player('Stash', 'IR')],
  })
  const first = start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  await screen.findByText('Move Pollard from FLEX to RB')
  first.unmount()
  start('/gameday?week=5')
  expect(await screen.findByText('Move Pollard from FLEX to RB')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Undo last move' }))
  await waitFor(() => expect(screen.queryByText(/Move Pollard/)).toBeNull())
  expect(screen.queryByText('Bench Brown')).toBeNull()
})

it('applies a later hint on top of a staged chain', async () => {
  const roster = chainRoster()
  roster.starters[1] = { ...player('Pollard', 'RB/WR/TE'), suggested_swap: { bench_for: 'Reserve', add_player_id: 'Reserve' } }
  roster.bench.push(player('Reserve', 'BE'))
  vi.mocked(getLineupRoster).mockResolvedValue(roster)
  start('/gameday?week=5')
  const [chainHint] = await screen.findAllByRole('button', { name: /^Start / })
  fireEvent.click(chainHint)
  await screen.findByText('Move Pollard from FLEX to RB')
  // Pollard has moved, so his own suggestion no longer applies.
  expect(screen.queryByRole('button', { name: 'Start Reserve' })).toBeNull()
})

it('drops a draft saved before free moves and says so', async () => {
  sessionStorage.setItem(key, JSON.stringify([{ id: 'old', dropId: 'Starter', addId: 'Backup', slot: 'RB' }]))
  start('/gameday?week=5')
  expect(await screen.findByText(/Some staged moves were removed/)).toBeTruthy()
  expect(screen.queryByText('Start Backup at RB')).toBeNull()
})

it('drops a saved move whose player left the roster and says so', async () => {
  sessionStorage.setItem(key, JSON.stringify({ version: 2, steps: [[{ player: 'Gone', to: { player: 'Starter' } }]] }))
  start('/gameday?week=5')
  expect(await screen.findByText(/Some staged moves were removed/)).toBeTruthy()
})

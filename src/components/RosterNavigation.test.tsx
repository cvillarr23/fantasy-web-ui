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
  await waitFor(() => expect(screen.queryByText('Starter → bench, Backup → RB')).toBeNull())
  fireEvent.click(screen.getByRole('link', { name: 'Find waiver upgrades' }))
  fireEvent.click(await screen.findByRole('link', { name: 'Back to gameday · Week 6' }))
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect((screen.getByRole('button', {name: 'Submit lineup changes'}) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', {name: 'Previous week'}))
  expect(await screen.findByText('Starter → bench, Backup → RB')).toBeTruthy()
  confirmLiveChange()
  await waitFor(() => expect((screen.getByRole('button', {name: 'Submit lineup changes'}) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', {name: 'Submit lineup changes'}))
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalledWith('8', [{drop_player_id:'espn-Starter',add_player_id:'espn-Backup',slot:'RB'}], expect.any(String)))
  await waitFor(() => expect(sessionStorage.getItem(key)).toBe('[]'))
})

it('removes stale swaps when the roster changes while away', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  fireEvent.click(screen.getByRole('link', { name: 'Find waiver upgrades' }))
  vi.mocked(getLineupRoster).mockResolvedValue({ ...roster, bench: [] })
  fireEvent.click(await screen.findByRole('link', { name: 'Back to gameday · Week 7' }))
  expect(await screen.findByText(/Some staged swaps were removed/)).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement).disabled).toBe(true)
})

it('does not restore drafts from another team', async () => {
  sessionStorage.setItem('fantasy.lineup-draft:123:9:2026', JSON.stringify([{ id: '1', dropId: 'Starter', addId: 'Backup', slot: 'RB' }]))
  start()
  await screen.findByRole('button', { name: /^Start / })
  expect(screen.queryByText('Starter → bench, Backup → RB')).toBeNull()
})

it('removing a staged swap persists across navigation', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  fireEvent.click(screen.getByRole('button', { name: /^Undo:/ }))
  fireEvent.click(screen.getByRole('link', { name: 'Evaluate trade' }))
  fireEvent.click(screen.getByRole('link', { name: 'Back to gameday · Week 7' }))
  await screen.findByRole('button', { name: /^Start / })
  expect(screen.queryByText('Starter → bench, Backup → RB')).toBeNull()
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
  await screen.findByText(/Failed to submit lineup swaps/)
  expect(screen.getByText('Starter → bench, Backup → RB')).toBeTruthy()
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

it('keeps Submit off until the live ESPN change is confirmed, and clears the confirmation when the swaps change', async () => {
  start('/gameday?week=5')
  expect(screen.queryByRole('checkbox', { name: /live ESPN lineup/ })).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  const submit = () => screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement
  expect(screen.getByText('This changes your real ESPN lineup')).toBeTruthy()
  expect(submit().disabled).toBe(true)
  confirmLiveChange()
  expect(submit().disabled).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: /^Undo:/ }))
  expect(submit().disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /^Start / }))
  expect((screen.getByRole('checkbox', { name: /live ESPN lineup/ }) as HTMLInputElement).checked).toBe(false)
  expect(submit().disabled).toBe(true)
})

it('stages a same-position hint into the dropped starter slot', async () => {
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect(await screen.findByText(/Starter → bench, Backup → RB/)).toBeTruthy()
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

it('stages a chain hint as one pending item and submits the swap followed by its moves', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue(chainRoster())
  start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  expect(await screen.findByText(/Bench Brown · Start Strange in FLEX · Move Pollard FLEX → RB/)).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /^Undo:/ })).toHaveLength(1)
  confirmLiveChange()
  fireEvent.click(screen.getByRole('button', { name: 'Submit lineup changes' }))
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalled())
  expect(vi.mocked(triggerLineupSwap).mock.calls[0][1]).toEqual([
    { drop_player_id: 'espn-Brown', add_player_id: 'espn-Strange', slot: 'FLEX' },
    { kind: 'move', player_id: 'espn-Pollard', player_name: 'Pollard', slot: 'RB' },
  ])
})

it('removes the whole chain with one remove and restores it whole after a reload', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue(chainRoster())
  const first = start('/gameday?week=5')
  fireEvent.click(await screen.findByRole('button', { name: /^Start / }))
  await screen.findByText(/Move Pollard FLEX → RB/)
  first.unmount()
  start('/gameday?week=5')
  expect(await screen.findByText(/Bench Brown · Start Strange in FLEX · Move Pollard FLEX → RB/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /^Undo:/ }))
  await waitFor(() => expect(screen.queryByText(/Move Pollard/)).toBeNull())
})

it('replaces a pending chain when a later swap touches one of its movers', async () => {
  const roster = chainRoster()
  roster.starters[1] = { ...player('Pollard', 'RB/WR/TE'), suggested_swap: { bench_for: 'Reserve', add_player_id: 'Reserve' } }
  roster.bench.push(player('Reserve', 'BE'))
  vi.mocked(getLineupRoster).mockResolvedValue(roster)
  start('/gameday?week=5')
  const [chainHint, plainHint] = await screen.findAllByRole('button', { name: /^Start / })
  fireEvent.click(chainHint)
  await screen.findByText(/Move Pollard/)
  fireEvent.click(plainHint)
  expect(await screen.findByText('Pollard → bench, Reserve → RB/WR/TE')).toBeTruthy()
  expect(screen.queryByText(/Bench Brown/)).toBeNull()
  expect(screen.getAllByRole('button', { name: /^Undo:/ })).toHaveLength(1)
})

it('restores a draft saved before chains existed as a plain swap', async () => {
  sessionStorage.setItem(key, JSON.stringify([{ id: 'old', dropId: 'Starter', addId: 'Backup', slot: 'RB' }]))
  start('/gameday?week=5')
  expect(await screen.findByText('Starter → bench, Backup → RB')).toBeTruthy()
  expect(screen.queryByText(/Some staged swaps were removed/)).toBeNull()
})

it('drops a saved chain whose mover can no longer fill its slot and says so', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue(chainRoster())
  sessionStorage.setItem(key, JSON.stringify([{
    id: 'chain', dropId: 'Brown', dropSlot: 'RB', addId: 'Strange', slot: 'FLEX',
    moves: [{ playerId: 'Pollard', slot: 'QB', fromSlot: 'FLEX' }],
  }]))
  start('/gameday?week=5')
  expect(await screen.findByText(/Some staged swaps were removed/)).toBeTruthy()
  expect(screen.queryByText(/Bench Brown/)).toBeNull()
})

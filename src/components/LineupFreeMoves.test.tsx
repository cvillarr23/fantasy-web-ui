import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { getCurrentWeek, getLineupRoster, getLivePlayers, getRecentNews, triggerLineupSwap } from '../api/client'
import type { LineupRosterResponse, LiveBlock } from '../api/types'
import { queryClient } from '../api/queryClient'
import { CONFIG_STORAGE_KEY } from '../hooks/useDraftConfig'
import { renderForTest } from './jobs/renderForTest'
import { LineupEditor, type LineupStatus } from './LineupEditor'
import { dragMove } from './lineupModel'
import { lineupConfig, lineupPlayer } from './lineupFixtures'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  getLineupRoster: vi.fn(), getCurrentWeek: vi.fn(), getLivePlayers: vi.fn(), getRecentNews: vi.fn(),
  triggerLineupSwap: vi.fn(),
}))

const started: LiveBlock = {
  status: 'in_progress', period: 2, clock: '4:00', home_abbr: 'KC', home_score: 7, away_abbr: 'LV', away_score: 3,
  possession: null, yard_line: null, red_zone: null, stat_line: null, live_points: 6, updated_at: null,
}

const roster: LineupRosterResponse = {
  starters: [
    lineupPlayer('rb', 'Starting Back', 'RB', 'RB'),
    lineupPlayer('wr', 'Starting Receiver', 'WR', 'WR'),
    lineupPlayer('flex', 'Flex Back', 'RB', 'RB/WR/TE'),
    lineupPlayer('live', 'Playing End', 'TE', 'TE'),
  ],
  bench: [
    lineupPlayer('rb2', 'Bench Back', 'RB', 'BE'),
    lineupPlayer('wr2', 'Bench Receiver', 'WR', 'BE'),
    lineupPlayer('stash', 'Injured Stash', 'WR', 'IR', { injury_status: 'OUT' }),
  ],
  lineup_slot_counts: { RB: 1, WR: 1, 'RB/WR/TE': 1, TE: 1, BE: 2, IR: 1 },
}

beforeEach(() => {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(lineupConfig))
  vi.mocked(getCurrentWeek).mockResolvedValue({ week: 9 })
  vi.mocked(getLineupRoster).mockResolvedValue(roster)
  vi.mocked(getLivePlayers).mockResolvedValue({ players: { 'core-live': started } })
  vi.mocked(getRecentNews).mockResolvedValue({ has_news_24h: {} })
  vi.mocked(triggerLineupSwap).mockResolvedValue({ status: 'accepted', tracking_id: 'lineup-1' })
})
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); queryClient.clear() })

const start = (onStatusChange?: (status: LineupStatus) => void) =>
  renderForTest(<LineupEditor config={lineupConfig} week={9} onStatusChange={onStatusChange} />, '/gameday?week=9')
const cardOf = async (name: string) => (await screen.findByText(name)).closest('.player-card') as HTMLElement
const review = () => screen.queryByRole('region', { name: /Review before submitting/ })
const submit = () => screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement
const confirm = () => screen.getByRole('checkbox', { name: /live ESPN lineup/ }) as HTMLInputElement

it('moves a player by tapping him and then where he goes', async () => {
  start()
  fireEvent.click(await cardOf('Bench Receiver'))
  fireEvent.click(await cardOf('Flex Back'))
  const list = within(review()!)
  expect(list.getByText('Start Bench Receiver at FLEX')).toBeTruthy()
  expect(list.getByText('Bench Flex Back')).toBeTruthy()
})

it('moves a player with the keyboard: Enter picks, Enter on a target places, Escape cancels', async () => {
  start()
  fireEvent.keyDown(await cardOf('Starting Back'), { key: 'Enter' })
  expect(screen.getByText(/Moving/).textContent).toMatch(/Moving Starting Back/)
  fireEvent.keyDown(window, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByText(/Moving/)).toBeNull())

  fireEvent.keyDown(await cardOf('Starting Back'), { key: ' ' })
  fireEvent.click(screen.getByRole('button', { name: 'Move to bench' }))
  expect(within(review()!).getByText('Bench Starting Back')).toBeTruthy()
  // The empty slot is a warning, not a problem, and offers itself as a target.
  expect(screen.getByText('The RB slot is empty, so it will score 0. Move a player into it.')).toBeTruthy()
})

it('submits nothing for a player moved and moved back', async () => {
  start()
  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(await cardOf('Starting Back'))
  expect(review()).toBeTruthy()
  fireEvent.click(await cardOf('Starting Back'))
  fireEvent.click(await cardOf('Bench Back'))
  expect(review()).toBeNull()
  expect(confirm().disabled).toBe(true)
})

it('refuses to move a player whose game has started', async () => {
  start()
  await waitFor(() => expect(getLivePlayers).toHaveBeenCalled())
  fireEvent.click(await cardOf('Playing End'))
  expect(await screen.findByText("Playing End's game has started, so ESPN won't move them.")).toBeTruthy()
  expect(screen.queryByText(/Moving/)).toBeNull()
  // Nor can another player be swapped into his place.
  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(await cardOf('Playing End'))
  expect(review()).toBeNull()
})

it('keeps Submit off while the lineup has problems, with Undo last move and Reset', async () => {
  const statuses: LineupStatus[] = []
  start((status) => statuses.push(status))
  // A RB can't play WR.
  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(await cardOf('Starting Receiver'))
  expect(await screen.findAllByText("Bench Back is a RB and can't fill the WR slot.")).toHaveLength(2)
  const problems = screen.getByRole('group', { name: '1 lineup problem' })
  expect(confirm().disabled).toBe(true)
  expect(submit().disabled).toBe(true)
  await waitFor(() => expect(statuses.at(-1)?.problems).toBe(1))

  fireEvent.click(within(problems).getByRole('button', { name: 'Undo last move' }))
  expect(screen.queryByRole('group', { name: /lineup problem/ })).toBeNull()
  expect(review()).toBeNull()
  await waitFor(() => expect(statuses.at(-1)?.problems).toBe(0))

  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(await cardOf('Starting Receiver'))
  fireEvent.click(await cardOf('Starting Back'))
  fireEvent.click(screen.getByRole('button', { name: 'Move to bench' }))
  fireEvent.click(screen.getByRole('button', { name: 'Reset lineup' }))
  expect(review()).toBeNull()
})

it('flags an over-full bench and a healthy player on IR', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Activate to bench' }))
  expect(within(review()!).getByText('Activate Injured Stash from IR to the bench')).toBeTruthy()
  expect(screen.getAllByText('The bench has 3 players and the limit is 2. Start or move one player off the bench.').length).toBeGreaterThan(0)

  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(screen.getByRole('button', { name: 'Move to IR' }))
  expect(screen.getAllByText('Bench Back is healthy. ESPN only allows players listed Out on IR.').length).toBeGreaterThan(0)
  expect(submit().disabled).toBe(true)
})

it('submits the end state, one entry per moved player, with FLEX for the flex slot', async () => {
  start()
  fireEvent.click(await cardOf('Bench Receiver'))
  fireEvent.click(await cardOf('Flex Back'))
  fireEvent.click(confirm())
  fireEvent.click(submit())
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalledWith('7', [
    { kind: 'move', player_id: 'espn-wr2', player_name: 'Bench Receiver', slot: 'FLEX' },
    { kind: 'move', player_id: 'espn-flex', player_name: 'Flex Back', slot: 'BENCH' },
  ], expect.any(String)))
  expect(await screen.findByText(/Queued 2 lineup moves/)).toBeTruthy()
})

it('turns a drag into a move, ignoring a drop on nothing or on the dragged player', () => {
  expect(dragMove('rb2', { player: 'rb' })).toEqual({ player: 'rb2', to: { player: 'rb' } })
  expect(dragMove('rb', { zone: 'bench' })).toEqual({ player: 'rb', to: { zone: 'bench' } })
  expect(dragMove('rb', { zone: 'starter', slot: 'RB/WR/TE#0' })).toEqual({ player: 'rb', to: { zone: 'starter', slot: 'RB/WR/TE#0' } })
  expect(dragMove('rb', undefined)).toBeNull()
  expect(dragMove('rb', { player: 'rb' })).toBeNull()
})

it('blocks two starters trading the RB and FLEX slots, which the worker can\'t order', async () => {
  start()
  fireEvent.click(await cardOf('Starting Back'))
  fireEvent.click(await cardOf('Flex Back'))
  expect(screen.getByRole('group', { name: '1 lineup problem' }).textContent)
    .toMatch(/Starting Back and Flex Back can't trade the RB and FLEX slots in one submit/)
  expect(submit().disabled).toBe(true)
})

it('keeps moves staged while a submit was in flight, and clears only the submitted ones', async () => {
  let answer: (value: { status: 'accepted'; tracking_id: string }) => void = () => {}
  vi.mocked(triggerLineupSwap).mockImplementation(() => new Promise((resolve) => { answer = resolve }))
  start()
  fireEvent.click(await cardOf('Bench Receiver'))
  fireEvent.click(await cardOf('Flex Back'))
  fireEvent.click(confirm())
  fireEvent.click(submit())
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalled())
  // Staged while the first submit is waiting for an answer.
  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(await cardOf('Starting Back'))
  answer({ status: 'accepted', tracking_id: 'lineup-1' })
  await screen.findByText(/Queued 2 lineup moves/)
  const list = within(review()!)
  expect(list.getByText('Start Bench Back at RB')).toBeTruthy()
  expect(list.queryByText('Start Bench Receiver at FLEX')).toBeNull()
})

it('locks the direct IR action for a player whose game has started', async () => {
  vi.mocked(getLineupRoster).mockResolvedValue({
    ...roster,
    starters: roster.starters.map((line) => line.player_id === 'live'
      ? { ...line, injury_status: 'OUT', ir_suggestion: { action: 'move_to_ir', reason: 'Out this week.' } }
      : line),
  })
  start()
  await waitFor(() => expect(getLivePlayers).toHaveBeenCalled())
  // The disabled button is re-rendered inside a tooltip wrapper, so it is looked up each time.
  await waitFor(() => expect((screen.getByRole('button', { name: 'Move Playing End to IR' }) as HTMLButtonElement).disabled).toBe(true))
})

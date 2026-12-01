import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { getCurrentWeek, getLineupRoster, getLivePlayers, getRecentNews, triggerLineupSwap } from '../api/client'
import { getAction, type ActivityAction } from '../api/dashboard'
import type { LineupRosterResponse } from '../api/types'
import { queryClient } from '../api/queryClient'
import { CONFIG_STORAGE_KEY } from '../hooks/useDraftConfig'
import { renderForTest } from './jobs/renderForTest'
import { LineupEditor, type LineupStatus } from './LineupEditor'
import { lineupConfig, lineupPlayer } from './lineupFixtures'
import { submittedKey, type SubmittedBatch } from './submittedMoves'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  getLineupRoster: vi.fn(), getCurrentWeek: vi.fn(), getLivePlayers: vi.fn(), getRecentNews: vi.fn(),
  triggerLineupSwap: vi.fn(),
}))
vi.mock('../api/dashboard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/dashboard')>()),
  getAction: vi.fn(),
}))

const roster: LineupRosterResponse = {
  starters: [
    lineupPlayer('rb', 'Starting Back', 'RB', 'RB', {
      suggested_swap: { bench_for: 'rb', add_player_id: 'rb3' },
    }),
    lineupPlayer('wr', 'Starting Receiver', 'WR', 'WR'),
  ],
  bench: [
    lineupPlayer('rb2', 'Bench Back', 'RB', 'BE'),
    lineupPlayer('rb3', 'Spare Back', 'RB', 'BE'),
  ],
  lineup_slot_counts: { RB: 1, WR: 1, BE: 3, IR: 0 },
}

const action = (over: Partial<ActivityAction>): ActivityAction => ({
  id: 'lineup-1', title: 'lineup updates', kind: 'lineup_updates', execution: 'queued', outcome: 'unknown',
  created_at: '', updated_at: '', attempts: 0, unread: false, payload: {}, evidence: {}, ...over,
})
const key = submittedKey(lineupConfig.league_id, lineupConfig.team_id, lineupConfig.season, 9)
const batch: SubmittedBatch = {
  trackingId: 'lineup-1',
  lines: ['Start Bench Back at RB', 'Bench Starting Back'],
  moves: [
    { player: 'rb2', to: { zone: 'starter', slot: 'RB#0' }, line: 'Start Bench Back at RB' },
    { player: 'rb', to: { zone: 'bench' }, line: 'Bench Starting Back' },
  ],
  submittedAt: '2026-12-01T17:00:00Z',
}

beforeEach(() => {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(lineupConfig))
  vi.mocked(getCurrentWeek).mockResolvedValue({ week: 9 })
  vi.mocked(getLineupRoster).mockResolvedValue(roster)
  vi.mocked(getLivePlayers).mockResolvedValue({ players: {} })
  vi.mocked(getRecentNews).mockResolvedValue({ has_news_24h: {} })
  vi.mocked(triggerLineupSwap).mockResolvedValue({ status: 'accepted', tracking_id: 'lineup-1' })
  vi.mocked(getAction).mockResolvedValue(action({ execution: 'queued' }))
})
afterEach(() => { cleanup(); vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); queryClient.clear() })

const start = (onStatusChange?: (status: LineupStatus) => void) =>
  renderForTest(<LineupEditor config={lineupConfig} week={9} onStatusChange={onStatusChange} />, '/gameday?week=9')
// The suggestion panel names the same players, so only a card in the lineup columns counts.
const cardOf = async (name: string) => {
  const matches = await screen.findAllByText(name)
  return matches.find((el) => el.closest('.lineup-editor-columns'))!.closest('.player-card') as HTMLElement
}
const submitted = () => screen.findByRole('region', { name: 'Submitted moves' })

it('lists a submit as queued with a link to Activity, and locks both sides of the swap', async () => {
  const statuses: LineupStatus[] = []
  start((status) => statuses.push(status))
  fireEvent.click(await cardOf('Bench Back'))
  fireEvent.click(await cardOf('Starting Back'))
  fireEvent.click(screen.getByRole('checkbox', { name: /live ESPN lineup/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit lineup changes' }))

  const card = within(await submitted())
  expect(await card.findByText('Queued')).toBeTruthy()
  expect(card.getByText('Start Bench Back at RB')).toBeTruthy()
  expect(card.getByRole('link', { name: 'Track in Activity' }).getAttribute('href')).toBe('/activity/actions/lineup-1')
  expect(getAction).toHaveBeenCalledWith('lineup-1')
  await waitFor(() => expect(statuses.at(-1)?.pending).toBe(2))

  // Both players show the pending move and can't be picked.
  expect(await screen.findByText(/Pending: waiting on ESPN to confirm “Bench Starting Back”/)).toBeTruthy()
  fireEvent.click(await cardOf('Starting Back'))
  expect(await screen.findByText('Starting Back is waiting on ESPN for your last submitted move. Try again once it\'s done.')).toBeTruthy()
  expect(screen.queryByText(/Moving/)).toBeNull()
})

it('hides suggestions for players waiting on ESPN', async () => {
  localStorage.setItem(key, JSON.stringify([batch]))
  start()
  await within(await submitted()).findByText('Queued')
  expect(screen.queryByRole('button', { name: 'Start Spare Back' })).toBeNull()
  expect(screen.getByText('No suggested moves this week.')).toBeTruthy()
})

it('shows sending, then done, and refreshes the roster once ESPN has verified it', async () => {
  localStorage.setItem(key, JSON.stringify([batch]))
  vi.mocked(getAction).mockResolvedValue(action({ execution: 'running' }))
  start()
  expect(await within(await submitted()).findByText('Sending to ESPN')).toBeTruthy()

  vi.mocked(getAction).mockResolvedValue(action({ execution: 'submitted', outcome: 'verified_complete' }))
  const rosterReads = vi.mocked(getLineupRoster).mock.calls.length
  await queryClient.refetchQueries({ queryKey: ['lineup-submitted', 'lineup-1'] })
  const card = within(await submitted())
  expect(await card.findByText('Done')).toBeTruthy()
  await waitFor(() => expect(vi.mocked(getLineupRoster).mock.calls.length).toBeGreaterThan(rosterReads))
  // No longer locked.
  expect(screen.queryByText(/Pending: waiting on ESPN/)).toBeNull()
  fireEvent.click(card.getByRole('button', { name: 'Clear' }))
  expect(screen.queryByRole('region', { name: 'Submitted moves' })).toBeNull()
  expect(localStorage.getItem(key)).toBeNull()
})

it('shows ESPN\'s reason for a refusal, and Retry puts the moves back to check and submit again', async () => {
  localStorage.setItem(key, JSON.stringify([batch]))
  vi.mocked(getAction).mockResolvedValue(action({
    execution: 'failed', evidence: { message: 'ESPN refused the transaction: roster locked.', permanent: true },
  }))
  start()
  const card = within(await submitted())
  expect(await card.findByText('Refused')).toBeTruthy()
  expect(card.getByText('ESPN refused the transaction: roster locked.')).toBeTruthy()
  // A refused submit doesn't lock anyone.
  expect(screen.queryByText(/Pending: waiting on ESPN/)).toBeNull()

  fireEvent.click(card.getByRole('button', { name: 'Retry' }))
  const review = within(screen.getByRole('region', { name: /Review before submitting/ }))
  expect(review.getByText('Start Bench Back at RB')).toBeTruthy()
  expect(review.getByText('Bench Starting Back')).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Submitted moves' })).toBeNull()
  // Nothing is resent until it is confirmed and submitted again.
  expect(triggerLineupSwap).not.toHaveBeenCalled()
  expect((screen.getByRole('button', { name: 'Submit lineup changes' }) as HTMLButtonElement).disabled).toBe(true)
})

it('dismisses a refused submit', async () => {
  localStorage.setItem(key, JSON.stringify([batch]))
  vi.mocked(getAction).mockResolvedValue(action({ execution: 'skipped', outcome: 'expired' }))
  start()
  fireEvent.click(await within(await submitted()).findByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByRole('region', { name: 'Submitted moves' })).toBeNull()
  expect(screen.queryByRole('region', { name: /Review before submitting/ })).toBeNull()
})

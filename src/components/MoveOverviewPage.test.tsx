import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { Link, MemoryRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '../api/queryClient'
import { getAction, previewMove } from '../api/dashboard'
import { getLineupRoster, getScoreboard, triggerWaiverClaim } from '../api/client'
import { MoveOverviewPage } from './MoveOverviewPage'
vi.mock('../api/dashboard', () => ({ previewMove: vi.fn(), getAction: vi.fn() }))
vi.mock('../api/client', () => ({
  triggerWaiverClaim: vi.fn(),
  getLineupRoster: vi.fn(),
  getScoreboard: vi.fn(),
  ApiError: class ApiError extends Error {},
}))
vi.mock('../hooks/useDraftConfig', () => ({
  useDraftConfig: () => ({ config: { league_id: '123', team_id: '8', season: 2026 } }),
}))
const selectedWeek = vi.hoisted(() => ({ value: 5 }))
vi.mock('../hooks/useSelectedWeek', () => ({
  useSelectedWeek: () => [selectedWeek.value, vi.fn(), { isOverride: false, reset: vi.fn() }],
}))
vi.mock('@mantine/charts', () => ({ LineChart: () => null }))
const incoming = {
  espn_id: '1',
  name: 'Incoming player',
  position: 'RB',
  pro_team: 'KC',
  injury_status: null,
}
const snapshot = {
  before: [],
  after: [incoming],
  incoming: [incoming],
  outgoing: [],
  warnings: ['Fresh roster warning'],
  weeks: [],
  updated_at: '2026-10-05T12:00:00Z',
}
beforeEach(() => {
  selectedWeek.value = 5
  queryClient.clear()
  vi.mocked(getAction).mockReset()
  vi.mocked(getLineupRoster).mockReset().mockResolvedValue({ starters: [], bench: [] })
  vi.mocked(getScoreboard).mockReset().mockResolvedValue({ season: 2026, week: 5, matchups: [] })
  vi.mocked(previewMove).mockReset().mockResolvedValue(snapshot)
  vi.mocked(triggerWaiverClaim)
    .mockReset()
    .mockResolvedValue({
      status: 'accepted',
      queue: 'waiver_actions',
      team_id: '8',
      tracking_id: 'tracked',
    })
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
})
function page(url: string) {
  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider>
        <MemoryRouter initialEntries={[url]}>
          <MoveOverviewPage />
          <Link to="/moves/review?add=2">Change selection</Link>
        </MemoryRouter>
      </MantineProvider>
    </QueryClientProvider>
  )
}
function start(url = '/moves/review?add=1') {
  return render(page(url))
}
it('refreshes before confirmation and submits an add-only claim with the displayed player', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Review and submit ESPN claim' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText(/without dropping a player/)).toBeTruthy()
  expect(within(dialog).getByText('Fresh roster warning')).toBeTruthy()
  expect(previewMove).toHaveBeenCalledTimes(2)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm claim' }))
  await waitFor(() =>
    expect(triggerWaiverClaim).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ espn_id: '1' }),
      undefined,
      expect.any(String),
      false,
      undefined,
    ),
  )
  expect(previewMove).toHaveBeenCalledTimes(2)
})
it('submits a dry run when the toggle is checked', async () => {
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Review and submit ESPN claim' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByLabelText(/Dry run/))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Run dry run' }))
  await waitFor(() =>
    expect(triggerWaiverClaim).toHaveBeenCalledWith(
      expect.any(Object),
      expect.any(Object),
      undefined,
      expect.any(String),
      true,
      undefined,
    ),
  )
  expect(await screen.findByText(/Dry run queued/)).toBeTruthy()
})
// The IR move a chained claim waits on, as core's activity endpoint returns it. The viewed
// week is 5 (useSelectedWeek is mocked).
function irAction(overrides: Record<string, unknown> = {}, key = 'lineup-ir:123:8:2026:5:9:ir') {
  return {
    id: 'ir-track', title: 'IR move', kind: 'lineup_updates', execution: 'queued', outcome: 'unknown',
    created_at: '', updated_at: '', attempts: 0, unread: false, evidence: {},
    payload: { optimized_swaps: [{ kind: 'ir', player_id: '9', slot: 'IR' }], idempotency_key: key },
    ...overrides,
  }
}
it('chains an add to the IR move that frees its spot, under a key that survives a reload', async () => {
  vi.mocked(getAction).mockResolvedValue(irAction())
  start('/moves/review?kind=waiver&week=5&add=1&after=ir-track')
  expect(await screen.findByText(/Chained to IR move ir-track/)).toBeTruthy()
  const review = await screen.findByRole('button', { name: 'Review and submit ESPN claim' })
  await waitFor(() => expect((review as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(review)
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText(/waits for your IR move to be verified/)).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm claim' }))
  await waitFor(() =>
    expect(triggerWaiverClaim).toHaveBeenCalledWith(
      expect.any(Object), expect.objectContaining({ espn_id: '1' }), undefined, 'waiver-after:ir-track:1:5', false, 'ir-track',
    ),
  )
  expect(getAction).toHaveBeenCalledWith('ir-track')
})
it.each([
  ['an IR move for another week', irAction({}, 'lineup-ir:123:8:2026:4:9:ir'), /was for week 4, not week 5/],
  ['a failed IR move', irAction({ execution: 'failed' }), /did not go through/],
  ['a rejected IR move', irAction({ outcome: 'rejected' }), /did not go through/],
  ['an action that is not an IR move', irAction({ kind: 'waiver_actions' }), /not an IR move/],
  ['an IR move whose week is unknown', irAction({}, 'some-other-key'), /can't tell which week/],
])('refuses to chain a claim to %s', async (_label, action, message) => {
  vi.mocked(getAction).mockResolvedValue(action)
  start('/moves/review?kind=waiver&week=5&add=1&after=ir-track')
  expect(await screen.findByText(message)).toBeTruthy()
  expect(((await screen.findByRole('button', { name: 'Review and submit ESPN claim' })) as HTMLButtonElement).disabled).toBe(true)
  expect(triggerWaiverClaim).not.toHaveBeenCalled()
})
it('keeps a chained claim disabled when the IR move cannot be read', { timeout: 10_000 }, async () => {
  vi.mocked(getAction).mockRejectedValue(new Error('offline'))
  start('/moves/review?kind=waiver&week=5&add=1&after=ir-track')
  expect(await screen.findByText(/Couldn't check the IR move/, {}, { timeout: 8000 })).toBeTruthy()
  expect(((await screen.findByRole('button', { name: 'Review and submit ESPN claim' })) as HTMLButtonElement).disabled).toBe(true)
})
it('refuses a drop on a claim chained to an IR move', async () => {
  vi.mocked(getAction).mockResolvedValue(irAction())
  start('/moves/review?kind=waiver&week=5&add=1&drop=2&after=ir-track')
  expect(await screen.findByText(/waits for an IR move adds one player and drops nobody/)).toBeTruthy()
})
it('blocks a waiver for a player on another roster and offers a trade evaluation', async () => {
  vi.mocked(previewMove).mockResolvedValue({
    ...snapshot,
    incoming: [{ ...incoming, on_team_id: '1' }],
  })
  start('/moves/review?kind=waiver&week=4&add=1&drop=2')
  expect(await screen.findByText(/on another team's roster/)).toBeTruthy()
  const submit = screen.getByRole('button', { name: 'Review and submit ESPN claim' })
  expect((submit as HTMLButtonElement).disabled).toBe(true)
  const trade = screen.getByRole('link', { name: 'Evaluate as a trade' })
  expect(trade.getAttribute('href')).toBe('/moves/review?kind=trade&week=4&add=1&drop=2')
  expect(triggerWaiverClaim).not.toHaveBeenCalled()
})
it('allows a player already on our own roster through to review', async () => {
  vi.mocked(previewMove).mockResolvedValue({
    ...snapshot,
    incoming: [{ ...incoming, on_team_id: '8' }],
  })
  start()
  const submit = await screen.findByRole('button', { name: 'Review and submit ESPN claim' })
  expect((submit as HTMLButtonElement).disabled).toBe(false)
  expect(screen.queryByText(/on another team's roster/)).toBeNull()
})
it('rejects a multi-player waiver rather than silently submitting only the first player', async () => {
  start('/moves/review?add=1&add=2')
  const button = await screen.findByRole('button', { name: 'Review and submit ESPN claim' })
  expect((button as HTMLButtonElement).disabled).toBe(true)
  expect(triggerWaiverClaim).not.toHaveBeenCalled()
})
it('does not open confirmation if the refreshed player ids differ', async () => {
  vi.mocked(previewMove)
    .mockResolvedValueOnce(snapshot)
    .mockResolvedValueOnce({ ...snapshot, incoming: [{ ...incoming, espn_id: '2' }] })
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Review and submit ESPN claim' }))
  await screen.findByText(/The proposal changed/)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(triggerWaiverClaim).not.toHaveBeenCalled()
})

afterEach(cleanup)

it('discards a review completed after the selected players change', async () => {
  let finish!: (value: typeof snapshot) => void
  vi.mocked(previewMove)
    .mockResolvedValueOnce(snapshot)
    .mockImplementationOnce(
      () => new Promise((resolve) => { finish = resolve }),
    )
    .mockResolvedValue({
      ...snapshot,
      incoming: [{ ...incoming, espn_id: '2', name: 'Second player' }],
    })
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Review and submit ESPN claim' }))
  await waitFor(() => expect(previewMove).toHaveBeenCalledTimes(2))
  fireEvent.click(screen.getByRole('link', { name: 'Change selection' }))
  await screen.findByText('Second player')
  await act(async () => {
    finish(snapshot)
    // Let the mutation observer publish its settled state before asserting absence.
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(triggerWaiverClaim).not.toHaveBeenCalled()
})

it('shows only the empty state when no move is selected', async () => {
  start('/moves/review?week=5')
  expect(await screen.findByText('Choose a move from Waivers or the trade builder first.')).toBeTruthy()
  expect(screen.queryByText(/Waivers support one addition/)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Review and submit ESPN claim' })).toBeNull()
  expect(previewMove).not.toHaveBeenCalled()
})

it('picks the drop from the roster cards and re-runs the comparison with it', async () => {
  const benched = { ...incoming, espn_id: '7', name: 'Bench player', slot: 'BE' }
  vi.mocked(previewMove).mockResolvedValue({ ...snapshot, before: [benched] })
  start()
  fireEvent.click(await screen.findByRole('radio', { name: 'Drop Bench player' }))
  await waitFor(() =>
    expect(previewMove).toHaveBeenLastCalledWith(expect.objectContaining({ incoming_espn_ids: ['1'], outgoing_espn_ids: ['7'] })),
  )
})

it('leaves an incomplete week out of the projected change and shows a dash for it', async () => {
  vi.mocked(previewMove).mockResolvedValue({
    ...snapshot,
    weeks: [
      { week: 5, before: 100, after: 104.5, delta: 4.5, source: 'projection', before_lineup: [], after_lineup: [] },
      { week: 6, before: 98, after: null, delta: null, source: 'incomplete', before_lineup: [], after_lineup: [] },
    ],
  })
  start()
  expect(await screen.findByText('Projected change +4.5 pts')).toBeTruthy()
  expect(screen.getByText(/Week 6 incomplete, not counted/)).toBeTruthy()
  expect(screen.getByRole('img', { name: 'Week 6: no margin available' })).toBeTruthy()
})

it('submits the drop picked from the roster cards after confirmation', async () => {
  const benched = { ...incoming, espn_id: '7', name: 'Bench player', slot: 'BE' }
  vi.mocked(previewMove).mockImplementation(async (payload) => ({
    ...snapshot,
    before: [benched],
    outgoing: payload.outgoing_espn_ids.includes('7') ? [benched] : [],
  }))
  start()
  fireEvent.click(await screen.findByRole('radio', { name: 'Drop Bench player' }))
  await waitFor(() => expect((screen.getByRole('radio', { name: 'Drop Bench player' }) as HTMLInputElement).checked).toBe(true))
  const review = screen.getByRole('button', { name: 'Review and submit ESPN claim' })
  await waitFor(() => expect((review as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(review)
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Bench player')).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm claim' }))
  await waitFor(() =>
    expect(triggerWaiverClaim).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ espn_id: '1' }),
      expect.objectContaining({ espn_id: '7' }),
      expect.any(String),
      false,
      undefined,
    ),
  )
})

it('moves focus with arrow keys without picking a drop', async () => {
  const benched = { ...incoming, espn_id: '7', name: 'Bench player', slot: 'BE' }
  vi.mocked(previewMove).mockResolvedValue({ ...snapshot, before: [benched] })
  start()
  const nobody = await screen.findByRole('radio', { name: /Nobody/ })
  nobody.focus()
  fireEvent.keyDown(nobody, { key: 'ArrowDown' })
  const bench = screen.getByRole('radio', { name: 'Drop Bench player' })
  expect(document.activeElement).toBe(bench)
  expect((bench as HTMLInputElement).checked).toBe(false)
  const calls = vi.mocked(previewMove).mock.calls.length
  fireEvent.keyDown(bench, { key: 'Enter' })
  await waitFor(() => expect(previewMove).toHaveBeenCalledTimes(calls + 1))
  expect(vi.mocked(previewMove).mock.lastCall?.[0].outgoing_espn_ids).toEqual(['7'])
})

it('keeps the validation message when the comparison fails', async () => {
  vi.mocked(previewMove).mockRejectedValue(new Error('Move preview timed out'))
  start('/moves/review?add=1&add=2')
  expect(await screen.findByText(/Move preview timed out/)).toBeTruthy()
  expect(screen.getByText('Waivers support one addition and at most one drop per claim.')).toBeTruthy()
})

it("never shows another week's points on the cards after the week changes", async () => {
  const benched = { ...incoming, espn_id: '7', name: 'Bench player', slot: 'BE' }
  vi.mocked(previewMove).mockResolvedValue({ ...snapshot, before: [benched] })
  const line = { espn_id: '7', player_id: '7', name: 'Bench player', slot: 'BE', projected_points: 12.3 }
  vi.mocked(getLineupRoster).mockImplementation((_season, week) =>
    week === 5
      ? Promise.resolve({ starters: [], bench: [line] } as never)
      : new Promise(() => {}),
  )
  const view = start()
  expect(await screen.findByText('12.3')).toBeTruthy()
  selectedWeek.value = 6
  view.rerender(page('/moves/review?add=1'))
  await waitFor(() => expect(screen.queryByText('12.3')).toBeNull())
})

it('shows a dash for the projected change when no week is complete', async () => {
  vi.mocked(previewMove).mockResolvedValue({
    ...snapshot,
    weeks: [{ week: 5, before: 100, after: null, delta: null, source: 'incomplete', before_lineup: [], after_lineup: [] }],
  })
  start()
  expect(await screen.findByText('Projected change unavailable')).toBeTruthy()
  expect(screen.queryByText('Not available')).toBeNull()
})

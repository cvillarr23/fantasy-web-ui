import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MantineProvider } from '@mantine/core'
import { WaiverRecommendationPanel } from './WaiverRecommendationPanel'
import { MemoryRouter } from 'react-router-dom'
import { getCurrentWeek, triggerLineupSwap } from '../api/client'
import type { DraftConfig, WaiverRecommendation } from '../api/types'
import type { ComponentProps } from 'react'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ApiError: actual.ApiError,
    getCurrentWeek: vi.fn().mockResolvedValue({ week: 7 }),
    triggerLineupSwap: vi.fn().mockResolvedValue({ status: 'accepted', tracking_id: 'track-1' }),
  }
})

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(() => ({
    matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })),
})

const config: DraftConfig = { league_id: '123', team_id: '7', season: 2026, mode: 'live' }
const recommendation: WaiverRecommendation = {
  position: 'RB', vorp_delta: 8,
  free_agent: { espn_id: '4046', name: 'Some Back', pro_team: 'KC', injury_status: null, net_vorp: 9 },
  bench_player: { espn_id: '9999', name: 'Bench Back', pro_team: 'NO', injury_status: null, net_vorp: 1 },
  rumor_sentiment: null, rumor_confidence: null, rumor_suggested_action: null,
}

type PanelProps = ComponentProps<typeof WaiverRecommendationPanel>

function renderPanel(props: Partial<PanelProps> = {}) {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={['/waivers?week=7']}>
        <WaiverRecommendationPanel recommendations={[recommendation]} config={config} week={7} {...props} />
      </MemoryRouter>
    </MantineProvider>,
  )
}

const side = (label: string) => screen.getByRole('heading', { name: label }).parentElement!

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('labels add/drop explicitly and links to a review without submitting', () => {
  renderPanel()
  expect(within(side('Add to your roster')).getByText('Some Back')).toBeTruthy()
  expect(within(side('Drop from your roster')).getByText('Bench Back')).toBeTruthy()
  expect(within(side('Drop from your roster')).getByText('NO')).toBeTruthy()
  const link = screen.getByRole('link', { name: 'Review move' })
  expect(link.getAttribute('href')).toBe('/moves/review?kind=waiver&week=7&add=4046&drop=9999')
  expect(screen.queryByRole('button', { name: 'Confirm claim' })).toBeNull()
})

it('shows each player’s own position on a cross-position swap', () => {
  renderPanel({
    recommendations: [{
      ...recommendation,
      position: 'D/ST',
      bench_player: { ...recommendation.bench_player!, name: 'Chris Godwin', pro_team: 'TB', position: 'WR' },
      // A flex-slot add: the player's own position differs from the slot's.
      free_agent: { ...recommendation.free_agent, position: 'TE' },
    }],
  })
  expect(within(side('Drop from your roster')).getByText('WR')).toBeTruthy()
  expect(within(side('Add to your roster')).getByText('TE')).toBeTruthy()
  expect(screen.queryByText('D/ST')).toBeNull()
})

it('shows value over replacement and the lineup gain as tiles, with the explanation in one InfoTip', () => {
  renderPanel({
    horizonWeeks: [7, 8, 9, 10],
    recommendations: [
      { ...recommendation, horizon_lineup_gain: 4.2, weekly_lineup_gains: [{ week: 7, delta: 4.2 }, { week: 8, delta: 0 }] },
      { ...recommendation, free_agent: { ...recommendation.free_agent, espn_id: '5', name: 'Other Back' } },
    ],
  })
  expect(screen.getAllByText('Value over replacement')).toHaveLength(2)
  expect(screen.getAllByText('per week, Wk 7–10')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Where the starting lineup gain comes from: +4.2' })).toBeTruthy()
  // The old per-card VORP sentence is gone; it lives in the InfoTip only.
  expect(screen.queryByText(/bye week counted as replacement level/)).toBeNull()
})

it('opens a week-by-week breakdown of the lineup gain, with unknown weeks as a dash', async () => {
  renderPanel({
    horizonWeeks: [7, 8, 9],
    recommendations: [{
      ...recommendation, horizon_lineup_gain: 4.2,
      weekly_lineup_gains: [{ week: 7, delta: 4.2 }, { week: 8, delta: 0 }, { week: 9, delta: null }],
    }],
  })
  fireEvent.click(screen.getByRole('button', { name: /Where the starting lineup gain comes from/ }))
  const dialog = await screen.findByRole('dialog', { name: 'Where the starting lineup gain comes from' })
  expect(within(dialog).getByText('Lineup improves')).toBeTruthy()
  expect(within(dialog).getByText('Same starters')).toBeTruthy()
  expect(within(dialog).getByText('Not scored')).toBeTruthy()
  expect(within(dialog).getByText('—')).toBeTruthy()
})

it('explains a positive VORP that never changes the starting lineup', () => {
  renderPanel({
    recommendations: [{
      ...recommendation, vorp_delta: 2.9, horizon_lineup_gain: 0,
      weekly_lineup_gains: [{ week: 7, delta: 0 }, { week: 8, delta: 0.01 }],
    }],
  })
  expect(screen.getByText('Depth only.')).toBeTruthy()
})

it('warns when the add is Out or on bye in the viewed week', () => {
  renderPanel({
    recommendations: [
      { ...recommendation, free_agent: { ...recommendation.free_agent, injury_status: 'OUT' } },
      { ...recommendation, free_agent: { ...recommendation.free_agent, espn_id: '5', name: 'Bye Back', bye_week: 7 } },
    ],
  })
  expect(screen.getAllByText("Won't help in week 7.")).toHaveLength(2)
  expect(screen.getByText(/Some Back is listed Out this week/)).toBeTruthy()
  expect(screen.getByText(/Bye Back is on bye this week/)).toBeTruthy()
})

it('shows projected points and VORP per player, with a dash until core sends projections', () => {
  renderPanel({
    recommendations: [{ ...recommendation, free_agent: { ...recommendation.free_agent, projected_points: 11.2 } }],
  })
  const stat = (label: string, term: string) => within(side(label)).getByText(term).nextElementSibling!.textContent
  expect(stat('Add to your roster', 'Projected wk 7')).toBe('11.2')
  expect(stat('Add to your roster', 'VORP / wk')).toBe('+9.0')
  expect(stat('Drop from your roster', 'Projected wk 7')).toBe('—')
})

it('opens the player popover from a name only when core identifies the player', () => {
  const onOpenPlayer = vi.fn()
  renderPanel({
    onOpenPlayer,
    recommendations: [{ ...recommendation, free_agent: { ...recommendation.free_agent, core_player_id: '101' } }],
  })
  fireEvent.click(screen.getByRole('button', { name: 'Some Back' }))
  expect(onOpenPlayer).toHaveBeenCalledWith('101')
  expect(screen.queryByRole('button', { name: 'Bench Back' })).toBeNull()
})

it('sends the IR move of an IR-and-add, then offers the add for the freed spot', async () => {
  renderPanel({
    recommendations: [{
      ...recommendation, kind: 'ir_and_add', bench_player: null,
      free_agent: { ...recommendation.free_agent, espn_id: '1234', name: 'New Back' },
      ir_player: { ...recommendation.bench_player!, name: 'Injured Back', injury_status: 'OUT' },
    }],
  })
  const card = screen.getByText('New Back').closest('li')!
  expect(within(card).getByRole('heading', { name: 'Move to IR' })).toBeTruthy()
  expect(within(card).getByText('Nobody dropped')).toBeTruthy()
  expect(within(card).queryByRole('heading', { name: 'Drop from your roster' })).toBeNull()
  expect(within(card).queryByRole('link', { name: 'Review add' })).toBeNull()
  fireEvent.click(within(card).getByRole('button', { name: 'Move Injured Back to IR' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm IR move' }))
  await waitFor(() => expect(triggerLineupSwap).toHaveBeenCalledWith(
    '7',
    [{ kind: 'ir', player_id: '9999', player_name: 'Injured Back', slot: 'IR' }],
    'lineup-ir:123:7:2026:7:9999:ir',
  ))
  expect((await within(card).findByRole('link', { name: 'Review add' })).getAttribute('href'))
    .toBe('/moves/review?kind=waiver&week=7&add=1234&after=track-1')
  expect(within(card).getByRole('link', { name: 'Track IR move' }).getAttribute('href')).toBe('/activity/actions/track-1')
})

it('refuses an IR move for a week that is not the current one', async () => {
  vi.mocked(getCurrentWeek).mockResolvedValueOnce({ week: 8 } as Awaited<ReturnType<typeof getCurrentWeek>>)
  renderPanel({
    recommendations: [],
    irMoves: [{ action: 'move_to_ir', position: 'WR', player: { ...recommendation.bench_player!, name: 'Hurt Receiver' } }],
  })
  fireEvent.click(screen.getByRole('button', { name: 'Move Hurt Receiver to IR' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm IR move' }))
  expect(await screen.findByText(/IR moves can only be sent for the current week/)).toBeTruthy()
  expect(triggerLineupSwap).not.toHaveBeenCalled()
})

it('calls a Doubtful add doubtful, not out', () => {
  renderPanel({ recommendations: [{ ...recommendation, free_agent: { ...recommendation.free_agent, injury_status: 'DOUBTFUL' } }] })
  expect(screen.getByText('Doubtful for week 7.')).toBeTruthy()
  expect(screen.queryByText(/Won't help/)).toBeNull()
})

it('says why the IR button is off when the IR player has no ESPN id', () => {
  renderPanel({
    recommendations: [{
      ...recommendation, kind: 'ir_and_add', bench_player: null,
      ir_player: { ...recommendation.bench_player!, espn_id: null, name: 'Injured Back', injury_status: 'OUT' },
    }],
  })
  expect((screen.getByRole('button', { name: 'Move Injured Back to IR' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/No ESPN id in our crosswalk. Make this move in ESPN./)).toBeTruthy()
})

it('handles a swap with no bench player safely', () => {
  renderPanel({ recommendations: [{ ...recommendation, bench_player: null }] })
  expect(screen.getByText('Some Back')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Review move' })).toBeNull()
  expect(screen.getByText(/An ESPN player identity is missing/)).toBeTruthy()
})

it('renders an add-only pickup with no drop side and reviews it without a drop', () => {
  renderPanel({ recommendations: [{ ...recommendation, kind: 'add', bench_player: null }] })
  const card = screen.getByText('Some Back').closest('li')!
  expect(within(card).queryByRole('heading', { name: 'Drop from your roster' })).toBeNull()
  expect(within(card).getByText('Fills open slot')).toBeTruthy()
  expect(within(card).getByRole('link', { name: 'Review move' }).getAttribute('href'))
    .toBe('/moves/review?kind=waiver&week=7&add=4046')
})

it('marks a bye fill-in and shows byes against the viewed week', () => {
  renderPanel({
    horizonWeeks: [7, 8, 9, 10],
    recommendations: [{
      ...recommendation,
      vorp_delta: -0.5,
      free_agent: { ...recommendation.free_agent, bye_week: 12 },
      bench_player: { ...recommendation.bench_player!, bye_week: 7 },
      weekly_lineup_gains: [{ week: 7, delta: 0 }, { week: 8, delta: 4.2 }],
      horizon_lineup_gain: 4.2,
      bye_fill: { week: 8, lineup_gain: 4.2 },
    }],
  })
  expect(screen.getByText('Covers Wk 8 bye')).toBeTruthy()
  expect(screen.getByText('Covers week 8.')).toBeTruthy()
  // The dropped player is on bye in the viewed week; the add's bye is still ahead.
  expect(within(side('Drop from your roster')).getByText('BYE')).toBeTruthy()
  expect(within(side('Add to your roster')).getByText('Bye Wk 12')).toBeTruthy()
})

it('shows the ESPN rank and market line under the add and the drop, cold on the drop', () => {
  const espn = (started: number, rank: number) => ({
    pos_rank: rank, percent_owned: 50, percent_started: started, percent_bench: 20, percent_change: 5,
  })
  renderPanel({
    recommendations: [{
      ...recommendation,
      free_agent: { ...recommendation.free_agent, position: 'RB', espn: espn(60, 24) },
      bench_player: { ...recommendation.bench_player!, position: 'RB', espn: espn(6, 41) },
    }],
  })
  const add = side('Add to your roster')
  const drop = side('Drop from your roster')
  expect(add.querySelector('.espn-line')?.textContent).toContain('RB24')
  expect(add.querySelector('.espn-cold')).toBeNull()
  expect(drop.querySelector('.espn-line')?.textContent).toContain('RB41')
  expect(drop.querySelector('.espn-cold')).not.toBeNull()
})

it('shows the position once, ranked by consensus when core sends a rank and bare otherwise', () => {
  renderPanel({
    recommendations: [{
      ...recommendation,
      free_agent: { ...recommendation.free_agent, position: 'WR', consensus_pos_rank: 12 },
      bench_player: { ...recommendation.bench_player!, position: 'WR', consensus_pos_rank: null },
    }],
  })
  const addLabels = side('Add to your roster').querySelectorAll('.waiver-pos')
  expect([...addLabels].map((el) => el.textContent)).toEqual(['WR12'])
  const dropLabels = side('Drop from your roster').querySelectorAll('.waiver-pos')
  expect([...dropLabels].map((el) => el.textContent)).toEqual(['WR'])
})

it('leaves both sides without a rank or market line when ESPN has no data', () => {
  renderPanel()
  expect(screen.queryByText('ESPN')).toBeNull()
  expect(document.querySelector('.espn-line')).toBeNull()
})

it('points an empty list at the free-agent browser', () => {
  renderPanel({ recommendations: [] })
  expect(screen.getByText(/No waiver upgrades this week/)).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Browse free agents' }).getAttribute('href')).toBe('#free-agents')
})

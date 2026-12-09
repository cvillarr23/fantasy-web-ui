import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import { queryClient } from '../api/queryClient'
import { DraftConfigContext } from '../hooks/useDraftConfig'
import { MoveOverviewPage } from './MoveOverviewPage'
import {
  addPlayer,
  moveConfig,
  moveLineupRoster,
  moveScoreboard,
  movePreviewFixture,
  restOfSeasonFixture,
} from './moveReview/fixtures'

const PREVIEW = '/v1/roster/move-preview'

/** Every read the page makes; a story puts the routes it changes first. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  return [
    ...overrides,
    { path: PREVIEW, method: 'POST', body: movePreviewFixture() },
    ...[14, 15, 16, 17, 18].map((week) => ({ path: new RegExp(`^/v1/matchup/scoreboard\\?.*week=${week}\\b`), body: moveScoreboard(week) })),
    { path: /^\/v1\/matchup\/roster/, body: moveLineupRoster() },
    { path: /\/v1\/league\/current-week/, body: { week: 14 } },
    { path: '/v1/trigger/waiver', method: 'POST', status: 202, body: { status: 'accepted', queue: 'waiver_actions', team_id: '7', tracking_id: 'track-1' } },
  ]
}

const meta = {
  title: 'Pages/Move review', component: MoveOverviewPage,
  parameters: { route: '/moves/review?kind=waiver&week=14&add=901&drop=105', layout: 'fullscreen' },
  decorators: [Story => (
    <DraftConfigContext.Provider value={{ config: moveConfig, loading: false, saveConfig: fn(), setConfig: fn() }}>
      <Story />
    </DraftConfigContext.Provider>
  )],
  beforeEach: () => mockFetch(routes()),
} satisfies Meta<typeof MoveOverviewPage>
export default meta
type Story = StoryObj<typeof meta>

/** Add one player and drop another: the move and its action first, then the weekly impact. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Review waiver move' })).toBeVisible()
    await expect(await canvas.findByText('Add Dorian Vale · Drop Jalen Pike')).toBeVisible()
    await expect(canvas.getByText('Weeks 14–17')).toBeVisible()
    await expect(canvas.getByText('Projected change +11.0 pts')).toBeVisible()
    await expect(await canvas.findByText('Week 14 flips to a projected win')).toBeVisible()
    await expect(canvas.getByRole('radio', { name: 'Drop Jalen Pike' })).toBeChecked()
    await expect(canvas.getByText('→ Dorian Vale starts here')).toBeVisible()
    await expect(canvas.queryByText(/Waivers support one addition/)).toBeNull()
    await expect(canvas.getByRole('img', { name: 'Week 14: margin -3.3 before, +3.2 after' })).toBeVisible()
    await expect(canvas.getByRole('img', { name: 'Week 17: no margin available' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Review and submit ESPN claim' })).toBeEnabled()
  },
}

/** Each unfamiliar number explains itself and links to the glossary. */
export const GlossaryLinks: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'What is projected change?' }))
    await expect(await within(document.body).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#lineup-impact'))
  },
}

/** Choosing a different card rewrites the drop in the URL and re-runs the comparison. */
export const ChangeDrop: Story = {
  play: async ({ canvas }) => {
    const ferris = await canvas.findByRole('radio', { name: 'Drop Nico Ferris' })
    await userEvent.click(ferris.closest('label')!)
    await waitFor(() => expect(canvas.getByRole('radio', { name: 'Drop Nico Ferris' })).toBeChecked())
    await userEvent.click(canvas.getByText('Nobody. Use an open roster spot.'))
    await waitFor(() => expect(canvas.getByRole('radio', { name: /Nobody/ })).toBeChecked())
  },
}

/** An add with no drop fills an open roster spot. */
export const AddOnly: Story = {
  parameters: { route: '/moves/review?kind=waiver&week=14&add=901' },
  beforeEach: () => mockFetch(routes([{ path: PREVIEW, method: 'POST', body: movePreviewFixture({ outgoing: [], warnings: [] }) }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Add Dorian Vale · Drop nobody')).toBeVisible()
    await expect(canvas.getByRole('radio', { name: /Nobody/ })).toBeChecked()
    await expect(canvas.getByText('No warnings for this move.')).toBeVisible()
  },
}

/** A claim held for the IR move that frees its spot drops nobody, so there is nothing to pick. */
export const ChainedToIrMove: Story = {
  parameters: { route: '/moves/review?kind=waiver&week=14&add=901&after=ir-track' },
  beforeEach: () => mockFetch(routes([
    { path: PREVIEW, method: 'POST', body: movePreviewFixture({ outgoing: [] }) },
    { path: '/v1/activity/actions/ir-track', body: {
      id: 'ir-track', title: 'IR move', kind: 'lineup_updates', execution: 'queued', outcome: 'unknown', created_at: '', updated_at: '',
      attempts: 0, unread: false, evidence: {}, payload: { optimized_swaps: [{ kind: 'ir', player_id: '110', slot: 'IR' }], idempotency_key: 'lineup-ir:123:7:2026:14:110:ir' },
    } },
  ])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Chained to IR move ir-track/)).toBeVisible()
    await expect(await canvas.findByText('Nobody. The IR move frees the spot.')).toBeVisible()
    await expect(canvas.queryByRole('radiogroup', { name: 'Player to drop' })).toBeNull()
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Review and submit ESPN claim' })).toBeEnabled())
  },
}

/** Another manager's player can't be claimed; the page offers a trade evaluation instead. */
export const RosteredElsewhere: Story = {
  beforeEach: () => mockFetch(routes([{ path: PREVIEW, method: 'POST', body: movePreviewFixture({ incoming: [{ ...addPlayer, on_team_id: '3' }] }) }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Not available on waivers')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Review and submit ESPN claim' })).toBeDisabled()
    await expect(canvas.getByRole('link', { name: 'Evaluate as a trade' })).toHaveAttribute('href', '/moves/review?kind=trade&week=14&add=901&drop=105')
  },
}

/** A trade is an evaluation only, with fixed sides and no submit button. */
export const Trade: Story = {
  parameters: { route: '/moves/review?kind=trade&week=14&add=901&drop=105' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Review trade' })).toBeVisible()
    await expect(await canvas.findByText('Receive Dorian Vale · Send Jalen Pike')).toBeVisible()
    await expect(canvas.getByText('This is an evaluation. No trade has been submitted.')).toBeVisible()
    await expect(canvas.queryByRole('button', { name: 'Review and submit ESPN claim' })).toBeNull()
  },
}

/** Two adds break the one-add rule, so the validation message shows and submit stays off. */
export const InvalidWaiver: Story = {
  parameters: { route: '/moves/review?kind=waiver&week=14&add=901&add=902' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Waivers support one addition and at most one drop per claim.')).toBeVisible()
    await expect(await canvas.findByRole('button', { name: 'Review and submit ESPN claim' })).toBeDisabled()
  },
}

export const RestOfSeason: Story = {
  beforeEach: () => mockFetch(routes([{ path: PREVIEW, method: 'POST', body: (req: { end_week: number }) => (req.end_week === 18 ? restOfSeasonFixture() : movePreviewFixture()) }])),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('switch', { name: 'Show rest of season' }))
    await expect(await canvas.findByText('Weeks 14–18')).toBeVisible()
    await expect(await canvas.findByText('Projected change +16.7 pts')).toBeVisible()
    await expect(await canvas.findByText('Weeks 14, 18 flip to a projected win')).toBeVisible()
  },
}

export const Loading: Story = {
  beforeEach: () => mockFetch(routes([{ path: PREVIEW, method: 'POST', delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Comparing eligible lineups' })).toBeVisible()
    await expect(canvas.getByText('Comparing lineups …')).toBeVisible()
  },
}

export const Error: Story = {
  beforeEach: () => mockFetch(routes([{ path: PREVIEW, method: 'POST', status: 504, body: { detail: 'Move preview timed out' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Couldn't compare lineups")).toBeVisible()
    await expect(canvas.getByText('Comparison failed')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}

/** No move chosen: only the empty state, never the validation message. */
export const Empty: Story = {
  parameters: { route: '/moves/review?week=14' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Choose a move from Waivers or the trade builder first.')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Go to Waivers' })).toHaveAttribute('href', '/waivers?week=14')
    await expect(canvas.queryByText(/Waivers support one addition/)).toBeNull()
    await expect(canvas.queryByRole('switch', { name: 'Show rest of season' })).toBeNull()
  },
}

/** The cached comparison is old and the refresh fails: it stays on screen, dimmed, under an error. */
export const Stale: Story = {
  beforeEach: () => {
    const payload = { kind: 'waiver', season: 2026, start_week: 14, end_week: 17, incoming_espn_ids: ['901'], outgoing_espn_ids: ['105'] }
    queryClient.setQueryData(['move-preview', moveConfig.league_id, moveConfig.team_id, payload], movePreviewFixture(), { updatedAt: Date.now() - 15 * 60_000 })
    mockFetch(routes([{ path: PREVIEW, method: 'POST', status: 502, body: { detail: 'Could not reach core' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Couldn't refresh the comparison")).toBeVisible()
    await expect(canvas.getByText(/Showing the last one loaded/)).toBeVisible()
    await expect(canvas.getByText('Add Dorian Vale · Drop Jalen Pike')).toBeVisible()
  },
}

/** Review re-checks the roster, then the confirmation names both players. */
export const ConfirmDialog: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Review and submit ESPN claim' }))
    const dialog = within(await within(document.body).findByRole('dialog'))
    await waitFor(() => expect(dialog.getByText(/This submits a real ESPN claim/)).toBeVisible())
    await expect(dialog.getByRole('button', { name: 'Confirm claim' })).toBeVisible()
  },
}

export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Review waiver move' })).toBeVisible()
    await expect(await canvas.findByRole('radio', { name: 'Drop Jalen Pike' })).toBeChecked()
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
  },
}

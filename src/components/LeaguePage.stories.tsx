import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import { queryClient } from '../api/queryClient'
import { DraftConfigContext } from '../hooks/useDraftConfig'
import { LeaguePage } from './LeaguePage'
import { matchupConfig } from './matchup/fixtures'
import { scoreboardFixture } from './scoreboard/fixtures'
import { leadersFixture, leagueTeamNames, standingsFixture, tradeContextFixture } from './league/fixtures'
import { standingsQuery } from './league/leagueQueries'

const STANDINGS = /^\/v1\/league\/standings\?/
const CONTEXT = /^\/v1\/trade\/context\?/

/** Every read the page makes; a story overrides the ones it changes. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  return [
    ...overrides,
    { path: STANDINGS, body: standingsFixture() },
    { path: CONTEXT, body: tradeContextFixture() },
    { path: /^\/v1\/league\/player-leaders\?/, body: leadersFixture() },
    { path: /^\/v1\/matchup\/scoreboard\?/, body: scoreboardFixture() },
    { path: /\/v1\/league\/teams/, body: leagueTeamNames },
    { path: /\/v1\/league\/current-week/, body: { week: 7 } },
  ]
}

const meta = {
  title: 'Pages/Standings', component: LeaguePage,
  parameters: { route: '/league?week=7', layout: 'fullscreen' },
  decorators: [Story => <DraftConfigContext.Provider value={{ config: matchupConfig, loading: false, saveConfig: fn(), setConfig: fn() }}><Story /></DraftConfigContext.Provider>],
  beforeEach: () => mockFetch(routes()),
} satisfies Meta<typeof LeaguePage>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Standings & leaders' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: 'You: 3rd · 5-2' })).toHaveAttribute('href', '#standings-team-7')
    await expect(await canvas.findByRole('link', { name: 'Strongest: Red Zone Raiders +1.32' })).toBeVisible()
    await expect(canvas.getByText('Weeks 7–10: hard matchups (+0.62)')).toBeVisible()
    const table = within(canvas.getByRole('region', { name: 'Team standings' }))
    await expect(table.getByRole('link', { name: 'Gridiron Gang' })).toHaveAttribute('href', '/gameday?week=7')
    await expect(table.getByRole('link', { name: 'Red Zone Raiders' })).toHaveAttribute('href', '/gameday?week=7&team=3')
    await expect(table.getByRole('link', { name: 'View Hail Mary Heroes matchup' })).toHaveAttribute('href', '/gameday?week=7&team=8')
    await expect(table.getByText('▼ −0.62 easy')).toBeVisible()
    await expect(table.getByText('▲ +1.32 strong')).toBeVisible()
    await expect(table.queryByText('Actual')).toBeNull()
    await expect(canvas.queryByRole('button', { name: 'Next' })).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: /upcoming matchup difficulty/ }))
    await expect(await within(document.body).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#upcoming-matchup-difficulty'))
  },
}
export const PlayerLeaders: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Player leaders' }))
    const leaders = within(await canvas.findByRole('region', { name: 'Player leaders' }))
    await expect(await leaders.findByRole('link', { name: 'Sample Receiver' })).toHaveAttribute('href', '/gameday?week=7&team=3')
    await expect(leaders.getByRole('link', { name: 'Gridiron Gang' })).toHaveAttribute('href', '/gameday?week=7')
    await expect(leaders.getByText('Free agent')).toBeVisible()
    await expect(leaders.getByText('1–50 of 312 players')).toBeVisible()
  },
}
export const Loading: Story = {
  beforeEach: () => mockFetch(routes([{ path: STANDINGS, delay: 'never' }, { path: CONTEXT, delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading standings' })).toBeVisible()
    await expect(canvas.getByText('Your rank …')).toBeVisible()
  },
}
export const Error: Story = {
  beforeEach: () => mockFetch(routes([{ path: STANDINGS, status: 504, body: { detail: 'ESPN request timed out' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Couldn't load the standings/)).toBeVisible()
    await expect(canvas.getByText('Standings unavailable')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}
export const Empty: Story = {
  beforeEach: () => mockFetch(routes([{ path: STANDINGS, body: { items: [], total: 0, updated_at: '2026-08-20T12:00:00Z' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No standings yet/)).toBeVisible()
    await expect(canvas.queryByRole('status', { name: 'Loading standings' })).toBeNull()
  },
}
/** The cached standings are old, the refresh fails, and the last data stays on screen under an error. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(standingsQuery(matchupConfig, 7).queryKey, standingsFixture(), { updatedAt: Date.now() - 10 * 60_000 })
    mockFetch(routes([{ path: STANDINGS, status: 502, body: { detail: 'Could not reach ESPN' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Could not refresh the standings/)).toBeVisible()
    await expect(canvas.getAllByText('Gridiron Gang').length).toBeGreaterThan(0)
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}
/** Standings load but strength does not: the table stays, with unknown chips and a Retry. */
export const StrengthUnavailable: Story = {
  beforeEach: () => mockFetch(routes([{ path: CONTEXT, status: 503, body: { detail: 'League history unavailable' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/could not be loaded, so those columns show unknown/)).toBeVisible()
    await expect(canvas.getByText('Strength unavailable')).toBeVisible()
    await expect(canvas.getAllByLabelText('Not available').length).toBeGreaterThan(0)
    await expect(canvas.getByRole('link', { name: 'Red Zone Raiders' })).toBeVisible()
  },
}
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    const card = within(await canvas.findByRole('article', { name: 'Red Zone Raiders' }))
    await expect(card.getByRole('link', { name: 'View matchup ›' })).toHaveAttribute('href', '/gameday?week=7&team=3')
    await expect(await card.findByText('Upcoming ▼ −0.21 average')).toBeVisible()
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

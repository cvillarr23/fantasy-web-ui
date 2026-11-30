import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import { queryClient } from '../api/queryClient'
import { DraftConfigContext } from '../hooks/useDraftConfig'
import { playerSummary } from '../stories/fixtures'
import { lineupDeficits, lineupTeamNames } from './lineupFixtures'
import { WaiverPage } from './WaiverPage'
import { freeAgents, waiverConfig, waiverResponse } from './waivers/fixtures'

const RECS = /^\/v1\/waiver\/recommendations/

/** Every read the page makes; a story overrides the ones it changes. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  return [
    ...overrides,
    { path: RECS, body: waiverResponse() },
    { path: /^\/v1\/waiver\/free-agents/, body: freeAgents },
    { path: /\/v1\/roster\/deficits/, body: lineupDeficits },
    { path: /\/v1\/league\/teams/, body: lineupTeamNames },
    { path: /\/v1\/league\/current-week/, body: { week: 7 } },
    { path: /\/v1\/players\/501\/summary/, body: { ...playerSummary, name: 'Rory Dalton' } },
    { path: '/v1/trigger/lineup', method: 'POST', status: 202, body: { status: 'accepted', tracking_id: 'ir-track-1' } },
  ]
}

const meta = {
  title: 'Pages/Waivers', component: WaiverPage,
  parameters: { route: '/waivers?week=7', layout: 'fullscreen' },
  decorators: [Story => (
    <DraftConfigContext.Provider value={{ config: waiverConfig, loading: false, saveConfig: fn(), setConfig: fn() }}>
      <Story />
    </DraftConfigContext.Provider>
  )],
  beforeEach: () => mockFetch(routes()),
} satisfies Meta<typeof WaiverPage>
export default meta
type Story = StoryObj<typeof meta>

/** Pills summarise the page, each card explains its numbers, and the free-agent pool waits until opened. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Waivers' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: '4 waiver upgrades' })).toHaveAttribute('href', '#waiver-upgrades')
    await expect(canvas.getByRole('link', { name: '1 suggested IR move' })).toHaveAttribute('href', '#ir-moves')
    await expect(canvas.getByText('Bye crunch: week 9')).toBeVisible()
    await expect(canvas.getByText('Depth only.')).toBeVisible()
    await expect(canvas.getByText("Won't help in week 7.")).toBeVisible()
    await expect(canvas.getAllByText('Value over replacement')).toHaveLength(4)
    await expect(canvas.getByRole('button', { name: 'Move Chris Kirby to IR' })).toBeVisible()
  },
}

/** The lineup gain opens a week-by-week breakdown; a name opens the player card with news. */
export const Breakdown: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(await canvas.findByRole('button', { name: 'Where the starting lineup gain comes from: +6.2' }))
    const dialog = await page.findByRole('dialog', { name: 'Where the starting lineup gain comes from' })
    await expect(within(dialog).getAllByText('Lineup improves')).toHaveLength(3)
    await userEvent.keyboard('{Escape}')
    await userEvent.click(canvas.getByRole('button', { name: 'Rory Dalton' }))
    await expect(await page.findByRole('tab', { name: 'News' })).toBeVisible()
  },
}

/** The IR-then-add card sends the IR move first, then offers the add chained to it. */
export const IrThenAdd: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(await canvas.findByRole('button', { name: 'Move Chris Kirby to IR' }))
    await userEvent.click(await page.findByRole('button', { name: 'Confirm IR move' }))
    await expect(await canvas.findByRole('link', { name: 'Review add' }))
      .toHaveAttribute('href', '/moves/review?kind=waiver&week=7&add=5006&after=ir-track-1')
  },
}

/** Projected, VORP and the ESPN columns sort the free-agent table. */
export const FreeAgents: Story = {
  parameters: { route: '/waivers?week=7#free-agents' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('table', { name: 'Free agents' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Projected' }))
    await waitFor(() => expect(canvas.getByRole('columnheader', { name: /Projected/ })).toHaveAttribute('aria-sort', 'descending'))
  },
}

export const Loading: Story = {
  beforeEach: () => mockFetch(routes([{ path: RECS, delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Finding waiver upgrades' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: '… waiver upgrades' })).toBeVisible()
  },
}

export const ErrorState: Story = {
  beforeEach: () => mockFetch(routes([{ path: RECS, status: 503, body: { detail: 'Waiver recommendations unavailable: stale weekly_stats' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Couldn't load waiver upgrades")).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Upgrades unavailable' })).toBeVisible()
    // A failed load must not read as "nothing worth claiming".
    await expect(canvas.queryByText(/No waiver upgrades this week/)).toBeNull()
  },
}

export const Empty: Story = {
  beforeEach: () => mockFetch(routes([{ path: RECS, body: waiverResponse({ recommendations: [], ir_moves: [], bye_crunch_weeks: [] }) }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No waiver upgrades this week/)).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Browse free agents' })).toHaveAttribute('href', '#free-agents')
  },
}

/** The cached list is old, the refresh fails, and the last list stays on screen, dimmed, under an error. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(['waiver-recommendations', waiverConfig.league_id, waiverConfig.season, 7], waiverResponse(), { updatedAt: Date.now() - 10 * 60_000 })
    mockFetch(routes([{ path: RECS, status: 502, body: { detail: 'Could not reach ESPN' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Couldn't refresh waiver upgrades")).toBeVisible()
    await expect(canvas.getAllByText('Rory Dalton').length).toBeGreaterThan(0)
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}

export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' }, route: '/waivers?week=7#free-agents' },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Waivers' })).toBeVisible()
    // Free agents turn into cards, and the page itself never scrolls sideways.
    await expect(await canvas.findByRole('list', { name: 'Free agents' })).toBeVisible()
    await expect(canvas.queryByRole('table', { name: 'Free agents' })).toBeNull()
    const doc = canvasElement.ownerDocument.documentElement
    await expect(doc.scrollWidth).toBeLessThanOrEqual(doc.clientWidth)
  },
}

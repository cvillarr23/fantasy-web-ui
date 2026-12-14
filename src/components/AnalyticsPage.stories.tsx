import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import { queryClient } from '../api/queryClient'
import { DraftConfigContext } from '../hooks/useDraftConfig'
import { AnalyticsPage } from './AnalyticsPage'
import { backtestDetailFixture, backtestRunsFixture, vorpWeekFixture } from './analytics/fixtures'
import { vorpWeekQuery } from './analytics/vorpData'
import { matchupConfig } from './matchup/fixtures'

const VORP = /^\/v1\/stats\/vorp\?/
const RUNS = /^\/v1\/backtest\/results$/
const DETAIL = /^\/v1\/backtest\/results\/2025$/

/** Every read the page makes; a story overrides the ones it changes. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  return [
    ...overrides,
    { path: /^\/v1\/stats\/vorp\?.*week=9/, body: vorpWeekFixture(9) },
    { path: VORP, body: vorpWeekFixture(7) },
    { path: RUNS, body: backtestRunsFixture() },
    { path: DETAIL, body: backtestDetailFixture(2025) },
    { path: /^\/v1\/backtest\/results\/2024$/, body: backtestDetailFixture(2024) },
    { path: /\/v1\/league\/current-week/, body: { week: 7 } },
  ]
}

const meta = {
  title: 'Pages/Analytics', component: AnalyticsPage,
  parameters: { route: '/analytics?week=7', layout: 'fullscreen' },
  decorators: [Story => <DraftConfigContext.Provider value={{ config: matchupConfig, loading: false, saveConfig: fn(), setConfig: fn() }}><Story /></DraftConfigContext.Provider>],
  beforeEach: () => mockFetch(routes()),
} satisfies Meta<typeof AnalyticsPage>
export default meta
type Story = StoryObj<typeof meta>

const body = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body)
const firstRowName = (canvas: ReturnType<typeof within>) =>
  within(canvas.getAllByRole('row')[1]).getAllByRole('cell')[0].textContent

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Analytics' })).toBeVisible()
    await expect(await canvas.findByText('Season 2026 · Week 7')).toBeVisible()
    await expect(await canvas.findByText('120 players valued')).toBeVisible()
    await expect(await canvas.findByRole('link', { name: 'Top VORP: Sample Receiver 1 +7.4' })).toHaveAttribute('href', '#vorp-row-core-QB-1')
    await expect(await canvas.findByRole('link', { name: /Backtest 2025: \d+% of optimal/ })).toBeVisible()
    const table = within(await canvas.findByRole('table', { name: 'VORP by player' }))
    await expect(table.getByRole('columnheader', { name: /VORP/ })).toHaveAttribute('aria-sort', 'descending')
    // Row 7 has no team from core and row 5 no projection: both show a dash, never zero.
    await expect(within(table.getAllByRole('row')[7]).getAllByRole('cell')[1]).toHaveTextContent('—')
    await expect(within(table.getAllByRole('row')[5]).getAllByRole('cell')[2]).toHaveTextContent('—')
    await expect(await canvas.findByText('1–50 of 120 players')).toBeVisible()
    await expect(canvas.queryByRole('combobox', { name: 'Sort by' })).toBeNull()
    await userEvent.click(table.getByRole('button', { name: 'What is VORP?' }))
    await expect(await body(canvasElement).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#vorp'))
    await userEvent.keyboard('{Escape}')
    // The closing popover fades out and stays in the DOM; wait for it to go so the next lookup
    // cannot match its link instead of the new popover's.
    await waitFor(() => expect(body(canvasElement).queryByRole('link', { name: 'Learn more in the glossary' })).toBeNull())
    await userEvent.click(table.getByRole('button', { name: 'What is projected points?' }))
    await expect(await body(canvasElement).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#projected-points'))
  },
}

/** Column headers sort the table; a second click reverses, and unknown values stay last. */
export const SortByColumn: Story = {
  play: async ({ canvas }) => {
    const table = within(await canvas.findByRole('table', { name: 'VORP by player' }))
    await userEvent.click(table.getByRole('button', { name: /^Projected/ }))
    await expect(table.getByRole('columnheader', { name: /Projected/ })).toHaveAttribute('aria-sort', 'descending')
    await expect(table.getByRole('columnheader', { name: /VORP/ })).toHaveAttribute('aria-sort', 'none')
    await expect(firstRowName(table)).toContain('Mock Runner 4')
    await userEvent.click(table.getByRole('button', { name: /^Projected/ }))
    await expect(table.getByRole('columnheader', { name: /Projected/ })).toHaveAttribute('aria-sort', 'ascending')
    await expect(firstRowName(table)).toContain('Test Runner 116')
    await userEvent.click(canvas.getByRole('button', { name: 'Next' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Next' }))
    // The player without a projection sorts last, even lowest first.
    const rows = within(canvas.getByRole('table', { name: 'VORP by player' })).getAllByRole('row')
    await expect(within(rows[rows.length - 1]).getAllByRole('cell')[0]).toHaveTextContent('Example Kicker 5')
  },
}

export const Paging: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('1–50 of 120 players')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Previous' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Next' }))
    await expect(canvas.getByText('51–100 of 120 players')).toBeVisible()
    await expect(canvas.getAllByRole('row')).toHaveLength(51)
    await userEvent.click(canvas.getByRole('button', { name: 'Next' }))
    await expect(canvas.getByText('101–120 of 120 players')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Next' })).toBeDisabled()
  },
}

/** A week after the current one: core stores 0.0 there, so Actual shows a dash. */
export const UnplayedWeek: Story = {
  parameters: { route: '/analytics?week=9' },
  play: async ({ canvas }) => {
    const table = within(await canvas.findByRole('table', { name: 'VORP by player' }))
    const actuals = table.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[3].textContent)
    await expect(new Set(actuals)).toEqual(new Set(['—']))
  },
}

export const SeasonTotals: Story = {
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('table', { name: 'VORP by player' })
    await userEvent.click(canvas.getByRole('combobox', { name: 'Week' }))
    await userEvent.click(await body(canvasElement).findByRole('option', { name: 'All weeks' }))
    const table = within(await canvas.findByRole('table', { name: 'VORP by player' }))
    await expect(await table.findByRole('columnheader', { name: /Season VORP/ })).toHaveAttribute('aria-sort', 'descending')
    await expect(table.queryByRole('columnheader', { name: /Actual/ })).toBeNull()
    await expect(canvas.getByText('Season 2026 · All weeks')).toBeVisible()
    // Each of the 18 weeks returned the same fixture, so every player has 18 valued weeks.
    await expect(within(table.getAllByRole('row')[1]).getAllByRole('cell')[2]).toHaveTextContent('18')
  },
}

/** Two weeks of the season fail: the totals stay, with a warning naming the weeks and a Retry. */
export const SeasonTotalsPartialFailure: Story = {
  // Season reads carry no sort parameter, so this fails weeks 7 and 9 for All weeks only.
  beforeEach: () => mockFetch(routes([{ path: /^\/v1\/stats\/vorp\?season=2026&week=(7|9)&limit=/, status: 500, body: { detail: 'boom' } }])),
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole('table', { name: 'VORP by player' })
    await userEvent.click(canvas.getByRole('combobox', { name: 'Week' }))
    await userEvent.click(await body(canvasElement).findByRole('option', { name: 'All weeks' }))
    await expect(await canvas.findByText(/Weeks 7 and 9 could not be loaded; totals leave them out/)).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
    const table = within(await canvas.findByRole('table', { name: 'VORP by player' }))
    await expect(within(table.getAllByRole('row')[1]).getAllByRole('cell')[2]).toHaveTextContent('16')
  },
}

/** A week that fills the endpoint's 1000-row cap is cut off, and the page says so. */
export const RowCap: Story = {
  beforeEach: () => mockFetch(routes([{ path: VORP, body: vorpWeekFixture(7, 1000) }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Showing the top 1000 players by VORP/)).toBeVisible()
    await expect(canvas.getByText('1–50 of 1000 players')).toBeVisible()
  },
}

export const Loading: Story = {
  beforeEach: () => mockFetch(routes([{ path: VORP, delay: 'never' }, { path: RUNS, delay: 'never' }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading VORP data' })).toBeVisible()
    await expect(canvas.getByText('… players valued')).toBeVisible()
    await expect(canvas.getByText('Backtest …')).toBeVisible()
  },
}

export const Error: Story = {
  beforeEach: () => mockFetch(routes([{ path: VORP, status: 503, body: { detail: 'Failed to browse VORP stats.' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Couldn't load VORP for week 7/)).toBeVisible()
    await expect(canvas.getByText('VORP unavailable')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(canvas.queryByText(/No players valued/)).toBeNull()
  },
}

export const Empty: Story = {
  beforeEach: () => mockFetch(routes([{ path: VORP, body: [] }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No players valued for week 7 yet/)).toBeVisible()
    await expect(canvas.getByText('0 players valued')).toBeVisible()
    await expect(canvas.queryByRole('link', { name: /Top VORP/ })).toBeNull()
    await expect(canvas.queryByRole('button', { name: 'Next' })).toBeNull()
  },
}

/** The cached week is old, the refresh fails, and the last data stays on screen under an error. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(vorpWeekQuery(2026, 7, undefined).queryKey, vorpWeekFixture(7), { updatedAt: Date.now() - 10 * 60_000 })
    mockFetch(routes([{ path: VORP, status: 502, body: { detail: 'Bad gateway' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Could not refresh VORP. Showing the last data loaded/)).toBeVisible()
    await expect(canvas.getByRole('table', { name: 'VORP by player' })).toHaveClass('matchup-stale')
    await expect(canvas.getByText('120 players valued')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}

export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    const card = within(await canvas.findByRole('article', { name: 'Sample Receiver 1' }))
    await expect(card.getByText('+7.4')).toBeVisible()
    await expect(canvas.queryByRole('table')).toBeNull()
    const sort = within(canvas.getByRole('group', { name: 'Sort' }))
    await userEvent.click(sort.getByRole('button', { name: 'Projected' }))
    await expect(sort.getByRole('button', { name: /Projected/ })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(sort.getByRole('button', { name: /Projected/ }))
    await expect(sort.getByRole('button', { name: 'Projected ▴' })).toBeVisible()
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

export const Backtest: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Backtest results' }))
    const panel = within(await canvas.findByRole('region', { name: 'Backtest results' }))
    await expect(await panel.findByText('Lineup vs hindsight optimal')).toBeVisible()
    await expect(panel.getByText('+142.0')).toBeVisible()
    const lineup = within(panel.getByRole('region', { name: 'Weekly lineup' }))
    await expect(lineup.getByText(/share of the best possible lineup/)).toBeVisible()
    await userEvent.click(lineup.getByRole('radio', { name: 'Points left on bench' }))
    await expect(lineup.getByText(/Shorter bars are better/)).toBeVisible()
    await userEvent.click(lineup.getByRole('radio', { name: 'Weekly spread' }))
    await expect(lineup.getByText(/Each dot is one week/)).toBeVisible()
    const waivers = within(panel.getByRole('region', { name: 'Waiver moves' }))
    await expect(waivers.getByText(/Running total/)).toBeVisible()
    await expect(panel.getByRole('region', { name: 'Draft' })).toBeVisible()
  },
}

/** The backtest pill switches to the backtest section. */
export const BacktestFromPill: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('link', { name: /Backtest 2025/ }))
    await expect(await canvas.findByRole('region', { name: 'Weekly lineup' })).toBeVisible()
    await expect(canvas.getByRole('radio', { name: 'Backtest results' })).toBeChecked()
  },
}

export const BacktestLoading: Story = {
  beforeEach: () => mockFetch(routes([{ path: RUNS, delay: 'never' }])),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Backtest results' }))
    await expect(await canvas.findByRole('status', { name: 'Loading backtest results' })).toBeVisible()
  },
}

export const BacktestEmpty: Story = {
  beforeEach: () => mockFetch(routes([{ path: RUNS, body: [] }])),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Backtest results' }))
    await expect(await canvas.findByText(/No backtest runs yet/)).toBeVisible()
    await expect(canvas.queryByRole('link', { name: /Backtest \d+/ })).toBeNull()
  },
}

export const BacktestError: Story = {
  beforeEach: () => mockFetch(routes([{ path: RUNS, status: 500, body: { detail: 'Backtest results unavailable' } }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Backtest unavailable')).toBeVisible()
    await userEvent.click(canvas.getByRole('radio', { name: 'Backtest results' }))
    await expect(await canvas.findByText(/Couldn't load backtest results/)).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}

export const BacktestPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: 'Backtest results' }))
    const lineup = within(await canvas.findByRole('region', { name: 'Weekly lineup' }))
    await expect(lineup.getByRole('radiogroup', { name: 'Weekly lineup chart' })).toBeVisible()
    await waitFor(() => expect(canvasElement.querySelector('.recharts-surface')).not.toBeNull())
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

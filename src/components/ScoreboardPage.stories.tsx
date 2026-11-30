import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import { queryClient } from '../api/queryClient'
import { scoreboardQuery } from '../api/weekReads'
import { DraftConfigContext } from '../hooks/useDraftConfig'
import { ScoreboardPage } from './ScoreboardPage'
import { matchupConfig } from './matchup/fixtures'
import { scoreboardFixture, upcomingScoreboardFixture } from './scoreboard/fixtures'

function mockScoreboard(scoreboard: Partial<MockRoute>) {
  mockFetch([
    { path: /^\/v1\/matchup\/scoreboard\?/, ...scoreboard },
    { path: /\/v1\/league\/current-week/, body: { week: 7 } },
  ])
}

const meta = {
  title: 'Pages/Scoreboard', component: ScoreboardPage,
  parameters: { route: '/scoreboard?week=7', layout: 'fullscreen' },
  decorators: [Story => <DraftConfigContext.Provider value={{ config: matchupConfig, loading: false, saveConfig: fn(), setConfig: fn() }}><Story /></DraftConfigContext.Provider>],
  beforeEach: () => mockScoreboard({ body: scoreboardFixture() }),
} satisfies Meta<typeof ScoreboardPage>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Scoreboard' })).toBeVisible()
    await expect(await canvas.findByText('Week 7 · 4 matchups · In progress')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Your matchup: leading 74.6–61.0' })).toHaveAttribute('href', '#scoreboard-yours')
    await expect(canvas.getByRole('link', { name: /^Closest: Red Zone Raiders vs Pigskin Prophets, 1.7 pts/ })).toBeVisible()
    const yours = within(canvas.getByRole('region', { name: 'Your matchup' }))
    await expect(yours.getByText('Gridiron Gang')).toBeVisible()
    await expect(yours.getByRole('link', { name: 'Open matchup' })).toHaveAttribute('href', '/matchup?week=7')
    const league = within(canvas.getByRole('region', { name: /League Matchups/ }))
    await expect(league.queryByText('Gridiron Gang')).toBeNull()
    await expect(league.getByText('Bye week: no opponent')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: /actual and projected points/ }))
    await expect(await within(document.body).findByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', expect.stringContaining('glossary#actual-points'))
  },
}
export const NotStarted: Story = {
  parameters: { route: '/scoreboard?week=8' },
  beforeEach: () => mockScoreboard({ body: upcomingScoreboardFixture() }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Week 8 · 4 matchups · Not started')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Your matchup: not started · projected +8.6' })).toBeVisible()
    await expect(canvas.queryByText('0.0')).toBeNull()
  },
}
export const Loading: Story = {
  beforeEach: () => mockScoreboard({ delay: 'never' }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading scoreboard' })).toBeVisible()
    await expect(canvas.getByText('Your matchup …')).toBeVisible()
  },
}
export const Error: Story = {
  beforeEach: () => mockScoreboard({ status: 504, body: { detail: 'ESPN request timed out' } }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('alert')).toBeVisible()
    await expect(canvas.getByText('Scores unavailable')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}
export const Empty: Story = {
  beforeEach: () => mockScoreboard({ body: { season: 2026, week: 7, matchups: [] } }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No matchups in week 7/)).toBeVisible()
    await expect(canvas.queryByRole('status', { name: 'Loading scoreboard' })).toBeNull()
  },
}
/** The cached scoreboard is old, the refresh fails, and the last data stays on screen under an error. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(scoreboardQuery(matchupConfig, 7).queryKey, scoreboardFixture(), { updatedAt: Date.now() - 10 * 60_000 })
    mockScoreboard({ status: 502, body: { detail: 'Could not reach ESPN' } })
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Could not refresh the scoreboard/)).toBeVisible()
    await expect(canvas.getAllByText('Gridiron Gang').length).toBeGreaterThan(0)
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByRole('link', { name: 'Open matchup' })).toBeVisible()
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}

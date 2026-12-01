import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ScoreboardCard, ScoreboardFeature } from './ScoreboardCard'
import { finalScoreboardFixture, scoreboardFixture, upcomingScoreboardFixture } from './fixtures'

const [raiders, ours, blitz, turtles, bye] = scoreboardFixture().matchups

const meta = {
  title: 'Scoreboard/Card', component: ScoreboardCard,
  args: { matchup: raiders, status: 'live', week: 7 },
  decorators: [Story => <div style={{ maxWidth: 380 }}><Story /></div>],
} satisfies Meta<typeof ScoreboardCard>
export default meta
type Story = StoryObj<typeof meta>

export const InProgress: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Leads')).toBeVisible()
    // The favorite is named in the win chance line as well as in its own row.
    await expect(canvas.getAllByText('Pigskin Prophets')).toHaveLength(2)
    await expect(canvas.getByText(/54% to win/)).toBeVisible()
    // No starter counts from the pipeline, so no summary line.
    await expect(canvas.queryByText(/yet to play/)).toBeNull()
    // Another team's matchup opens read-only on Gameday, home team first.
    await expect(canvas.getByRole('link', { name: `Open matchup: ${raiders.home!.name} vs ${raiders.away!.name}` }))
      .toHaveAttribute('href', `/gameday?week=7&team=${raiders.home!.team_id}`)
  },
}
/** The pipeline sends starter counts, so each side gets a summary line. */
export const WithStarterCounts: Story = {
  args: {
    matchup: {
      home: { ...raiders.home!, starters_playing: 3, starters_yet_to_play: 5, starters_done: 1, starters_out: 1 },
      away: { ...raiders.away!, starters_playing: 2, starters_yet_to_play: 4, starters_done: 3, starters_out: 0 },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('3 playing · 5 yet to play · 1 done · 1 out')).toBeVisible()
    await expect(canvas.getByText('2 playing · 4 yet to play · 3 done · 0 out')).toBeVisible()
  },
}
/** A team that has not scored shows a dash, never 0.0. */
export const NotScoredYet: Story = {
  args: { matchup: blitz },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText('—').length).toBe(1)
    await expect(canvas.queryByText('0.0')).toBeNull()
  },
}
/** The logo URL fails to load, so the card falls back to the team's initials. */
export const BrokenLogo: Story = {
  args: { matchup: turtles },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('TT')).toBeVisible()
  },
}
export const NotStarted: Story = {
  args: { matchup: upcomingScoreboardFixture().matchups[0], status: 'upcoming' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/to win \(estimate\)/)).toBeVisible()
    await expect(canvas.queryByText('Leads')).toBeNull()
  },
}
export const Final: Story = {
  args: { matchup: finalScoreboardFixture().matchups[0], status: 'final' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Won')).toBeVisible()
    await expect(canvas.getByText('Lost')).toBeVisible()
    await expect(canvas.queryByText(/to win/)).toBeNull()
  },
}
/** No projection from ESPN: a dash, and no win chance. */
export const UnknownProjection: Story = {
  args: { matchup: { home: { ...raiders.home!, projected: null, win_probability: null }, away: { ...raiders.away!, projected: null, win_probability: null } } },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText('—').length).toBe(2)
    await expect(canvas.queryByText(/to win/)).toBeNull()
  },
}
export const Bye: Story = {
  args: { matchup: bye },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Bye week: no opponent')).toBeVisible()
  },
}

export const Feature: StoryObj<typeof ScoreboardFeature> = {
  render: (args) => <ScoreboardFeature {...args} />,
  args: { matchup: ours, teamId: '7', status: 'live', week: 7 },
  decorators: [Story => <div style={{ maxWidth: 900 }}><Story /></div>],
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Your team')).toBeVisible()
    await expect(canvas.getByText('~63%')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Open matchup' })).toHaveAttribute('href', '/gameday?week=7')
  },
}
export const FeaturePhone: StoryObj<typeof ScoreboardFeature> = {
  ...Feature,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
}

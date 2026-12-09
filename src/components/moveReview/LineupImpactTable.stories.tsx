import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { LineupImpactTable } from './LineupImpactTable'
import { moveLineupRoster, moveScoreboard, movePreviewFixture } from './fixtures'
import { opponentFrom } from './moveReviewModel'

const weeks = movePreviewFixture().weeks
const opponents = Object.fromEntries(weeks.map((w) => [w.week, opponentFrom(moveScoreboard(w.week), '7')]))
const lines = new Map([...moveLineupRoster().starters, ...moveLineupRoster().bench].map((l) => [l.espn_id, l]))

const meta = {
  title: 'Move review/LineupImpactTable', component: LineupImpactTable,
  args: { weeks, opponents, expanded: [14], onToggle: fn(), weekLines: { 14: lines } },
  render: function Render(args) {
    const [expanded, setExpanded] = useState(args.expanded)
    return <LineupImpactTable {...args} expanded={expanded} onToggle={(w) => { setExpanded((e) => (e.includes(w) ? e.filter((x) => x !== w) : [...e, w])); args.onToggle(w) }} />
  },
} satisfies Meta<typeof LineupImpactTable>
export default meta
type Story = StoryObj<typeof meta>

/** Week 14 flips to a win, week 16 stays a loss, week 17 has no data; week 14 shows its swap. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Flips to a win')).toBeVisible()
    await expect(canvas.getByRole('img', { name: 'Week 16: margin -6.2 before, -6.6 after' })).toBeVisible()
    await expect(canvas.getByRole('img', { name: 'Week 17: no margin available' })).toBeVisible()
    await expect(canvas.getByText('6 starters unchanged.')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Week 17 starters that change' }))
    await expect(canvas.getByText(/Week 17 has incomplete data/)).toBeVisible()
  },
}

/** Scoreboards still loading: opponents show an ellipsis and margins a dash. */
export const OpponentsLoading: Story = {
  args: { opponents: {}, expanded: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText('…')).toHaveLength(weeks.length)
  },
}

/** A bye week: no opponent, so no margin. */
export const Bye: Story = {
  args: { opponents: { ...opponents, 15: null }, expanded: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No opponent')).toBeVisible()
  },
}

/** The scoreboard failed to load: say so instead of reading it as a bye. */
export const OpponentUnavailable: Story = {
  args: { opponents: { ...opponents, 15: 'unavailable' }, expanded: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Opponent unavailable')).toBeVisible()
    await expect(canvas.getByRole('img', { name: 'Week 15: no margin available' })).toBeVisible()
  },
}

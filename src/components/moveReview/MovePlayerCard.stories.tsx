import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { MovePlayerCard } from './MovePlayerCard'
import { addPlayer, dropPlayer, moveLineupRoster } from './fixtures'

const meta = {
  title: 'Move review/MovePlayerCard', component: MovePlayerCard,
  args: { player: addPlayer, week: 14 },
} satisfies Meta<typeof MovePlayerCard>
export default meta
type Story = StoryObj<typeof meta>

/** A free agent being added: projection from move-preview, no ESPN line yet. */
export const Added: Story = {
  args: { tag: 'add' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Dorian Vale')).toBeVisible()
    await expect(canvas.getByText('14.1')).toBeVisible()
    await expect(canvas.getByText('Add')).toBeVisible()
  },
}

/** One of our players, filled in from the Lineup page's line: projection and ESPN market line. */
export const FromLineup: Story = {
  args: { player: dropPlayer, line: moveLineupRoster().starters.find((l) => l.espn_id === dropPlayer.espn_id), tag: 'drop' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('9.8')).toBeVisible()
    await expect(canvas.getByText('ESPN')).toBeVisible()
  },
}

/** No projection anywhere: a dash, never 0.0. */
export const UnknownPoints: Story = {
  args: { player: { ...dropPlayer, projected_points: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('—')).toBeVisible()
    await expect(canvas.queryByText('0.0')).toBeNull()
  },
}

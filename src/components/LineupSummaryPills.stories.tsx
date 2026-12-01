import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { LineupSummaryPills } from './LineupSummaryPills'

const meta = {
  title: 'Lineup/LineupSummaryPills', component: LineupSummaryPills,
  args: { zeroStarters: 1, suggestedMoves: 2, injuredStarters: 1, shortfalls: [{ position: 'RB', short: 1 }], onJump: fn() },
} satisfies Meta<typeof LineupSummaryPills>
export default meta
type Story = StoryObj<typeof meta>

export const NeedsAttention: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('link', { name: '2 suggested moves' })).toHaveAttribute('href', '#set-lineup')
    await userEvent.click(canvas.getByRole('link', { name: 'Short at RB' }))
    await expect(args.onJump).toHaveBeenCalledWith('deficits')
  },
}
export const AllClear: Story = {
  args: { zeroStarters: 0, suggestedMoves: 0, injuredStarters: 0, shortfalls: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No lineup issues')).toBeVisible()
    await expect(canvas.queryAllByRole('link')).toHaveLength(0)
  },
}
export const Loading: Story = {
  args: { zeroStarters: undefined, suggestedMoves: undefined, injuredStarters: undefined, shortfalls: undefined },
  play: async ({ canvas }) => { await expect(canvas.getByText('… lineup checks')).toBeVisible() },
}
export const Unavailable: Story = {
  args: { zeroStarters: null, suggestedMoves: null, injuredStarters: null, shortfalls: null },
  play: async ({ canvas }) => { await expect(canvas.getByText('Lineup checks unavailable')).toBeVisible() },
}
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas }) => { await expect(canvas.getByRole('link', { name: '2 suggested moves' })).toBeVisible() },
}

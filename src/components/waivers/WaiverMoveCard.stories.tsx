import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { WaiverMoveCard } from './WaiverMoveCard'
import { depthOnlyRec, irAndAddRec, outRec, swapRec, waiverConfig } from './fixtures'

const meta = {
  title: 'Waivers/WaiverMoveCard', component: WaiverMoveCard,
  args: { rec: swapRec, config: waiverConfig, week: 7, horizonWeeks: [7, 8, 9, 10], onOpenPlayer: fn() },
  decorators: [Story => <ul className="waiver-move-list"><Story /></ul>],
} satisfies Meta<typeof WaiverMoveCard>
export default meta
type Story = StoryObj<typeof meta>

export const Swap: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('link', { name: 'Review move' })).toHaveAttribute('href', '/moves/review?kind=waiver&week=7&add=5001&drop=5002')
    await expect(canvas.getByText('Covers Wk 9 bye')).toBeVisible()
    canvas.getByRole('button', { name: 'Rory Dalton' }).click()
    await expect(args.onOpenPlayer).toHaveBeenCalledWith('501')
  },
}
export const DepthOnly: Story = {
  args: { rec: depthOnlyRec },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Depth only.')).toBeVisible()
    await expect(canvas.queryByRole('heading', { name: 'Drop from your roster' })).toBeNull()
  },
}
export const OutThisWeek: Story = {
  args: { rec: outRec },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Won't help in week 7.")).toBeVisible()
  },
}
export const IrThenAdd: Story = {
  args: { rec: irAndAddRec },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Move Chris Kirby to IR' })).toBeVisible()
    await expect(canvas.getByRole('heading', { name: 'Move to IR' })).toBeVisible()
  },
}
/** Core has not sent projections, ranks or ids yet: dashes and plain names, never zero. */
export const Unknown: Story = {
  args: {
    rec: {
      ...swapRec, horizon_lineup_gain: null, weekly_lineup_gains: null,
      free_agent: { ...swapRec.free_agent, projected_points: null, core_player_id: null, espn: null },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Rory Dalton' })).toBeNull()
    await expect(canvas.getByText('Not scored')).toBeVisible()
  },
}
export const Phone: Story = { globals: { viewport: { value: 'mobile1', isRotated: false } } }

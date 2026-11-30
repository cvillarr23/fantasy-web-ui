import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { WaiverGainBreakdown } from './WaiverGainBreakdown'
import { outRec, swapRec } from './fixtures'

const meta = {
  title: 'Waivers/WaiverGainBreakdown', component: WaiverGainBreakdown,
  args: { total: swapRec.horizon_lineup_gain, weeks: swapRec.weekly_lineup_gains!, caption: 'total, Wk 7–10' },
  decorators: [Story => <div style={{ maxWidth: 260 }}><Story /></div>],
} satisfies Meta<typeof WaiverGainBreakdown>
export default meta
type Story = StoryObj<typeof meta>

export const Hover: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.hover(canvas.getByRole('button', { name: /Where the starting lineup gain comes from/ }))
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Where the starting lineup gain comes from' })
    await waitFor(() => expect(within(dialog).getByText('Same starters')).toBeVisible())
  },
}
export const Keyboard: Story = {
  play: async ({ canvas, canvasElement }) => {
    canvas.getByRole('button', { name: /Where the starting lineup gain comes from/ }).focus()
    await waitFor(() => expect(within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Where the starting lineup gain comes from' })).toBeVisible())
  },
}
/** A week core could not score shows a dash, not zero. */
export const UnscoredWeek: Story = { args: { total: outRec.horizon_lineup_gain, weeks: outRec.weekly_lineup_gains! } }
export const Unknown: Story = {
  args: { total: null, weeks: [], caption: 'Not scored' },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('—')).toBeVisible()
    await expect(canvas.queryByRole('button', { name: /comes from/ })).toBeNull()
  },
}

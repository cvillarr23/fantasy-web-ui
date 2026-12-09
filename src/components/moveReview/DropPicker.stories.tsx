import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent } from 'storybook/test'
import { DropPicker } from './DropPicker'
import { addPlayer, dropPlayer, moveLineupRoster, rosterBefore } from './fixtures'

const lines = new Map([...moveLineupRoster().starters, ...moveLineupRoster().bench].map((l) => [l.espn_id, l]))

const meta = {
  title: 'Move review/DropPicker', component: DropPicker,
  args: { roster: rosterBefore, value: dropPlayer.espn_id, onChange: fn(), lines, week: 14,
    incoming: { player: addPlayer, slot: 'WR', replaces: dropPlayer.espn_id } },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <DropPicker {...args} value={value} onChange={(v) => { setValue(v); args.onChange(v) }} />
  },
} satisfies Meta<typeof DropPicker>
export default meta
type Story = StoryObj<typeof meta>

/** The starter being replaced is the drop; the added player's slot is noted under him. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('radio', { name: 'Drop Jalen Pike' })).toBeChecked()
    await expect(canvas.getByText('→ Dorian Vale starts here')).toBeVisible()
    await userEvent.click(canvas.getByRole('radio', { name: 'Drop Nico Ferris' }).closest('label')!)
    await expect(args.onChange).toHaveBeenCalledWith('109')
    await expect(canvas.getByText('To bench')).toBeVisible()
  },
}

/** Nobody chosen: the claim fills an open roster spot. */
export const Nobody: Story = {
  args: { value: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: /Nobody/ })).toBeChecked()
  },
}

/** An empty roster still offers "Nobody". */
export const EmptyRoster: Story = {
  args: { roster: [], value: null, incoming: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('radio')).toHaveLength(1)
  },
}

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Drop Jalen Pike' })).toBeDisabled()
  },
}

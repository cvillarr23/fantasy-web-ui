import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ColorSchemeControl } from './ColorSchemeControl'

// The toolbar forces the scheme in the library, so the control shows that scheme selected
// and clicks do nothing here. ColorSchemeControl.test.tsx covers switching and saving.
const meta = { title: 'UI/ColorSchemeControl', component: ColorSchemeControl } satisfies Meta<typeof ColorSchemeControl>
export default meta
type Story = StoryObj<typeof meta>

export const Dark: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Dark' })).toBeChecked()
  },
}

export const Light: Story = {
  globals: { colorScheme: 'light' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('radio', { name: 'Light' })).toBeChecked()
  },
}

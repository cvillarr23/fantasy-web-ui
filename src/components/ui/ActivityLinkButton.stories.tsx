import type { Meta, StoryObj } from '@storybook/react-vite'
import { ActivityLinkButton } from './ActivityLinkButton'

const meta = { title: 'UI/ActivityLinkButton', component: ActivityLinkButton } satisfies Meta<typeof ActivityLinkButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Compact: Story = { args: { size: 'compact-sm', px: 0 } }

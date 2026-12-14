import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, screen } from 'storybook/test'
import { Checkbox, Text } from '@mantine/core'
import { ActivityLinkButton } from './ActivityLinkButton'
import { ConfirmModal } from './ConfirmModal'

/** The shared confirmation shell. The dialog renders in a portal, so the stories query the whole
 * document. */
const meta = {
  title: 'UI/ConfirmModal',
  component: ConfirmModal,
  args: {
    opened: true,
    onClose: fn(),
    onConfirm: fn(),
    title: 'Review response',
    busy: false,
    confirmLabel: 'Queue response',
    children: <Text>Accept Sample Player A (WR) for Sample Player B (RB).</Text>,
  },
} satisfies Meta<typeof ConfirmModal>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

function WithApproverDemo({ withExtra = false, ...args }: React.ComponentProps<typeof ConfirmModal> & { withExtra?: boolean }) {
  const [label, setLabel] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [extra, setExtra] = useState(false)
  return (
    <ConfirmModal
      {...args}
      approver={{ label: 'Your name', description: 'Saved with the request for the audit log.', value: label, onChange: setLabel }}
      review={{ label: 'I reviewed these exact players and notes.', checked: reviewed, onChange: setReviewed }}
      extraChecks={withExtra && <Checkbox label="I checked the league site." checked={extra} onChange={(e) => setExtra(e.currentTarget.checked)} />}
      confirmDisabled={!label || !reviewed || (withExtra && !extra)}
    />
  )
}

export const WithApprover: Story = { render: (args) => <WithApproverDemo {...args} /> }
export const WithExtraChecks: Story = { render: (args) => <WithApproverDemo {...args} withExtra /> }

export const Busy: Story = {
  args: { busy: true, confirmDisabled: true, confirmLabel: 'Requesting approval…' },
  play: async () => {
    await expect(await screen.findByRole('button', { name: 'Cancel' })).toBeDisabled()
    await expect(document.querySelector('.mantine-Modal-close')).toBeNull()
  },
}
export const WithError: Story = { args: { error: 'Outcome unknown — manual verification required. Do not repeat.' } }
export const Done: Story = {
  args: { done: true, status: <Text>Retry queued — ESPN outcome unconfirmed.</Text>, doneActions: <ActivityLinkButton /> },
}

import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { InfoTip } from './InfoTip'
import { tradeGlossary } from '../tradeScore/tradeGlossary'

const meta = {
  title: 'UI/InfoTip', component: InfoTip,
  args: { label: 'strength', children: tradeGlossary.strength },
} satisfies Meta<typeof InfoTip>
export default meta
type Story = StoryObj<typeof meta>

export const Hover: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.hover(canvas.getByRole('button', { name: 'What is strength?' }))
    await expect(await page.findByRole('tooltip')).toHaveTextContent(tradeGlossary.strength)
    await expect(page.getByRole('tooltip')).toHaveAttribute('id', canvas.getByRole('button').getAttribute('aria-describedby'))
    await userEvent.unhover(canvas.getByRole('button'))
    await waitFor(() => expect(page.queryByRole('tooltip')).not.toBeInTheDocument())
  },
}
export const Keyboard: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('button')).toHaveFocus()
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(page.getByRole('tooltip')).toBeVisible())
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('tooltip')).not.toBeInTheDocument())
  },
}
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.ownerDocument.defaultView!.innerWidth).toBeLessThanOrEqual(480)
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.pointer({ keys: '[TouchA]', target: canvas.getByRole('button') })
    await waitFor(() => expect(page.getByRole('tooltip')).toBeVisible())
    await userEvent.pointer({ keys: '[TouchA]', target: canvas.getByRole('button') })
    await waitFor(() => expect(page.queryByRole('tooltip')).not.toBeInTheDocument())
  },
}

export const HoverEscape: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole('button')
    await userEvent.hover(trigger)
    await waitFor(() => expect(page.getByRole('tooltip')).toBeVisible())
    await expect(trigger).not.toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('tooltip')).not.toBeInTheDocument())
  },
}

export const HandledEscape: Story = {
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole('button')
    await userEvent.pointer({ keys: '[TouchA]', target: trigger })
    await waitFor(() => expect(page.getByRole('tooltip')).toBeVisible())
    const consumeEscape = (event: KeyboardEvent) => event.preventDefault()
    trigger.addEventListener('keydown', consumeEscape, { once: true })
    try {
      await userEvent.keyboard('{Escape}')
      await expect(trigger).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('tooltip')).toBeVisible()
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(page.queryByRole('tooltip')).not.toBeInTheDocument())
    } finally {
      trigger.removeEventListener('keydown', consumeEscape)
    }
  },
}

/** A short explanation that links to the glossary; Tab moves into the link. */
export const GlossaryLink: Story = {
  args: { label: 'value over replacement', children: 'Value over a replacement-level player at the same position, per week.', href: 'https://fantasy-docs.roo-net.cc/ui/user-guide/glossary#vorp' },
  play: async ({ canvas, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.tab()
    await waitFor(() => expect(page.getByRole('dialog', { name: 'value over replacement' })).toBeVisible())
    await userEvent.tab()
    await expect(page.getByRole('link', { name: 'Learn more in the glossary' })).toHaveFocus()
    await expect(page.getByRole('link', { name: 'Learn more in the glossary' })).toHaveAttribute('href', 'https://fantasy-docs.roo-net.cc/ui/user-guide/glossary#vorp')
    await userEvent.tab()
    await expect(canvas.getByRole('link', { name: 'After the tip' })).toHaveFocus()
    await waitFor(() => expect(page.queryByRole('dialog')).not.toBeInTheDocument())
  },
  render: (args) => <><InfoTip {...args} /> <a href="#after">After the tip</a></>,
}

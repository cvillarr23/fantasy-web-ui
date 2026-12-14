import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MantineProvider } from '@mantine/core'
import { ConfirmModal } from './ConfirmModal'

afterEach(cleanup)

function renderModal(props: Partial<React.ComponentProps<typeof ConfirmModal>> = {}) {
  const onClose = vi.fn()
  const onConfirm = vi.fn()
  render(
    <MantineProvider>
      <ConfirmModal opened onClose={onClose} onConfirm={onConfirm} title="Confirm it" busy={false} confirmLabel="Go" {...props}>
        Summary
      </ConfirmModal>
    </MantineProvider>,
  )
  return { onClose, onConfirm }
}

it('closes on Escape when idle', async () => {
  const { onClose } = renderModal()
  await userEvent.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalled()
})

it('ignores Escape, hides the close button and disables Cancel while busy', async () => {
  const { onClose } = renderModal({ busy: true })
  await userEvent.keyboard('{Escape}')
  expect(onClose).not.toHaveBeenCalled()
  expect(document.querySelector('.mantine-Modal-close')).toBeNull()
  expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)
})

it('shows Close instead of Cancel and Confirm once done', () => {
  renderModal({ done: true, doneActions: <button>Next</button> })
  expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Go' })).toBeNull()
})

it('renders the approver and acknowledgement and reports changes', async () => {
  const onChange = vi.fn()
  const onCheck = vi.fn()
  renderModal({
    approver: { label: 'Your name', description: 'Audit', value: '', onChange },
    review: { label: 'I reviewed these exact players and notes.', checked: false, onChange: onCheck },
  })
  await userEvent.type(screen.getByLabelText(/Your name/), 'A')
  await userEvent.click(screen.getByLabelText('I reviewed these exact players and notes.'))
  expect(onChange).toHaveBeenCalledWith('A')
  expect(onCheck).toHaveBeenCalledWith(true)
})

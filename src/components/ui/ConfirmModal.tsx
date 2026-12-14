import type { ReactNode } from 'react'
import { Alert, Button, Checkbox, Group, Modal, Stack, TextInput } from '@mantine/core'

interface ApproverField {
  label: string
  description: string
  value: string
  onChange: (value: string) => void
  error?: string
}
interface CheckField {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}
interface Props {
  opened: boolean
  onClose: () => void
  title: string
  /** While busy the dialog cannot be dismissed by outside click, Escape or the close button. */
  busy: boolean
  size?: string
  /** The summary the user is confirming. */
  children?: ReactNode
  approver?: ApproverField
  /** The "I reviewed these exact players and notes." style acknowledgement. */
  review?: CheckField
  /** Renders the acknowledgement above the approver name instead of below it. */
  reviewFirst?: boolean
  extraChecks?: ReactNode
  /** Progress or notice content between the checks and the error. */
  status?: ReactNode
  error?: string
  confirmLabel?: ReactNode
  confirmDisabled?: boolean
  confirmLoading?: boolean
  onConfirm?: () => void
  cancelLabel?: string
  /** After a final outcome the footer shows Close plus these actions instead of Cancel/Confirm. */
  done?: boolean
  doneActions?: ReactNode
  /** Replaces the default footer entirely. */
  actions?: ReactNode
  actionsJustify?: 'flex-start' | 'flex-end'
}

/** The shared confirmation shell: summary, optional approver and acknowledgement, error and footer. */
export function ConfirmModal({
  opened,
  onClose,
  title,
  busy,
  size,
  children,
  approver,
  review,
  reviewFirst = false,
  extraChecks,
  status,
  error,
  confirmLabel,
  confirmDisabled,
  confirmLoading,
  onConfirm,
  cancelLabel = 'Cancel',
  done = false,
  doneActions,
  actions,
  actionsJustify,
}: Props) {
  const locked = busy
  const reviewField = review && (
    <Checkbox
      label={review.label}
      checked={review.checked}
      disabled={busy || done}
      onChange={(e) => review.onChange(e.currentTarget.checked)}
    />
  )
  return (
    <Modal
      opened={opened}
      onClose={() => {
        if (!busy) onClose()
      }}
      title={title}
      size={size}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
    >
      <Stack>
        {children}
        {reviewFirst && reviewField}
        {approver && (
          <TextInput
            label={approver.label}
            description={approver.description}
            value={approver.value}
            disabled={busy || done}
            error={approver.error}
            onChange={(e) => approver.onChange(e.currentTarget.value)}
          />
        )}
        {!reviewFirst && reviewField}
        {extraChecks}
        {status}
        {error && <Alert color="red">{error}</Alert>}
        {actions ?? (done && !busy ? (
          <Group justify={actionsJustify}>
            <Button variant="default" onClick={onClose}>
              Close
            </Button>
            {doneActions}
          </Group>
        ) : (
          <Group justify={actionsJustify}>
            <Button variant="default" disabled={busy} onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button disabled={confirmDisabled} loading={confirmLoading} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </Group>
        ))}
      </Stack>
    </Modal>
  )
}

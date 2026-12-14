import { useState } from 'react'
import { Alert, Button, Group, TextInput } from '@mantine/core'
import { useGuardedAction } from '../../hooks/useGuardedAction'
import { ConfirmModal } from '../ui/ConfirmModal'
import { triageIncoming } from '../../api/tradeInbox'
import { validApprover } from '../../api/tradeApproval'
import type { IncomingTrade, TriageState } from '../../api/tradeInboxTypes'
function futureSnooze(value: string): Date | null {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.getTime() > Date.now() ? date : null
}
export function IncomingTradeTriage({
  row,
  disabled,
  refresh,
}: {
  row: IncomingTrade
  disabled: boolean
  refresh: () => void
}) {
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState('')
  const [until, setUntil] = useState('')
  const [error, setError] = useState('')
  const { busy, begin, end } = useGuardedAction()
  async function save(state: TriageState) {
    if (disabled || !validApprover(label)) return
    const date = futureSnooze(until)
    if (state === 'snoozed' && !date) {
      setError('Choose a future snooze time.')
      return
    }
    if (!begin()) return
    setError('')
    try {
      await triageIncoming(row.espn_transaction_id, {
        state,
        by: label.trim(),
        ...(state === 'snoozed' ? { snooze_until: date!.toISOString() } : {}),
      })
      setOpen(false)
    } catch (err) {
      setError(
        `The change was not saved. Refresh before trying again. ${err instanceof Error ? err.message : ''}`,
      )
      setOpen(false)
    } finally {
      end()
      refresh()
    }
  }
  return (
    <>
      <Button
        variant="default"
        disabled={disabled || busy}
        onClick={() => {
          setOpen(true)
          setError('')
        }}
      >
        Snooze or dismiss…
      </Button>
      {error && !open && <Alert color="yellow">{error}</Alert>}
      <ConfirmModal
        opened={open}
        onClose={() => setOpen(false)}
        title="Snooze or dismiss"
        busy={busy}
        approver={{
          label: 'Your name',
          description: 'Saved with the change so others in your league can see who made it.',
          value: label,
          onChange: setLabel,
        }}
        extraChecks={
          <TextInput
            type="datetime-local"
            label="Snooze until"
            description="Your local time."
            value={until}
            disabled={busy}
            onChange={(e) => setUntil(e.currentTarget.value)}
          />
        }
        error={error}
        actions={
          <Group gap="xs">
            {(
              [
                ['seen', 'Mark seen'],
                ['snoozed', 'Snooze'],
                ['dismissed', 'Dismiss'],
                ['new', 'Restore as new'],
              ] as const
            ).map(([state, text]) => (
              <Button
                key={state}
                variant="default"
                disabled={busy || disabled || !validApprover(label)}
                onClick={() => {
                  void save(state)
                }}
              >
                {text}
              </Button>
            ))}
          </Group>
        }
      />
    </>
  )
}

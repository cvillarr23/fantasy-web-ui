import { Link } from 'react-router-dom'
import { Badge, Button, Group, Text } from '@mantine/core'
import type { BatchStatus, SubmittedBatch } from './submittedMoves'

const BADGES: Record<BatchStatus['state'], { label: string; color: string }> = {
  queued: { label: 'Queued', color: 'gray' },
  sending: { label: 'Sending to ESPN', color: 'blue' },
  done: { label: 'Done', color: 'teal' },
  refused: { label: 'Refused', color: 'red' },
  stuck: { label: 'Check ESPN', color: 'yellow' },
}

const time = (value: string) => new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

interface Props {
  entries: { batch: SubmittedBatch; status: BatchStatus }[]
  onRetry: (batch: SubmittedBatch) => void
  onDismiss: (batch: SubmittedBatch) => void
}

/** One entry per Submit, from queued to done or refused. Players in a queued or sending entry
 * are locked in the editor until ESPN answers, the user stops tracking it, or it goes 20
 * minutes without an answer. */
export function SubmittedMovesCard({ entries, onRetry, onDismiss }: Props) {
  if (entries.length === 0) return null
  return (
    <section className="lineup-submitted" id="submitted-moves" aria-labelledby="lineup-submitted-heading" data-flags="pending">
      <h4 id="lineup-submitted-heading">Submitted moves</h4>
      {entries.map(({ batch, status }) => (
        <article key={batch.trackingId} className="lineup-submitted-item" aria-label={`${BADGES[status.state].label}, submitted ${time(batch.submittedAt)}`}>
          <Group gap="xs" wrap="wrap">
            <Badge size="sm" variant="light" color={BADGES[status.state].color}>{BADGES[status.state].label}</Badge>
            <Text size="xs" c="dimmed">{time(batch.submittedAt)}</Text>
            <Button component={Link} to={`/activity/actions/${encodeURIComponent(batch.trackingId)}`} variant="subtle" size="xs" ml="auto">
              Track in Activity
            </Button>
          </Group>
          <ul>{batch.lines.map((line) => <li key={line}>{line}</li>)}</ul>
          {status.state === 'refused' && (
            <>
              <p className="lineup-issue lineup-issue-error">{status.reason}</p>
              <Group gap="xs" mt={6}>
                <Button size="xs" variant="default" onClick={() => onRetry(batch)}>Retry</Button>
                <Button size="xs" variant="subtle" onClick={() => onDismiss(batch)}>Dismiss</Button>
              </Group>
            </>
          )}
          {status.state === 'stuck' && (
            <>
              <p className="lineup-issue lineup-issue-warning">{status.reason}</p>
              <Button size="xs" variant="subtle" onClick={() => onDismiss(batch)}>Dismiss</Button>
            </>
          )}
          {status.state === 'done' && (
            <Button size="xs" variant="subtle" onClick={() => onDismiss(batch)}>Clear</Button>
          )}
          {(status.state === 'queued' || status.state === 'sending') && (
            <Group gap="xs">
              <Text size="xs" c="dimmed">These players are locked until ESPN confirms.</Text>
              {/* Releases the locks for a submit that looks lost, without waiting for the timeout. */}
              <Button size="xs" variant="subtle" onClick={() => onDismiss(batch)}>Stop tracking</Button>
            </Group>
          )}
        </article>
      ))}
    </section>
  )
}

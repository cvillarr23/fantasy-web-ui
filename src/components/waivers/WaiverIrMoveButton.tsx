import { useState } from 'react'
import { useGuardedAction } from '../../hooks/useGuardedAction'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Badge, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { ErrorAlert } from '../ui/ErrorAlert'
import { ApiError, getCurrentWeek, triggerLineupSwap } from '../../api/client'
import { queryClient } from '../../api/queryClient'
import type { DraftConfig, LineupIrMove, WaiverPlayerSummary } from '../../api/types'
import { irMoveIdempotencyKey } from '../irMoves'

interface Props {
  player: WaiverPlayerSummary
  config: DraftConfig
  week: number
  /** Called with the move's tracking id once it is queued, so the card can offer the add
   * that the IR spot frees, chained to that move. */
  onQueued?: (trackingId: string) => void
}

interface Queued {
  trackingId: string
  duplicate: boolean
}

class NotSentError extends Error {}

// Only a 4xx proves the gateway refused the move. Anything else may have landed after the
// message was queued, so the retry relies on the move's stable idempotency key.
function errorText(err: unknown): string {
  if (err instanceof NotSentError) return err.message
  if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
    return `The lineup service rejected this IR move: ${err.message}. Nothing was queued.`
  }
  return "We couldn't confirm the IR move was queued. Retrying is safe; it reuses the same request id."
}

/** Sends a suggested IR move through the same lineup trigger, and under the same idempotency
 * key, as the Lineup page, so a move queued on either page is answered as a duplicate on the
 * other. A 202 only means the queue took it: ESPN can still refuse. */
export function WaiverIrMoveButton({ player, config, week, onQueued }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [queued, setQueued] = useState<Queued | null>(null)
  const [error, setError] = useState<string | null>(null)
  const guard = useGuardedAction()
  const espnId = player.espn_id
  const mutation = useMutation({
    mutationFn: async () => {
      if (!espnId) throw new NotSentError('This player has no ESPN id in our crosswalk. Make this move in ESPN.')
      const live = await getCurrentWeek(config.season)
      if (live.week !== week) {
        throw new NotSentError('IR moves can only be sent for the current week. Return to the current week to send it.')
      }
      const move: LineupIrMove = { kind: 'ir', player_id: espnId, player_name: player.name, slot: 'IR' }
      return triggerLineupSwap(config.team_id, [move], irMoveIdempotencyKey(config, week, espnId, 'ir'))
    },
  }, queryClient)

  async function confirm() {
    if (!guard.begin()) return
    setError(null)
    try {
      const accepted = await mutation.mutateAsync()
      setQueued({ trackingId: accepted.tracking_id, duplicate: accepted.status === 'duplicate' })
      setConfirming(false)
      onQueued?.(accepted.tracking_id)
    } catch (err) {
      setError(errorText(err))
    } finally {
      guard.end()
    }
  }

  if (queued) {
    return (
      <Group gap="xs">
        <Badge color="gray" variant="light">Queued</Badge>
        <Text size="xs" c="dimmed">
          {queued.duplicate ? 'Already queued for ESPN, not confirmed yet.' : 'Queued for ESPN, not confirmed yet.'}
        </Text>
        <Button component={Link} to={`/activity/actions/${queued.trackingId}`} variant="subtle" size="xs">
          Track IR move
        </Button>
      </Group>
    )
  }
  if (!espnId) {
    return (
      <Stack gap={2} align="flex-start">
        <Button variant="light" color="yellow" disabled>Move {player.name} to IR</Button>
        <Text size="xs" c="dimmed">No ESPN id in our crosswalk. Make this move in ESPN.</Text>
      </Stack>
    )
  }
  return (
    <>
      <Button variant="light" color="yellow" onClick={() => { setError(null); setConfirming(true) }}>
        Move {player.name} to IR
      </Button>
      <Modal opened={confirming} onClose={() => !mutation.isPending && setConfirming(false)} title="Confirm live ESPN IR move">
        <Stack>
          <Text>
            Move <strong>{player.name}</strong> ({player.position ?? '—'}, {player.pro_team}) to IR on ESPN. This is a
            real change to your ESPN roster, not a dry run.
          </Text>
          <Text size="sm">
            ESPN can still refuse it: it only allows IR for players listed OUT or on injured reserve, and only with a free
            IR slot. Check your roster and Activity after it&apos;s queued.
          </Text>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirming(false)} disabled={mutation.isPending}>Cancel</Button>
            <Button onClick={() => void confirm()} loading={mutation.isPending}>Confirm IR move</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}

import { Alert, Badge, Text } from '@mantine/core'
import type { DraftConfig } from '../../api/types'
import type { IncomingTrade, InboxPlayer } from '../../api/tradeInboxTypes'
import {
  THREAD_STATE_COPY,
  counterLimitReason,
  isThreaded,
  useIncomingThread,
} from './incomingThread'
const playerList = (players: InboxPlayer[]) =>
  players.map((p) => p.name ?? `ESPN player ${p.espn_id}`).join(', ') || 'nothing'

/** The turns of a negotiation this offer belongs to, in a collapsed panel. */
export function IncomingTradeThread({
  row,
  config,
  teamNames,
}: {
  row: IncomingTrade
  config: DraftConfig
  teamNames?: Record<string, string>
}) {
  const thread = useIncomingThread(config, row)
  if (!isThreaded(row)) return null
  const data = thread.data
  const limit = counterLimitReason(data)
  return (
    <details className="inbox-panel" aria-label="Negotiation history">
      <summary>
        Negotiation history
        {data?.state && <Badge variant="light" color="clay">{THREAD_STATE_COPY[data.state]}</Badge>}
        {data && (
          <Text span size="xs" c="dimmed">
            {data.our_counters} of {data.counter_limit} counters used
          </Text>
        )}
      </summary>
      <div className="inbox-panel-body">
        {thread.isPending && <Text size="sm">Loading negotiation history…</Text>}
        {thread.isError && (
          <Text size="sm">Negotiation history unavailable: {thread.error.message}</Text>
        )}
        {data && (
          <ol className="inbox-thread">
            {data.turns.map((turn) => (
              <li key={`${turn.side}:${turn.espn_transaction_id}`}>
                {turn.side === 'ours'
                  ? 'You countered'
                  : `${teamNames?.[turn.proposing_team_id ?? ''] ?? `Team ${turn.proposing_team_id ?? 'unknown'}`} offered`}
                {turn.espn_transaction_id === row.espn_transaction_id ? ' (this offer)' : ''}: you
                receive {playerList(turn.receive_players)}; you send {playerList(turn.send_players)}{' '}
                · {turn.status}
                {turn.proposed_date ? ` · ${new Date(turn.proposed_date).toLocaleString()}` : ''}
              </li>
            ))}
          </ol>
        )}
        {limit && <Alert color="yellow">{limit}</Alert>}
      </div>
    </details>
  )
}

import type { ReactNode, Ref } from 'react'
import { Alert, Badge, Button, Group, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { DraftConfig, TradeContextPlayer } from '../../api/types'
import type { IncomingTrade } from '../../api/tradeInboxTypes'
import { TeamLogo } from '../matchup/TeamLogo'
import { StatTile } from '../ui/StatTile'
import { IncomingTradeScoreSummary } from './IncomingTradeScoreSummary'
import { IncomingTradeThread } from './IncomingTradeThread'
import { OfferSides } from './OfferSides'
import { inboxGlossary } from './inboxGlossary'
import { attemptKey, attemptKind, attemptStatus, outcomeCopy, publicationCopy, useAttempt } from './inboxState'
import { expiryLabel, inProgress, isLive, otherItemsText, shortTime, statusPill } from './inboxSummary'

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1)

/** Where a queued or uncertain response stands, with the way to check it in Activity. */
export function ResponseProgress({ title, lines, color = 'yellow', children }: {
  title: string; lines: string[]; color?: string; children?: ReactNode
}) {
  return (
    <Alert color={color} title={title} className="inbox-progress">
      {lines.map((line, i) => (
        <Text key={`${line}:${i}`} size="sm">{line}</Text>
      ))}
      {children}
      <Button component={Link} to="/activity?tab=attention" variant="subtle" size="compact-sm" px={0}>
        Check in Activity ›
      </Button>
    </Alert>
  )
}

interface Props {
  row: IncomingTrade
  config: DraftConfig
  teamName: string
  logoUrl: string
  players?: ReadonlyMap<string, TradeContextPlayer>
  teamNames?: Record<string, string>
  now: number
  cardRef?: Ref<HTMLElement>
  linked: boolean
  /** Accept, decline, counter and the secondary controls, rendered at the foot of the card. */
  actions: ReactNode
}

/** One incoming offer: who sent it, both sides, the trade score and note, then the actions. */
export function IncomingOfferCard({ row, config, teamName, logoUrl, players, teamNames, now, cardRef, linked, actions }: Props) {
  const attempt = useAttempt(attemptKey(config, row.espn_transaction_id))
  const kind = attempt ? attemptKind(attempt, row) : null
  const pill = statusPill(row, kind)
  const expiry = expiryLabel(row.expiration_date, now)
  const triage = row.triage?.state ?? 'new'
  const received = shortTime(row.proposed_date ?? row.first_seen_at)
  const checked = shortTime(row.last_seen_at)
  const snoozedUntil = row.triage?.state === 'snoozed' ? shortTime(row.triage.snooze_until) : null
  const score = row.score
  const scoreKnown = typeof score?.final_score === 'number' && Number.isFinite(score.final_score)

  const outcome = outcomeCopy(row)
  const live = isLive(row)
  // Finished offers (shown with "Include past offers") get their outcome as a line, not an alert.
  const lines = live
    ? [
        attempt ? attemptStatus(row, attempt) : outcome !== 'Open' ? outcome : null,
        // The publication this browser's own attempt created is already described by the attempt.
        ...row.publications.filter((p) => p.tracking_id !== attempt?.response?.tracking_id).map(
          (p) => `${publicationCopy(p)} Tracking ID: ${p.tracking_id} · ${p.approved_by} · ${shortTime(p.approved_at) ?? p.approved_at}`,
        ),
      ].filter((line): line is string => Boolean(line))
    : row.status === 'closed_unknown'
      ? [outcome]
      : []
  const action = attempt?.action ?? row.publications.at(-1)?.action ?? row.response?.action
  const what = action === 'counter' || (!attempt && row.publications.at(-1)?.kind === 'counter')
    ? 'Negotiation'
    : action ? capitalize(action) : 'Response'
  const progress = row.status === 'closed_unknown'
    ? { title: 'Outcome unknown', color: 'yellow' }
    : kind === 'retryable'
      ? { title: `${what} failed before it was sent`, color: 'yellow' }
      : kind === 'failed'
        ? { title: `${what} not sent`, color: 'red' }
        : kind === 'uncertain' || row.publications.some((p) => p.status === 'pending')
          ? { title: `${what} outcome unknown`, color: 'yellow' }
          : { title: `${what} queued`, color: 'yellow' }
  const showProgress = lines.length > 0 && (inProgress(row, kind) || kind !== null || row.status === 'closed_unknown')
  // A finished offer's recorded outcome, when it says more than the status pill.
  const closedNote = !live && !showProgress && outcome !== pill.label ? outcome : null

  return (
    <article className="inbox-offer" aria-label={`Offer from ${teamName}`} ref={cardRef}
      aria-current={linked || undefined} data-linked={linked || undefined}>
      <div className="inbox-offer-head">
        <div className="inbox-offer-who">
          <TeamLogo name={teamName} url={logoUrl} size={36} />
          <div>
            <div className="inbox-offer-team">{teamName}</div>
            <div className="inbox-offer-sub">
              {[received && `Received ${received}`, `Last checked ${checked ?? 'unavailable'}`].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
        <Group gap={6} className="inbox-pills">
          <Badge variant="light" color={pill.color}>{pill.label}</Badge>
          <Badge variant="light" color={triage === 'new' ? 'clay' : 'gray'}>{capitalize(triage)}</Badge>
          {row.status === 'open' && (
            <Badge variant="light" color={expiry.warn ? 'yellow' : 'gray'}
              title={row.expiration_date ? new Date(row.expiration_date).toLocaleString() : undefined}>
              {expiry.text}
            </Badge>
          )}
          {snoozedUntil && <Badge variant="light" color="gray">Snoozed until {snoozedUntil}</Badge>}
        </Group>
      </div>
      {closedNote && <Text size="sm" c="dimmed">{closedNote}</Text>}
      {showProgress && (
        <ResponseProgress title={progress.title} color={progress.color} lines={lines}>
          {attempt?.response && (
            <Text size="xs" c="dimmed">
              {attempt.response.duplicate ? 'Already queued; no additional request. ' : ''}
              Queued by {attempt.response.approved_by} · {shortTime(attempt.response.approved_at) ?? attempt.response.approved_at} ·
              Tracking ID {attempt.response.tracking_id}
            </Text>
          )}
        </ResponseProgress>
      )}
      <div className="inbox-offer-body">
        <OfferSides receive={row.receive_players} send={row.send_players} players={players} />
        <StatTile label="Trade score" value={scoreKnown ? score!.final_score : null} precision={2}
          info={inboxGlossary.tradeScore.text} infoHref={inboxGlossary.tradeScore.href}
          caption={score?.stale ? 'Score out of date' : !score || !scoreKnown ? 'Score unavailable' : `Scored for week ${score.as_of_week}`} />
      </div>
      <div>
        <div className="inbox-note-label">Note from {teamName}</div>
        <div className="inbox-note" data-testid="incoming-note">
          {row.comment ?? <span className="inbox-muted">No note.</span>}
        </div>
      </div>
      {row.other_items.length > 0 && (
        <Text size="sm" c="var(--warn)">Other items, not scored: {otherItemsText(row.other_items)}</Text>
      )}
      {row.parse_issues.length > 0 && (
        <Text size="sm" c="var(--warn)">Parts of this offer could not be read: {row.parse_issues.join('; ')}</Text>
      )}
      <div className="inbox-panels">
        <details className="inbox-panel">
          <summary>Score details</summary>
          <div className="inbox-panel-body">
            <IncomingTradeScoreSummary row={row} />
          </div>
        </details>
        <IncomingTradeThread row={row} config={config} teamNames={teamNames} />
      </div>
      {actions}
    </article>
  )
}

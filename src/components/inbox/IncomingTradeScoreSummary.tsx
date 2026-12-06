import { Text } from '@mantine/core'
import type { IncomingTrade } from '../../api/tradeInboxTypes'
import { signedScore } from '../tradeScore/tradeScoreFormat'
import { reasonLabel } from '../tradeScore/tradeScoreReasons'
import { InfoTip } from '../ui/InfoTip'
import { inboxGlossary } from './inboxGlossary'
import { otherItemsText, shortTime } from './inboxSummary'

/** The evidence behind an incoming offer's trade score, for the collapsed Score details panel. */
export function IncomingTradeScoreSummary({ row }: { row: IncomingTrade }) {
  const s = row.score
  const numeric = typeof s?.final_score === 'number' && Number.isFinite(s.final_score)
  const coverage =
    s?.complete_horizon === true ? 'Complete' : s?.complete_horizon === false ? 'Incomplete' : 'Unknown'
  const shadow = row.shadow_policy
  const notes = [
    !numeric &&
      (row.status === 'unparsed'
        ? 'This offer could not be read, so it was not scored.'
        : `Not scored: ${s?.state?.replaceAll('_', ' ') ?? 'no score yet'}.`),
    s?.state === 'incomplete' && 'Some of the evidence is missing, so the score is incomplete.',
    s?.unmapped_espn_ids.length && `Unmapped players: ${s.unmapped_espn_ids.join(', ')}. Their value is unknown.`,
    row.other_items.length > 0 &&
      `Draft-pick, FAAB or other non-player items are part of this offer and are not scored: ${otherItemsText(row.other_items)}.`,
    s?.exceeds_roster_limit && 'Accepting would put you over the roster limit; drops are not simulated, so Accept is off.',
    ...[...(s?.unavailable_reasons ?? []), ...(s?.partial_reasons ?? [])].map((code) => reasonLabel(code).label),
    s?.error && `Score warning: ${s.error}`,
  ].filter((note): note is string => typeof note === 'string' && note.length > 0)
  return (
    <section aria-label="Incoming score evidence" className="inbox-score-details">
      <dl className="inbox-kv">
        <dt>Trade score</dt>
        <dd>{numeric ? signedScore(s!.final_score, 2) : 'Score unavailable'}</dd>
        <dt>Coverage</dt>
        <dd>{coverage}</dd>
        <dt>
          ΔVORP, week {s?.as_of_week ?? '—'}{' '}
          <InfoTip label="VORP" href={inboxGlossary.vorp.href}>{inboxGlossary.vorp.text}</InfoTip>
        </dt>
        <dd>{signedScore(s?.raw_delta_vorp, 2)}</dd>
        <dt>Scored</dt>
        <dd>{s ? `Week ${s.as_of_week}${shortTime(s.scored_at) ? ` · ${shortTime(s.scored_at)}` : ''}` : '—'}</dd>
        <dt>Shadow policy</dt>
        <dd>
          {!shadow || shadow.would === 'none' ? 'No recommendation' : `Would ${shadow.would}`} · not acted on
          {shadow?.reason && <Text span size="xs" c="dimmed"> ({shadow.reason})</Text>}
        </dd>
      </dl>
      {s?.stale && <Text size="sm" c="var(--warn)">Score is out of date. It will update at the next check.</Text>}
      {notes.map((note, i) => (
        <Text size="sm" key={`${note}:${i}`}>{note}</Text>
      ))}
    </section>
  )
}

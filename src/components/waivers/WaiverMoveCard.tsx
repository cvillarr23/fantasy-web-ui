import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Group, Text } from '@mantine/core'
import type { DraftConfig, WaiverPlayerSummary, WaiverRecommendation } from '../../api/types'
import { ByeBadge } from '../player/ByeBadge'
import { EspnMarketLine } from '../player/EspnMarketLine'
import { InjuryBadge } from '../player/InjuryBadge'
import { PlayerCard } from '../player/PlayerCard'
import { PlayerNameButton } from '../player/PlayerNameButton'
import { formatPosRank } from '../player/espnMarket'
import { signedScore } from '../tradeScore/tradeScoreFormat'
import { formatNumber } from '../ui/formatNumber'
import { StatTile } from '../ui/StatTile'
import { WaiverGainBreakdown } from './WaiverGainBreakdown'
import { WaiverIrMoveButton } from './WaiverIrMoveButton'
import { availability, isDepthOnly, weekRange } from './waiverFormat'
import { waiverGlossary } from './waiverGlossary'

interface Props {
  rec: WaiverRecommendation
  config: DraftConfig
  /** The week being viewed. */
  week: number
  /** Weeks every VORP value averages over; one week means a single-week valuation. */
  horizonWeeks: number[] | null
  /** Opens a player's popover by core player id. */
  onOpenPlayer?: (playerId: string) => void
}

type SideKind = 'incoming' | 'outgoing' | 'ir'

const SIDE_LABELS: Record<SideKind, string> = {
  incoming: 'Add to your roster',
  outgoing: 'Drop from your roster',
  ir: 'Move to IR',
}

const KIND_LABELS = {
  add: 'Add to an open roster slot',
  swap: 'Swap',
  ir_and_add: 'Move to IR, then add',
} as const

function PlayerSide({ kind, player, week, onOpenPlayer }: {
  kind: SideKind
  player: WaiverPlayerSummary | null | undefined
  week: number
  onOpenPlayer?: (playerId: string) => void
}) {
  const id = player?.core_player_id ?? null
  // One position label: ranked by the consensus projection when core sends a rank, else bare.
  // ESPN's own rank stays in the market line below.
  const consensusRank = formatPosRank(player?.position, player?.consensus_pos_rank)
  return (
    <div className={`move-side ${kind}`}>
      <h3>{SIDE_LABELS[kind]}</h3>
      {player ? (
        <>
          <PlayerCard
            variant="stacked"
            player={{ id: id ?? player.name, name: player.name }}
            before={
              <span
                className="waiver-pos"
                title={consensusRank ? 'Rank by the ESPN+Sleeper consensus projection at his position this week' : undefined}
              >
                {consensusRank ?? player.position ?? '—'}
              </span>
            }
            nameContent={<PlayerNameButton name={player.name} onOpen={id && onOpenPlayer ? () => onOpenPlayer(id) : undefined} />}
            meta={player.pro_team}
            badges={
              <>
                <InjuryBadge status={player.injury_status} />
                <ByeBadge byeWeek={player.bye_week} week={week} />
              </>
            }
          />
          <dl className="waiver-player-stats">
            <div><dt>Projected wk {week}</dt><dd className="waiver-projected">{formatNumber(player.projected_points)}</dd></div>
            <div><dt>VORP / wk</dt><dd>{signedScore(player.net_vorp)}</dd></div>
          </dl>
          <EspnMarketLine position={player.position} espn={player.espn} />
        </>
      ) : (
        <Text fw={700}>—</Text>
      )}
    </div>
  )
}

function Note({ tone, title, children }: { tone: 'info' | 'warn'; title: string; children: ReactNode }) {
  return (
    <div className={`waiver-note waiver-note-${tone}`} role={tone === 'warn' ? 'note' : undefined}>
      <strong>{title}</strong> {children}
    </div>
  )
}

function reviewLink(rec: WaiverRecommendation, week: number, withDrop: boolean, afterIrMove?: string): string {
  const params = new URLSearchParams({ kind: 'waiver', week: String(week), add: rec.free_agent.espn_id ?? '' })
  // No drop param: the review page submits an add-only claim into an open slot.
  if (withDrop) params.set('drop', rec.bench_player?.espn_id ?? '')
  // The claim is held until this IR move is verified, so it never lands on a full roster.
  if (afterIrMove) params.set('after', afterIrMove)
  return `/moves/review?${params}`
}

/** One waiver recommendation: who comes and goes, what it is worth, and why. */
export function WaiverMoveCard({ rec, config, week, horizonWeeks, onOpenPlayer }: Props) {
  const kind = rec.kind ?? 'swap'
  const [irTrackingId, setIrTrackingId] = useState<string | null>(null)
  const horizon = horizonWeeks && horizonWeeks.length ? horizonWeeks : [week]
  const range = weekRange(horizon)
  const outgoing = kind === 'ir_and_add' ? rec.ir_player : kind === 'swap' ? rec.bench_player : null
  const canReviewSwap = kind === 'swap' && Boolean(rec.free_agent.espn_id && rec.bench_player?.espn_id)
  const canReviewAdd = Boolean(rec.free_agent.espn_id)
  const status = availability(rec.free_agent, week)
  const badges = [
    rec.bye_fill && <Badge key="bye" color="teal" variant="light">Covers Wk {rec.bye_fill.week} bye</Badge>,
    kind === 'add' && <Badge key="slot" color="gray" variant="light">Fills open slot</Badge>,
    kind !== 'swap' && <Badge key="nodrop" color="gray" variant="light">Nobody dropped</Badge>,
  ].filter(Boolean)

  let action: ReactNode = null
  if (kind === 'swap' && canReviewSwap) action = <Button component={Link} to={reviewLink(rec, week, true)}>Review move</Button>
  else if (kind === 'add' && canReviewAdd) action = <Button component={Link} to={reviewLink(rec, week, false)}>Review move</Button>
  else if (kind === 'ir_and_add' && rec.ir_player) {
    action = (
      <Group gap="xs">
        <WaiverIrMoveButton player={rec.ir_player} config={config} week={week} onQueued={setIrTrackingId} />
        {irTrackingId && canReviewAdd && <Button component={Link} to={reviewLink(rec, week, false, irTrackingId)}>Review add</Button>}
      </Group>
    )
  }

  return (
    <li className="waiver-move-card">
      <div className="waiver-move-head">
        <div>
          <div className="waiver-move-kind">{KIND_LABELS[kind]}</div>
          {badges.length > 0 && <Group gap={6} mt={6}>{badges}</Group>}
        </div>
        {action}
      </div>
      <div className={outgoing === null ? 'move-sides single' : 'move-sides'}>
        <PlayerSide kind="incoming" player={rec.free_agent} week={week} onOpenPlayer={onOpenPlayer} />
        {outgoing !== null && (
          <PlayerSide kind={kind === 'ir_and_add' ? 'ir' : 'outgoing'} player={outgoing} week={week} onOpenPlayer={onOpenPlayer} />
        )}
      </div>
      <div className="waiver-move-tiles">
        <StatTile label="Value over replacement" value={rec.vorp_delta}
          info={waiverGlossary.vorp.text} infoHref={waiverGlossary.vorp.href}
          caption={horizon.length > 1 ? `per week, ${range}` : `${range}`} />
        <WaiverGainBreakdown total={rec.horizon_lineup_gain} weeks={rec.weekly_lineup_gains ?? []}
          caption={rec.horizon_lineup_gain == null ? 'Not scored' : `total, ${range}`} />
      </div>
      {status?.kind === 'out' && (
        <Note tone="warn" title={`Won't help in week ${week}.`}>
          {status.reason} this week. Any gain comes from later weeks. Open his card for the latest news.
        </Note>
      )}
      {status?.kind === 'doubtful' && (
        <Note tone="info" title={`Doubtful for week ${week}.`}>
          {status.reason}. Check his news before counting on him this week.
        </Note>
      )}
      {rec.bye_fill && (
        <Note tone="info" title={`Covers week ${rec.bye_fill.week}.`}>
          NFL byes leave your lineup short that week; this adds {signedScore(rec.bye_fill.lineup_gain)} to it.
        </Note>
      )}
      {isDepthOnly(rec) && (
        <Note tone="info" title="Depth only.">
          {rec.free_agent.name} would not start for you in {horizon.length > 1 ? range.replace('Wk', 'weeks') : range.replace('Wk', 'week')}, so your lineup score does not
          change. The value is cover if a starter at his position misses time.
        </Note>
      )}
      {kind === 'ir_and_add' && (
        <Note tone="info" title="Two steps.">
          Move {rec.ir_player?.name ?? 'the injured player'} to IR first, then review the add. The claim waits until ESPN confirms the IR move, and is cancelled if it fails.
        </Note>
      )}
      {!action && (
        <Text size="xs" c="dimmed">An ESPN player identity is missing. Make this move in ESPN.</Text>
      )}
    </li>
  )
}

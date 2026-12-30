import type { ReactNode } from 'react'
import { Badge } from '@mantine/core'
import type { MovePlayer } from '../../api/dashboard'
import type { LineupPlayerLine } from '../../api/types'
import { ByeBadge } from '../player/ByeBadge'
import { InjuryBadge } from '../player/InjuryBadge'
import { PlayerCard } from '../player/PlayerCard'
import { InfoTip } from '../ui/InfoTip'
import { ScoreValue } from '../ui/ScoreValue'
import { moveGlossary } from './moveGlossary'
import { formatNumber } from '../ui/formatNumber'

export type MoveTag = 'add' | 'drop' | 'in' | 'out' | 'bench'

const tagLabel: Record<MoveTag, { label: string; color: string }> = {
  add: { label: 'Add', color: 'teal' },
  in: { label: 'In', color: 'teal' },
  drop: { label: 'Drop', color: 'orange' },
  out: { label: 'Out', color: 'orange' },
  bench: { label: 'To bench', color: 'gray' },
}

interface Props {
  player: MovePlayer
  /** The same player's line on the Lineup page, matched by ESPN id, which carries the headshot,
   * projection and ESPN market line that move-preview may not. */
  line?: LineupPlayerLine
  /** The week being reviewed, so a bye in that week stands out. */
  week?: number | null
  /** Points for this card in place of the player's own projection, such as one week's. */
  points?: number | null
  tag?: MoveTag
  /** False inside another control, such as a radio option. */
  interactive?: boolean
  extra?: ReactNode
}

/** A player in a move, drawn like a Lineup page card: name with status badges, position, team
 * and VORP, the ESPN market line, and projected points (a dash when unknown). */
export function MovePlayerCard({ player, line, week, points, tag, interactive = false, extra }: Props) {
  const projected = points !== undefined ? points : (player.projected_points ?? line?.projected_points ?? null)
  const vorp = player.net_vorp ?? line?.net_vorp ?? null
  return (
    <PlayerCard
      variant="card"
      interactive={interactive}
      className="move-player-card"
      player={{
        id: player.espn_id,
        name: player.name,
        position: player.position,
        team: player.pro_team,
        headshotUrl: player.headshot_url ?? line?.headshot_url ?? null,
        espn: player.espn ?? line?.espn ?? null,
      }}
      badges={
        <span className="player-card-badges">
          <ByeBadge byeWeek={player.bye_week ?? line?.bye_week} week={week} />
          <InjuryBadge status={player.injury_status} />
          {tag && <Badge size="xs" variant="outline" color={tagLabel[tag].color}>{tagLabel[tag].label}</Badge>}
          {extra}
        </span>
      }
      stats={vorp != null ? (
        <span>VORP {formatNumber(vorp)} <InfoTip label="VORP" href={moveGlossary.vorp.href}>{moveGlossary.vorp.text}</InfoTip></span>
      ) : null}
      after={<ScoreValue value={projected} projected />}
    />
  )
}

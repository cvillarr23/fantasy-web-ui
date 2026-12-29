import { Badge, Group, Skeleton, Text } from '@mantine/core'
import { MoveSidesSkeleton, SkeletonRegion } from './skeletons'
import { InjuryBadge } from './player/InjuryBadge'
import { PlayerCard } from './player/PlayerCard'
import { PlayerNameButton } from './player/PlayerNameButton'
import { EmptyState } from './ui/EmptyState'
import { InfoTip } from './ui/InfoTip'
import { WaiverIrMoveButton } from './waivers/WaiverIrMoveButton'
import { WaiverMoveCard } from './waivers/WaiverMoveCard'
import { waiverGlossary } from './waivers/waiverGlossary'
import type { DraftConfig, WaiverIrMove, WaiverRecommendation } from '../api/types'

interface Props {
  recommendations: WaiverRecommendation[]
  config: DraftConfig
  /** The week being viewed. */
  week: number
  openIrSlots?: number
  irMoves?: WaiverIrMove[]
  /** Weeks each VORP value averages over; one week means a single-week valuation. */
  horizonWeeks?: number[] | null
  /** First load: render placeholder cards inside the real panel chrome. */
  loading?: boolean
  /** Showing the previous week's recommendations while the next week loads. */
  updating?: boolean
  /** Opens a player's popover by core player id. */
  onOpenPlayer?: (playerId: string) => void
}

function RecommendationCardsSkeleton() {
  return (
    <SkeletonRegion label="Finding waiver upgrades">
      <ul className="waiver-move-list">
        {Array.from({ length: 2 }, (_, i) => (
          <li key={i} className="waiver-move-card">
            <Skeleton height={12} width={120} />
            <MoveSidesSkeleton />
            <div className="waiver-move-tiles">
              <Skeleton height={72} radius="md" />
              <Skeleton height={72} radius="md" />
            </div>
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  )
}

function IrPlayer({ move, onOpenPlayer }: { move: WaiverIrMove; onOpenPlayer?: (playerId: string) => void }) {
  const id = move.player.core_player_id
  return (
    <PlayerCard
      variant="stacked"
      player={{ id: String(id ?? move.player.name), name: move.player.name, position: move.position, team: move.player.pro_team }}
      nameContent={<PlayerNameButton name={move.player.name} onOpen={id != null && onOpenPlayer ? () => onOpenPlayer(String(id)) : undefined} />}
      badges={<InjuryBadge status={move.player.injury_status} />}
    />
  )
}

export function WaiverRecommendationPanel({
  recommendations, config, week, openIrSlots = 0, irMoves = [], horizonWeeks = null,
  loading = false, updating = false, onOpenPlayer,
}: Props) {
  return (
    <>
      <section id="waiver-upgrades" className="waiver-section" aria-labelledby="waiver-upgrades-heading">
        <Group gap="xs" align="baseline">
          <h2 id="waiver-upgrades-heading">Waiver upgrades</h2>
          <Text size="sm" c="dimmed">
            Best first. Each claim opens a review step before anything is sent to ESPN.{' '}
            <InfoTip label="value over replacement" href={waiverGlossary.vorp.href}>{waiverGlossary.vorp.text}</InfoTip>
          </Text>
        </Group>
        {loading ? (
          <RecommendationCardsSkeleton />
        ) : !recommendations.length ? (
          <div className="waiver-empty">
            <EmptyState tone="alert">
              No waiver upgrades this week: no free agent beats your weakest bench player at any position.{' '}
              <a href="#free-agents">Browse free agents</a>
            </EmptyState>
          </div>
        ) : (
          <ul className={`waiver-move-list${updating ? ' is-updating' : ''}`} aria-busy={updating || undefined}>
            {recommendations.map((rec) => (
              <WaiverMoveCard
                key={`${rec.position}-${rec.free_agent.espn_id ?? rec.free_agent.name}`}
                rec={rec}
                config={config}
                week={week}
                horizonWeeks={horizonWeeks}
                onOpenPlayer={onOpenPlayer}
              />
            ))}
          </ul>
        )}
      </section>
      {!loading && irMoves.length > 0 && (
        <section id="ir-moves" className="waiver-section" aria-labelledby="ir-moves-heading" aria-busy={updating || undefined}>
          <Group gap="xs" align="baseline">
            <h2 id="ir-moves-heading">Suggested IR moves</h2>
            <Text size="sm" c="dimmed">
              Sent to ESPN through the same lineup update as the Lineup page.
              {openIrSlots > 0 && ` ${openIrSlots} open IR ${openIrSlots === 1 ? 'slot' : 'slots'}.`}
            </Text>
          </Group>
          <ul className="waiver-move-list">
            {irMoves.map((move) => (
              <li className="waiver-ir-row" key={move.player.espn_id ?? move.player.name}>
                <Badge color="yellow" variant="light">Move to IR</Badge>
                <IrPlayer move={move} onOpenPlayer={onOpenPlayer} />
                <span className="waiver-ir-action">
                  <WaiverIrMoveButton player={move.player} config={config} week={week} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

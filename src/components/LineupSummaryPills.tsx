import type { MouseEvent } from 'react'
import { Badge, Group } from '@mantine/core'
import { InfoTip } from './ui/InfoTip'
import { lineupGlossary } from './lineupGlossary'
import type { PositionShortfall } from './lineupSummary'

/** A count that is still loading (undefined), failed (null), or known. */
type Loadable<T> = T | null | undefined

/** What a pill points at: rows flagged with that name (`data-flags`), or the deficits panel. */
export type LineupJumpTarget = 'err' | 'pending' | 'zero' | 'suggested' | 'injured' | 'deficits'

interface Props {
  /** Errors in the staged lineup that keep Submit off. */
  problems?: number
  /** Submitted moves still waiting on ESPN. */
  pending?: number
  zeroStarters: Loadable<number>
  suggestedMoves: Loadable<number>
  injuredStarters: Loadable<number>
  shortfalls: Loadable<PositionShortfall[]>
  /** Called when a pill is clicked, so the page can scroll to and highlight what it counts. */
  onJump?: (target: LineupJumpTarget) => void
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Pills that count what needs attention in the lineup. Margin, win chance and the bye crunch
 * aren't repeated here because the page shows them in the summary and the bye banner. A count
 * of zero hides its pill; loading or failed counts say so. */
export function LineupSummaryPills({ problems = 0, pending = 0, zeroStarters, suggestedMoves, injuredStarters, shortfalls, onJump }: Props) {
  const counts = [problems, pending, zeroStarters, suggestedMoves, injuredStarters]
  const pill = (target: LineupJumpTarget, text: string, color?: string) => (
    <Badge
      component="a"
      href={target === 'deficits' ? '#deficits' : '#set-lineup'}
      size="lg"
      variant="light"
      color={color}
      onClick={(event: MouseEvent) => {
        if (!onJump) return
        event.preventDefault()
        onJump(target)
      }}
    >
      {text}
    </Badge>
  )
  return (
    <Group gap="sm" aria-label="Lineup checks">
      {counts.some((count) => count === undefined) ? (
        <Badge size="lg" variant="light" color="gray">… lineup checks</Badge>
      ) : counts.some((count) => count === null) ? (
        <Badge size="lg" variant="light" color="gray">Lineup checks unavailable</Badge>
      ) : counts.every((count) => count === 0) ? (
        <Badge size="lg" variant="light" color="gray">No lineup issues</Badge>
      ) : (
        <>
          {problems ? pill('err', plural(problems, 'lineup problem'), 'red') : null}
          {pending ? pill('pending', `${plural(pending, 'move')} waiting on ESPN`, 'gray') : null}
          {zeroStarters ? pill('zero', `${plural(zeroStarters, 'starter')} projected 0.0`, 'red') : null}
          {suggestedMoves ? pill('suggested', plural(suggestedMoves, 'suggested move')) : null}
          {injuredStarters ? pill('injured', plural(injuredStarters, 'injured starter'), 'red') : null}
        </>
      )}
      {shortfalls?.length ? (
        pill('deficits', `Short at ${shortfalls.map((s) => s.position).join(', ')}`, 'red')
      ) : (
        <Badge size="lg" variant="light" color="gray">
          {shortfalls === undefined ? '… roster positions' : shortfalls === null ? 'Roster positions unavailable' : 'All positions covered'}
        </Badge>
      )}
      <InfoTip label="a position shortfall" href={lineupGlossary.shortfall.href}>{lineupGlossary.shortfall.text}</InfoTip>
    </Group>
  )
}

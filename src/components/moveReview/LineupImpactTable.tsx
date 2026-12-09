import { Fragment } from 'react'
import { Badge, Table, Text, UnstyledButton } from '@mantine/core'
import type { LineupPlayerLine } from '../../api/types'
import { scoreTone, signedScore } from '../tradeScore/tradeScoreFormat'
import { InfoTip } from '../ui/InfoTip'
import { ScoreValue } from '../ui/ScoreValue'
import { MarginDumbbell } from './MarginDumbbell'
import { MovePlayerCard } from './MovePlayerCard'
import { moveGlossary } from './moveGlossary'
import { flipsToWin, knownOpponent, marginExtent, marginVs, starterDiff, weekChange, type MoveWeek, type OpponentState } from './moveReviewModel'

interface Props {
  weeks: MoveWeek[]
  /** Each week's opponent; undefined while the scoreboard loads, null on a bye, 'unavailable'
   * when the scoreboard failed. */
  opponents: Record<number, OpponentState>
  expanded: number[]
  onToggle: (week: number) => void
  /** Our players' Lineup page lines for an expanded week, for their projections that week. */
  weekLines?: Record<number, Map<string, LineupPlayerLine> | undefined>
}

/** A signed change, teal for a gain and pink for a loss, with a dash when unknown. */
export function SignedChange({ value }: { value: number | null }) {
  if (value == null) return <span className="move-change move-change-neutral">—</span>
  return <span className={`move-change move-change-${scoreTone(value)}`}>{signedScore(Math.abs(value) < 0.05 ? 0 : value)}</span>
}

/** Week by week: both lineups' projected totals, the change, and the margin against that week's
 * opponent. Opening a week lists the starting slots that change. */
export function LineupImpactTable({ weeks, opponents, expanded, onToggle, weekLines }: Props) {
  const margins = weeks.map((w) => marginVs(w, knownOpponent(opponents[w.week])))
  const extent = marginExtent(margins)
  return (
    <Table.ScrollContainer minWidth={760}>
      <Table striped className="move-impact-table">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Week</Table.Th>
            <Table.Th>Opponent</Table.Th>
            <Table.Th>Before</Table.Th>
            <Table.Th>After</Table.Th>
            <Table.Th>Change</Table.Th>
            <Table.Th>
              Margin vs opponent{' '}
              <InfoTip label="Margin vs opponent" href={moveGlossary.margin.href}>{moveGlossary.margin.text}</InfoTip>
            </Table.Th>
            <Table.Th>Source</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {weeks.map((w, i) => {
            const open = expanded.includes(w.week)
            const opponent = opponents[w.week]
            const margin = margins[i]
            return (
              <Fragment key={w.week}>
                <Table.Tr>
                  <Table.Td>
                    <UnstyledButton
                      className="move-week-toggle"
                      aria-expanded={open}
                      aria-label={`Week ${w.week} starters that change`}
                      onClick={() => onToggle(w.week)}
                    >
                      {open ? '▾' : '▸'} {w.week}
                    </UnstyledButton>
                  </Table.Td>
                  <Table.Td>
                    {opponent === undefined ? (
                      <Text size="sm" c="dimmed">…</Text>
                    ) : opponent === 'unavailable' ? (
                      <Text size="sm" c="dimmed">Opponent unavailable</Text>
                    ) : opponent ? (
                      <div className="move-opponent">
                        <span>{opponent.name}</span>
                        <ScoreValue value={opponent.projected} projected />
                      </div>
                    ) : (
                      <Text size="sm" c="dimmed">No opponent</Text>
                    )}
                  </Table.Td>
                  <Table.Td><ScoreValue value={w.before} projected /></Table.Td>
                  <Table.Td><ScoreValue value={w.after} projected /></Table.Td>
                  <Table.Td><SignedChange value={weekChange(w)} /></Table.Td>
                  <Table.Td>
                    <div className="move-margin">
                      <MarginDumbbell week={w.week} margin={margin} extent={extent} />
                      {margin ? (
                        <span className="move-margin-text">
                          <SignedChange value={margin.before} /> <Result value={margin.before} /> →{' '}
                          <SignedChange value={margin.after} /> <Result value={margin.after} />
                          {flipsToWin(margin) && <span className="move-flip"> Flips to a win</span>}
                        </span>
                      ) : null}
                    </div>
                  </Table.Td>
                  <Table.Td><Text size="xs" c="dimmed">{w.source}</Text></Table.Td>
                </Table.Tr>
                {open && (
                  <Table.Tr className="move-week-detail">
                    <Table.Td colSpan={7}>
                      <WeekDiff week={w} lines={weekLines?.[w.week]} />
                    </Table.Td>
                  </Table.Tr>
                )}
              </Fragment>
            )
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

function Result({ value }: { value: number }) {
  return value >= 0
    ? <Badge size="xs" variant="outline" color="teal">W</Badge>
    : <Badge size="xs" variant="outline" color="red">L</Badge>
}

function WeekDiff({ week, lines }: { week: MoveWeek; lines?: Map<string, LineupPlayerLine> }) {
  if (week.before == null || week.after == null) {
    return <Text size="sm" c="dimmed">Week {week.week} has incomplete data, so the lineups can&apos;t be compared yet.</Text>
  }
  const { swaps, unchanged } = starterDiff(week.before_lineup, week.after_lineup)
  const points = (espnId: string | undefined) => (espnId ? lines?.get(espnId)?.projected_points : undefined)
  return (
    <div className="move-week-diff">
      {swaps.length === 0 && <Text size="sm" c="dimmed">The same players start in week {week.week}.</Text>}
      {swaps.map((swap, i) => {
        const outPoints = swap.out ? (swap.out.projected_points ?? points(swap.out.espn_id) ?? null) : null
        const inPoints = swap.in ? (swap.in.projected_points ?? points(swap.in.espn_id) ?? null) : null
        return (
          <div className="move-swap" key={i}>
            <span className="lineup-slot-label">{swap.slot}</span>
            {swap.out ? <MovePlayerCard player={swap.out} line={lines?.get(swap.out.espn_id)} week={week.week} points={outPoints} tag="out" /> : <Text size="sm" c="dimmed">Open slot</Text>}
            <span className="move-swap-arrow" aria-hidden="true">→</span>
            {swap.in ? <MovePlayerCard player={swap.in} line={lines?.get(swap.in.espn_id)} week={week.week} points={inPoints} tag="in" /> : <Text size="sm" c="dimmed">Left empty</Text>}
            <SignedChange value={outPoints != null && inPoints != null ? inPoints - outPoints : null} />
          </div>
        )
      })}
      <Text size="xs" c="dimmed">{unchanged} {unchanged === 1 ? 'starter' : 'starters'} unchanged.</Text>
    </div>
  )
}

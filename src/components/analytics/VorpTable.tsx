import { Button, Table, UnstyledButton } from '@mantine/core'
import { EspnMarketLine } from '../player/EspnMarketLine'
import { InfoTip } from '../ui/InfoTip'
import { ScoreValue } from '../ui/ScoreValue'
import { formatNumber } from '../ui/formatNumber'
import { analyticsGlossary } from './analyticsGlossary'
import { vorpRowId, type VorpRow, type VorpSort, type VorpSortKey } from './vorpData'

interface Props {
  rows: VorpRow[]
  /** Rank of the first row, for the phone cards. */
  firstRank: number
  allWeeks: boolean
  sort: VorpSort
  onSort: (key: VorpSortKey) => void
  /** One card per player instead of a table, for phones. */
  cards: boolean
  /** The last data loaded, kept on screen under a failed refresh or while the next selection loads. */
  dimmed: boolean
}

interface Column {
  key: VorpSortKey
  label: string
  tip: { label: string; text: string; href: string } | null
}

const tipFor = (label: string, entry: { text: string; href: string }) => ({ label, ...entry })
const WEEK_COLUMNS: Column[] = [
  { key: 'projected', label: 'Projected', tip: tipFor('projected points', analyticsGlossary.projected) },
  { key: 'actual', label: 'Actual', tip: tipFor('actual points', analyticsGlossary.actual) },
  { key: 'vorp', label: 'VORP', tip: tipFor('VORP', analyticsGlossary.vorp) },
]
const SEASON_COLUMNS: Column[] = [
  { key: 'weeks', label: 'Weeks', tip: null },
  { key: 'vorp', label: 'Season VORP', tip: tipFor('season VORP', analyticsGlossary.seasonVorp) },
]

const signedVorp = (value: number | null) => formatNumber(value, { signed: true })
const vorpTone = (value: number | null) => (value == null || Math.abs(value) < 0.05 ? undefined : value > 0 ? 'vorp-good' : 'vorp-bad')

function Tip({ tip }: { tip: Column['tip'] }) {
  return tip ? <InfoTip label={tip.label} href={tip.href}>{tip.text}</InfoTip> : null
}

function PlayerName({ row }: { row: VorpRow }) {
  return (
    <span className="vorp-player">
      <span className="vorp-player-name">{row.name}</span>
      <span className="vorp-pos">{row.position}</span>
    </span>
  )
}

function SortHeader({ column, sort, onSort }: { column: Column; sort: VorpSort; onSort: Props['onSort'] }) {
  const active = sort.key === column.key
  return (
    <Table.Th className="vorp-num" aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <UnstyledButton className="vorp-sort" onClick={() => onSort(column.key)} fz="inherit" fw="inherit">
        {column.label}
        <span className="vorp-sort-arrow" aria-hidden="true">{active ? (sort.direction === 'asc' ? '▴' : '▾') : ''}</span>
      </UnstyledButton>
      <Tip tip={column.tip} />
    </Table.Th>
  )
}

/** Phone cards have no headers, so the sort sits above them. */
function CardSort({ columns, sort, onSort }: { columns: Column[]; sort: VorpSort; onSort: Props['onSort'] }) {
  const active = columns.find((c) => c.key === sort.key) ?? columns[columns.length - 1]
  const arrow = sort.direction === 'asc' ? ' ▴' : ' ▾'
  return (
    <div className="vorp-card-sort">
      <span id="vorp-card-sort-label">Sort</span>
      {/* Buttons rather than a segmented control: choosing the active one again reverses it. */}
      <Button.Group aria-labelledby="vorp-card-sort-label">
        {columns.map((c) => (
          <Button key={c.key} size="xs" variant={c.key === sort.key ? 'filled' : 'default'}
            aria-pressed={c.key === sort.key} onClick={() => onSort(c.key)}>
            {c.label}{c.key === sort.key && arrow}
          </Button>
        ))}
      </Button.Group>
      <Tip tip={active.tip} />
    </div>
  )
}

export function VorpTable({ rows, firstRank, allWeeks, sort, onSort, cards, dimmed }: Props) {
  const columns = allWeeks ? SEASON_COLUMNS : WEEK_COLUMNS
  if (cards) {
    return (
      <>
        <CardSort columns={columns} sort={sort} onSort={onSort} />
        <div className={dimmed ? 'vorp-cards matchup-stale' : 'vorp-cards'}>
          {rows.map((row, i) => (
            <article key={row.playerId} id={vorpRowId(row.playerId)} className="vorp-card" aria-label={row.name}>
              <div className="vorp-card-top">
                <PlayerName row={row} />
                <span className="vorp-rank">#{firstRank + i}</span>
              </div>
              <div className="vorp-card-meta">
                {[row.team ?? '—', allWeeks && `${row.weeks ?? 0} weeks`].filter(Boolean).join(' · ')}
              </div>
              <div className="vorp-card-values">
                {!allWeeks && <ScoreValue value={row.projected} projected />}
                {!allWeeks && <ScoreValue value={row.actual} />}
                <span className="score-value vorp-value">
                  <small>{allWeeks ? 'Season VORP' : 'VORP'}</small>
                  <strong className={vorpTone(row.vorp)}>{signedVorp(row.vorp)}</strong>
                </span>
              </div>
              <EspnMarketLine position={row.position} espn={row.espn} />
            </article>
          ))}
        </div>
      </>
    )
  }
  return (
    <Table.ScrollContainer minWidth={640}>
      <Table className={dimmed ? 'vorp-table matchup-stale' : 'vorp-table'} striped highlightOnHover aria-label="VORP by player">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Player</Table.Th>
            <Table.Th>Team</Table.Th>
            {columns.map((column) => <SortHeader key={column.key} column={column} sort={sort} onSort={onSort} />)}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((row) => (
            <Table.Tr key={row.playerId} id={vorpRowId(row.playerId)}>
              <Table.Td>
                <PlayerName row={row} />
                <EspnMarketLine position={row.position} espn={row.espn} />
              </Table.Td>
              <Table.Td>{row.team ?? '—'}</Table.Td>
              {allWeeks ? (
                <Table.Td className="vorp-num">{row.weeks ?? '—'}</Table.Td>
              ) : (
                <>
                  <Table.Td className="vorp-num vorp-projected">{formatNumber(row.projected)}</Table.Td>
                  <Table.Td className="vorp-num">{formatNumber(row.actual)}</Table.Td>
                </>
              )}
              <Table.Td className={['vorp-num', vorpTone(row.vorp)].filter(Boolean).join(' ')}>{signedVorp(row.vorp)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

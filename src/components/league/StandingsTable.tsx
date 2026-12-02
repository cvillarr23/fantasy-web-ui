import { Link } from 'react-router-dom'
import { Table, VisuallyHidden } from '@mantine/core'
import type { LeagueRow } from '../../api/dashboard'
import type { LeagueTradeContext } from '../../api/types'
import { TeamLogo } from '../matchup/TeamLogo'
import { InfoTip } from '../ui/InfoTip'
import { StrengthChip } from '../ui/StrengthChip'
import { formatNumber } from '../ui/formatNumber'
import { DIFFICULTY_WORDS, formatRecord, gamedayHref, standingsRowId } from './leagueFormat'
import { leagueGlossary } from './leagueGlossary'

interface Props {
  rows: LeagueRow[]
  /** Strength per team; undefined while loading or after a failed read (chips show unknown). */
  context: LeagueTradeContext | undefined
  logos: Map<string, string>
  week: number
  ourTeamId: string
  /** One card per team instead of a table, for phones. */
  cards: boolean
}

const PointsTip = () => (
  <InfoTip label="points for and against" href={leagueGlossary.points.href}>{leagueGlossary.points.text}</InfoTip>
)
const StrengthTip = () => (
  <InfoTip label="strength" href={leagueGlossary.strength.href}>{leagueGlossary.strength.text}</InfoTip>
)
const DifficultyTip = () => (
  <InfoTip label="upcoming matchup difficulty" href={leagueGlossary.difficulty.href}>{leagueGlossary.difficulty.text}</InfoTip>
)

function TeamName({ row, href, ours }: { row: LeagueRow; href: string; ours: boolean }) {
  return (
    <>
      <Link to={href} className="standings-team-name">{row.name}</Link>
      {ours && <span className="standings-you">You</span>}
    </>
  )
}

export function StandingsTable({ rows, context, logos, week, ourTeamId, cards }: Props) {
  const strength = (id: string) => context?.teams[id]?.strength.z_score
  const difficulty = (id: string) => context?.teams[id]?.schedule_strength_z
  if (cards) {
    return (
      <div className="standings-cards">
        <p className="standings-legend">Points for and against <PointsTip /> · Strength <StrengthTip /> · Upcoming matchup difficulty <DifficultyTip /></p>
        {rows.map((row) => {
          const ours = row.id === ourTeamId
          const href = gamedayHref(week, row.id, ourTeamId)
          return (
            <article key={row.id} id={standingsRowId(row.id)} className={ours ? 'standings-card standings-ours' : 'standings-card'} aria-label={row.name}>
              <div className="standings-card-top">
                <span className="standings-rank">{row.rank}</span>
                <TeamLogo name={row.name} url={logos.get(row.id) ?? ''} size={28} />
                <span className="standings-card-name"><TeamName row={row} href={href} ours={ours} /></span>
                <span className="standings-card-record">{formatRecord(row)}</span>
              </div>
              <div className="standings-card-stats">
                <span>For <b>{formatNumber(row.points)}</b></span>
                <span>Against <b>{formatNumber(row.points_against)}</b></span>
              </div>
              <div className="standings-card-chips">
                <StrengthChip value={strength(row.id)} />
                <StrengthChip value={difficulty(row.id)} label="Upcoming" words={DIFFICULTY_WORDS} />
              </div>
              <Link to={href} className="standings-matchup-link">View matchup ›</Link>
            </article>
          )
        })}
      </div>
    )
  }
  return (
    <Table.ScrollContainer minWidth={820}>
      <Table className="standings-table">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Rank</Table.Th>
            <Table.Th>Team</Table.Th>
            <Table.Th className="standings-num">Record</Table.Th>
            <Table.Th className="standings-num">Points for <PointsTip /></Table.Th>
            <Table.Th className="standings-num">Points against</Table.Th>
            <Table.Th>Strength <StrengthTip /></Table.Th>
            <Table.Th>Upcoming matchup difficulty <DifficultyTip /></Table.Th>
            <Table.Th><VisuallyHidden>Matchup</VisuallyHidden></Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((row) => {
            const ours = row.id === ourTeamId
            const href = gamedayHref(week, row.id, ourTeamId)
            return (
              <Table.Tr key={row.id} id={standingsRowId(row.id)} className={ours ? 'standings-ours' : undefined}>
                <Table.Td className="standings-rank">{row.rank}</Table.Td>
                <Table.Td>
                  <span className="standings-team">
                    <TeamLogo name={row.name} url={logos.get(row.id) ?? ''} size={28} />
                    <TeamName row={row} href={href} ours={ours} />
                  </span>
                </Table.Td>
                <Table.Td className="standings-num">{formatRecord(row)}</Table.Td>
                <Table.Td className="standings-num">{formatNumber(row.points)}</Table.Td>
                <Table.Td className="standings-num standings-dim">{formatNumber(row.points_against)}</Table.Td>
                <Table.Td><StrengthChip value={strength(row.id)} label="" /></Table.Td>
                <Table.Td><StrengthChip value={difficulty(row.id)} label="" words={DIFFICULTY_WORDS} /></Table.Td>
                <Table.Td>
                  <Link to={href} className="standings-matchup-link" aria-label={`View ${row.name} matchup`}>Matchup ›</Link>
                </Table.Td>
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

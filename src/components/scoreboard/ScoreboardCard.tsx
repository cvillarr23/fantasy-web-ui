import { Badge, Button } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { ScoreboardMatchup, ScoreboardTeamInfo } from '../../api/types'
import { knownScore } from '../matchup/matchupFormat'
import { TeamLogo } from '../matchup/TeamLogo'
import { InfoTip } from '../ui/InfoTip'
import { ScoreValue } from '../ui/ScoreValue'
import { orient, sideOutcome, sideWinChance, starterSummary, type WeekStatus } from './scoreboardFormat'
import { scoreboardGlossary } from './scoreboardGlossary'

function SideRow({ side, other, status, role, logoSize = 32 }: {
  side: ScoreboardTeamInfo
  other: ScoreboardTeamInfo | null
  status: WeekStatus | null
  role?: string
  logoSize?: number
}) {
  const outcome = sideOutcome(side, other, status)
  const summary = starterSummary(side)
  return (
    <div className={outcome && outcome !== 'Lost' ? 'scoreboard-side scoreboard-side-ahead' : 'scoreboard-side'}>
      <TeamLogo name={side.name} url={side.logo_url} size={logoSize} />
      <div className="scoreboard-side-name">
        {role && <div className="matchup-team-label">{role}</div>}
        <span className="scoreboard-team-name">{side.name}</span>
        {outcome && (
          <Badge size="sm" variant="light" color={outcome === 'Lost' ? 'gray' : 'teal'} className="scoreboard-outcome">
            {outcome}
          </Badge>
        )}
        {summary && <span className="scoreboard-starters">{summary}</span>}
      </div>
      <span className="score-pair">
        <ScoreValue value={knownScore(side.score)} />
        <ScoreValue value={side.projected} projected />
      </span>
    </div>
  )
}

function ByeRow({ side, role }: { side: ScoreboardTeamInfo; role?: string }) {
  return (
    <div className="scoreboard-side">
      <TeamLogo name={side.name} url={side.logo_url} size={32} />
      <div className="scoreboard-side-name">
        {role && <div className="matchup-team-label">{role}</div>}
        <span className="scoreboard-team-name">{side.name}</span>
        <span className="muted scoreboard-bye-note">Bye week: no opponent</span>
      </div>
    </div>
  )
}

/** One matchup in the league grid: both teams with actual and projected points, who is ahead
 * in words, and the favorite's win chance while there is one. */
export function ScoreboardCard({ matchup, status, week }: { matchup: ScoreboardMatchup; status: WeekStatus | null; week: number }) {
  const { home, away } = matchup
  if (!home || !away) {
    const side = home ?? away
    if (!side) return null
    return (
      <article className="scoreboard-matchup-card scoreboard-bye-card" aria-label={`${side.name}: bye week`}>
        <ByeRow side={side} />
      </article>
    )
  }
  const homeChance = sideWinChance(home, away, status)
  const favorite = homeChance == null ? null : homeChance.value >= 50
    ? { name: home.name, value: homeChance.value }
    : { name: away.name, value: 100 - homeChance.value }
  return (
    <article className="scoreboard-matchup-card" aria-label={`${home.name} vs ${away.name}`}>
      <SideRow side={home} other={away} status={status} />
      <SideRow side={away} other={home} status={status} />
      {favorite && homeChance && (
        <div className="scoreboard-chance">
          <span className="scoreboard-chance-label">
            <span className="scoreboard-chance-team">{favorite.name}</span> {favorite.value}% to win{homeChance.estimate ? ' (estimate)' : ''}
          </span>
          <span className="scoreboard-chance-bar" aria-hidden="true"><span style={{ width: `${favorite.value}%` }} /></span>
        </div>
      )}
      {/* Another team's matchup opens read-only on Gameday, with the home team first. */}
      <Button
        component={Link}
        to={`/gameday?week=${week}&team=${encodeURIComponent(home.team_id)}`}
        variant="subtle"
        size="xs"
        className="scoreboard-card-open"
        aria-label={`Open matchup: ${home.name} vs ${away.name}`}
      >
        Open matchup
      </Button>
    </article>
  )
}

/** Our matchup, shown first and larger, with the win chance and a link to the full Matchup page. */
export function ScoreboardFeature({ matchup, teamId, status, week }: {
  matchup: ScoreboardMatchup
  teamId: string
  status: WeekStatus | null
  week: number
}) {
  const [us, them] = orient(matchup, teamId)
  if (!us) return null
  if (!them) {
    return (
      <article className="scoreboard-feature" aria-label="Your matchup">
        <ByeRow side={us} role="Your team" />
      </article>
    )
  }
  const chance = sideWinChance(us, them, status)
  const outcome = status === 'final' ? sideOutcome(us, them, status) : null
  return (
    <article className="scoreboard-feature" aria-label="Your matchup">
      <div className="scoreboard-feature-sides">
        <SideRow side={us} other={them} status={status} role="Your team" logoSize={40} />
        <SideRow side={them} other={us} status={status} role="Opponent" logoSize={40} />
      </div>
      <div className="scoreboard-feature-aside">
        <div>
          <div className="stat-tile-label">
            Win chance <InfoTip label="win chance" href={scoreboardGlossary.winChance.href}>{scoreboardGlossary.winChance.text}</InfoTip>
          </div>
          <div className="matchup-win-value">{outcome ?? (chance == null ? '—' : `~${chance.value}%`)}</div>
          {chance != null && (
            <div className="matchup-win-bar" aria-hidden="true"><span style={{ width: `${chance.value}%` }} /></div>
          )}
          <div className="stat-tile-caption">
            {status === 'final' ? 'Final score' : chance == null ? 'Not available' : chance.estimate ? 'Estimate from projected totals' : "ESPN's live win probability"}
          </div>
        </div>
        <Button component={Link} to={`/gameday?week=${week}`}>Open matchup</Button>
      </div>
    </article>
  )
}

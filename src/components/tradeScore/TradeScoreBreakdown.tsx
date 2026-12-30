import type { ReactNode } from 'react'
import { SimpleGrid } from '@mantine/core'
import { StatTile } from '../ui/StatTile'
import { ScoreVerdict } from './ScoreVerdict'
import { WeeklyLineupTable } from './WeeklyLineupTable'
import { InfoTip } from '../ui/InfoTip'
import { MissingNumber } from '../ui/MissingNumber'
import { formatNumber } from '../ui/formatNumber'
import { StrengthChip } from '../ui/StrengthChip'
import { tradeGlossaryForWeights, type TradeGlossary } from './tradeGlossary'
import { Badge, Group, List, Stack, Table, Text } from '@mantine/core'
import type { TradeScore, TradeScoreByeCoverage, TradeScoreRestOfSeason, TradeScoreComponent, TradeScoreLineupWeek, TradeScoreScheduleWeek } from '../../api/types'
import { TradeContextProvenance } from '../TradeContextProvenance'
import { AcceptanceTerms } from './AcceptanceTerms'
import { reasonLabel } from './tradeScoreReasons'
import { lineupMoves, percentText, signedScore } from './tradeScoreFormat'

// Presentation only: every number below is a field core returned. Nothing is summed or
// weighted here, so this page can never disagree with the scorer it explains.

function scoreText(value: number | null | undefined, digits = 1): ReactNode {
  return value == null ? <MissingNumber /> : signedScore(value, digits)
}

function ReasonList({ codes }: { codes: string[] }) {
  return (
    <List size="sm">
      {codes.map((code) => {
        const reason = reasonLabel(code)
        return <List.Item key={code}>{reason.label}: {reason.detail}</List.Item>
      })}
    </List>
  )
}

// Core's raw VORP sums each side as if an uncounted player were worth 0: unmapped players are
// dropped and players without a row for the week add nothing. A side with nobody counted is
// therefore unknown, and a side missing only some players is a lower bound.
function rawVorpCells(score: TradeScore) {
  const { raw_vorp: raw } = score
  const missing = new Set(raw.missing_player_ids)
  const side = (players: TradeScore['send'], total: number): { known: boolean; partial: boolean; text: ReactNode } => {
    const uncounted = players.filter((p) => !p.player_id || missing.has(p.player_id)).length
    if (players.length > 0 && uncounted === players.length) return { known: false, partial: false, text: <MissingNumber /> }
    const shown = formatNumber(total)
    return { known: true, partial: uncounted > 0, text: uncounted ? `${shown} (incomplete)` : shown }
  }
  const received = side(score.receive, raw.incoming_total)
  const sent = side(score.send, raw.outgoing_total)
  const net = !received.known || !sent.known ? <MissingNumber />
    : received.partial || sent.partial ? `${formatNumber(raw.delta_vorp, { signed: true })} (incomplete)`
      : formatNumber(raw.delta_vorp, { signed: true })
  return { received: received.text, sent: sent.text, net }
}

function weight(value: number | null): ReactNode {
  return value == null ? <MissingNumber /> : `×${formatNumber(value, { digits: 2 })}`
}

function TermRow({ label, value, detail }: { label: string; value: ReactNode; detail: string }) {
  return (
    <Table.Tr aria-label={label}>
      <Table.Th scope="row">{label} <InfoTip label={label.toLowerCase()}>{detail}</InfoTip></Table.Th>
      <Table.Td>{value}</Table.Td>
    </Table.Tr>
  )
}

// A component's own row stands in for it only when its evidence block is present; otherwise the
// generic row still lists it, formatted for what it is (R is unavailable when null, acceptance is a percent).
function componentValue(key: string, value: number | null): ReactNode {
  if (value == null) return <MissingNumber />
  if (key === 'acceptance_likelihood') return percentText(value)
  return signedScore(value)
}

// G* and C* already have their own rows; any other component (a later scoring version's term)
// is listed by name so a new term shows up without a page change.
const COMPONENTS_WITH_ROWS = new Set(['our_weighted_gain', 'counterparty_weighted_benefit'])

function componentLabel(key: string): string {
  const words = key.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function componentDetail(component: TradeScoreComponent): string {
  const counted = component.in_final_score ? 'Counted in the final score.' : 'Reported only; not counted in the final score.'
  if (component.value != null) return counted
  const reasons = component.unavailable_reasons.map((code) => reasonLabel(code).label).join('; ')
  return reasons ? `${counted} Not available: ${reasons}.` : counted
}

export function TradeScoreBreakdown({ score, teamNames, builder = false }: {
  score: TradeScore
  teamNames?: Record<string, string>
  builder?: boolean
}) {
  const glossary = tradeGlossaryForWeights(score.weights)
  const { horizon, score: terms, raw_vorp: raw, roster_impact: impact } = score
  const ours = teamNames?.[score.our_team.team_id] || score.our_team.name
  const theirs = teamNames?.[score.counterparty_team.team_id] || score.counterparty_team.name
  const teamName = (id: string | null) => (id && teamNames?.[id])
    || (id === score.our_team.team_id ? ours : id === score.counterparty_team.team_id ? theirs : `Team ${id}`)
  const playerNames = new Map<string, string>()
  for (const player of [...score.send, ...score.receive]) if (player.name) playerNames.set(player.espn_id, player.name)
  for (const side of [impact.us, impact.counterparty]) {
    for (const w of side.weeks) {
      for (const s of [...w.starters_before, ...w.starters_after]) if (s.name) playerNames.set(s.espn_id, s.name)
    }
  }
  const playerName = (espnId: string) => playerNames.get(espnId) || `ESPN player ${espnId}`
  const scoredCount = horizon.scored_weeks.length
  const totalWeeks = horizon.end_week - horizon.start_week + 1
  const rawCells = rawVorpCells(score)

  return (
    <Stack gap="md" aria-label="Trade score breakdown" component="section">
      {builder ? <ScoreVerdict score={score} /> : <Group justify="space-between" align="flex-start">
        <div>
          <Text size="sm" c="dimmed">Final score <InfoTip label="the final score">{glossary.finalScore}</InfoTip></Text>
          <Text size="xl" fw={700}>{terms.final_score == null ? 'Score unavailable' : signedScore(terms.final_score)}</Text>
          {terms.final_score == null && <ReasonList codes={terms.final_score_unavailable_reasons} />}
        </div>
        <Group gap="xs">
          <InfoTip label="scored weeks">{glossary.scoredWeeks}</InfoTip>
          <Badge variant="light">{`Weeks ${horizon.start_week}–${horizon.end_week} · ${scoredCount} of ${totalWeeks} scored`}</Badge>
          {!horizon.complete_horizon && <Badge color="yellow">Partial horizon</Badge>}
          <Text size="xs" c="dimmed">{score.scoring_version}</Text>
        </Group>
      </Group>}
      {builder && <SimpleGrid cols={{ base: 2, md: 4 }} aria-label="Builder score terms">
        <StatTile label="Our lineup gain" value={terms.our_lineup_gain} info={glossary.ourLineupGain} />
        <StatTile label="Schedule boost" value={terms.our_schedule_adjustment} info={glossary.scheduleBoost} />
        <StatTile label="Their lineup change" value={terms.counterparty_lineup_change} info={glossary.theirChange} />
        <StatTile label="Cost of helping them" value={terms.counterparty_weighted_benefit} info={glossary.costOfHelpingThem} />
      </SimpleGrid>}
      {!horizon.complete_horizon && (
        <Text size="sm">
          {scoredCount ? `Totals cover weeks ${horizon.scored_weeks.join(', ')} only.` : 'No week in the horizon was scored.'}
        </Text>
      )}

      {!builder && <Table.ScrollContainer minWidth={420}>
        <Table aria-label="Score terms">
          <Table.Tbody>
            <TermRow label={`Raw VORP received (week ${raw.week})`} value={rawCells.received}
              detail="Single-week VORP of the players you receive, from the same data as Compare VORP; players without data are flagged here instead of counted as 0." />
            <TermRow label={`Raw VORP sent (week ${raw.week})`} value={rawCells.sent}
              detail={glossary.vorp} />
            <TermRow label={`Raw VORP net (week ${raw.week})`} value={rawCells.net}
              detail={`Received minus sent, week ${raw.week} only; it ignores lineups and schedule.`} />
            <TermRow label="Our lineup gain (G)" value={scoreText(terms.our_lineup_gain)}
              detail={glossary.ourLineupGain} />
            <TermRow label="Our weighted gain (G*)" value={scoreText(terms.our_weighted_gain)}
              detail={glossary.ourWeightedGain} />
            <TermRow label="Our schedule adjustment" value={scoreText(terms.our_schedule_adjustment)}
              detail={glossary.scheduleBoost} />
            <TermRow label="Counterparty lineup change (I)" value={scoreText(terms.counterparty_lineup_change)}
              detail={glossary.theirChange} />
            <TermRow label="Cost of helping them (C*)" value={scoreText(terms.counterparty_weighted_benefit)}
              detail={glossary.costOfHelpingThem} />
            {score.rest_of_season && <TermRow label="Rest of season / playoffs (R)" value={scoreText(score.rest_of_season.value)}
              detail={restOfSeasonDetail(score.rest_of_season, glossary.restOfSeason)} />}
            {score.acceptance && <TermRow label="Acceptance likelihood" value={score.acceptance.likelihood == null ? <MissingNumber /> : percentText(score.acceptance.likelihood)}
              detail={`${glossary.acceptance} Reported only; not counted in the final score.`} />}
            {Object.entries(terms.components ?? {}).filter(([key]) => !COMPONENTS_WITH_ROWS.has(key)
              && !(key === 'rest_of_season' && score.rest_of_season) && !(key === 'acceptance_likelihood' && score.acceptance)).map(([key, component]) => (
              <TermRow key={key} label={componentLabel(key)} value={componentValue(key, component.value)}
                detail={componentDetail(component)} />
            ))}
            <TermRow label="Final score" value={scoreText(terms.final_score)}
              detail={glossary.finalScore} />
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>}

      {score.rest_of_season && <RestOfSeasonTable ros={score.rest_of_season} glossary={glossary} />}
      {score.acceptance && <Stack gap={4} component="section" aria-label="Acceptance likelihood">
        <Text fw={600} size="sm">Chance they accept <InfoTip label="acceptance likelihood">{glossary.acceptance}</InfoTip></Text>
        <AcceptanceTerms acceptance={score.acceptance} />
      </Stack>}
      {score.bye_coverage && <ByeCoverage coverage={score.bye_coverage} ours={ours} theirs={theirs} glossary={glossary} />}
      {builder ? <WeeklyLineupTable score={score} teamNames={teamNames} /> : <>
        <WeekTable score={score} teamName={teamName} glossary={glossary} />
        <WhyDetails score={score} ours={ours} theirs={theirs} playerName={playerName} />
      </>}
      <Coverage score={score} ours={ours} theirs={theirs} playerName={playerName} />
    </Stack>
  )
}

function restOfSeasonDetail(ros: TradeScoreRestOfSeason, base: string): string {
  if (ros.value != null) return base
  const reasons = ros.unavailable_reasons.map((code) => reasonLabel(code).label).join('; ')
  return reasons ? `${base} Not available: ${reasons}.` : base
}

/** Per-week evidence behind R: weeks past the horizon, regular or playoff, and how each is weighted. */
function RestOfSeasonTable({ ros, glossary }: { ros: TradeScoreRestOfSeason; glossary: TradeGlossary }) {
  const unscored = new Map(ros.unscored_weeks.map((w) => [w.week, w.reasons]))
  return (
    <Stack gap={4} component="section" aria-label="Rest of season">
      <Group gap="xs">
        <Text fw={600} size="sm">Rest of season / playoffs <InfoTip label="rest of season">{glossary.restOfSeason}</InfoTip></Text>
        {ros.costs_playoff_value && <Badge color="orange" variant="light">Costs playoff value</Badge>}
        {!ros.complete && ros.weeks.length > 0 && <Badge color="yellow">Partial rest of season</Badge>}
      </Group>
      {ros.weeks.length === 0 ? <Text size="sm">No rest-of-season weeks remain after the horizon.</Text>
        : ros.value == null && <Text size="sm">Unavailable: {ros.unavailable_reasons.map((code) => reasonLabel(code).label).join('; ') || 'no week could be scored'}.</Text>}
      {ros.weeks.length > 0 && <Table.ScrollContainer minWidth={480}>
        <Table aria-label="Rest of season weeks">
          <Table.Thead>
            <Table.Tr><Table.Th>Week</Table.Th><Table.Th>Kind</Table.Th><Table.Th>Weight</Table.Th><Table.Th>Our lineup change</Table.Th><Table.Th>Their lineup change</Table.Th></Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {ros.weeks.map((w) => (
              <Table.Tr key={w.week} aria-label={`Rest of season week ${w.week}`}>
                <Table.Th scope="row">{w.week}</Table.Th>
                <Table.Td>{w.kind === 'playoff' ? 'Playoff' : 'Regular'}</Table.Td>
                <Table.Td>{weight(w.weight)}</Table.Td>
                <Table.Td>{unscored.has(w.week) ? 'Not scored' : scoreText(w.our_delta)}</Table.Td>
                <Table.Td>{unscored.has(w.week) ? 'Not scored' : scoreText(w.counterparty_delta)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>}
    </Stack>
  )
}

function weekList(weeks: number[]) {
  return weeks.map((week) => `week ${week}`).join(', ')
}

function ByeCoverageLine({ team, coverage }: { team: string; coverage: TradeScoreByeCoverage }) {
  const parts = []
  if (coverage.fixed.length) parts.push(`covers the bye crunch in ${weekList(coverage.fixed)}`)
  if (coverage.created.length) parts.push(`opens a bye crunch in ${weekList(coverage.created)}`)
  if (!parts.length)
    parts.push(coverage.crunch_weeks_after.length ? `still short in ${weekList(coverage.crunch_weeks_after)}` : 'no bye crunch either way')
  return <List.Item>{team}: {parts.join('; ')}.</List.Item>
}

/** Weeks where NFL byes leave a lineup short (an empty or below-replacement seat), before and
 * after the trade. Evidence only: the lineup terms above already count every bye week. */
function ByeCoverage({ coverage, ours, theirs, glossary }: { glossary: TradeGlossary; coverage: NonNullable<TradeScore['bye_coverage']>; ours: string; theirs: string }) {
  return (
    <Stack gap={4} component="section" aria-label="Bye coverage">
      <Group gap="xs">
        <Text fw={600} size="sm">Bye weeks <InfoTip label="a bye crunch">{glossary.byeCrunch}</InfoTip></Text>
        {coverage.us.fixed.length > 0 && <Badge color="teal" variant="light">Covers our bye crunch</Badge>}
        {coverage.us.created.length > 0 && <Badge color="orange" variant="light">Opens a bye crunch for us</Badge>}
      </Group>
      <List size="sm">
        <ByeCoverageLine team={ours} coverage={coverage.us} />
        <ByeCoverageLine team={theirs} coverage={coverage.counterparty} />
      </List>
    </Stack>
  )
}

function opponentCell(status: string, opponentId: string | null, z: number | null, teamName: (id: string | null) => string) {
  if (status === 'bye') return 'Fantasy bye'
  if (status !== 'scheduled') return 'Pairing unavailable'
  return <>{teamName(opponentId)} <StrengthChip value={z} /></>
}

function WeekTable({ score, teamName, glossary }: { score: TradeScore; teamName: (id: string | null) => string; glossary: TradeGlossary }) {
  const unscored = new Map(score.horizon.unscored_weeks.map((w) => [w.week, w.reasons]))
  const deltas = (weeks: TradeScoreLineupWeek[]) => new Map(weeks.map((w) => [w.week, w.delta]))
  const ourDelta = deltas(score.roster_impact.us.weeks)
  const theirDelta = deltas(score.roster_impact.counterparty.weeks)
  const rowWeeks = [...new Set([...score.schedule.weeks.map((w) => w.week), ...unscored.keys()])].sort((a, b) => a - b)
  const scheduleByWeek = new Map<number, TradeScoreScheduleWeek>(score.schedule.weeks.map((w) => [w.week, w]))

  return (
    <Table.ScrollContainer minWidth={720}>
      <Table aria-label="Weekly score evidence">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Week</Table.Th>
            <Table.Th>Our lineup change</Table.Th>
            <Table.Th>Our fantasy opponent <InfoTip label="our opponent strength">{glossary.strength}</InfoTip></Table.Th>
            <Table.Th>Our weight <InfoTip label="our weight">{glossary.opponentMultiplier}</InfoTip></Table.Th>
            <Table.Th>Their lineup change</Table.Th>
            <Table.Th>Their fantasy opponent <InfoTip label="their opponent strength">{glossary.strength}</InfoTip></Table.Th>
            <Table.Th>Their weight <InfoTip label="their weight">{glossary.headToHead}</InfoTip></Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rowWeeks.map((week) => {
            const reasons = unscored.get(week)
            const row = scheduleByWeek.get(week)
            if (reasons || !row) {
              return (
                <Table.Tr key={week} aria-label={`Week ${week}`}>
                  <Table.Th scope="row">{week}</Table.Th>
                  <Table.Td colSpan={6}>
                    <Text size="sm" fw={600}>Not scored</Text>
                    <ReasonList codes={reasons ?? []} />
                  </Table.Td>
                </Table.Tr>
              )
            }
            return (
              <Table.Tr key={week} aria-label={`Week ${week}`}>
                <Table.Th scope="row">{week}</Table.Th>
                <Table.Td>{scoreText(ourDelta.get(week))}</Table.Td>
                <Table.Td>
                  {opponentCell(row.our_status, row.our_opponent_team_id, row.our_opponent_z, teamName)}
                  {row.head_to_head && <Badge ml="xs">Head-to-head</Badge>}
                </Table.Td>
                <Table.Td>{weight(row.our_multiplier)}</Table.Td>
                <Table.Td>{scoreText(theirDelta.get(week))}</Table.Td>
                <Table.Td>
                  {row.head_to_head ? 'Us' : opponentCell(row.counterparty_status, row.counterparty_opponent_team_id, row.counterparty_opponent_z, teamName)}
                </Table.Td>
                <Table.Td>{weight(row.counterparty_weight)}</Table.Td>
              </Table.Tr>
            )
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  )
}

function SideMoves({ team, week, playerName }: { team: string; week: TradeScoreLineupWeek; playerName: (id: string) => string }) {
  const { entered, left } = lineupMoves(week)
  const starter = (s: { name: string | null; espn_id: string; position: string; vorp_score: number }) =>
    `${s.name || playerName(s.espn_id)} (${s.position}, ${formatNumber(s.vorp_score)} VORP)`
  return (
    <div>
      <Text size="sm" fw={600}>{team}: Lineup VORP {formatNumber(week.before)} → {formatNumber(week.after)} ({signedScore(week.delta)})</Text>
      <List size="sm">
        {entered.map((s) => <List.Item key={`in-${s.espn_id}`}>Enters: {starter(s)}</List.Item>)}
        {left.map((s) => <List.Item key={`out-${s.espn_id}`}>Leaves: {starter(s)}</List.Item>)}
        {!entered.length && !left.length && <List.Item>No change to the starting lineup.</List.Item>}
        {week.held_slots.length > 0 && <List.Item>Held without metrics: {week.held_slots.join(', ')}</List.Item>}
        {week.excluded_players.map((p) => (
          <List.Item key={`ex-${p.espn_id}`}>Left out, {playerName(p.espn_id)}: {reasonLabel(p.reason).label}</List.Item>
        ))}
      </List>
    </div>
  )
}

function WhyDetails({ score, ours, theirs, playerName }: {
  score: TradeScore; ours: string; theirs: string; playerName: (id: string) => string
}) {
  const theirWeeks = new Map(score.roster_impact.counterparty.weeks.map((w) => [w.week, w]))
  return (
    <Stack gap="xs">
      {score.roster_impact.us.weeks.map((week) => {
        const their = theirWeeks.get(week.week)
        return (
          <details key={week.week} role="group" aria-label={`Week ${week.week} lineup changes`}>
            <summary>Week {week.week}: why the lineups change</summary>
            <Stack gap="xs" mt="xs">
              <SideMoves team={ours} week={week} playerName={playerName} />
              {their && <SideMoves team={theirs} week={their} playerName={playerName} />}
            </Stack>
          </details>
        )
      })}
    </Stack>
  )
}

function Coverage({ score, ours, theirs, playerName }: {
  score: TradeScore; ours: string; theirs: string; playerName: (id: string) => string
}) {
  const { coverage, raw_vorp: raw, roster_impact: impact, strength_metric: metric } = score
  const gaps: string[] = []
  if (coverage.unmapped_traded_espn_ids.length) {
    gaps.push(`Traded players without a player mapping: ${coverage.unmapped_traded_espn_ids.map(playerName).join(', ')}.`)
  }
  if (coverage.partial_roster_weeks.length) {
    gaps.push(`Rostered players with missing metrics or mapping in weeks ${coverage.partial_roster_weeks.join(', ')}; they were left out of those lineups.`)
  }
  if (coverage.nfl_schedule_unavailable_weeks.length) {
    gaps.push(`NFL schedule unavailable for weeks ${coverage.nfl_schedule_unavailable_weeks.join(', ')}.`)
  }
  if (raw.missing_player_ids.length) {
    gaps.push(`No VORP data for ${raw.missing_player_ids.length} player(s) in week ${raw.week} - excluded from raw VORP totals above.`)
  }
  if (raw.unmapped_espn_ids.length) {
    gaps.push(`ESPN players not mapped for raw VORP: ${raw.unmapped_espn_ids.map(playerName).join(', ')}.`)
  }
  for (const [team, side] of [[ours, impact.us], [theirs, impact.counterparty]] as const) {
    if (side.exceeds_roster_limit) {
      gaps.push(`${team} would have ${side.roster_size_after} rostered players, over the ${side.roster_limit}-player limit.`)
    }
  }
  return (
    <Stack gap="xs" component="section" aria-label="Score coverage">
      <Text size="sm" fw={600}>Coverage and sources</Text>
      {gaps.length ? <List size="sm">{gaps.map((gap) => <List.Item key={gap}>{gap}</List.Item>)}</List>
        : <Text size="sm">No coverage gaps reported.</Text>}
      <TradeContextProvenance snapshot={score.roster_snapshot} />
      <Text size="sm">
        Fantasy opponent strength: {metric.source} · {metric.teams_with_strength} teams with observed strength.
        This is past fantasy scoring, separate from NFL matchup difficulty.
      </Text>
    </Stack>
  )
}

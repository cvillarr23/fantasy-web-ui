import { describe, expect, it } from 'vitest'
import { closestMatchup, ourMatchupPill, sideOutcome, sideWinChance, splitMatchups, starterSummary, weekStatus } from './scoreboardFormat'
import { finalScoreboardFixture, scoreboardFixture, upcomingScoreboardFixture } from './fixtures'

const live = scoreboardFixture().matchups
const [raiders, ours, blitz] = live

describe('weekStatus', () => {
  it('compares the week with the current week', () => {
    expect(weekStatus(6, 7, live)).toBe('final')
    expect(weekStatus(8, 7, live)).toBe('upcoming')
    expect(weekStatus(7, 7, live)).toBe('live')
  })
  it('treats the current week as not started until someone scores', () => {
    expect(weekStatus(7, 7, upcomingScoreboardFixture().matchups)).toBe('upcoming')
  })
  it('is unknown without a current week', () => {
    expect(weekStatus(7, null, live)).toBeNull()
  })
})

describe('splitMatchups', () => {
  it('pulls our matchup out and puts byes last', () => {
    const { ours: found, others } = splitMatchups(live, '7')
    expect(found).toBe(ours)
    expect(others.map((m) => m.home?.name)).toEqual(['Red Zone Raiders', 'Blitz Brigade', 'Touchdown Turtles', 'Fourth and Forever'])
  })
})

describe('sideOutcome', () => {
  it('labels the leader while in progress and both sides when final', () => {
    expect(sideOutcome(raiders.home!, raiders.away, 'live')).toBe('Leads')
    expect(sideOutcome(raiders.away!, raiders.home, 'live')).toBeNull()
    const final = finalScoreboardFixture().matchups[0]
    expect(sideOutcome(final.home!, final.away, 'final')).toBe('Won')
    expect(sideOutcome(final.away!, final.home, 'final')).toBe('Lost')
  })
  it('says nothing before kickoff', () => {
    expect(sideOutcome(raiders.home!, raiders.away, 'upcoming')).toBeNull()
  })
  it('counts an unplayed side as behind once the other has scored', () => {
    expect(sideOutcome(blitz.away!, blitz.home, 'live')).toBe('Leads')
  })
})

describe('sideWinChance', () => {
  it("uses ESPN's figure when sent, otherwise an estimate, and none when final", () => {
    expect(sideWinChance(ours.home!, ours.away, 'live')).toEqual({ value: 63, estimate: false })
    const upcoming = upcomingScoreboardFixture().matchups[1]
    expect(sideWinChance(upcoming.home!, upcoming.away, 'upcoming')?.estimate).toBe(true)
    expect(sideWinChance(ours.home!, ours.away, 'final')).toBeNull()
  })
})

describe('closestMatchup', () => {
  it('ignores matchups where a side has not scored', () => {
    const closest = closestMatchup(live)
    expect(closest?.matchup).toBe(raiders)
    expect(closest?.gap).toBeCloseTo(1.7)
  })
  it('is null before any scores', () => {
    expect(closestMatchup(upcomingScoreboardFixture().matchups)).toBeNull()
  })
})

describe('ourMatchupPill', () => {
  it('describes the score, the projected margin or a bye', () => {
    expect(ourMatchupPill(ours, '7', 'live')).toEqual({ text: 'Your matchup: leading 74.6–61.0', tone: 'good' })
    expect(ourMatchupPill(upcomingScoreboardFixture().matchups[1], '7', 'upcoming').text).toBe('Your matchup: not started · projected +8.6')
    expect(ourMatchupPill(ours, '8', 'final')).toEqual({ text: 'Your matchup: lost 61.0–74.6', tone: 'bad' })
    expect(ourMatchupPill(live[4], '9', 'live').text).toBe('Your team is on bye')
    expect(ourMatchupPill(null, '7', 'live').text).toBe('Your matchup not found')
  })
})

describe('starterSummary', () => {
  it('lists all four counts when the pipeline sends them', () => {
    const side = { ...ours.home!, starters_playing: 3, starters_yet_to_play: 5, starters_done: 1, starters_out: 1 }
    expect(starterSummary(side)).toBe('3 playing · 5 yet to play · 1 done · 1 out')
  })
  it('is null when any count is missing or null', () => {
    expect(starterSummary(ours.home!)).toBeNull()
    expect(starterSummary({ ...ours.home!, starters_playing: 3, starters_yet_to_play: 5, starters_done: 1, starters_out: null })).toBeNull()
  })
})

it('gives a projected margin of exactly zero a neutral tone', () => {
  const even = upcomingScoreboardFixture().matchups[1]
  const tied = { home: { ...even.home!, projected: 105 }, away: { ...even.away!, projected: 105 } }
  expect(ourMatchupPill(tied, '7', 'upcoming')).toEqual({ text: 'Your matchup: not started · projected 0.0', tone: 'neutral' })
})

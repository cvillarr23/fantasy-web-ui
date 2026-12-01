import { describe, expect, it } from 'vitest'
import type { LineupRosterResponse } from '../api/types'
import { applyMove, baselinePlacement, startingSlots, type MoveTarget, type Placement } from './lineupModel'
import { lineupIssues } from './lineupValidation'
import { lineupPlayer } from './lineupFixtures'

const roster: LineupRosterResponse = {
  starters: [
    lineupPlayer('rb', 'Starting Back', 'RB', 'RB'),
    lineupPlayer('wr', 'Starting Receiver', 'WR', 'WR'),
    lineupPlayer('flex', 'Flex Back', 'RB', 'RB/WR/TE'),
    lineupPlayer('qb', 'Starting Passer', 'QB', 'QB'),
  ],
  bench: [
    lineupPlayer('wr2', 'Bench Receiver', 'WR', 'BE'),
    lineupPlayer('te', 'Bench End', 'TE', 'BE', { injury_status: 'QUESTIONABLE' }),
    lineupPlayer('out', 'Out Back', 'RB', 'BE', { injury_status: 'OUT' }),
    lineupPlayer('ir', 'Injured Receiver', 'WR', 'IR', { injury_status: 'INJURY_RESERVE' }),
  ],
  lineup_slot_counts: { QB: 1, RB: 1, WR: 1, 'RB/WR/TE': 1, BE: 3, IR: 1 },
}
const slots = startingSlots(roster)
const baseline = baselinePlacement(roster, slots)
const players = Object.fromEntries([...roster.starters, ...roster.bench].map((line) => [line.player_id, line]))
const limits = { benchCapacity: 3, irCapacity: 1 }

function after(...moves: [string, MoveTarget][]): Placement {
  return moves.reduce((placement, [id, to]) => applyMove(placement, id, to) ?? placement, baseline)
}
const issuesFor = (placement: Placement, gameStarted: Set<string> = new Set()) =>
  lineupIssues(slots, baseline, placement, players, limits, gameStarted)

describe('lineupIssues', () => {
  it('finds nothing wrong with ESPN\'s own lineup', () => {
    expect(issuesFor(baseline)).toEqual([])
  })

  it('flags a position that can\'t fill the slot', () => {
    expect(issuesFor(after(['wr2', { player: 'rb' }]))).toEqual([
      { level: 'error', at: 'RB#0', text: "Bench Receiver is a WR and can't fill the RB slot." },
    ])
  })

  it('lets FLEX take a RB, WR or TE, and nothing else', () => {
    expect(issuesFor(after(['te', { player: 'flex' }]))).toEqual([])
    expect(issuesFor(after(['wr2', { player: 'flex' }]))).toEqual([])
    expect(issuesFor(after(['qb', { player: 'flex' }]))).toEqual([
      { level: 'error', at: 'QB#0', text: "Flex Back is a RB and can't fill the QB slot." },
      { level: 'error', at: 'RB/WR/TE#0', text: "Starting Passer is a QB and can't fill the FLEX slot." },
    ])
  })

  it('warns about an empty starting slot without blocking', () => {
    expect(issuesFor(after(['qb', { zone: 'ir' }])).find((issue) => issue.at === 'QB#0')).toEqual({
      level: 'warning', at: 'QB#0', text: 'The QB slot is empty, so it will score 0. Move a player into it.',
    })
  })

  it('flags a bench over capacity', () => {
    expect(issuesFor(after(['rb', { zone: 'bench' }]))).toContainEqual({
      level: 'error', at: 'bench',
      text: 'The bench has 4 players and the limit is 3. Start or move one player off the bench.',
    })
  })

  it('flags an IR activation into a full bench', () => {
    expect(issuesFor(after(['ir', { zone: 'bench' }])).map((issue) => issue.at)).toEqual(['bench'])
  })

  it('flags IR over capacity', () => {
    expect(issuesFor(after(['out', { zone: 'ir' }]))).toContainEqual({
      level: 'error', at: 'ir', text: 'IR has 2 players and the limit is 1. Move one player off IR.',
    })
  })

  it('flags a player on IR who isn\'t listed Out', () => {
    const placement = after(['ir', { zone: 'bench' }], ['te', { zone: 'ir' }])
    expect(issuesFor(placement)).toEqual([
      { level: 'error', at: 'te', text: 'Bench End is questionable. ESPN only allows players listed Out on IR.' },
    ])
  })

  it('skips capacity checks when the league\'s counts are unknown', () => {
    const placement = after(['rb', { zone: 'bench' }])
    expect(lineupIssues(slots, baseline, placement, players, { benchCapacity: null, irCapacity: null })
      .filter((issue) => issue.level === 'error')).toEqual([])
  })

  it('flags a moved player whose game has started, but not one left in place', () => {
    const started = new Set(['rb'])
    expect(issuesFor(baseline, started)).toEqual([])
    expect(issuesFor(after(['out', { player: 'rb' }]), started)).toContainEqual({
      level: 'error', at: 'rb', text: "Starting Back's game has started, so ESPN won't move them. Undo this move.",
    })
  })
})

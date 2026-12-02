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
    const issues = issuesFor(after(['qb', { player: 'flex' }]))
    expect(issues).toContainEqual({ level: 'error', at: 'QB#0', text: "Flex Back is a RB and can't fill the QB slot." })
    expect(issues).toContainEqual({ level: 'error', at: 'RB/WR/TE#0', text: "Starting Passer is a QB and can't fill the FLEX slot." })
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

  it('flags a player moved onto IR who isn\'t listed Out', () => {
    const placement = after(['ir', { zone: 'bench' }], ['te', { zone: 'ir' }])
    expect(issuesFor(placement)).toEqual([
      { level: 'error', at: 'te', text: 'Bench End is questionable. ESPN only allows players listed Out on IR.' },
    ])
  })

  it('only warns about a player ESPN already has on IR, so unrelated moves can still be sent', () => {
    const healed = { ...players, ir: { ...players.ir, injury_status: 'ACTIVE' } }
    const placement = after(['wr2', { player: 'wr' }])
    expect(lineupIssues(slots, baseline, placement, healed, limits)).toEqual([
      { level: 'warning', at: 'ir', text: 'Injured Receiver is healthy but on IR. ESPN wants them activated: use Activate to bench.' },
    ])
  })

  it('blocks two starters trading differently named full slots, which the worker can\'t order', () => {
    // A RB in RB and a RB in FLEX trading places: each slot is full until the other leaves.
    const issues = issuesFor(after(['rb', { player: 'flex' }]))
    expect(issues).toEqual([{
      level: 'error', at: 'rb',
      text: "Starting Back and Flex Back can't trade the RB and FLEX slots in one submit: ESPN takes the moves one at a time and neither slot is free first. Bench one of them first, then start the other.",
    }])
  })

  it('allows a chain the worker can order, through the bench', () => {
    // Start the bench WR and bench the starter: the bench always has room.
    expect(issuesFor(after(['wr2', { player: 'wr' }]))).toEqual([])
  })

  it('blocks starting an IR player in a full slot while the starter goes to IR', () => {
    // The worker would send the starter to IR before the IR player can leave for the full slot.
    const out = { ...players, wr: { ...players.wr, injury_status: 'OUT' } }
    const placement = after(['ir', { player: 'wr' }])
    expect(lineupIssues(slots, baseline, placement, out, limits)).toEqual([{
      level: 'error', at: 'ir',
      text: 'Starting Receiver would reach IR before Injured Receiver leaves it, so IR would briefly hold too many players. Activate Injured Receiver to the bench first (Activate from IR pairs a bench player for the IR spot), then start them.',
    }])
  })

  it('allows an activation to the bench paired with a bench player going to IR', () => {
    const placement = after(['ir', { zone: 'bench' }], ['out', { zone: 'ir' }])
    expect(issuesFor(placement)).toEqual([])
  })

  it('blocks a move into a flex slot the worker can\'t address', () => {
    const withOp: LineupRosterResponse = { ...roster, lineup_slot_counts: { ...roster.lineup_slot_counts, OP: 1 } }
    const opSlots = startingSlots(withOp)
    const opBaseline = baselinePlacement(withOp, opSlots)
    const placement = applyMove(opBaseline, 'wr2', { zone: 'starter', slot: 'OP#0' })!
    expect(lineupIssues(opSlots, opBaseline, placement, players, limits)).toEqual([
      { level: 'error', at: 'OP#0', text: "The OP slot can't be set from here yet. Make this move in the ESPN app." },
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

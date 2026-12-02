import { describe, expect, it } from 'vitest'
import type { LineupRosterResponse } from '../api/types'
import {
  applyMove, baselinePlacement, hintStep, lineupInstructions, replaySteps, stagedChanges, startingSlots, stepBetween,
  type Placement, type Step,
} from './lineupModel'
import { lineupPlayer } from './lineupFixtures'

const roster = (): LineupRosterResponse => ({
  starters: [
    lineupPlayer('rb1', 'First Back', 'RB', 'RB'),
    lineupPlayer('rb2', 'Second Back', 'RB', 'RB'),
    lineupPlayer('wr1', 'First Receiver', 'WR', 'WR'),
    lineupPlayer('flex', 'Flex Receiver', 'WR', 'RB/WR/TE'),
  ],
  bench: [
    lineupPlayer('rb3', 'Bench Back', 'RB', 'BE'),
    lineupPlayer('te', 'Bench End', 'TE', 'BE'),
    lineupPlayer('hurt', 'Hurt Back', 'RB', 'IR', { injury_status: 'OUT' }),
  ],
  lineup_slot_counts: { RB: 2, WR: 2, 'RB/WR/TE': 1, BE: 3, IR: 1, OP: 0 },
})

function setup() {
  const r = roster()
  const slots = startingSlots(r)
  const baseline = baselinePlacement(r, slots)
  const players = Object.fromEntries([...r.starters, ...r.bench].map((line) => [line.player_id, line]))
  const changes = (placement: Placement) => stagedChanges(baseline, placement, players, slots)
  return { slots, baseline, changes, players }
}

describe('startingSlots', () => {
  it('lists every fielded slot from the counts in slot order, empty ones included', () => {
    expect(startingSlots(roster()).map((slot) => slot.key)).toEqual(['RB#0', 'RB#1', 'WR#0', 'WR#1', 'RB/WR/TE#0'])
  })

  it('falls back to the starters\' own slots when counts are unsynced', () => {
    expect(startingSlots({ ...roster(), lineup_slot_counts: null }).map((slot) => slot.key))
      .toEqual(['RB#0', 'RB#1', 'WR#0', 'RB/WR/TE#0'])
  })
})

describe('applyMove', () => {
  it('trades places when a player is dropped on another', () => {
    const { baseline } = setup()
    const next = applyMove(baseline, 'rb3', { player: 'rb1' })!
    expect(next.rb3).toEqual({ zone: 'starter', slot: 'RB#0' })
    expect(next.rb1).toEqual({ zone: 'bench' })
  })

  it('fills an empty slot without moving anyone else', () => {
    const { baseline } = setup()
    expect(applyMove(baseline, 'te', { zone: 'starter', slot: 'WR#1' })!.te).toEqual({ zone: 'starter', slot: 'WR#1' })
  })

  it('returns null for a move that changes nothing', () => {
    const { baseline } = setup()
    expect(applyMove(baseline, 'rb3', { zone: 'bench' })).toBeNull()
    expect(applyMove(baseline, 'rb3', { player: 'te' })).toBeNull()
    expect(applyMove(baseline, 'rb1', { player: 'rb1' })).toBeNull()
  })
})

describe('stagedChanges and lineupInstructions', () => {
  it('submits one entry per moved player by ESPN id, with flex sent as FLEX', () => {
    const { slots, baseline, changes } = setup()
    const placement = applyMove(baseline, 'te', { player: 'flex' })!
    const staged = changes(placement)
    expect(staged.map((change) => change.text)).toEqual(['Start Bench End at FLEX', 'Bench Flex Receiver'])
    expect(lineupInstructions(staged, slots)).toEqual([
      { kind: 'move', player_id: 'espn-te', player_name: 'Bench End', slot: 'FLEX' },
      { kind: 'move', player_id: 'espn-flex', player_name: 'Flex Receiver', slot: 'BENCH' },
    ])
  })

  it('sends a FLEX to FLEX move unchanged, and a WR moving out of FLEX by its WR slot', () => {
    const { slots, baseline, changes } = setup()
    const placement = applyMove(baseline, 'flex', { zone: 'starter', slot: 'WR#1' })!
    expect(lineupInstructions(changes(placement), slots)).toEqual([
      { kind: 'move', player_id: 'espn-flex', player_name: 'Flex Receiver', slot: 'WR' },
    ])
    const back = applyMove(placement, 'flex', { zone: 'starter', slot: 'RB/WR/TE#0' })!
    expect(changes(back)).toEqual([])
  })

  it('submits nothing for a player moved and moved back', () => {
    const { baseline, changes } = setup()
    const moved = applyMove(baseline, 'rb3', { player: 'rb1' })!
    expect(changes(applyMove(moved, 'rb1', { player: 'rb3' })!)).toEqual([])
  })

  it('ignores two starters trading identical slots, which is no change on ESPN', () => {
    const { baseline, changes } = setup()
    expect(changes(applyMove(baseline, 'rb1', { player: 'rb2' })!)).toEqual([])
  })

  it('sends IR moves and activations as their own kinds', () => {
    const { slots, baseline, changes } = setup()
    let placement = applyMove(baseline, 'hurt', { zone: 'bench' })!
    placement = applyMove(placement, 'rb3', { zone: 'ir' })!
    const staged = changes(placement)
    expect(staged.map((change) => change.text)).toEqual(['Activate Hurt Back from IR to the bench', 'Move Bench Back to IR'])
    expect(lineupInstructions(staged, slots)).toEqual([
      { kind: 'activate_ir', player_id: 'espn-hurt', player_name: 'Hurt Back', slot: 'BENCH' },
      { kind: 'ir', player_id: 'espn-rb3', player_name: 'Bench Back', slot: 'IR' },
    ])
  })

  it('activates straight into a starting slot', () => {
    const { slots, baseline, changes } = setup()
    const staged = changes(applyMove(baseline, 'hurt', { player: 'rb1' })!)
    expect(staged[0].text).toBe('Activate Hurt Back from IR and start at RB')
    expect(lineupInstructions(staged, slots)[0]).toEqual({ kind: 'activate_ir', player_id: 'espn-hurt', player_name: 'Hurt Back', slot: 'RB' })
  })
})

describe('replaySteps', () => {
  const swap: Step = [{ player: 'rb3', to: { zone: 'starter', slot: 'RB#0' } }, { player: 'rb1', to: { zone: 'bench' } }]

  it('replays a step saved as end spots', () => {
    const { slots, baseline } = setup()
    const { applied, placement } = replaySteps(baseline, [swap], slots)
    expect(applied).toEqual([swap])
    expect(placement.rb3).toEqual({ zone: 'starter', slot: 'RB#0' })
    expect(placement.rb1).toEqual({ zone: 'bench' })
  })

  it('skips a step that no longer applies instead of half-applying it', () => {
    const { slots, baseline } = setup()
    const { applied } = replaySteps(baseline, [[{ player: 'gone', to: { zone: 'bench' } }], swap], slots)
    expect(applied).toEqual([swap])
  })

  it('drops a step ESPN already matches instead of staging its reverse', () => {
    // The same swap made in the ESPN app, then the roster reloaded.
    const r = roster()
    const done: LineupRosterResponse = {
      ...r,
      starters: r.starters.map((line) => (line.player_id === 'rb1' ? { ...r.bench[0], slot: 'RB' } : line)),
      bench: [{ ...r.starters[0], slot: 'BE' }, ...r.bench.slice(1)],
    }
    const slots = startingSlots(done)
    const baseline = baselinePlacement(done, slots)
    const { applied, placement } = replaySteps(baseline, [swap], slots)
    expect(applied).toEqual([])
    expect(placement).toEqual(baseline)
  })

  it('drops a step naming a starting slot the league no longer fields', () => {
    const { slots, baseline } = setup()
    const { applied } = replaySteps(baseline, [[{ player: 'rb3', to: { zone: 'starter', slot: 'OP#0' } }]], slots)
    expect(applied).toEqual([])
  })
})

describe('stepBetween', () => {
  it('records where each moved player ends up', () => {
    const { baseline } = setup()
    expect(stepBetween(baseline, applyMove(baseline, 'rb3', { player: 'rb1' })!)).toEqual([
      { player: 'rb1', to: { zone: 'bench' } },
      { player: 'rb3', to: { zone: 'starter', slot: 'RB#0' } },
    ])
  })
})

describe('hintStep', () => {
  it('stages a chain: the displaced starter shifts, then the add takes the dropped starter\'s place', () => {
    const { slots, baseline, players, changes } = setup()
    // Bench the WR and start the TE in FLEX, moving the flex WR into the WR slot.
    const step = hintStep({ moves: [{ player: players.flex, slot: 'WR' }] }, players.wr1, players.te, baseline, slots)
    expect(step).not.toBeNull()
    const { placement } = replaySteps(baseline, [step!], slots)
    expect(changes(placement).map((change) => change.text)).toEqual([
      'Start Bench End at FLEX', 'Move Flex Receiver from FLEX to WR', 'Bench First Receiver',
    ])
  })

  it('stages a plain hint as the add trading places with the dropped starter', () => {
    const { slots, baseline, players, changes } = setup()
    const step = hintStep({ moves: [] }, players.rb1, players.rb3, baseline, slots)!
    expect(changes(replaySteps(baseline, [step], slots).placement).map((change) => change.text))
      .toEqual(['Start Bench Back at RB', 'Bench First Back'])
  })
})

import { describe, expect, it } from 'vitest'
import { availability, isDepthOnly, weekRange } from './waiverFormat'
import { depthOnlyRec, outRec, swapRec } from './fixtures'

describe('weekRange', () => {
  it('names one week or a span', () => {
    expect(weekRange([7])).toBe('Wk 7')
    expect(weekRange([7, 8, 9, 10])).toBe('Wk 7–10')
  })
})

describe('isDepthOnly', () => {
  it('is true when VORP is up but no scored week changes the lineup', () => {
    expect(isDepthOnly(depthOnlyRec)).toBe(true)
    // Unscored weeks don't count either way.
    expect(isDepthOnly({ ...depthOnlyRec, weekly_lineup_gains: [{ week: 7, delta: null }, { week: 8, delta: 0.04 }] })).toBe(true)
  })
  it('is false when the lineup changes, VORP is flat or negative, or nothing was scored', () => {
    expect(isDepthOnly(swapRec)).toBe(false)
    expect(isDepthOnly({ ...depthOnlyRec, vorp_delta: 0.04 })).toBe(false)
    expect(isDepthOnly({ ...depthOnlyRec, vorp_delta: -1 })).toBe(false)
    expect(isDepthOnly({ ...depthOnlyRec, weekly_lineup_gains: [{ week: 7, delta: null }] })).toBe(false)
    expect(isDepthOnly({ ...depthOnlyRec, weekly_lineup_gains: null })).toBe(false)
  })
})

describe('availability', () => {
  it('says Out for an injury that keeps him out, or a bye in the viewed week', () => {
    expect(availability(outRec.free_agent, 7)).toEqual({ kind: 'out', reason: 'Tavon Bell is listed Out' })
    expect(availability({ ...outRec.free_agent, injury_status: 'INJURY_RESERVE' }, 7)?.reason).toBe('Tavon Bell is listed on IR')
    expect(availability({ ...swapRec.free_agent, bye_week: 7 }, 7)).toEqual({ kind: 'out', reason: 'Rory Dalton is on bye' })
  })
  it('keeps Doubtful softer than Out', () => {
    expect(availability({ ...swapRec.free_agent, injury_status: 'DOUBTFUL' }, 7)).toEqual({ kind: 'doubtful', reason: 'Rory Dalton is listed Doubtful' })
  })
  it('is null for a playable player, a questionable tag or an unknown week', () => {
    expect(availability(swapRec.free_agent, 7)).toBeNull()
    expect(availability({ ...swapRec.free_agent, injury_status: 'QUESTIONABLE' }, 7)).toBeNull()
    expect(availability({ ...swapRec.free_agent, bye_week: 7 }, null)).toBeNull()
  })
})

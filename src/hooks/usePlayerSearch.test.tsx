import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { searchPlayers } from '../api/client'
import type { PlayerSearchResult } from '../api/types'
import { usePlayerSearch } from './usePlayerSearch'

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  searchPlayers: vi.fn(),
}))

function player(id: string): PlayerSearchResult {
  return {
    player_id: id,
    espn_id: id,
    name: `Player ${id}`,
    position: 'RB',
    team: 'KC',
    injury_status: null,
    vorp_score: null,
    projected_points: null,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(searchPlayers).mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('waits for two characters and 250 ms before searching', async () => {
  const found = player('sam')
  vi.mocked(searchPlayers).mockResolvedValue([found])
  const { result } = renderHook(() => usePlayerSearch())

  act(() => result.current.setQuery('s'))
  await advance(250)
  expect(searchPlayers).not.toHaveBeenCalled()

  act(() => result.current.setQuery('sa'))
  await advance(249)
  expect(searchPlayers).not.toHaveBeenCalled()

  await advance(1)
  expect(searchPlayers).toHaveBeenCalledWith('sa')
  await advance(0)
  await advance(0)
  expect(result.current.results).toEqual([found])
})

it('never shows results from an older query while a newer one is pending', async () => {
  const older = deferred<PlayerSearchResult[]>()
  const newer = deferred<PlayerSearchResult[]>()
  vi.mocked(searchPlayers).mockImplementation((query) => (query === 'sam' ? older.promise : newer.promise))
  const { result } = renderHook(() => usePlayerSearch())

  act(() => result.current.setQuery('sam'))
  await advance(250)
  expect(searchPlayers).toHaveBeenCalledWith('sam')

  act(() => result.current.setQuery('sa'))
  expect(result.current.isSearching).toBe(true)
  expect(result.current.results).toEqual([])
  await advance(250)
  expect(searchPlayers).toHaveBeenCalledWith('sa')

  const fresh = player('new')
  newer.resolve([fresh])
  await advance(0)
  expect(result.current.results).toEqual([fresh])

  older.resolve([player('old')])
  await advance(0)
  expect(result.current.results).toEqual([fresh])
})

it('hides results while the debounce is still settling and on failure', async () => {
  const pending = deferred<PlayerSearchResult[]>()
  vi.mocked(searchPlayers).mockReturnValue(pending.promise)
  const { result } = renderHook(() => usePlayerSearch())

  act(() => result.current.setQuery('sa'))
  await advance(249)
  expect(result.current.isSearching).toBe(true)
  expect(result.current.results).toEqual([])

  await advance(1)
  pending.resolve([])
  await advance(0)
  expect(result.current.isSearching).toBe(false)
  expect(result.current.results).toEqual([])

  vi.mocked(searchPlayers).mockRejectedValueOnce(new Error('boom'))
  act(() => result.current.setQuery('sam'))
  await advance(250)
  await advance(0)
  expect(result.current.isSearching).toBe(false)
  expect(result.current.results).toEqual([])
})

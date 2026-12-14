import { afterEach, expect, it } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useGuardedAction } from './useGuardedAction'

afterEach(cleanup)

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

it('rejects a second run while the first is in flight and clears busy afterwards', async () => {
  const { result } = renderHook(() => useGuardedAction())
  const first = deferred()
  let calls = 0
  let pending!: Promise<unknown>
  act(() => {
    pending = result.current.run(async () => {
      calls += 1
      await first.promise
    })
  })
  expect(result.current.busy).toBe(true)
  await act(async () => {
    await result.current.run(async () => {
      calls += 1
    })
  })
  expect(calls).toBe(1)
  await act(async () => {
    first.resolve()
    await pending
  })
  expect(result.current.busy).toBe(false)
})

it('releases the lock when the action throws', async () => {
  const { result } = renderHook(() => useGuardedAction())
  await act(async () => {
    await result.current.run(async () => {
      throw new Error('boom')
    }).catch(() => undefined)
  })
  expect(result.current.busy).toBe(false)
  expect(result.current.begin()).toBe(true)
})

it('reports inactive after unmount', () => {
  const { result, unmount } = renderHook(() => useGuardedAction())
  expect(result.current.isActive()).toBe(true)
  unmount()
  expect(result.current.isActive()).toBe(false)
})

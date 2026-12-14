import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Guards an async action against double submission. The lock is a ref so a second click in the
 * same tick is rejected before React re-renders; `busy` is the state that disables the UI.
 *
 * `isActive` is false once the owner unmounts, so a late result can skip state updates while
 * the action itself still finishes (a request that was sent cannot be cancelled).
 */
export function useGuardedAction() {
  const lock = useRef(false)
  const active = useRef(true)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const isActive = useCallback(() => active.current, [])
  /** Takes the lock and marks busy, or returns false if an action is already running. */
  const begin = useCallback(() => {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    return true
  }, [])
  /** Releases the lock and clears busy while the owner is still mounted. */
  const end = useCallback(() => {
    lock.current = false
    if (active.current) setBusy(false)
  }, [])
  /** Runs `action` under the lock; returns undefined without running it while locked. */
  const run = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
      if (!begin()) return undefined
      try {
        return await action()
      } finally {
        end()
      }
    },
    [begin, end],
  )
  return { busy, isActive, begin, end, run }
}

import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { searchPlayers } from '../api/client'
import { queryClient } from '../api/queryClient'
import type { PlayerSearchResult } from '../api/types'

const DEBOUNCE_MS = 250
const MIN_QUERY_LENGTH = 2

interface PlayerSearch {
  query: string
  setQuery: (query: string) => void
  results: PlayerSearchResult[]
  isSearching: boolean
}

/** Debounced player lookup. Results stay tied to the debounced term so a slow response for an
 * older query can never replace the results for what the user has typed since. */
export function usePlayerSearch(): PlayerSearch {
  const [query, setQuery] = useState('')
  const trimmed = query.trim()
  const [debounced, setDebounced] = useState(trimmed)

  useEffect(() => {
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setDebounced(trimmed)
      return
    }
    const timer = setTimeout(() => setDebounced(trimmed), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [trimmed])

  const enabled = debounced.length >= MIN_QUERY_LENGTH
  const search = useQuery(
    {
      queryKey: ['player-search', debounced],
      queryFn: () => searchPlayers(debounced),
      enabled,
    },
    queryClient,
  )

  const settled = trimmed.length >= MIN_QUERY_LENGTH && trimmed === debounced
  const isSearching = trimmed.length >= MIN_QUERY_LENGTH && (!settled || search.isFetching)
  const results = settled && !search.isError ? (search.data ?? []) : []
  return { query, setQuery, results, isSearching }
}

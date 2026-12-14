import { useQuery } from '@tanstack/react-query'
import { getPlayerNews } from '../../api/client'
import { queryClient } from '../../api/queryClient'
import { SkeletonRegion, TextSkeleton } from '../skeletons'
import { NewsItemRow } from './NewsItemRow'
import { ErrorAlert } from '../ui/ErrorAlert'
import { EmptyState } from '../ui/EmptyState'

export function PlayerNewsTab({ playerId }: { playerId: string }) {
  const query = useQuery({
    queryKey: ['player-news', playerId],
    queryFn: () => getPlayerNews(playerId),
  }, queryClient)

  if (query.error) return <ErrorAlert>Failed to load news: {String(query.error)}</ErrorAlert>
  if (!query.data) {
    return (
      <SkeletonRegion label="Loading news">
        <TextSkeleton lines={4} />
      </SkeletonRegion>
    )
  }
  if (query.data.length === 0) return <EmptyState>No news in the last 7 days.</EmptyState>
  return (
    <ul className="popover-news">
      {query.data.map((item) => <NewsItemRow key={item.id} item={item} />)}
    </ul>
  )
}

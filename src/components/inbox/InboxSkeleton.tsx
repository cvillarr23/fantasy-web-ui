import { Group, Skeleton } from '@mantine/core'
import { SkeletonRegion } from '../skeletons'

function OfferSkeleton() {
  return (
    <div className="inbox-offer">
      <Group gap="sm">
        <Skeleton circle height={36} />
        <Skeleton height={16} width={180} />
      </Group>
      <div className="inbox-offer-body">
        <Skeleton height={80} />
        <Skeleton height={80} />
        <Skeleton height={80} />
      </div>
      <Skeleton height={44} />
      <Skeleton height={40} />
    </div>
  )
}

/** Two offer cards' worth of placeholders, matching the card layout. */
export function InboxSkeleton() {
  return (
    <SkeletonRegion label="Loading incoming offers" className="inbox-offers">
      <OfferSkeleton />
      <OfferSkeleton />
    </SkeletonRegion>
  )
}

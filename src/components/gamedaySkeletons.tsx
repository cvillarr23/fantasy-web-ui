import { Skeleton } from '@mantine/core'
import { SkeletonRegion } from './skeletons'

/** The matchup summary while it loads: both teams' logos, names and totals. */
export function SummarySkeleton() {
  return (
    <SkeletonRegion label="Loading matchup">
      <div className="matchup-summary">
        {[0, 1].map((i) => (
          <div key={i} className="matchup-summary-team">
            <Skeleton height={40} width={40} radius={6} />
            <div>
              <Skeleton height={12} width={72} mb={6} />
              <Skeleton height={20} width={140} mb={6} />
              <Skeleton height={28} width={120} />
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  )
}

/** One team card while it loads. */
export function RailSkeleton({ label = 'Opponent' }: { label?: string }) {
  return (
    <SkeletonRegion label={`Loading ${label.toLowerCase()}`}>
      <section className="matchup-team-card">
        <header className="matchup-team-header">
          <Skeleton height={40} width={40} radius={6} />
          <div>
            <div className="matchup-team-label">{label}</div>
            <Skeleton height={20} width={140} mt={4} />
          </div>
        </header>
        {Array.from({ length: 9 }, (_, i) => <Skeleton key={i} height={18} my={12} />)}
      </section>
    </SkeletonRegion>
  )
}

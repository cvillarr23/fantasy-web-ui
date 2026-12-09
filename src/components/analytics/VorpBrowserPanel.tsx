import { Alert, Button, Group, Select, Skeleton, Stack, Text } from '@mantine/core'
import { SkeletonRegion, TableSkeleton } from '../skeletons'
import { EmptyState } from '../ui/EmptyState'
import { ErrorAlert } from '../ui/ErrorAlert'
import { Pager } from '../ui/Pager'
import { VorpTable } from './VorpTable'
import { MAX_WEEK, POSITIONS, ROW_LIMIT, weekList } from './vorpData'
import { VORP_PAGE_SIZE, type VorpBrowser } from './useVorpBrowser'

const ALL = 'all'
const WEEK_OPTIONS = [
  { value: ALL, label: 'All weeks' },
  ...Array.from({ length: MAX_WEEK }, (_, i) => ({ value: String(i + 1), label: `Week ${i + 1}` })),
]
const POSITION_OPTIONS = [{ value: '', label: 'All' }, ...POSITIONS]
const WEEK_HEADERS = ['Player', 'Team', 'Projected', 'Actual', 'VORP']
const SEASON_HEADERS = ['Player', 'Team', 'Weeks', 'Season VORP']

function VorpSkeleton({ cards, headers }: { cards: boolean; headers: string[] }) {
  if (!cards) return <TableSkeleton label="Loading VORP data" columns={headers.length} rows={12} headers={headers} />
  return (
    <SkeletonRegion label="Loading VORP data" className="vorp-cards">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="vorp-card">
          <Skeleton height={18} width="60%" />
          <Skeleton height={12} width="30%" />
          <Skeleton height={30} width="70%" />
        </div>
      ))}
    </SkeletonRegion>
  )
}

interface Props {
  browser: VorpBrowser
  /** One card per player instead of a table, for phones. */
  cards: boolean
}

export function VorpBrowserPanel({ browser, cards }: Props) {
  const { week, allWeeks, position, rows, pageRows, offset, error, pending, updating, failedWeeks, truncatedWeeks } = browser
  const selection = allWeeks ? 'this season' : `week ${week}`
  const scope = position ? `${position} players` : 'players'
  const stale = Boolean(error && rows)

  return (
    <section aria-label="VORP browser" className="vorp-browser">
      <Stack gap="md">
        <Group gap="md" align="end">
          <Select label="Week" w={140} allowDeselect={false} data={WEEK_OPTIONS}
            value={allWeeks ? ALL : week ? String(week) : null} placeholder="Select week"
            onChange={(value) => value && browser.setWeek(value === ALL ? 'all' : Number(value))} />
          <Select label="Position" w={140} allowDeselect={false} data={POSITION_OPTIONS}
            value={position ?? ''} onChange={(value) => browser.setPosition(value || undefined)} />
        </Group>
        {error && (
          <ErrorAlert onRetry={browser.refetch}>
            {stale ? `Could not refresh VORP. Showing the last data loaded. ${error}` : `Couldn't load VORP for ${selection}. ${error}`}
          </ErrorAlert>
        )}
        {rows && failedWeeks.length > 0 && (
          <Alert color="yellow">
            {weekList(failedWeeks)} could not be loaded; totals leave {failedWeeks.length === 1 ? 'it' : 'them'} out.
            <Button variant="subtle" onClick={browser.refetch}>Retry</Button>
          </Alert>
        )}
        {rows && rows.length > 0 && truncatedWeeks.length > 0 && (
          <Text size="sm" c="dimmed">
            {allWeeks
              ? `${weekList(truncatedWeeks)} hit the ${ROW_LIMIT}-player limit, so the totals leave out their lowest-VORP players.`
              : `Showing the top ${ROW_LIMIT} players by VORP; the rest are left out, so sorting by Projected or Actual covers only these.`}
          </Text>
        )}
        {pending && !error && <VorpSkeleton cards={cards} headers={allWeeks ? SEASON_HEADERS : WEEK_HEADERS} />}
        {rows && rows.length === 0 && !error && (
          <EmptyState tone="alert">
            No {scope} valued for {selection} yet. VORP appears after the weekly projections run.
          </EmptyState>
        )}
        {rows && pageRows && rows.length > 0 && (
          <>
            <div aria-busy={updating || undefined}>
              <VorpTable rows={pageRows} firstRank={offset + 1} allWeeks={allWeeks} sort={browser.sort}
                onSort={browser.toggleSort} cards={cards} dimmed={stale || updating} />
            </div>
            <Pager
              summary={`${offset + 1}–${Math.min(offset + VORP_PAGE_SIZE, rows.length)} of ${rows.length} ${scope}`}
              previousDisabled={offset === 0}
              nextDisabled={offset + VORP_PAGE_SIZE >= rows.length}
              onPrevious={() => browser.setOffset(Math.max(0, offset - VORP_PAGE_SIZE))}
              onNext={() => browser.setOffset(offset + VORP_PAGE_SIZE)}
              buttonVariant="default"
            />
          </>
        )}
      </Stack>
    </section>
  )
}

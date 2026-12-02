import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { mockFetch, type MockRoute } from '../../.storybook/mockFetch'
import type { MatchupResponse } from '../api/types'
import { queryClient } from '../api/queryClient'
import { matchupQuery } from '../api/weekReads'
import { DraftConfigContext } from '../hooks/useDraftConfig'
import { GamedayPage } from './GamedayPage'
import {
  lineupByeOutlook, lineupConfig, lineupDeficits, lineupRoster, lineupTeamNames, lineupTradeCandidates, lineupWaivers,
} from './lineupFixtures'
import { matchupFixture } from './matchup/fixtures'
import { liveFeedFixture, liveMatchupFixture } from './matchup/liveFixtures'

const MATCHUP = /^\/v1\/matchup\?/
const ROSTER = /\/v1\/matchup\/roster/
const SCOREBOARD = /\/v1\/matchup\/scoreboard/

/** The fixtures' matchup, moved to the lineup fixtures' week. */
const weekNine = (matchup: MatchupResponse = matchupFixture()): MatchupResponse => ({ ...matchup, week: 9 })

/** Every read the page makes; a story puts the ones it changes first. */
function routes(overrides: MockRoute[] = []): MockRoute[] {
  return [
    ...overrides,
    { path: ROSTER, body: lineupRoster },
    { path: MATCHUP, body: weekNine() },
    { path: /\/v1\/matchup\/feed/, body: { items: [], next_before: null } },
    { path: SCOREBOARD, body: { season: 2026, week: 9, matchups: [] } },
    { path: /\/v1\/roster\/deficits/, body: lineupDeficits },
    { path: /\/v1\/roster\/bye-outlook/, body: lineupByeOutlook },
    { path: /\/v1\/waiver\/recommendations/, body: lineupWaivers },
    { path: /\/v1\/trade\/candidates/, body: { items: lineupTradeCandidates } },
    { path: /\/v1\/league\/current-week/, body: { week: 9 } },
    { path: /\/v1\/league\/teams/, body: lineupTeamNames },
    { path: /\/v1\/news\/recent/, body: { has_news_24h: {} } },
  ]
}

const meta = {
  title: 'Pages/Gameday', component: GamedayPage,
  parameters: { route: '/gameday?week=9', layout: 'fullscreen' },
  decorators: [Story => (
    <DraftConfigContext.Provider value={{ config: lineupConfig, loading: false, saveConfig: fn(), setConfig: fn() }}>
      <Story />
    </DraftConfigContext.Provider>
  )],
  beforeEach: () => {
    sessionStorage.clear()
    mockFetch(routes())
  },
} satisfies Meta<typeof GamedayPage>
export default meta
type Story = StoryObj<typeof meta>

/** Summary, then our lineup beside the opponent's starters; pills count what needs attention. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Gameday' })).toBeVisible()
    await expect(await canvas.findByRole('region', { name: 'Matchup summary' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: '1 suggested move' })).toBeVisible()
    await expect(canvas.getByRole('complementary', { name: 'Opponent' })).toBeVisible()
    await expect(await canvas.findByRole('heading', { name: 'Set your lineup' })).toBeVisible()
  },
}

/** Games under way: actual points, the live feed and the games panel. */
export const Live: Story = {
  beforeEach: () => mockFetch(routes([
    { path: MATCHUP, body: weekNine(liveMatchupFixture('sunday')) },
    { path: /\/v1\/matchup\/feed/, body: liveFeedFixture('sunday') },
  ])),
  play: async ({ canvas }) => {
    const live = (await canvas.findByText('Live feed and games', { selector: 'summary' })).closest('details')!
    await userEvent.click(within(live).getByText('Live feed and games'))
    await expect(live).toHaveAttribute('open')
  },
}

/** A suggestion is staged, read back above Submit, and Submit waits for the confirmation. */
export const StagedMoves: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Start / }))
    await expect(await canvas.findByRole('region', { name: 'Review before submitting · 2 moves' })).toBeVisible()
    const submit = canvas.getByRole('button', { name: 'Submit lineup changes' })
    await expect(submit).toBeDisabled()
    await userEvent.click(canvas.getByRole('checkbox', { name: /ready to change my live ESPN lineup/ }))
    await expect(submit).toBeEnabled()
  },
}

/** Tap a player, then where he goes: the bar says who is moving until he lands. */
export const TapToMove: Story = {
  play: async ({ canvas }) => {
    const card = (name: string) => canvas.findByText(name).then((el) => el.closest('.player-card') as HTMLElement)
    await userEvent.click(await card('Sample Second Runner'))
    await expect(await canvas.findByText(/Moving/)).toHaveTextContent('Moving Sample Second Runner')
    await userEvent.click(await card('Sample Runner'))
    const review = await canvas.findByRole('region', { name: 'Review before submitting · 2 moves' })
    await expect(within(review).getByText('Start Sample Second Runner at RB')).toBeVisible()
  },
}

// A staged lineup with two problems: a RB in the WR slot and a healthy receiver on IR.
const invalidDraft = () => sessionStorage.setItem('fantasy.lineup-draft:123:7:2026:9', JSON.stringify({
  version: 3,
  steps: [
    [{ player: 'rb2', to: { zone: 'starter', slot: 'WR#0' } }, { player: 'wr', to: { zone: 'bench' } }],
    [{ player: 'wr2', to: { zone: 'ir' } }],
  ],
}))

/** Moves that break a rule show on their rows, in a pill and above Submit, which stays off. */
export const InvalidLineup: Story = {
  beforeEach: invalidDraft,
  play: async ({ canvas, canvasElement }) => {
    const problems = await canvas.findByRole('group', { name: '2 lineup problems' })
    await expect(within(problems).getByText("Sample Second Runner is a RB and can't fill the WR slot.")).toBeVisible()
    await expect(within(problems).getByRole('button', { name: 'Undo last move' })).toBeEnabled()
    await expect(canvas.getByRole('button', { name: 'Submit lineup changes' })).toBeDisabled()
    await expect(canvas.getByRole('checkbox', { name: /ready to change my live ESPN lineup/ })).toBeDisabled()
    await userEvent.click(await canvas.findByRole('link', { name: '2 lineup problems' }))
    const flagged = canvasElement.querySelector<HTMLElement>('.lineup-slot[data-flags~="err"]')!
    await waitFor(() => expect(flagged.dataset.flash).toBe('true'))
  },
}

/** The invalid lineup on a phone. */
export const InvalidLineupPhone: Story = {
  ...InvalidLineup,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
}

// Two recent submits: one still queued (its players are locked), one ESPN refused.
const SUBMITTED_KEY = 'fantasy.lineup-submitted:123:7:2026:9'
const submittedBatches = [
  {
    trackingId: 'story-queued',
    lines: ['Start Sample Second Runner at RB', 'Bench Sample Runner'],
    moves: [
      { player: 'rb2', to: { zone: 'starter', slot: 'RB#0' }, line: 'Start Sample Second Runner at RB' },
      { player: 'rb', to: { zone: 'bench' }, line: 'Bench Sample Runner' },
    ],
    submittedAt: new Date(Date.now() - 2 * 60_000).toISOString(),
  },
  {
    trackingId: 'story-refused',
    lines: ['Start Sample Backup Receiver at WR', 'Bench Sample Receiver'],
    moves: [
      { player: 'wr2', to: { zone: 'starter', slot: 'WR#0' }, line: 'Start Sample Backup Receiver at WR' },
      { player: 'wr', to: { zone: 'bench' }, line: 'Bench Sample Receiver' },
    ],
    submittedAt: new Date(Date.now() - 9 * 60_000).toISOString(),
  },
]
const activityAction = (id: string, execution: string, evidence: Record<string, unknown> = {}) => ({
  id, title: 'lineup updates', kind: 'lineup_updates', execution, outcome: 'unknown', created_at: '', updated_at: '',
  attempts: 1, unread: false, payload: {}, evidence,
})

/** Submits waiting on ESPN lock their players; a refused one shows ESPN's reason with Retry. */
export const MovesPending: Story = {
  beforeEach: () => {
    localStorage.setItem(SUBMITTED_KEY, JSON.stringify(submittedBatches))
    mockFetch(routes([
      { path: /\/v1\/activity\/actions\/story-queued/, body: activityAction('story-queued', 'queued') },
      {
        path: /\/v1\/activity\/actions\/story-refused/,
        body: activityAction('story-refused', 'failed', {
          message: 'Swap #1: player 902 (add, Sample Backup Receiver) is locked by ESPN (their game has started) and cannot be moved.',
          permanent: true,
        }),
      },
    ]))
    return () => localStorage.removeItem(SUBMITTED_KEY)
  },
  play: async ({ canvas, canvasElement }) => {
    const card = within(await canvas.findByRole('region', { name: 'Submitted moves' }))
    await expect(await card.findByText('Queued')).toBeVisible()
    await expect(await card.findByText('Refused')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Retry' })).toBeEnabled()
    await expect((await canvas.findAllByText(/Pending: waiting on ESPN/)).length).toBe(2)
    await userEvent.click(await canvas.findByRole('link', { name: '2 moves waiting on ESPN' }))
    const flagged = canvasElement.querySelector<HTMLElement>('[data-flags~="pending"]')!
    await waitFor(() => expect(flagged.dataset.flash).toBe('true'))
  },
}

/** The pending state on a phone. */
export const MovesPendingPhone: Story = {
  ...MovesPending,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
}

/** A pill scrolls to the rows it counts and flashes them. */
export const JumpFromPill: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole('link', { name: '1 injured starter' }))
    const flagged = canvasElement.querySelector<HTMLElement>('[data-flags~="injured"]')!
    await waitFor(() => expect(flagged.dataset.flash).toBe('true'))
  },
}

export const Loading: Story = {
  beforeEach: () => mockFetch(routes([
    { path: ROSTER, delay: 'never' },
    { path: MATCHUP, delay: 'never' },
    { path: /\/v1\/roster\/deficits/, delay: 'never' },
  ])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('status', { name: 'Loading matchup' })).toBeVisible()
    await expect(canvas.getByRole('status', { name: 'Loading opponent' })).toBeVisible()
    await expect(canvas.getByText('… lineup checks')).toBeVisible()
  },
}

/** The matchup fails; the lineup still works and the opponent column offers Retry. */
export const MatchupError: Story = {
  beforeEach: () => mockFetch(routes([{ path: MATCHUP, status: 500, body: { detail: 'ESPN request timed out' } }])),
  play: async ({ canvas }) => {
    const rail = within(canvas.getByRole('complementary', { name: 'Opponent' }))
    await expect(await rail.findByText(/Couldn't load the matchup/)).toBeVisible()
    await expect(rail.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(await canvas.findByRole('heading', { name: 'Set your lineup' })).toBeVisible()
  },
}

/** Our team has no opponent this week; the lineup can still be set. */
export const Bye: Story = {
  beforeEach: () => mockFetch(routes([
    { path: MATCHUP, status: 404, body: { detail: 'No matchup' } },
    { path: SCOREBOARD, body: { season: 2026, week: 9, matchups: [{ home: { team_id: '7', name: 'Sample Team', logo_url: '', score: 0, projected: null }, away: null }] } },
  ])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Bye week: no opponent in week 9/)).toBeVisible()
    await expect(canvas.getByText('Week 9 · bye week')).toBeVisible()
    await expect(await canvas.findByRole('heading', { name: 'Set your lineup' })).toBeVisible()
  },
}

/** A week outside the season: no matchup and no roster. */
export const Empty: Story = {
  beforeEach: () => mockFetch(routes([
    { path: MATCHUP, status: 404, body: { detail: 'No matchup' } },
    { path: ROSTER, body: { starters: [], bench: [] } },
  ])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/No matchup in week 9/)).toBeVisible()
    await expect(await canvas.findByText(/No roster for week 9 yet/)).toBeVisible()
  },
}

/** The cached matchup is old, the refresh fails, and the last data stays on screen under an error. */
export const Stale: Story = {
  beforeEach: () => {
    queryClient.setQueryData(matchupQuery(lineupConfig, 9).queryKey, weekNine(), { updatedAt: Date.now() - 10 * 60_000 })
    mockFetch(routes([{ path: MATCHUP, status: 502, body: { detail: 'Could not reach ESPN' } }]))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Could not refresh this matchup/)).toBeVisible()
    await expect(canvas.getAllByText('Waiver Wolves').length).toBeGreaterThan(0)
  },
}

/** Phones show one column at a time, switched with the segmented control. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: 'Set your lineup' })).toBeVisible()
    // The hidden column is display: none, so it is out of the accessibility tree too.
    await expect(canvas.queryByRole('complementary', { name: 'Opponent' })).toBeNull()
    await userEvent.click(await canvas.findByText(/^Opponent · /))
    await expect(await canvas.findByRole('complementary', { name: 'Opponent' })).toBeVisible()
    await expect(canvas.queryByRole('heading', { name: 'Set your lineup' })).toBeNull()
  },
}

const scoreboardWithTeams = {
  season: 2026, week: 9,
  matchups: [{
    home: { team_id: '3', name: 'Gridiron Gang', logo_url: '', score: 62.4, projected: 118.2 },
    away: { team_id: '4', name: 'Waiver Wolves', logo_url: '', score: 48.1, projected: 109.6 },
  }],
}

/** Another team's matchup from a Scoreboard card: read-only, Home and Away, no lineup tools. */
export const OtherTeam: Story = {
  parameters: { route: '/gameday?week=9&team=3' },
  beforeEach: () => mockFetch(routes([{ path: SCOREBOARD, body: scoreboardWithTeams }])),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('region', { name: 'Home: Gridiron Gang' })).toBeVisible()
    await expect(canvas.getByRole('region', { name: 'Away: Waiver Wolves' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Back to your matchup' })).toHaveAttribute('href', '/gameday?week=9')
    await expect(canvas.queryByRole('heading', { name: 'Set your lineup' })).toBeNull()
  },
}

export const OtherTeamPhone: Story = {
  ...OtherTeam,
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  parameters: { route: '/gameday?week=9&team=3', viewport: { defaultViewport: 'mobile1' } },
}

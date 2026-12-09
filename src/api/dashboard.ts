import { request } from './client'
import type { EspnOwnership } from './types'
export interface ActivityAction {
  id: string
  title: string
  kind: string
  execution: string
  outcome: string
  created_at: string
  updated_at: string
  attempts: number
  unread: boolean
  payload: Record<string, unknown>
  evidence: Record<string, unknown>
  /** The worker could not tell whether ESPN applied it. List rows carry only IR-hold events,
   * so core reports this flag on each row; older cores omit it. */
  manual_verification_required?: boolean
  events?: { id: number; stage: string; detail: Record<string, unknown>; created_at: string }[]
  sessions?: { id: string; title: string; status: string }[]
}
export interface LlmSession {
  id: string
  title: string
  status: string
  action_id?: string
  updated_at: string
  content?: { role: string; content: unknown }[]
}
export interface LeagueRow {
  rank: number
  id: string
  name: string
  position?: string
  team?: string
  owner?: string
  points: number | null
  projected?: number | null
  wins?: number
  losses?: number
  ties?: number
  points_against?: number
}
export interface LeagueResponse {
  items: LeagueRow[]
  total: number
  updated_at: string
  coverage?: string
  scoring?: string
}
export interface MovePlayer {
  espn_id: string
  name: string
  position: string
  pro_team: string
  injury_status: string | null
  // NFL bye week; null when core couldn't read the NFL schedule.
  bye_week?: number | null
  net_vorp?: number
  slot?: string
  // ESPN team currently rostering the player; null for free agents.
  on_team_id?: string | null
  // TODO(cvillarr23/fantasy-core-pipeline#486): core adds these three to move-preview.
  /** The player's projected fantasy points for the week; absent until core serves it. */
  projected_points?: number | null
  /** ESPN's league-wide market signal; absent until core serves it. */
  espn?: EspnOwnership | null
  headshot_url?: string | null
}
export interface MovePreview {
  before: MovePlayer[]
  after: MovePlayer[]
  incoming: MovePlayer[]
  outgoing: MovePlayer[]
  warnings: string[]
  weeks: {
    week: number
    before: number | null
    after: number | null
    delta: number | null
    source: string
    before_lineup: MovePlayer[]
    after_lineup: MovePlayer[]
  }[]
  updated_at: string
}
export const getActions = async (offset = 0, attention = false, includeDependencies = true) => {
  const page = await request<{ items: ActivityAction[] }>(
    `/v1/activity/actions?offset=${offset}&attention=${attention}`,
  )
  // The list omits events, which are the source of truth for dependency holds.
  // Read waiver timelines before displaying or filtering these submissions.
  return {
    ...page,
    items: await Promise.all(page.items.map(async (action) =>
      includeDependencies && action.kind === 'waiver_actions' && !action.events
        ? { ...action, ...await getAction(action.id), unread: action.unread }
        : action,
    )),
  }
}
export const getAction = (id: string) =>
  request<ActivityAction>(`/v1/activity/actions/${encodeURIComponent(id)}`)
export const checkAction = (id: string) =>
  request<ActivityAction>(`/v1/activity/actions/${encodeURIComponent(id)}/check`, {
    method: 'POST',
  })
export const markActivityRead = (id: string) =>
  request(`/v1/activity/read/${encodeURIComponent(id)}`, { method: 'POST' })
export const getSessions = (offset = 0) =>
  request<{ items: LlmSession[] }>(`/v1/activity/sessions?offset=${offset}`)
export const getSession = (id: string) =>
  request<LlmSession>(`/v1/activity/sessions/${encodeURIComponent(id)}`)
export const getLeagueRows = (
  view: string,
  season: number,
  week: number,
  offset: number,
  q: string,
  position: string,
  owner: string,
  totals: boolean,
) =>
  request<LeagueResponse>(
    `/v1/league/${view}?${new URLSearchParams({ season: String(season), week: String(week), offset: String(offset), q, position, owner, totals: String(totals) })}`,
    undefined,
    45_000,
  )
export const previewMove = (payload: {
  kind: string
  season: number
  start_week: number
  end_week: number
  incoming_espn_ids: string[]
  outgoing_espn_ids: string[]
}) =>
  request<MovePreview>(
    '/v1/roster/move-preview',
    { method: 'POST', body: JSON.stringify(payload) },
    90_000,
  )

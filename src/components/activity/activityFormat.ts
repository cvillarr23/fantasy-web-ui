import type { ActivityAction } from '../../api/dashboard'
import { actionStatus, type ActionStatus } from './actionStatus'

export const ESPN_URL = 'https://fantasy.espn.com/football/'

export const actionHref = (id: string) => `/activity/actions/${encodeURIComponent(id)}`

export const attemptsLabel = (n: number) => `${n} ${n === 1 ? 'attempt' : 'attempts'}`

export const shortTime = (value: string | number) =>
  new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** "Today", "Yesterday", else a short weekday and date. */
export function dayLabel(value: string, now = new Date()) {
  const day = new Date(value)
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((start(now) - start(day)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return day.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
}

export interface ActionEntry {
  action: ActivityAction
  status: ActionStatus
}

export const toEntries = (actions: ActivityAction[], now = Date.now()): ActionEntry[] =>
  actions.map((action) => ({ action, status: actionStatus(action, now) }))

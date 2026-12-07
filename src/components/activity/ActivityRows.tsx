import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Group, Text } from '@mantine/core'
import { checkAction } from '../../api/dashboard'
import { invalidateRoster, queryClient } from '../../api/queryClient'
import { InfoTip } from '../ui/InfoTip'
import { ACTION_BADGES, type ActionStatus } from './actionStatus'
import { actionHref, attemptsLabel, dayLabel, ESPN_URL, shortTime, type ActionEntry } from './activityFormat'
import { actionDetail, actionTitle, botLabel } from './actionSummary'
import { activityGlossary } from './activityGlossary'

export function ActionStatusBadge({ status }: { status: ActionStatus }) {
  const badge = ACTION_BADGES[status.state]
  return <Badge variant="light" color={badge.color} className="activity-status">{badge.label}</Badge>
}

/** The bot and what was sent, without repeating a title that already names the bot. */
function rowSub(title: string, kind: string, detail: string) {
  const bot = botLabel(kind)
  return [title.startsWith(bot) ? '' : bot, detail].filter(Boolean).join(' · ')
}

/** When it last changed: the time, with the day too when that isn't the row's group day. */
function updated(action: { created_at: string; updated_at: string }) {
  const day = dayLabel(action.updated_at)
  return day === dayLabel(action.created_at) ? shortTime(action.updated_at) : `${day} ${shortTime(action.updated_at)}`
}

/** Dense rows grouped by the day each was submitted, in core's order, so polling never moves
 * a row between groups: a table-like list on desktop, stacked on phones. */
export function ActivityList({ entries }: { entries: ActionEntry[] }) {
  return (
    <div className="activity-list">
      <div className="activity-list-head" aria-hidden="true">
        <span />
        <span>Submission</span>
        <span>Status</span>
        <span>Updated</span>
        <span className="activity-num">Attempts</span>
      </div>
      {entries.map(({ action, status }, i) => {
        const label = dayLabel(action.created_at)
        const heading = i === 0 || dayLabel(entries[i - 1].action.created_at) !== label ? label : null
        const detail = actionDetail(action)
        const title = actionTitle(action)
        return (
          <Fragment key={action.id}>
            {heading && <div className="activity-day">{heading}</div>}
            <Link
              className="activity-row"
              to={actionHref(action.id)}
              aria-label={`${title}, ${ACTION_BADGES[status.state].label}${action.unread ? ', unread' : ''}`}
            >
              <span className={`activity-dot${action.unread ? ' activity-dot-unread' : ''}`} aria-hidden="true" />
              <span className="activity-row-main">
                <span className="activity-row-title">{title}</span>
                <span className="activity-row-sub">{rowSub(title, action.kind, detail)}</span>
              </span>
              <span className="activity-row-status"><ActionStatusBadge status={status} /></span>
              <span className="activity-row-when">{updated(action)}</span>
              <span className="activity-num">{action.attempts}</span>
            </Link>
          </Fragment>
        )
      })}
    </div>
  )
}

/** One refused or unconfirmed submission, with its reason and the actions that resolve it. */
export function AttentionCard({ entry }: { entry: ActionEntry }) {
  const { action, status } = entry
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const title = actionTitle(action)
  async function check() {
    setChecking(true)
    setError(null)
    try {
      const result = await checkAction(action.id)
      if (result.outcome === 'verified_complete') await invalidateRoster()
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('activity') })
    } catch (e) {
      setError(`Could not check: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setChecking(false)
    }
  }
  const detail = actionDetail(action)
  return (
    <article className={`activity-attention-card activity-attention-${status.state}`} aria-label={title}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
        <div className="activity-attention-title">
          <Text fw={600} c="var(--text-h)">
            {action.unread && <span className="activity-dot activity-dot-unread activity-dot-inline" aria-label="Unread" role="img" />}
            {title}
          </Text>
          {detail && <Text size="xs">{detail}</Text>}
          <Text size="xs" c="dimmed">
            {botLabel(action.kind)} · {dayLabel(action.updated_at)} {shortTime(action.updated_at)} · {attemptsLabel(action.attempts)}
          </Text>
        </div>
        <ActionStatusBadge status={status} />
      </Group>
      {status.reason && <Text size="sm">{status.reason}</Text>}
      <Group gap="xs">
        <Button size="xs" variant="light" loading={checking} onClick={() => void check()}>Check status</Button>
        <Button size="xs" variant="default" component={Link} to={actionHref(action.id)}>Details and evidence</Button>
        {status.state === 'check' && (
          <Button size="xs" variant="subtle" component="a" href={ESPN_URL} target="_blank" rel="noreferrer">Open ESPN ↗</Button>
        )}
      </Group>
      {error && <Text size="xs" c="red">{error}</Text>}
    </article>
  )
}

export function StatusInfo() {
  return (
    <InfoTip label="Status" href={activityGlossary.status.href}>{activityGlossary.status.text}</InfoTip>
  )
}

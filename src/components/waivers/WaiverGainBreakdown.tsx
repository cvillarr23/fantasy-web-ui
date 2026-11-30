import { useEffect, useId, useRef, useState } from 'react'
import { Popover, Text } from '@mantine/core'
import type { WaiverLineupGain } from '../../api/types'
import { scoreTone, signedScore } from '../tradeScore/tradeScoreFormat'
import { InfoTip } from '../ui/InfoTip'
import { waiverGlossary } from './waiverGlossary'

function weekNote(delta: number | null): string {
  if (delta == null) return 'Not scored'
  const tone = scoreTone(delta)
  return tone === 'neutral' ? 'Same starters' : tone === 'positive' ? 'Lineup improves' : 'Lineup gets worse'
}

interface Props {
  /** The horizon total; null when core could not score it. */
  total: number | null | undefined
  weeks: WaiverLineupGain[]
  caption?: string
}

/** The starting-lineup gain tile. Its value opens a week-by-week breakdown, as a non-modal
 * dialog so tap and keyboard users can reach it, not only hover. */
export function WaiverGainBreakdown({ total, weeks, caption }: Props) {
  const [opened, setOpened] = useState(false)
  const id = useId()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const open = () => { clearTimeout(timer.current); setOpened(true) }
  const closeSoon = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpened(false), 150) }
  const known = total != null && Number.isFinite(total)
  const label = 'Where the starting lineup gain comes from'
  return (
    <div className="stat-tile">
      <div className="stat-tile-label">
        Starting lineup gain{' '}
        <InfoTip label="starting lineup gain" href={waiverGlossary.lineupGain.href}>{waiverGlossary.lineupGain.text}</InfoTip>
      </div>
      {known && weeks.length > 0 ? (
        <Popover opened={opened} onChange={setOpened} width={320} position="bottom-start" withinPortal shadow="md" withRoles={false}>
          <Popover.Target>
            <button type="button" className={`stat-tile-value stat-tile-${scoreTone(total)} waiver-gain-button`}
              aria-label={`${label}: ${signedScore(total)}`} aria-haspopup="dialog" aria-expanded={opened} aria-controls={opened ? id : undefined}
              onMouseEnter={open} onMouseLeave={closeSoon} onFocus={open} onBlur={closeSoon} onClick={open}>
              {signedScore(total)}
            </button>
          </Popover.Target>
          <Popover.Dropdown id={id} role="dialog" aria-label={label} className="info-tip-popover" onMouseEnter={open} onMouseLeave={closeSoon}>
            <strong>Where {signedScore(total)} comes from</strong>
            <Text size="xs" c="dimmed">Change in your best starting lineup (VORP) each week.</Text>
            {weeks.map((week) => (
              <div className="waiver-gain-week" key={week.week}>
                <span>Wk {week.week}</span>
                <span className={`stat-tile-${scoreTone(week.delta)}`}>{week.delta == null ? '—' : signedScore(week.delta)}</span>
                <span>{weekNote(week.delta)}</span>
              </div>
            ))}
          </Popover.Dropdown>
        </Popover>
      ) : (
        <div className={`stat-tile-value stat-tile-${scoreTone(total)}`}>{known ? signedScore(total) : '—'}</div>
      )}
      {caption && <div className="stat-tile-caption">{caption}</div>}
    </div>
  )
}

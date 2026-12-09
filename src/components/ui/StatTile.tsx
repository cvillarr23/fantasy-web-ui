import type { ReactNode } from 'react'
import { scoreTone, signedScore } from '../tradeScore/tradeScoreFormat'
import { InfoTip } from './InfoTip'

export interface StatTileProps {
  label: string
  value: number | null | undefined
  info?: ReactNode
  /** Where the InfoTip's "Learn more" link goes. */
  infoHref?: string
  caption?: ReactNode
  precision?: number
  /** Shown in place of the value when it is unknown; defaults to "Not available". */
  unknownText?: string
}

export function StatTile({ label, value, info, infoHref, caption, precision = 1, unknownText }: StatTileProps) {
  const known = value != null && Number.isFinite(value)
  const displayed = known ? Number(value.toFixed(precision)) : null
  const tone = scoreTone(displayed, precision)
  return (
    <div className="stat-tile">
      <div className="stat-tile-label">{label} {info && <InfoTip label={label.toLowerCase()} href={infoHref}>{info}</InfoTip>}</div>
      <div className={`stat-tile-value stat-tile-${tone}`}>{displayed == null && unknownText ? unknownText : signedScore(displayed, precision)}</div>
      {caption && <div className="stat-tile-caption">{caption}</div>}
    </div>
  )
}

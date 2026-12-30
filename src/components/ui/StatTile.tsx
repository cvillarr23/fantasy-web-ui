import type { ReactNode } from 'react'
import { scoreTone } from '../tradeScore/tradeScoreFormat'
import { InfoTip } from './InfoTip'
import { MissingNumber } from './MissingNumber'
import { formatNumber } from './formatNumber'

export interface StatTileProps {
  label: string
  value: number | null | undefined
  info?: ReactNode
  /** Where the InfoTip's "Learn more" link goes. */
  infoHref?: string
  caption?: ReactNode
  precision?: number
}

export function StatTile({ label, value, info, infoHref, caption, precision = 1 }: StatTileProps) {
  const known = value != null && Number.isFinite(value)
  const displayed = known ? Number(value.toFixed(precision)) : null
  const tone = scoreTone(displayed, precision)
  return (
    <div className="stat-tile">
      <div className="stat-tile-label">{label} {info && <InfoTip label={label.toLowerCase()} href={infoHref}>{info}</InfoTip>}</div>
      <div className={`stat-tile-value stat-tile-${tone}`}>
        {displayed == null ? <MissingNumber /> : formatNumber(displayed, { digits: precision, signed: true })}
      </div>
      {caption && <div className="stat-tile-caption">{caption}</div>}
    </div>
  )
}

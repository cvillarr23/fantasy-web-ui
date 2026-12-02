import { InfoTip } from './InfoTip'
import { tradeGlossary } from '../tradeScore/tradeGlossary'
import { signedScore } from '../tradeScore/tradeScoreFormat'

export interface StrengthChipProps {
  value: number | null | undefined
  /** Text before the value; pass '' in a table column whose header already names it. */
  label?: string
  /** Opt into help for standalone chips; tables explain strength once in the header. */
  info?: boolean
  /** Words for high, middle and low values. Opponent-based columns read better as hard / average / easy. */
  words?: readonly [high: string, middle: string, low: string]
}

const STRENGTH_WORDS = ['strong', 'average', 'weak'] as const

export function StrengthChip({ value, label = 'Strength', info = false, words = STRENGTH_WORDS }: StrengthChipProps) {
  const known = value != null && Number.isFinite(value)
  const displayed = known ? Number(value.toFixed(2)) : null
  const state = displayed == null ? 'unknown' : displayed >= 0.5 ? words[0] : displayed <= -0.5 ? words[2] : words[1]
  const tone = displayed == null || Math.abs(displayed) <= 0.05 ? 'neutral' : displayed > 0 ? 'positive' : 'negative'
  const arrow = displayed == null || displayed === 0 ? '' : displayed > 0 ? '▲ ' : '▼ '
  return (
    <span className={`strength-chip${known ? '' : ' strength-chip-unknown'} strength-chip-${tone}`}>
      <span>{label ? `${label} ` : ''}{displayed == null ? 'unknown' : `${arrow}${signedScore(displayed, 2)} ${state}`}</span>
      {info && <InfoTip label={label.toLowerCase() || 'strength'}>{tradeGlossary.strength}</InfoTip>}
    </span>
  )
}

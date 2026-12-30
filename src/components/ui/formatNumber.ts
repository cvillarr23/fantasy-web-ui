export interface FormatNumberOptions {
  /** Decimal places. Defaults to 1. */
  digits?: number
  /** Prefix positive values with "+". */
  signed?: boolean
  /** Text for a missing or non-finite value. Defaults to "—"; unknown data never shows as zero. */
  unknown?: string
}

const MINUS = '−'

/** Rounds first so the sign, including zero, follows the value a reader sees. */
function roundTo(value: number, digits: number): number {
  return Number(value.toFixed(digits))
}

/** Formats a stat for display. */
export function formatNumber(value: number | null | undefined, options: FormatNumberOptions = {}): string {
  const { digits = 1, signed = false, unknown = '—' } = options
  if (value == null || !Number.isFinite(value)) return unknown
  const rounded = roundTo(value, digits)
  if (rounded === 0) return (0).toFixed(digits)
  const magnitude = Math.abs(rounded).toFixed(digits)
  if (rounded < 0) return `${MINUS}${magnitude}`
  return signed ? `+${magnitude}` : magnitude
}

/** Formats a percentage already on a 0–100 scale as a whole percent. */
export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${formatNumber(value, { digits: 0 })}%`
}

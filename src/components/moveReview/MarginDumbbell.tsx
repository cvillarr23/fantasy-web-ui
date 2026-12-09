import type { Margin } from './moveReviewModel'

interface Props {
  week: number
  margin: Margin | null
  /** Half-width of the shared scale in points, so every row in a table lines up. */
  extent: number
}

const W = 200
const H = 30
const PAD = 8

/** One week's margin against the opponent, before (hollow dot) and after (filled dot), on a
 * scale whose bold zero line separates a projected loss (left) from a win (right). */
export function MarginDumbbell({ week, margin, extent }: Props) {
  const x = (value: number) => PAD + ((Math.max(-extent, Math.min(extent, value)) + extent) * (W - 2 * PAD)) / (2 * extent)
  const zero = x(0)
  if (!margin) {
    return (
      <svg className="margin-dumbbell" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Week ${week}: no margin available`}>
        <rect x={PAD} y={8} width={W - 2 * PAD} height={14} rx={3} className="margin-dumbbell-empty" />
        <line x1={zero} x2={zero} y1={2} y2={H - 2} className="margin-dumbbell-zero" />
        <text x={W / 2} y={19} textAnchor="middle" className="margin-dumbbell-label">No data yet</text>
      </svg>
    )
  }
  const from = x(margin.before)
  const to = x(margin.after)
  const tone = margin.after >= 0 ? 'win' : 'loss'
  const dir = to >= from ? 1 : -1
  const label = `Week ${week}: margin ${signed(margin.before)} before, ${signed(margin.after)} after`
  return (
    <svg className={`margin-dumbbell is-${tone}`} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <rect x={PAD} y={4} width={zero - PAD} height={H - 8} className="margin-dumbbell-loss-zone" />
      <rect x={zero} y={4} width={W - PAD - zero} height={H - 8} className="margin-dumbbell-win-zone" />
      <line x1={zero} x2={zero} y1={2} y2={H - 2} className="margin-dumbbell-zero" />
      <line x1={from} x2={to} y1={H / 2} y2={H / 2} className="margin-dumbbell-bar" />
      {Math.abs(to - from) > 10 && (
        <path d={`M${to - dir * 9},${H / 2 - 4} L${to - dir * 4},${H / 2} L${to - dir * 9},${H / 2 + 4}`} className="margin-dumbbell-bar" fill="none" />
      )}
      <circle cx={from} cy={H / 2} r={4.5} className="margin-dumbbell-before" />
      <circle cx={to} cy={H / 2} r={5} className="margin-dumbbell-after" />
    </svg>
  )
}

function signed(value: number): string {
  return `${value > 0.05 ? '+' : ''}${value.toFixed(1)}`
}

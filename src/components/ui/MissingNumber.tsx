const LABEL = 'Not available'

/** A missing trade-score number: visible dash, with the words screen readers and tooltips announce. */
export function MissingNumber() {
  return <span title={LABEL} aria-label={LABEL}>—</span>
}

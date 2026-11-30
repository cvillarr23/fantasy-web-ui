import { useState } from 'react'

/** A team's logo, or its initials when ESPN has none or the image fails to load. Decorative:
 * the name is always beside it. */
export function TeamLogo({ name, url, size = 40 }: { name: string; url: string; size?: number }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  if (url && url !== failedUrl) {
    return <img src={url} alt="" width={size} height={size} className="matchup-team-logo" onError={() => setFailedUrl(url)} />
  }
  const initials = name.split(/\s+/).filter(Boolean).map((word) => word[0]).join('').slice(0, 2).toUpperCase()
  return (
    <span className="matchup-team-logo matchup-team-logo-fallback" style={{ width: size, height: size }} aria-hidden="true">
      {initials}
    </span>
  )
}

import { Navigate, useLocation } from 'react-router-dom'

/** Redirects to `to`, keeping the query string and hash, so an old link such as
 * `/lineup?week=5#deficits` lands on the same week and section of the new page. */
export function RedirectKeepingLocation({ to }: { to: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: to, search, hash }} replace />
}

import { Navigate, generatePath, useLocation, useParams } from 'react-router-dom'

/** Redirects to `to`, keeping the query string and hash, so an old link such as
 * `/lineup?week=5#deficits` lands on the same week and section of the new page. `to` may use
 * the current route's params, such as `/gameday/game/:eventId`. */
export function RedirectKeepingLocation({ to }: { to: string }) {
  const { search, hash } = useLocation()
  const params = useParams()
  return <Navigate to={{ pathname: generatePath(to, params), search, hash }} replace />
}

import { Button, type ButtonProps } from '@mantine/core'
import { Link } from 'react-router-dom'

/** The link to the Activity attention tab, where queued or uncertain responses are checked. */
export function ActivityLinkButton({ children = 'Check in Activity ›', ...props }: ButtonProps) {
  return (
    <Button component={Link} to="/activity?tab=attention" variant="subtle" {...props}>
      {children}
    </Button>
  )
}

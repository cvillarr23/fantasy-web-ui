import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { Popover } from '@mantine/core'

const TABBABLE = 'a[href], button, input, select, textarea, [tabindex]'

export interface InfoTipProps {
  /** The term being explained; used in the button's accessible name. */
  label: string
  children: ReactNode
  /** A page with the full explanation, linked under the short one. */
  href?: string
}

/** A portalled explanation stays visible inside scrolling tables and narrow cards. */
export function InfoTip({ label, children, href }: InfoTipProps) {
  const id = useId()
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(closeTimer.current), [])
  const cancelClose = () => clearTimeout(closeTimer.current)
  const closeSoon = () => {
    cancelClose()
    closeTimer.current = setTimeout(() => setOpened(false), 120)
  }
  const [opened, setOpened] = useState(false)
  const [pinned, setPinned] = useState(false)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  // Leaving the link returns to the page where the button sits, not to the end of the page
  // where the portal lives: Shift+Tab goes back to the button, Tab to whatever follows it.
  const tabOutOfLink = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || !buttonRef.current) return
    event.preventDefault()
    const button = buttonRef.current
    setOpened(false)
    setPinned(false)
    if (event.shiftKey) {
      button.focus()
      return
    }
    const tabbable = [...document.querySelectorAll<HTMLElement>(TABBABLE)]
      .filter((el) => !el.closest('.info-tip-popover') && el.tabIndex >= 0 && !el.hasAttribute('disabled'))
    tabbable[tabbable.indexOf(button) + 1]?.focus()
  }
  // The dropdown is portalled to the end of the page, so Tab from the button would skip the
  // glossary link. Send focus into it instead.
  const tabIntoLink = (event: ReactKeyboardEvent) => {
    if (event.key === 'Tab' && !event.shiftKey && opened && linkRef.current) {
      event.preventDefault()
      linkRef.current.focus()
    }
  }
  useEffect(() => {
    if (!opened) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        clearTimeout(closeTimer.current)
        setOpened(false)
        setPinned(false)
      }
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [opened])
  return (
    <Popover opened={opened} onChange={(next) => { setOpened(next); if (!next) setPinned(false) }} withRoles={false} width={280} position="bottom-start" withinPortal
      shadow="md" closeOnEscape closeOnClickOutside>
      <Popover.Target>
        <button ref={buttonRef} type="button" className="info-tip" aria-label={`What is ${label}?`}
          aria-expanded={opened} aria-describedby={opened ? id : undefined}
          onMouseEnter={() => { cancelClose(); setOpened(true) }}
          onMouseLeave={(event) => { if (!pinned && event.currentTarget !== document.activeElement) closeSoon() }}
          onFocus={() => { cancelClose(); setOpened(true) }}
          onKeyDown={tabIntoLink}
          onBlur={(event) => { if (event.relatedTarget === linkRef.current && linkRef.current) return; setOpened(false); setPinned(false) }}
          onClick={() => { cancelClose(); setPinned(!pinned); setOpened(!pinned) }}>?</button>
      </Popover.Target>
      <Popover.Dropdown onMouseEnter={cancelClose} onMouseLeave={() => { if (!pinned && document.activeElement?.getAttribute('aria-describedby') !== id) closeSoon() }} id={id}
        // A link is interactive content, which a tooltip may not hold.
        role={href ? 'dialog' : 'tooltip'} aria-label={href ? label : undefined} className="info-tip-popover">
        {children}
        {href && <> <a ref={linkRef} href={href} target="_blank" rel="noreferrer" onKeyDown={tabOutOfLink}
          onBlur={(event) => { if (event.relatedTarget !== buttonRef.current) { setOpened(false); setPinned(false) } }}>Learn more in the glossary</a></>}
      </Popover.Dropdown>
    </Popover>
  )
}

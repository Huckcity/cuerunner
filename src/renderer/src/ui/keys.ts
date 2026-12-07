import { useEffect, useRef, type RefObject } from 'react'

// Who has the keyboard. The keys that run the show (Space, P, a wall's numbers, a cue's own
// key) are heard by the whole window, so anything that is open for a moment has to keep the
// keys pressed into it from getting that far.

/** A word of a sentence, a menu or a small panel that is open on the page right now. */
const OPEN = '.rd-tok-pop, .rd-menu, .rd-file-menu, .rd-mx-pop, .rd-check, .rd-ls-open'

const typesInto = (el: EventTarget | null): boolean =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement ||
  (el instanceof HTMLInputElement && el.type !== 'range') ||
  (el instanceof HTMLElement && (el.isContentEditable || el.closest('.rd-common-catch, .rd-ls-cap') !== null))

/**
 * While something is open, a key that types (Space, a letter, a number) belongs to it and goes
 * no further: Space presses the choice that has the focus and is not GO behind it. A slider is
 * the exception, as it is everywhere: a level being ridden does not hold up the next GO.
 * Escape is not handled here, because each open thing closes on it by itself.
 */
export function useOpenThingsOwnKeys(): void {
  useEffect(() => {
    const guard = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code !== 'Space' && e.key.length !== 1) return
      // A field already keeps what is typed into it, and hears its own keys.
      if (typesInto(e.target)) return
      if (e.target instanceof HTMLInputElement && e.target.type === 'range') return
      if (document.querySelector(OPEN) === null) return
      e.stopPropagation()
    }
    window.addEventListener('keydown', guard, true)
    return () => window.removeEventListener('keydown', guard, true)
  }, [])
}

/**
 * A menu's keys while it is open: Escape closes it and gives the focus back to what opened it,
 * the arrows walk its choices, Home and End go to its ends. None of them reaches the page
 * behind, where Escape stops the show and the arrows move through the running order.
 */
export function useMenuKeys(open: boolean, close: () => void, root: RefObject<HTMLElement | null>): void {
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent): void => {
      const el = root.current
      if (el === null) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        closeRef.current()
        el.querySelector<HTMLElement>('button')?.focus()
        return
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
      const items = [...el.querySelectorAll<HTMLElement>('.rd-menu button:not(:disabled), .rd-file-menu button:not(:disabled)')]
      if (items.length === 0) return
      e.stopPropagation()
      e.preventDefault()
      const at = items.indexOf(document.activeElement as HTMLElement)
      const next = e.key === 'Home' ? 0
        : e.key === 'End' ? items.length - 1
          : e.key === 'ArrowDown' ? (at + 1) % items.length
            : at <= 0 ? items.length - 1 : at - 1
      items[next].focus()
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [open, root])
}

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// The words a sentence is made of. A setting is said in a sentence, and the words that can
// change are the controls: press one and it opens to be changed where it stands.

/**
 * A word that can be pressed. It is text and not a button box, so it wraps with the sentence
 * and the comma after it stays on its line.
 */
export function Word({ children, className, open, empty, title, onPress }: { children: ReactNode; className: string; open?: boolean; empty?: boolean; title?: string; onPress: () => void }) {
  return (
    <span
      className={className} role="button" tabIndex={0} title={title} data-open={open} data-empty={empty}
      onClick={onPress}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onPress() } }}
    >{children}</span>
  )
}

/** A word in the sentence that is a setting: press it and it opens to be changed. */
export function Tok({ children, open, onOpen, editor, add = false }: { children: ReactNode; open: boolean; onOpen: (open: boolean) => void; editor: ReactNode; add?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    // What was typed is kept when its field is left, and a field taken off the page is never
    // left: so it is left by hand before the word closes.
    const keep = (): void => {
      if (document.activeElement instanceof HTMLElement && ref.current?.contains(document.activeElement)) document.activeElement.blur()
    }
    const away = (e: MouseEvent): void => {
      if (ref.current === null || ref.current.contains(e.target as Node)) return
      keep()
      onOpen(false)
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' && e.key !== 'Enter') return
      // The word takes this press whole: a sheet listening behind it must not close as well.
      e.stopImmediatePropagation()
      // Enter on a choice is that choice being pressed, which the browser does once this returns:
      // closing here would take the button away before it could be.
      if (e.key === 'Enter' && e.target instanceof HTMLButtonElement && pop.current?.contains(e.target)) return
      if (e.key === 'Enter') keep()
      onOpen(false)
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open, onOpen])
  // The editor opens under its word, and is pulled back inside the panel when the word sits
  // near the edge. Measured on every draw while it is open, because a change made in the editor
  // can move the word it hangs from.
  const pop = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = pop.current
    if (!open || el === null) return
    el.style.transform = ''
    el.style.maxWidth = ''
    const bounds = el.closest('.rd-bounds')
    if (bounds === null) return
    const boundsBox = bounds.getBoundingClientRect()
    // Keep any wide choice (such as a long file or capture-device path) inside the panel's
    // width before pulling it back from the right edge, so it is never pushed past the left.
    if (boundsBox.width > 48) el.style.maxWidth = `${Math.max(180, Math.floor(boundsBox.width - 24))}px`
    // A field that took the cursor as it opened may have dragged the panel sideways to show
    // itself before the editor was pulled in: put the panel back first.
    for (let up: Element | null = el.parentElement; up !== null; up = up.parentElement) {
      if (up.scrollLeft !== 0) up.scrollLeft = 0
      if (up === bounds) break
    }
    const elBox = el.getBoundingClientRect()
    const over = elBox.right - (boundsBox.right - 12)
    if (over > 0) {
      const maxShift = Math.max(0, elBox.left - (boundsBox.left + 12))
      el.style.transform = `translateX(${-Math.min(over, maxShift)}px)`
    }
  })
  // A word near the foot of its panel opens an editor that would hang below what can be seen:
  // as it opens, the panel is moved just far enough to show all of it. Once, so the panel can
  // still be scrolled by hand with the word open.
  useLayoutEffect(() => {
    const el = pop.current
    if (!open || el === null) return
    // Up and down only: the editor has already been pulled in sideways, above.
    for (let up: HTMLElement | null = el.parentElement; up !== null; up = up.parentElement) {
      const flow = getComputedStyle(up).overflowY
      if ((flow !== 'auto' && flow !== 'scroll') || up.scrollHeight <= up.clientHeight) continue
      const box = up.getBoundingClientRect()
      const over = el.getBoundingClientRect().bottom + 10 - box.bottom
      if (over > 0) up.scrollTop += Math.min(over, Math.max(0, el.getBoundingClientRect().top - box.top - 40))
      break
    }
  }, [open])
  return (
    <span className="rd-tok-wrap" ref={ref}>
      <Word className={add ? 'rd-tok rd-tok-add' : 'rd-tok'} open={open} title={add ? 'Add' : undefined} onPress={() => onOpen(!open)}>{children}</Word>
      {open && <span className="rd-tok-pop" ref={pop}>{editor}</span>}
    </span>
  )
}

export function Num({ value, onChange, unit, min = 0, max, step = 0.1 }: { value: number; onChange: (value: number) => void; unit: string; min?: number; max?: number; step?: number }) {
  // What is being typed is held apart from the number it stands for: a field emptied on the way
  // to another number, or holding half of one, changes nothing until it reads as a number again.
  const [typed, setTyped] = useState(String(value))
  const [seen, setSeen] = useState(value)
  // The number this field last wrote. Held inside its limits it can differ from what was
  // typed (a 1 on the way to 12, where 2 is the least), and coming back as the value it is
  // not news: the field is not rewritten under the hand that is still typing into it.
  const wrote = useRef<number | null>(null)
  if (seen !== value) {
    setSeen(value)
    if (value !== wrote.current && (typed.trim() === '' || Number(typed) !== value)) setTyped(String(value))
  }
  return (
    <span className="rd-num-edit">
      <input
        type="number" autoFocus value={typed} min={min} max={max} step={step}
        onFocus={e => e.currentTarget.select()}
        onChange={e => {
          const text = e.currentTarget.value
          setTyped(text)
          const next = Number(text)
          if (text.trim() === '' || !Number.isFinite(next)) return
          wrote.current = Math.max(min, max === undefined ? next : Math.min(max, next))
          onChange(wrote.current)
        }}
        // Left, the field reads what was kept, which is not always what was typed.
        onBlur={() => { wrote.current = null; setTyped(String(value)) }}
      />
      {unit}
    </span>
  )
}

export function Pick<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void }) {
  return (
    <span className="rd-pick">
      {options.map(option => (
        <button key={option.value} data-on={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>
      ))}
    </span>
  )
}

export const seconds = (ms: number): string => `${Math.round(ms / 100) / 10}s`
export const percent = (unit: number): string => `${Math.round(unit * 100)}%`

/** A word that is typed: a web address, a name. Kept on Enter or on leaving it. */
export function Text({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <span className="rd-num-edit rd-text-edit">
      <input
        type="text" autoFocus defaultValue={value} placeholder={placeholder} spellCheck={false}
        onFocus={e => e.currentTarget.select()}
        onBlur={e => { if (e.currentTarget.value !== value) onChange(e.currentTarget.value) }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
    </span>
  )
}

/**
 * A sentence's open word. One word of a sentence is open at a time; `reset` is whatever the
 * sentence is about, so moving to another cue or setting closes it.
 */
export function useWords(reset?: unknown): {
  open: string | null
  setOpen: (id: string | null) => void
  tok: (id: string, label: ReactNode, editor: ReactNode, add?: boolean) => ReactNode
} {
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => setOpen(null), [reset])
  const tok = (id: string, label: ReactNode, editor: ReactNode, add = false): ReactNode => (
    <Tok open={open === id} onOpen={next => setOpen(next ? id : null)} editor={editor} add={add}>{label}</Tok>
  )
  return { open, setOpen, tok }
}

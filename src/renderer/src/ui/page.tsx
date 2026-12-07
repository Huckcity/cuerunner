import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { useModal } from '../hooks/useModal'
import { Ico } from './icons'
import './page.css'

// What every page of the Build room is made of. A page opens with one sentence that says how
// things stand (`Lead`), then the things done there. A setting lives on the thing it belongs
// to, and what that thing needs room for opens beside the page in a `Sheet`.

export type Level = 'ok' | 'look' | 'broken' | 'off'

/** A page. It scrolls, and it is the box a word's editor is kept inside. */
export function Page({ children, name, wide = false }: { children: ReactNode; name: string; wide?: boolean }) {
  return (
    <div className="rd-page rd-bounds" data-page={name} data-wide={wide}>
      <div className="rd-page-in">{children}</div>
    </div>
  )
}

/** The sentence a page opens with: how things stand, with the words that can change them. */
export function Lead({ children, level, aside }: { children: ReactNode; level?: Level; aside?: ReactNode }) {
  return (
    <header className="rd-lead">
      {level !== undefined && <Lamp level={level} />}
      <p>{children}</p>
      {aside !== undefined && <div className="rd-lead-aside">{aside}</div>}
    </header>
  )
}

/** A status light. Colour is never the only sign: the sentence beside it says the same. */
export function Lamp({ level }: { level: Level }) {
  return <i className="rd-lampdot" data-level={level} aria-hidden="true" />
}

/** A part of a page. The heading is optional, and most parts are better without one. */
export function Part({ children, title, aside }: { children: ReactNode; title?: string; aside?: ReactNode }) {
  return (
    <section className="rd-part">
      {(title !== undefined || aside !== undefined) && (
        <div className="rd-part-h">{title !== undefined && <h3>{title}</h3>}{aside}</div>
      )}
      {children}
    </section>
  )
}

/** A list of sentences, one to a row, with a light before and what can be done after. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className="rd-rows">{children}</div>
}

export function Row({ children, level, actions, dim = false }: { children: ReactNode; level?: Level; actions?: ReactNode; dim?: boolean }) {
  return (
    <div className="rd-row" data-dim={dim} data-lamp={level !== undefined}>
      {level !== undefined && <Lamp level={level} />}
      <div className="rd-row-say">{children}</div>
      {actions !== undefined && <div className="rd-row-acts">{actions}</div>}
    </div>
  )
}

/** A page with nothing on it yet: what it is for in a line, and the one thing to do first. */
export function Blank({ children, title, icon }: { children?: ReactNode; title: string; icon?: ReactNode }) {
  return (
    <div className="rd-blank">
      {icon}
      <h2>{title}</h2>
      {children}
    </div>
  )
}

/**
 * A sheet that slides over the right of the window. While it is up, Space and Escape are
 * its own: GO does not fire behind it and Escape closes it without stopping the show.
 */
export function Sheet({ children, title, onClose, icon, tone }: { children: ReactNode; title: ReactNode; onClose: () => void; icon?: ReactNode; tone?: 'ok' | 'warn' }) {
  useModal()
  // The sheet is named by its own title, so it can be found and announced by it.
  const titleId = useId()
  // Listened for once, from the moment the sheet is up, so it always hears Escape before a word
  // opened later does: whoever hands in a new `onClose` on every draw changes nothing here.
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    // An open word takes the first Escape; the sheet takes the next.
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || document.querySelector('.rd-sheet .rd-tok-pop') !== null) return
      e.stopPropagation(); e.preventDefault(); close.current()
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [])
  // The keyboard comes into the sheet as it opens and goes back to what opened it as it closes.
  // What had it is noted before anything in the sheet can take it.
  const [opener] = useState(() => document.activeElement)
  const self = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = self.current
    if (el !== null && !el.contains(document.activeElement)) el.focus()
    return () => {
      const lost = document.activeElement === null || document.activeElement === document.body
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [opener])
  // Tab goes round the sheet and never out onto the page under the veil.
  const round = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Tab') return
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.hasAttribute('disabled'))
    const at = document.activeElement
    if (stops.length === 0) e.preventDefault()
    else if (e.shiftKey && (at === stops[0] || at === e.currentTarget)) { e.preventDefault(); stops[stops.length - 1].focus() }
    else if (!e.shiftKey && at === stops[stops.length - 1]) { e.preventDefault(); stops[0].focus() }
  }
  return (
    <div className="rd-veil" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="rd-sheet rd-bounds" role="dialog" aria-labelledby={titleId} tabIndex={-1} ref={self} onKeyDown={round}>
        <header data-tone={tone}>
          {icon}
          <h2 id={titleId}>{title}</h2>
          <button className="rd-icon-btn" onClick={onClose} title="Close"><Ico name="x" /></button>
        </header>
        <div className="rd-sheet-body">{children}</div>
      </div>
    </div>
  )
}

// The sound engine is a program of its own, and one of its sentences still names an older
// place for the sound card. Every other service says where a thing is in this window's
// own words, at its source.
const PLACES: Array<[RegExp, string]> = [
  [/\bin Settings\s*[›→>]\s*Audio\b/g, 'in Sound'],
  [/\bSettings\s*[›→>]\s*Audio\b/g, 'Sound']
]

/**
 * What a service says about itself, as a sentence. The services write for a log: a dash
 * between two thoughts, the system's code for the fault in brackets at the end, no capital.
 * On a page that is read as two short sentences, and the code is left for the log. The one
 * older place the sound engine names is said as where that thing is in this window.
 */
export function plainly(text: string | undefined): string {
  if (text === undefined) return ''
  const parts = PLACES.reduce((said, [from, to]) => said.replace(from, to), text)
    .replace(/\s*\((?:E[A-Z]{3,}|errno[^)]*)\)\s*$/i, '')
    .split(/\s+[—–]\s+/)
    .map(part => part.trim())
    .filter(part => part !== '')
    .map(part => part[0].toUpperCase() + part.slice(1))
  if (parts.length === 0) return ''
  const said = parts.join('. ')
  return /[.!?…]$/.test(said) ? said : `${said}.`
}

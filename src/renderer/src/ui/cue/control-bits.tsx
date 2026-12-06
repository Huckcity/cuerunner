import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import type { Cue } from '../../../../shared/cue'
import { CueIcon } from '../../utils/cueIcons'
import { Ico } from '../icons'
import './control.css'

import { Unset } from './parts'

export { Drop, Unset, Warn } from './parts'

// What the sentences in control.tsx share: naming the cues a cue acts on, the list they are
// chosen from, a way to take a sentence away again, and how the cue's last run went.

/** A length to the hundredth of a second: "2s", "0.25s". */
export const fine = (ms: number): string => `${Math.round(ms / 10) / 100}s`

const nameOf = (cue: Pick<Cue, 'name' | 'number'>): string => cue.name || cue.number || 'untitled'

/** "Anna, Ben and Ruth", and a count once the list would run on. */
export function listed(names: string[], most = 3): string {
  const shown = names.length > most ? [...names.slice(0, most - 1), `${names.length - most + 1} more`] : names
  if (shown.length <= 1) return shown.join('')
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

/**
 * The cues a cue acts on, as its sentence says them: "Rain", "Rain and Thunder", "Rain,
 * Thunder and 2 more". With none chosen the word asks for one, and reads as unfinished.
 */
export function said(cues: readonly Cue[], ids: readonly string[], none = 'a cue to choose'): ReactNode {
  if (ids.length === 0) return <Unset>{none}</Unset>
  const names = ids.map(id => {
    const cue = cues.find(entry => entry.id === id)
    return cue === undefined ? 'a cue that is gone' : nameOf(cue)
  })
  return listed(names)
}


interface TargetPickProps {
  /** The cue doing the choosing: it is never offered to itself. */
  self: string
  cues: readonly Cue[]
  chosen: readonly string[]
  /** Which cues can be chosen: a fade offers what has a level, a stop anything that runs. */
  can: (cue: Cue) => boolean
  onChange: (ids: string[]) => void
  /** One cue only: choosing another replaces it. */
  one?: boolean
  /** When given, "everything" heads the list. */
  everything?: { on: boolean; choose: () => void }
}

/**
 * The cues to act on, chosen from the whole show: the ones before this cue first, nearest
 * first, since that is nearly always where the target is, then the ones after it. A cue
 * that was chosen and has since been deleted stays in the list saying so, to be taken off.
 */
export function TargetPick({ self, cues, chosen, can, onChange, one = false, everything }: TargetPickProps) {
  const [find, setFind] = useState('')
  const at = cues.findIndex(cue => cue.id === self)
  const offered = (cue: Cue): boolean => cue.id !== self && can(cue)
  const needle = find.trim().toLowerCase()
  const matches = (cue: Cue): boolean => needle === '' || `${cue.number} ${cue.name}`.toLowerCase().includes(needle)
  const before = cues.slice(0, Math.max(0, at)).filter(offered).reverse()
  const after = cues.slice(at + 1).filter(offered)
  const gone = chosen.filter(id => !cues.some(cue => cue.id === id))
  const press = (id: string): void => onChange(one ? [id] : chosen.includes(id) ? chosen.filter(entry => entry !== id) : [...chosen, id])
  const row = (cue: Cue): ReactNode => (
    <button key={cue.id} data-on={chosen.includes(cue.id)} onClick={() => press(cue.id)}>
      <CueIcon type={cue.type} /><b>{cue.number}</b><span>{cue.name || 'untitled'}</span>
    </button>
  )
  const later = after.filter(matches)
  return (
    <span className="rd-pick rd-cc-targets">
      {before.length + after.length > 8 && (
        <input
          className="rd-cc-find" type="text" value={find} placeholder="Find a cue" aria-label="Find a cue" spellCheck={false}
          onChange={e => setFind(e.currentTarget.value)}
        />
      )}
      <span className="rd-pick rd-pick-list">
        {everything !== undefined && needle === '' && <button data-on={everything.on} onClick={everything.choose}>everything</button>}
        {gone.map(id => (
          <button key={id} data-on="true" title="Take it off" onClick={() => onChange(chosen.filter(entry => entry !== id))}>
            <Ico name="warn" /><span>a cue that is gone</span>
          </button>
        ))}
        {before.filter(matches).map(row)}
        {later.length > 0 && <em>Later in the show</em>}
        {later.map(row)}
        {before.length + after.length === 0 && <em>Nothing in this show to choose yet</em>}
      </span>
    </span>
  )
}

/**
 * A word that is typed (a web address, a header), with the few values nearly always meant
 * offered under it. The open word takes Enter and Escape for itself before a field in it
 * can see them, so what was typed is kept on the way out, however the word closes, unless
 * Escape closed it. Give it the cue's id as its key, so a change of cue cannot carry what
 * was typed across to the next one.
 */
export function Typed({ value, placeholder, onCommit, quick = [], close }: { value: string; placeholder: string; onCommit: (value: string) => void; quick?: string[]; close?: () => void }) {
  const typed = useRef(value)
  const closedBy = useRef<string | null>(null)
  const settled = useRef(false)
  const commit = useRef(onCommit)
  commit.current = onCommit
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    // The cursor is put in the field once the open word has been placed inside the panel:
    // put there any sooner, the panel scrolls sideways to show a field that is about to move.
    field.current?.focus({ preventScroll: true })
    field.current?.select()
    // Registered before the open word's own listener, so it hears the key first.
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape' || e.key === 'Enter') closedBy.current = e.key }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      if (settled.current || closedBy.current === 'Escape') return
      if (typed.current !== value) commit.current(typed.current)
    }
  // Runs once, on the way out.
  }, [])
  return (
    <span className="rd-cc-typed">
      <span className="rd-num-edit rd-text-edit">
        <input
          ref={field} type="text" defaultValue={value} placeholder={placeholder} aria-label={placeholder} spellCheck={false}
          onChange={e => { typed.current = e.currentTarget.value }}
        />
      </span>
      {quick.length > 0 && (
        <span className="rd-pick">
          {quick.map(entry => <button key={entry} data-on={entry === value} onClick={() => { settled.current = true; onCommit(entry); close?.() }}>{entry}</button>)}
        </span>
      )}
    </span>
  )
}

/**
 * A details component that starts afresh for each cue, so nothing half-typed or half-open
 * in one cue's details is still there when the next cue of the same type is chosen.
 */
export function perCue<T extends Cue>(Inner: ComponentType<{ cue: T; loose?: boolean }>): ComponentType<{ cue: T; loose?: boolean }> {
  return function PerCue(props) { return <Inner key={props.cue.id} {...props} /> }
}



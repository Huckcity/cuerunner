import type { ComponentType, ReactNode } from 'react'
import { useStore } from '../../store'
import type { Cue, CueType, GroupCue } from '../../../../shared/cue'
import { Ico } from '../icons'
import { Num, Pick, seconds, useWords } from '../words'

// What every cue's sentence is built from. A cue type's module (sound.tsx, control.tsx,
// picture.tsx) writes its sentence with these and lists it in its SENTENCES map; what the
// sentence cannot hold goes in the type's DETAILS component, drawn under it.

export type Patch = Partial<Cue> & Record<string, unknown>

export const ADVANCE: Array<{ value: Cue['advance']; label: string }> = [
  { value: 'none', label: 'wait for GO' },
  { value: 'on-start', label: 'start the next one too' },
  { value: 'on-end', label: 'start the next one when this ends' }
]

export interface Clause { id: string; label: string; present: boolean }

export interface Kit {
  /** Writes to the cue. */
  set: (patch: Patch) => void
  /** A pressable word: its id, what it reads, and the editor it opens. */
  tok: (id: string, label: ReactNode, editor: ReactNode, add?: boolean) => ReactNode
  /** The id of the word that is open, or null. A clause being added is open before it has a value. */
  open: string | null
  setOpen: (id: string | null) => void
  /** "After 2s, " when the cue has a delay, else null. Starts the sentence. */
  wait: ReactNode
  /** The sentence's first word, lower-cased when `wait` came before it. */
  lead: (word: string) => string
  /** " Then wait for GO." for a cue that is not inside a group, else null. Ends the sentence. */
  then: ReactNode
  /** The quiet plus that offers the clauses the sentence does not have yet. */
  more: (clauses: Clause[]) => ReactNode
  delayClause: Clause
  /** Names the cues a fade, stop or release points at. */
  targetName: (ids: string[]) => string
  /** The class for the sentence's <p>. */
  className: string
}

export interface SentenceProps<T extends Cue = Cue> { cue: T; cues: Cue[]; kit: Kit }
export type SentenceMap = Partial<Record<CueType, ComponentType<SentenceProps<any>>>>   // eslint-disable-line @typescript-eslint/no-explicit-any
export type DetailsMap = Partial<Record<CueType, ComponentType<{ cue: any; loose?: boolean }>>>          // eslint-disable-line @typescript-eslint/no-explicit-any

export function useKit(cue: Cue, cues: Cue[], sub: boolean): Kit {
  const updateCue = useStore(s => s.updateCue)
  const { open, setOpen, tok } = useWords(cue.id)
  const set = (patch: Patch): void => updateCue(cue.id, patch as Partial<Cue>)
  const className = sub ? 'rd-sentence rd-sentence-sub' : 'rd-sentence'

  const then = cue.parentId === null ? (
    <> Then {tok('advance', ADVANCE.find(entry => entry.value === cue.advance)?.label,
      <Pick value={cue.advance} options={ADVANCE} onChange={advance => { set({ advance }); setOpen(null) }} />)}.</>
  ) : null

  // Inside a timeline a thing's delay is where it sits on the group's clock; anywhere else
  // it is the cue's own wait before it starts.
  const parent = cue.parentId === null ? undefined : cues.find(entry => entry.id === cue.parentId)
  const onTimeline = parent?.type === 'group' && (parent as GroupCue).mode === 'timeline'
  const delay = onTimeline ? cue.timelineOffset : cue.preWait
  const setDelay = (value: number): void => set(onTimeline ? { timelineOffset: Math.round(value * 1000) } : { preWait: Math.round(value * 1000) })
  const hasDelay = delay > 0 || open === 'pre'
  const wait = hasDelay
    ? <>After {tok('pre', seconds(delay), <Num value={delay / 1000} unit="s" onChange={setDelay} />)}, </>
    : null
  const lead = (word: string): string => wait === null ? word : word.toLowerCase()

  /** The clauses this sentence could have and does not: one quiet plus that offers them. */
  const more = (clauses: Array<{ id: string; label: string; present: boolean }>): ReactNode => {
    const missing = clauses.filter(clause => !clause.present)
    if (missing.length === 0) return null
    return <> {tok('more', <Ico name="plus" />, (
      <span className="rd-pick">
        {missing.map(clause => <button key={clause.id} onClick={() => setOpen(clause.id)}>{clause.label}</button>)}
      </span>
    ), true)}</>
  }
  const delayClause = { id: 'pre', label: 'A delay first', present: hasDelay }

  const targetName = (ids: string[]): string => {
    if (ids.length === 0) return 'choose a cue'
    const first = cues.find(entry => entry.id === ids[0])
    const name = first ? first.name || first.number : 'a missing cue'
    return ids.length > 1 ? `${name} +${ids.length - 1}` : name
  }
  return { set, tok, open, setOpen, wait, lead, then, more, delayClause, targetName, className }
}

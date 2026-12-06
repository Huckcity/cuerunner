import type { ReactNode } from 'react'

// What a note is made of. A note is one thing the app says without being asked: what happened
// in a sentence, and the one or two things to do about it. Each kind of note is a hook in a
// `Notices*.tsx` file that answers with a `Source`; `Notices.tsx` ranks them and shows one.

/**
 * How much a note asks of the person reading it.
 * `decide`: nothing else should be done until it is answered (work was kept; bring it back?).
 * `failed`: something did not happen, or stopped (a save, a sound device).
 * `wait`: worth knowing, whenever there is a moment (an update, what a repair changed).
 */
export type Rank = 'decide' | 'failed' | 'wait'

export const RANKS: readonly Rank[] = ['decide', 'failed', 'wait']

/** One thing to do about a note: a button with a verb on it. */
export interface Act {
  label: string
  run: () => void
  main?: boolean
  disabled?: boolean
}

/** One answer to a decision, with what choosing it does written beside it. */
export interface Choice {
  label: string
  does: string
  run: () => void
  main?: boolean
  disabled?: boolean
  /**
   * The second press of an answer that cannot be undone. It stands at the far end of the row,
   * away from the first press, so two quick presses in one place never reach it.
   */
  confirm?: { label: string; run: () => void; disabled?: boolean }
}

export interface Note {
  /** Changes when the note is about something new, so a note put down comes back up for it. */
  id: string
  rank: Rank
  /** What happened, in one sentence. */
  say: ReactNode
  /** One quieter line under it. */
  more?: ReactNode
  acts?: Act[]
  choices?: Choice[]
  /** Where the details are: opens a sheet. */
  link?: { label: string; run: () => void }
  /** 0–1 for something under way; null when how far is not known yet. */
  progress?: number | null
}

/** What a kind of note answers with: the note, if there is one, and the sheet its details open in. */
export interface Source {
  note: Note | null
  sheet?: ReactNode
}

const two = (value: number): string => String(value).padStart(2, '0')

/** A time of day as the booth clock shows it. */
export function clock(ms: number): string {
  const at = new Date(ms)
  return `${two(at.getHours())}:${two(at.getMinutes())}`
}

/** When something happened, the way it would be said: "at 21:14 today", "on Tuesday at 21:14". */
export function when(ms: number, now: number = Date.now()): string {
  const at = new Date(ms)
  const midnight = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const days = Math.round((midnight(new Date(now)) - midnight(at)) / 86_400_000)
  const time = clock(ms)
  if (days === 0) return `at ${time} today`
  if (days === 1) return `at ${time} yesterday`
  if (days > 1 && days < 7) return `on ${at.toLocaleDateString(undefined, { weekday: 'long' })} at ${time}`
  const sameYear = at.getFullYear() === new Date(now).getFullYear()
  return `on ${at.toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) })} at ${time}`
}

/** "once", "twice", "3 times". */
export function times(count: number): string {
  return count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`
}

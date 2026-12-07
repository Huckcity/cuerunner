import type { AudioCue, Cue, FadeCue, GroupCue, StopCue } from '../../../shared/cue'
import { actedOnIds, expandTargets, fadeTargetIds, STOP_ALL, stopTargetIds } from '../../../shared/cueTargets'
import { slicedLengthMs, slicePieces, slicesInUse } from '../../../shared/slices'

/**
 * The show as the operator runs it: one row per press of GO.
 *
 * A press is the cue GO fires and everything that follows it without another press — the
 * cues its `advance` hands over to, and a group's children. Nothing here is stored: it is
 * read off the cue list every time, so the showfile is the one it always was.
 */

/** One thing a press does, placed on the press's own clock. */
export interface Thing {
  cue: Cue
  /** When it starts after GO, ms. Null when what comes before it has no known end. */
  startMs: number | null
  /** How long it lasts, ms. Null when it runs until something stops it. */
  lengthMs: number | null
  /** 0 for a cue at the top of the list, 1 for a group's child, and so on. */
  depth: number
  /** The group it sits in, when it sits in one. */
  group: GroupCue | null
}

export interface Press {
  /** The id of the cue GO fires: the press is selected by selecting it. */
  id: string
  head: Cue
  /** The cues at the top of the list that this press runs through, in order. */
  chain: Cue[]
  /** Everything it does, groups opened up. A group itself is not a thing. */
  things: Thing[]
  /** The longest known reach of the press, ms. */
  lengthMs: number
  /** Whether anything in it runs on with no known end. */
  openEnded: boolean
}

export type OrderRow =
  | { kind: 'press'; press: Press; index: number }
  | { kind: 'section'; cue: Cue; index: number }

/** A sound that outlives its press: a line down the margin from where it starts to where it stops. */
export interface Thread {
  cueId: string
  /** Row indices into the order. */
  from: number
  /** The row that stops it, or null when nothing ever does. */
  to: number | null
  lane: number
  colour: number
}

export type LaneMark = 'start' | 'thru' | 'end' | 'loose'

export interface Order {
  rows: OrderRow[]
  presses: Press[]
  threads: Thread[]
  /** For each row, what each lane draws there. */
  lanes: Array<Array<{ mark: LaneMark; colour: number } | null>>
  laneCount: number
  /** Cue id to the thread it starts, for colouring the cue and what stops it. */
  threadOf: Map<string, Thread>
}

export const THREAD_COLOURS = 4
const MAX_LANES = 4

/** How long a cue lasts once it has started. Null: until something stops it. */
export function cueLengthMs(cue: Cue, cues: readonly Cue[]): number | null {
  if (cue.type === 'audio') {
    const audio = cue as AudioCue
    const end = audio.endTime ?? audio.duration
    // A sound cut into slices plays each as its slice says: one passed over adds nothing,
    // and one held in a loop has no end until something lets it go.
    if (slicesInUse(audio.slices)) return slicedLengthMs(slicePieces(audio.slices, audio.startTime, end), audio.playbackRate)
    if (audio.loopCount < 0) return null
    const span = Math.max(0, end - audio.startTime)
    const rate = audio.playbackRate > 0 ? audio.playbackRate : 1
    return (span * (audio.loopCount + 1)) / rate
  }
  if (cue.type === 'group') {
    const children = cues.filter(child => child.parentId === cue.id)
    if (cue.mode === 'playlist' || cue.mode === 'random') return 0
    let total = 0
    for (const child of children) {
      const length = cueLengthMs(child, cues)
      if (length === null) return null
      if (cue.mode === 'timeline') total = Math.max(total, child.timelineOffset + length)
      else total += child.preWait + length + child.postWait
    }
    return total
  }
  return Math.max(0, cue.duration)
}

function placeCue(cue: Cue, cues: readonly Cue[], at: number | null, depth: number, group: GroupCue | null, out: Thing[]): void {
  const start = at === null ? null : at + cue.preWait
  if (cue.type !== 'group') {
    out.push({ cue, startMs: start, lengthMs: cueLengthMs(cue, cues), depth, group })
    return
  }
  const children = cues.filter(child => child.parentId === cue.id)
  let cursor = start
  for (const child of children) {
    if (cue.mode === 'timeline') {
      placeCue(child, cues, start === null ? null : start + child.timelineOffset, depth + 1, cue, out)
    } else if (cue.mode === 'sequence') {
      placeCue(child, cues, cursor, depth + 1, cue, out)
      const length = cueLengthMs(child, cues)
      cursor = cursor === null || length === null ? null : cursor + child.preWait + length + child.postWait
    } else {
      // One per GO, or one at random: each is its own beginning.
      placeCue(child, cues, start, depth + 1, cue, out)
    }
  }
}

/** The presses of one list, from its cues in running order (children included). */
export function buildOrder(listCues: readonly Cue[]): Order {
  const top = listCues.filter(cue => cue.parentId === null)
  const rows: OrderRow[] = []
  const presses: Press[] = []

  for (let i = 0; i < top.length; i++) {
    const head = top[i]
    // A note that hands over to nothing is a heading in the running order.
    if (head.type === 'memo' && head.advance === 'none') {
      rows.push({ kind: 'section', cue: head, index: rows.length })
      continue
    }
    const chain = [head]
    while (chain[chain.length - 1].advance !== 'none' && i + 1 < top.length) chain.push(top[++i])

    const things: Thing[] = []
    let at: number | null = 0
    for (const cue of chain) {
      placeCue(cue, listCues, at, 0, null, things)
      if (cue.advance === 'on-end') {
        const length = cueLengthMs(cue, listCues)
        at = at === null || length === null ? null : at + cue.preWait + length + cue.postWait
      }
    }
    let lengthMs = 0
    let openEnded = false
    for (const thing of things) {
      if (thing.startMs === null || thing.lengthMs === null) { openEnded = true; continue }
      lengthMs = Math.max(lengthMs, thing.startMs + thing.lengthMs)
    }
    const press: Press = { id: head.id, head, chain, things, lengthMs, openEnded }
    presses.push(press)
    rows.push({ kind: 'press', press, index: rows.length })
  }

  const threads = findThreads(rows, listCues)
  const laneCount = threads.reduce((most, thread) => Math.max(most, thread.lane + 1), 0)
  const lanes = rows.map((_, row) => {
    const marks: Array<{ mark: LaneMark; colour: number } | null> = Array.from({ length: laneCount }, () => null)
    for (const thread of threads) {
      if (row < thread.from) continue
      if (thread.to !== null && row > thread.to) continue
      const mark: LaneMark = row === thread.from ? 'start'
        : thread.to === null ? 'loose'
          : row === thread.to ? 'end' : 'thru'
      marks[thread.lane] = { mark, colour: thread.colour }
    }
    return marks
  })
  const threadOf = new Map(threads.map(thread => [thread.cueId, thread]))
  return { rows, presses, threads, lanes, laneCount, threadOf }
}

/** Whether a cue is one a fade or a stop can take away. */
function sustains(cue: Cue): boolean {
  return cue.type === 'audio' || cue.type === 'video' || cue.type === 'input' || cue.type === 'camera'
}

/** The ids a cue takes away when it fires: a stop's targets, a fade's when it stops them, or the sound a release lets go. */
function takenAway(cue: Cue, cues: readonly Cue[]): Set<string> | 'all' {
  if (cue.type === 'stop') {
    const ids = stopTargetIds(cue as StopCue)
    if (ids === STOP_ALL) return 'all'
    return new Set(expandTargets(cues, ids).map(target => target.id))
  }
  if (cue.type === 'fade') {
    const fade = cue as FadeCue
    const ends = fade.stopTargetWhenDone || (fade.fadeProperty === 'volume' && fade.targetValue <= 0)
    if (!ends) return new Set()
    return new Set(expandTargets(cues, fadeTargetIds(fade)).map(target => target.id))
  }
  // A release lets a sound out of its loop to run to its end: the loop is over from there.
  if (cue.type === 'devamp') return new Set(actedOnIds(cue))
  return new Set()
}

function findThreads(rows: OrderRow[], cues: readonly Cue[]): Thread[] {
  const found: Array<Omit<Thread, 'lane' | 'colour'>> = []
  rows.forEach((row, from) => {
    if (row.kind !== 'press') return
    for (const thing of row.press.things) {
      if (!sustains(thing.cue)) continue
      let to: number | null = null
      for (let later = from; later < rows.length && to === null; later++) {
        const other = rows[later]
        if (other.kind !== 'press') continue
        for (const candidate of other.press.things) {
          const taken = takenAway(candidate.cue, cues)
          if (taken === 'all' ? later > from : taken.has(thing.cue.id)) {
            to = later
            break
          }
        }
      }
      // Stopped by the press that started it: nothing to draw.
      if (to === from) continue
      // A sound that ends by itself is a line only when something later reaches for it by name.
      if (thing.lengthMs !== null) {
        to = null
        for (let later = from + 1; later < rows.length && to === null; later++) {
          const other = rows[later]
          if (other.kind !== 'press') continue
          if (other.press.things.some(candidate => actedOnIds(candidate.cue).includes(thing.cue.id))) to = later
        }
        if (to === null) continue
      }
      found.push({ cueId: thing.cue.id, from, to })
    }
  })

  const laneFreeAt: number[] = []
  const threads: Thread[] = []
  found.forEach((thread, index) => {
    let lane = laneFreeAt.findIndex(free => free <= thread.from)
    if (lane < 0) lane = Math.min(laneFreeAt.length, MAX_LANES - 1)
    laneFreeAt[lane] = thread.to === null ? Number.POSITIVE_INFINITY : thread.to + 1
    threads.push({ ...thread, lane, colour: index % THREAD_COLOURS })
  })
  return threads
}

/** The press a cue belongs to: the one it heads, or the one that runs through it. */
export function pressOfCue(order: Order, cueId: string | null): Press | null {
  if (cueId === null) return null
  for (const press of order.presses) {
    if (press.id === cueId) return press
    if (press.chain.some(cue => cue.id === cueId)) return press
    if (press.things.some(thing => thing.cue.id === cueId)) return press
  }
  return null
}

/**
 * The press GO fires from here: the cue's own, or, standing on a heading, the first press
 * under it. A heading is a place in the list and nothing to fire, so it never costs a GO.
 */
export function standbyPress(order: Order, cueId: string | null): Press | null {
  const own = pressOfCue(order, cueId)
  if (own !== null || cueId === null) return own
  const heading = order.rows.find(row => row.kind === 'section' && row.cue.id === cueId)
  if (heading === undefined) return null
  for (let index = heading.index + 1; index < order.rows.length; index++) {
    const row = order.rows[index]
    if (row.kind === 'press') return row.press
  }
  return null
}

/**
 * The press GO fires from here, which is the one the GO button names. A cue skipped tonight
 * is stepped over, as the runner steps over it: standing on one, GO fires the next press that
 * still has something in the show, and with none left it fires nothing. The standby mark
 * stays with the press stood on (`standbyPress`), which says for itself that it is skipped.
 */
export function firingPress(order: Order, cueId: string | null): Press | null {
  const from = standbyPress(order, cueId)
  if (from === null) return null
  for (let at = order.presses.indexOf(from); at >= 0 && at < order.presses.length; at++) {
    if (order.presses[at].chain.some(cue => cue.isArmed)) return order.presses[at]
  }
  return null
}

/** A length as the running order writes it: 2.5s, 12s, 1:48. Tenths only under ten seconds. */
export function shortTime(ms: number | null): string {
  if (ms === null) return '∞'
  if (ms <= 0) return ''
  const seconds = ms / 1000
  if (seconds < 10) return `${(Math.round(seconds * 10) / 10).toString()}s`
  // Rounded before it is split, so 59.6 seconds is the minute it rounds to and never "60s".
  const whole = Math.round(seconds)
  if (whole < 60) return `${whole}s`
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export function firstLine(text: string): string {
  return text.split('\n').find(line => line.trim() !== '')?.trim() ?? ''
}

/** Cue types in the words someone who has never run a show would use. */
export const TYPE_LABEL: Record<Cue['type'], string> = {
  audio: 'Sound', fade: 'Fade', stop: 'Stop', wait: 'Wait', group: 'Group', memo: 'Heading',
  light: 'Lights', eos: 'ETC Eos', mic: 'Mic', scene: 'Mic scene', video: 'Video', image: 'Picture', text: 'Text',
  camera: 'Camera', input: 'Live input', devamp: 'Release loop', midi: 'MIDI', midiFile: 'MIDI file',
  osc: 'OSC', network: 'Web request', script: 'Script', msc: 'Show control', timecode: 'Timecode',
  control: 'Control'
}

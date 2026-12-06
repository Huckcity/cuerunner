import { type LogEntry } from '../store'
import type { ShowEvent } from '../../../shared/show'
import type { MidiMessageKind } from '../../../shared/cue'

// The session's history as the Activity page reads it: the cues' own lines and what came in
// from the show, joined into one list.

function describeMidi(message: MidiMessageKind): string {
  switch (message.kind) {
    case 'noteOn':
    case 'noteOff':
      return `${message.kind} ch${message.channel} ${message.note}/${message.velocity}`
    case 'cc':
      return `cc ch${message.channel} ${message.controller}/${message.value}`
    case 'programChange':
      return `programChange ch${message.channel} ${message.program}`
    case 'sysex':
      return `sysex ${message.data.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')}`
  }
}

/** One line of what came in from the show, in the terms the operator thinks in. */
export function describeEvent(event: ShowEvent): string {
  switch (event.kind) {
    case 'osc': {
      const head = `${event.address} from ${event.from}`
      const args = event.args.map(arg => String(arg.value)).join(', ')
      return args.length === 0 ? head : `${head} ${args}`
    }
    case 'midi':
      return describeMidi(event.message)
    case 'device':
      return `${event.device.name} ${event.device.online ? 'online' : 'offline'}`
    case 'alert':
      return `${event.alert.level}: ${event.alert.message}`
    case 'service':
      return event.service.detail
        ? `${event.service.label} ${event.service.state}: ${event.service.detail}`
        : `${event.service.label} ${event.service.state}`
    case 'redundancy':
      // The status line already says what this machine is and what it has heard; the
      // log adds what it last did about it, which is the part an operator reads back
      // the next morning.
      return event.status.lastEvent
        ? `${event.status.detail}; ${event.status.lastEvent}`
        : event.status.detail
  }
}

export type LogFilter = 'all' | 'cues' | 'show'

type Row =
  | { kind: 'entry'; at: number; key: string; entry: LogEntry; repeat?: number }
  | { kind: 'event'; at: number; key: string; event: ShowEvent; repeat?: number }

/**
 * What a row says, for the purpose of noticing that two say the same thing. A label is
 * part of it: the same sentence from two different cues is two pieces of news.
 */
function rowText(row: Row): string {
  return row.kind === 'entry'
    ? `${row.entry.label ?? ''}\u0000${row.entry.message}`
    : `${row.event.kind}\u0000${describeEvent(row.event)}`
}

/**
 * Lines in a row that say the same thing are one line with a count. A redundancy status
 * is the case that made this worth doing — the same sentence can be published twice in a
 * second as a machine's picture of its partner changes and changes back — but it applies
 * to anything: a script that logs the same line twice is one line that happened twice.
 * Only *adjacent* lines join, so a repeat separated by anything else stays visible.
 */
function joinRepeats(rows: Row[]): Row[] {
  const joined: Row[] = []
  for (const row of rows) {
    const previous = joined.at(-1)
    if (previous && rowText(previous) === rowText(row)) {
      joined[joined.length - 1] = { ...previous, repeat: (previous.repeat ?? 1) + 1 }
      continue
    }
    joined.push(row)
  }
  return joined
}

/**
 * One history for the session: the cues' own lines and what came in from the show,
 * newest last. Alerts are already written into the log as entries when they are raised,
 * so the show's copy of them is left out rather than said twice; a service starting and
 * stopping is the monitor's to show as a state, and one that fails raises an alert.
 */
export function logRows(log: LogEntry[], events: ShowEvent[], filter: LogFilter): Row[] {
  const entries: Row[] = filter === 'show'
    ? []
    : log.map(entry => ({ kind: 'entry', at: entry.at, key: `log-${entry.id}`, entry }))
  const incoming: Row[] = filter === 'cues'
    ? []
    : events
        .filter(event => event.kind !== 'alert' && event.kind !== 'service')
        .map((event, index) => ({ kind: 'event', at: event.at, key: `event-${event.at}-${index}`, event }))
  // A stable sort keeps each source's own order among lines stamped the same moment.
  return joinRepeats([...entries, ...incoming].sort((a, b) => a.at - b.at))
}

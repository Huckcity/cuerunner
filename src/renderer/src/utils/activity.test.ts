// The session's one history, as the Activity page reads it: what the cues did and what the
// show sent in, newest last, each line said once, with either half on its own.
import { describe, it, expect } from 'vitest'
import { describeEvent, logRows } from './activity'
import type { LogEntry } from '../store'
import type { MidiMessageKind } from '../../../shared/cue'
import type { DeviceState, ServiceStatus, ShowAlert, ShowEvent } from '../../../shared/show'

const AT = 1_700_000_000_000

function entry(id: number, at: number, message: string): LogEntry {
  return { id, at, level: 'info', message, label: '1 · Walk-in' }
}

function service(overrides: Partial<ServiceStatus> = {}): ServiceStatus {
  return { id: 'osc-in', label: 'OSC in', state: 'running', detail: 'listening on 0.0.0.0:53000', since: AT, ...overrides }
}

function device(overrides: Partial<DeviceState> = {}): DeviceState {
  return { id: 'shure:1', service: 'shure', name: 'SM58 #1', online: true, lastSeen: AT, ...overrides }
}

function alert(overrides: Partial<ShowAlert> = {}): ShowAlert {
  return { id: 1, at: AT, level: 'critical', source: 'shure', message: 'Shure API unreachable', ...overrides }
}

const EVENTS: ShowEvent[] = [
  { kind: 'osc', at: AT + 1000, from: '192.168.1.4:8000', address: '/cue/1/go', args: [{ type: 'i', value: 1 }] },
  { kind: 'midi', at: AT + 3000, device: 'Launchpad', message: { kind: 'noteOn', channel: 1, note: 60, velocity: 100 } },
  { kind: 'alert', at: AT + 4000, alert: alert({ at: AT + 4000, level: 'warning', source: 'rf', message: 'Pack 2 battery low' }) },
  { kind: 'service', at: AT + 5000, service: service({ state: 'failed', detail: 'connection refused' }) }
]

/** A redundancy status carrying one line of what a machine has heard. */
function status(at: number, detail: string, lastEvent: string | null = null): ShowEvent {
  return {
    kind: 'redundancy',
    at,
    status: {
      at, enabled: true, role: 'standby', name: 'desk-b', driving: false, term: 0, listening: true,
      detail, peer: null, lastEvent, lastNotice: null
    }
  }
}

describe('logRows', () => {
  const log = [entry(1, AT, 'started'), entry(2, AT + 2000, 'completed in 2000ms')]

  it('interleaves the cues and the show by time, and says nothing twice', () => {
    // Alerts are already log entries, and a service's state is said where it stands.
    const rows = logRows(log, EVENTS, 'all')
    expect(rows.map(row => row.kind === 'entry' ? row.entry.message : row.event.kind))
      .toEqual(['started', 'osc', 'completed in 2000ms', 'midi'])
  })

  it('says a line that happened twice in a row once, with the count', () => {
    // A machine's status can say the same thing twice in a second as its picture of its
    // partner changes and changes back; two lines that read the same are one line that
    // happened twice.
    const twice: ShowEvent[] = [
      status(AT + 1000, 'standing by — desk-a in sync'),
      status(AT + 1400, 'standing by — desk-a in sync'),
      status(AT + 2000, 'running the show — desk-a has gone quiet'),
      status(AT + 2400, 'standing by — desk-a in sync')
    ]
    const rows = logRows([], twice, 'show')
    expect(rows.map(row => row.repeat ?? 1)).toEqual([2, 1, 1])
    expect(rows.map(row => row.kind === 'event' ? describeEvent(row.event) : row.entry.message))
      .toEqual([
        'standing by — desk-a in sync',
        'running the show — desk-a has gone quiet',
        'standing by — desk-a in sync'
      ])
  })

  it('keeps two lines apart when they only look alike', () => {
    // The label is part of what a line says: the same sentence from two cues is two
    // pieces of news.
    const rows = logRows(
      [entry(1, AT, 'started'), { ...entry(2, AT + 10, 'started'), label: '2 · Entrance' }],
      [],
      'cues'
    )
    expect(rows.map(row => row.repeat ?? 1)).toEqual([1, 1])
  })

  it('filters to either half', () => {
    expect(logRows(log, EVENTS, 'cues').every(row => row.kind === 'entry')).toBe(true)
    expect(logRows(log, EVENTS, 'show').map(row => row.kind === 'event' && row.event.kind))
      .toEqual(['osc', 'midi'])
  })
})

describe('describeEvent', () => {
  function midi(message: MidiMessageKind): string {
    return describeEvent({ kind: 'midi', at: AT, device: 'Launchpad', message })
  }

  it('names the sender and the arguments of an OSC message', () => {
    expect(describeEvent({
      kind: 'osc', at: AT, from: '192.168.1.4:8000', address: '/cue/1/go',
      args: [{ type: 'i', value: 1 }, { type: 'f', value: 2 }]
    })).toBe('/cue/1/go from 192.168.1.4:8000 1, 2')

    expect(describeEvent({ kind: 'osc', at: AT, from: '192.168.1.4:8000', address: '/cue/1/go', args: [] }))
      .toBe('/cue/1/go from 192.168.1.4:8000')
  })

  it('spells out every MIDI message', () => {
    expect(midi({ kind: 'noteOn', channel: 1, note: 60, velocity: 100 })).toBe('noteOn ch1 60/100')
    expect(midi({ kind: 'noteOff', channel: 2, note: 61, velocity: 0 })).toBe('noteOff ch2 61/0')
    expect(midi({ kind: 'cc', channel: 3, controller: 7, value: 64 })).toBe('cc ch3 7/64')
    expect(midi({ kind: 'programChange', channel: 4, program: 12 })).toBe('programChange ch4 12')
    expect(midi({ kind: 'sysex', data: [240, 65, 247] })).toBe('sysex F0 41 F7')
  })

  it('reports a device as online or offline', () => {
    expect(describeEvent({ kind: 'device', at: AT, device: device() })).toBe('SM58 #1 online')
    expect(describeEvent({ kind: 'device', at: AT, device: device({ online: false }) })).toBe('SM58 #1 offline')
  })

  it('leads an alert with its level', () => {
    expect(describeEvent({ kind: 'alert', at: AT, alert: alert({ level: 'warning' }) }))
      .toBe('warning: Shure API unreachable')
  })

  it('reports a service as label, state and detail', () => {
    expect(describeEvent({ kind: 'service', at: AT, service: service() }))
      .toBe('OSC in running: listening on 0.0.0.0:53000')
    expect(describeEvent({ kind: 'service', at: AT, service: service({ state: 'stopped', detail: '' }) }))
      .toBe('OSC in stopped')
  })

  it('adds what a backup machine last did to what it is', () => {
    expect(describeEvent(status(AT, 'standing by — desk-a in sync'))).toBe('standing by — desk-a in sync')
    expect(describeEvent(status(AT, 'running the show', 'took over from desk-a'))).toBe('running the show; took over from desk-a')
  })
})

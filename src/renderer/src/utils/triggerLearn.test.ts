// The reading of one arriving message as the trigger it would be. A cue is taught what
// fires it by sending the message from the desk, so what this lets through, and what it
// passes over while the cue goes on waiting, is the whole of that lesson.
import { describe, it, expect } from 'vitest'
import { triggerFromEvent } from './triggerLearn'
import { encodeMsc } from './msc'
import type { MidiMessageKind } from '../../../shared/cue'
import type { MidiInEvent, OscInEvent } from '../../../shared/show'

const AT = 1_700_000_000_000
const osc = (address: string): OscInEvent => ({ kind: 'osc', at: AT, from: '10.0.0.5:8000', address, args: [] })
const midi = (message: MidiMessageKind): MidiInEvent => ({ kind: 'midi', at: AT, device: 'IAC Bus 1', message })

describe('triggerFromEvent', () => {
  it('reads an OSC message as its address, and nothing else as OSC', () => {
    expect(triggerFromEvent('osc', osc('/eos/cue/12/fire')))
      .toEqual({ id: expect.any(String), kind: 'osc', address: '/eos/cue/12/fire' })
    expect(triggerFromEvent('osc', midi({ kind: 'noteOn', channel: 3, note: 64, velocity: 100 }))).toBeNull()
  })

  it('reads a note, a controller and a program change by what identifies them, without how hard or how far', () => {
    expect(triggerFromEvent('midi', midi({ kind: 'noteOn', channel: 3, note: 64, velocity: 100 })))
      .toEqual({ id: expect.any(String), kind: 'midi', device: 'IAC Bus 1', message: { kind: 'noteOn', channel: 3, note: 64 } })
    expect(triggerFromEvent('midi', midi({ kind: 'cc', channel: 2, controller: 7, value: 99 })))
      .toEqual({ id: expect.any(String), kind: 'midi', device: 'IAC Bus 1', message: { kind: 'cc', channel: 2, controller: 7 } })
    expect(triggerFromEvent('midi', midi({ kind: 'programChange', channel: 5, program: 12 })))
      .toEqual({ id: expect.any(String), kind: 'midi', device: 'IAC Bus 1', message: { kind: 'programChange', channel: 5, program: 12 } })
  })

  it('passes over a sysex and a release, which cannot answer a MIDI trigger', () => {
    expect(triggerFromEvent('midi', midi({ kind: 'sysex', data: [0x7e, 0x00] }))).toBeNull()
    expect(triggerFromEvent('midi', midi({ kind: 'noteOff', channel: 3, note: 64, velocity: 0 }))).toBeNull()
    expect(triggerFromEvent('midi', osc('/eos/cue/12/fire'))).toBeNull()
  })

  it('reads a show control command with every part the desk sent', () => {
    const command = encodeMsc({ deviceId: 12, format: 'sound', command: 'go', cueNumber: '4/7', cueList: '2' })
    expect(triggerFromEvent('msc', midi(command))).toEqual({
      id: expect.any(String), kind: 'msc', device: 'IAC Bus 1',
      deviceId: 12, format: 'sound', command: 'go', cueNumber: '4/7', cueList: '2'
    })
  })

  it('passes over a sysex that is not show control, and a plain note, while waiting for a command', () => {
    expect(triggerFromEvent('msc', midi({ kind: 'sysex', data: [0x00, 0x20, 0x33, 0x02] }))).toBeNull()
    expect(triggerFromEvent('msc', midi({ kind: 'noteOn', channel: 1, note: 60, velocity: 127 }))).toBeNull()
  })

  it('gives each trigger an id of its own', () => {
    const first = triggerFromEvent('osc', osc('/go'))
    const second = triggerFromEvent('osc', osc('/go'))
    expect(first?.id).not.toBe(second?.id)
  })
})

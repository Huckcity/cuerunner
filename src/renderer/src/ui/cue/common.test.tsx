// What fires a cue besides GO. Each way is a sentence under the cue, added from the quiet line
// at the foot of the panel: an address typed, a message chosen and its words changed, or the
// next message from a desk taken as it arrives. These hold what the operator reads, what is
// written to the cue, and the reading of the event river behind "send it now".
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act } from 'react'
import { triggerName } from './common-triggers'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import { setTimecodeStatus } from '../../engine/timecodeStatus'
import { idleReceiverStatus } from '../../../../shared/timecode'
import type { Cue, CueTrigger, MidiMessageKind } from '../../../../shared/cue'
import type { MidiInEvent, OscInEvent, ShowEvent } from '../../../../shared/show'
import { button, field, has, key, Panel, press, sentence, sentences, stage, type, type Stage } from '../../../../test/cueHands'

const AT = 1_700_000_000_000

/** A note-on on ch3, the shape a desk sends and a trigger is made from. */
const NOTE_ON: MidiMessageKind = { kind: 'noteOn', channel: 3, note: 64, velocity: 100 }

const oscEvent = (address: string): OscInEvent => ({ kind: 'osc', at: AT, from: '10.0.0.5:8000', address, args: [] })
const midiEvent = (device: string, message: MidiMessageKind): MidiInEvent => ({ kind: 'midi', at: AT, device, message })

/** Each MIDI message a cue can answer: the choice that names it, what is stored, and how the sentence reads. */
const MIDI_CASES = [
  { choice: 'a note', message: { kind: 'noteOn', channel: 1, note: 60 }, reads: 'note 60' },
  { choice: 'a controller', message: { kind: 'cc', channel: 1, controller: 60 }, reads: 'controller 60' },
  { choice: 'a program change', message: { kind: 'programChange', channel: 1, program: 60 }, reads: 'program 60' }
] as const

describe('what fires a cue besides GO', () => {
  let on: Stage
  let cueId: string

  beforeEach(async () => {
    on = stage()
    const cue = createCue('wait')
    cueId = cue.id
    useStore.setState({ cues: [cue], selectedId: cue.id, selectedIds: [cue.id], showEvents: [] })
    ;(window.cuerunner.midi.listInputPorts as unknown as Mock).mockResolvedValue(['IAC Bus 1'])
    setTimecodeStatus({ receiver: { ...idleReceiverStatus('artnet'), rate: '30' }, generators: [] })
  })

  afterEach(() => {
    on.close()
    vi.restoreAllMocks()
    useStore.setState({ cues: [], selectedId: null, selectedIds: [], showEvents: [] })
  })

  const triggers = (): CueTrigger[] => (useStore.getState().cues.find(c => c.id === cueId) as Cue).triggers ?? []
  const fires = (): string[] => sentences(on.container).filter(text => text.startsWith('Also fires'))

  function seed(list: CueTrigger[]): void {
    useStore.setState(s => ({ cues: s.cues.map(c => c.id === cueId ? { ...c, triggers: list } : c) }))
  }

  function pushEvents(...events: ShowEvent[]): void {
    act(() => { useStore.setState(s => ({ showEvents: [...s.showEvents, ...events] })) })
  }

  /** Opens the line that waits for a message, the way the operator gets to it. */
  async function listen(): Promise<void> {
    await press(button(on.container, 'How else it is fired'))
    await press(button(on.container, 'A message from other gear'))
  }

  it('says nothing about firing on a cue only GO fires, and keeps the ways to add one behind one quiet line', async () => {
    await on.show(<Panel />)

    expect(fires()).toEqual([])
    expect(has(on.container, 'How else it is fired')).toBe(true)
    // Folded: the ways themselves are not on screen until they are asked for.
    expect(has(on.container, 'A key to fire it')).toBe(false)

    await press(button(on.container, 'How else it is fired'))
    for (const way of ['A key to fire it', 'A time of day', 'A message from other gear']) expect(has(on.container, way)).toBe(true)
  })

  it('adds an OSC address that is typed, and says it as a sentence', async () => {
    await on.show(<Panel />)
    await listen()
    await press(button(on.container, 'OSC'))

    await type(field(on.container), '/eos/cue/12/fire')
    expect(triggers()).toEqual([])
    await key('Enter')

    expect(triggers()).toEqual([{ id: expect.any(String), kind: 'osc', address: '/eos/cue/12/fire' }])
    expect(fires()).toEqual(['Also fires when the OSC message /eos/cue/12/fire arrives.'])
    // The word is closed again: nothing is left waiting for a second address.
    expect(on.container.querySelector('.rd-tok-pop')).toBeNull()
  })

  it('keeps nothing when the address is left empty', async () => {
    await on.show(<Panel />)
    await listen()
    await press(button(on.container, 'OSC'))
    await key('Enter')

    expect(triggers()).toEqual([])
    expect(fires()).toEqual([])
  })

  it('drops what was typed when the word is closed with Escape', async () => {
    await on.show(<Panel />)
    await listen()
    await press(button(on.container, 'OSC'))
    await type(field(on.container), '/eos/cue/12/fire')
    await key('Escape')

    expect(triggers()).toEqual([])
  })

  it.each(MIDI_CASES)('writes a MIDI trigger as $choice, from the input that is plugged in', async ({ choice, message, reads }) => {
    await on.show(<Panel />)
    await listen()
    await press(button(on.container, 'MIDI'))
    // It is written with what a desk most often sends, and its first word is left open.
    await press(button(on.container, choice))

    expect(triggers()).toEqual([{ id: expect.any(String), kind: 'midi', device: 'IAC Bus 1', message }])
    expect(fires()).toEqual([`Also fires when ${reads} arrives on channel 1 from IAC Bus 1.`])
  })

  it('changes the number of a MIDI trigger where it is said', async () => {
    seed([{ id: 'm', kind: 'midi', device: 'IAC Bus 1', message: { kind: 'cc', channel: 2, controller: 7 } }])
    await on.show(<Panel />)

    await press([...on.container.querySelectorAll<HTMLElement>('.rd-tok')].find(el => el.textContent === 'controller 7')!)
    await type(field(on.container), '12')

    expect(triggers()[0]).toMatchObject({ message: { kind: 'cc', channel: 2, controller: 12 } })
    expect(fires()).toEqual(['Also fires when controller 12 arrives on channel 2 from IAC Bus 1.'])
  })

  it('removes one trigger and leaves the other standing', async () => {
    seed([
      { id: 'a', kind: 'osc', address: '/one' },
      { id: 'b', kind: 'midi', device: 'IAC Bus 1', message: { kind: 'cc', channel: 2, controller: 7 } }
    ])
    await on.show(<Panel />)
    expect(fires()).toEqual([
      'Also fires when the OSC message /one arrives.',
      'Also fires when controller 7 arrives on channel 2 from IAC Bus 1.'
    ])

    await press(button(on.container, 'Stop the OSC message /one firing this cue'))

    expect(triggers()).toEqual([
      { id: 'b', kind: 'midi', device: 'IAC Bus 1', message: { kind: 'cc', channel: 2, controller: 7 } }
    ])
    expect(fires()).toEqual(['Also fires when controller 7 arrives on channel 2 from IAC Bus 1.'])
  })

  it('takes the next OSC message that arrives', async () => {
    await on.show(<Panel />)
    await listen()
    expect(sentence(on.container, 'Also fires when')).toContain('a message')

    pushEvents(oscEvent('/eos/cue/12/fire'))

    expect(triggers()).toEqual([{ id: expect.any(String), kind: 'osc', address: '/eos/cue/12/fire' }])
    expect(fires()).toEqual(['Also fires when the OSC message /eos/cue/12/fire arrives.'])
  })

  it('takes a MIDI message, passing over a sysex and a release that cannot answer one', async () => {
    await on.show(<Panel />)
    await listen()

    pushEvents(midiEvent('IAC Bus 1', { kind: 'sysex', data: [0x7e, 0x00] }))
    pushEvents(midiEvent('IAC Bus 1', { kind: 'noteOff', channel: 3, note: 64, velocity: 0 }))
    expect(triggers()).toHaveLength(0)
    // Still waiting: the line has not gone away.
    expect(sentence(on.container, 'Also fires when')).toContain('a message')

    pushEvents(midiEvent('IAC Bus 1', NOTE_ON))
    expect(triggers()).toEqual([
      { id: expect.any(String), kind: 'midi', device: 'IAC Bus 1', message: { kind: 'noteOn', channel: 3, note: 64 } }
    ])
    expect(fires()).toEqual(['Also fires when note 64 arrives on channel 3 from IAC Bus 1.'])
  })

  it('does not take a message that had already arrived before it was asked to listen', async () => {
    useStore.setState({ showEvents: [oscEvent('/old')] })
    await on.show(<Panel />)
    await listen()

    expect(triggers()).toEqual([])
    pushEvents(oscEvent('/new'))
    expect(triggers()).toEqual([{ id: expect.any(String), kind: 'osc', address: '/new' }])
  })

  it('keeps one way of firing when the same message is heard for a cue that already answers it', async () => {
    seed([{ id: 'a', kind: 'osc', address: '/one' }])
    await on.show(<Panel />)
    await listen()

    pushEvents(oscEvent('/one'))

    expect(triggers()).toEqual([{ id: 'a', kind: 'osc', address: '/one' }])
  })

  it('stops listening once the word is closed', async () => {
    await on.show(<Panel />)
    await listen()
    await key('Escape')

    pushEvents(oscEvent('/eos/cue/12/fire'), midiEvent('IAC Bus 1', NOTE_ON))

    expect(triggers()).toHaveLength(0)
    expect(fires()).toEqual([])
  })

  it('hears a message on a river that is already at its cap', async () => {
    // The store trims the river from the front at 300 events, so a full river stays 300
    // long: a read head kept as a count would sit at 300 of 300 and wait for ever, on every
    // message, until the log was cleared.
    const full = Array.from({ length: 300 }, (_, i) => oscEvent(`/filler/${i}`))
    act(() => { useStore.getState().applyShowEvents(full) })
    expect(useStore.getState().showEvents).toHaveLength(300)
    await on.show(<Panel />)
    await listen()

    act(() => { useStore.getState().applyShowEvents([oscEvent('/eos/cue/12/fire')]) })
    expect(useStore.getState().showEvents).toHaveLength(300)

    expect(triggers()).toEqual([{ id: expect.any(String), kind: 'osc', address: '/eos/cue/12/fire' }])
  })

  it('says when OSC is not being listened for, where the message would have been waited for', async () => {
    useStore.setState(s => ({ showSettings: { ...s.showSettings, oscIn: { ...s.showSettings.oscIn, enabled: false } } }))
    await on.show(<Panel />)
    await listen()

    expect(on.container.textContent).toContain('OSC is not being listened for.')
    expect(has(on.container, 'Turn it on')).toBe(true)
  })

  // ── A frame of the incoming timecode ──

  it('adds a frame typed as seconds, as the label at the rate the clock is read at', async () => {
    await on.show(<Panel />)
    await listen()
    await press(button(on.container, 'Timecode'))

    await type(field(on.container), '120s')
    await key('Enter')

    expect(triggers()).toEqual([{ id: expect.any(String), kind: 'timecode', timecode: '00:02:00:00' }])
    expect(fires()).toEqual(['Also fires when the timecode reaches 00:02:00:00.'])
  })

  it('refuses a frame the rate does not have, and says so', async () => {
    await on.show(<Panel />)
    await listen()
    await press(button(on.container, 'Timecode'))

    await type(field(on.container), '00:00:00:30')
    expect(on.container.querySelector('.rd-common-say')?.textContent)
      .toBe('That is not a frame at 30 fps, the rate the timecode is read at.')

    await key('Enter')
    expect(triggers()).toEqual([])
  })
})

describe('how a trigger is named on the cross that takes it away', () => {
  it('names an OSC address', () => {
    expect(triggerName({ id: 'a', kind: 'osc', address: '/eos/cue/12/fire' })).toBe('the OSC message /eos/cue/12/fire')
  })

  it('names the note, the controller and the program', () => {
    expect(triggerName({ id: 'a', kind: 'midi', device: 'IAC Bus 1', message: { kind: 'noteOn', channel: 1, note: 60 } }))
      .toBe('the MIDI note 60')
    expect(triggerName({ id: 'a', kind: 'midi', device: 'Launchpad', message: { kind: 'cc', channel: 5, controller: 7 } }))
      .toBe('the MIDI controller 7')
    expect(triggerName({ id: 'b', kind: 'midi', device: 'Launchpad', message: { kind: 'programChange', channel: 5, program: 12 } }))
      .toBe('the MIDI program 12')
  })

  it('names a frame of the timecode', () => {
    expect(triggerName({ id: 'a', kind: 'timecode', timecode: '00:02:00:00' })).toBe('the timecode 00:02:00:00')
  })
})

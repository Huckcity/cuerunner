// The MIDI file cue: what the file is read back as, and what the operator's choices write
// onto the cue.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import type { MidiFileCue } from '../../../../shared/cue'
import type { SmfSummary } from '../../../../shared/smf'
import { cueEngine } from '../../engine/CueEngine'
import { button, field, has, Panel, plain, press, sentence, sentences, stage, type, word, type Stage } from '../../../../test/cueHands'

const SUMMARY: SmfSummary = {
  format: 1,
  timing: { kind: 'metrical', ticksPerQuarter: 480 },
  durationMs: 8000,
  tracks: [
    { name: 'Conductor', channelEvents: 0, notes: 0, sysex: 0, meta: 3, channels: [], endMs: 8000 },
    { name: 'Keys', channelEvents: 40, notes: 18, sysex: 1, meta: 2, channels: [1, 2], endMs: 8000 },
    { name: '', channelEvents: 12, notes: 12, sysex: 0, meta: 1, channels: [10], endMs: 7000 }
  ],
  channels: [1, 2, 10],
  initialBpm: 120,
  tempoChanges: 2,
  eventCount: 53
}

describe('a MIDI file cue', () => {
  let on: Stage

  beforeEach(() => {
    on = stage()
    vi.mocked(window.cuerunner.midi.fileInspect).mockResolvedValue({ ok: true, summary: SUMMARY })
    vi.mocked(window.cuerunner.midi.listPorts).mockResolvedValue(['cuerunner-feat-midi-file-cue'])
  })

  afterEach(() => {
    on.close()
    vi.clearAllMocks()
    vi.restoreAllMocks()
    useStore.setState({ cues: [], selectedId: null, selectedIds: [], running: new Map() })
  })

  async function show(over: Partial<MidiFileCue> = {}): Promise<void> {
    const cue = { ...createCue('midiFile'), id: 'f1', filePath: '/shows/act1.mid', ...over } as MidiFileCue
    useStore.setState({ cues: [cue], selectedId: cue.id, selectedIds: [cue.id] })
    await on.show(<Panel />)
  }

  const stored = (): MidiFileCue => useStore.getState().cues[0] as MidiFileCue

  /** Lays out what the cue could also do, and chooses one of them. */
  async function add(what: string): Promise<void> {
    await press(button(on.container, 'More it can do'))
    await press(button(on.container, what))
  }

  it('says when the port it plays on is not plugged in', async () => {
    await show({ portName: 'Stage Keys' })
    expect(plain(on.container)).toContain('Stage Keys is not plugged in.')
  })

  it('says nothing about a port that is there, or before a port is named', async () => {
    await show({ portName: 'cuerunner-feat-midi-file-cue' })
    expect(plain(on.container)).not.toContain('not plugged in')
    on.close()
    on = stage()
    await show({ portName: '' })
    expect(plain(on.container)).not.toContain('not plugged in')
  })

  it('says it of the show’s own port when the cue names none', async () => {
    const before = useStore.getState().midiSettings
    useStore.setState({ midiSettings: { ...before, outputPortName: 'Hall Rack' } })
    await show({ portName: '' })
    expect(plain(on.container)).toContain('Hall Rack is not plugged in.')
    useStore.setState({ midiSettings: before })
  })

  it('reads the file back: its format, tracks, tempo, length and channels', async () => {
    await show()

    expect(sentences(on.container)).toContain(
      'A format 1 file of 3 tracks at 120 BPM with 2 tempo changes, 8.0s long, on channels 1, 2 and 10.'
    )
  })

  it('lists each track by name, with what is on it, to be sure it is the right file', async () => {
    await show()
    await press(word(on.container, '3 tracks'))

    const tracks = [...on.container.querySelectorAll('.rd-sends-tracks > span')].map(row => {
      const name = row.querySelector('b')!.textContent ?? ''
      return [name, plain(row).slice(name.length)]
    })
    expect(tracks).toEqual([
      ['Conductor', '0 notes, no channel'],
      ['Keys', '18 notes, 40 messages in all, 1 SysEx, channels 1 and 2'],
      ['Track 3', '12 notes, 12 messages in all, channel 10']
    ])
  })

  it('says why a file cannot be played, in main’s words', async () => {
    vi.mocked(window.cuerunner.midi.fileInspect).mockResolvedValue({ ok: false, error: 'act1.mid is not there' })
    await show()

    expect(sentences(on.container)).toContain('This file cannot be played: act1.mid is not there')
  })

  it('writes the run’s length with a change to how fast it plays', async () => {
    await show()
    await add('A different speed')
    await type(field(on.container), '2')

    expect(stored().playbackRate).toBe(2)
    expect(stored().duration).toBe(4000)
    expect(sentence(on.container, 'It plays at')).toBe('It plays at 2.00× the file’s own speed.')
    expect(sentence(on.container, 'A format 1 file')).toContain('This cue runs 4.0s.')
  })

  it('puts the speed and the length back when the speed is taken out', async () => {
    await show({ playbackRate: 2, duration: 4000 })
    await press(button(on.container, 'Take the speed out'))

    expect(stored().playbackRate).toBe(1)
    expect(stored().duration).toBe(8000)
  })

  it('names an unnamed cue after the file chosen for it, and writes its length', async () => {
    vi.mocked(window.cuerunner.midi.pickFile).mockResolvedValue('/shows/Overture.mid')
    await show({ filePath: '' })

    await press(word(on.container, 'a MIDI file to choose'))

    expect(stored()).toMatchObject({ filePath: '/shows/Overture.mid', name: 'Overture', duration: 8000 })
    expect(sentences(on.container)[0]).toMatch(/^Play Overture\.mid on /)
  })

  it('leaves a name somebody typed alone when a file is chosen', async () => {
    vi.mocked(window.cuerunner.midi.pickFile).mockResolvedValue('/shows/Overture.mid')
    await show({ filePath: '', name: 'Act 1 click' })

    await press(word(on.container, 'a MIDI file to choose'))

    expect(stored()).toMatchObject({ filePath: '/shows/Overture.mid', name: 'Act 1 click' })
  })

  it('marks the channels the file uses, and sends one of them out as another, or not at all', async () => {
    await show()
    await add('Move or mute a channel')

    const marked = [...on.container.querySelectorAll<HTMLElement>('.rd-tok-pop .rd-sends-grid button')]
      .filter(entry => entry.dataset.mark === 'true').map(entry => entry.textContent)
    expect(marked).toEqual(['1', '2', '10'])

    await press(button(on.container, '2'))
    expect(sentence(on.container, 'channel 2')).toBe('The file’s channel 2 goes out as written.')
    // Asked about, and nothing written yet.
    expect(stored().channelMap[1]).toBe(2)

    await press(button(on.container, 'Not sent at all'))
    expect(stored().channelMap[1]).toBe(0)
    expect(stored().channelMap[0]).toBe(1)
    expect(sentence(on.container, 'channel 2')).toBe('The file’s channel 2 is not sent.')

    await press(word(on.container, 'is not sent'))
    await press(button(on.container, '5'))
    expect(stored().channelMap[1]).toBe(5)
    expect(sentence(on.container, 'channel 2')).toBe('The file’s channel 2 goes out on channel 5.')
  })

  it('transposes, and leaves the drums on channel 10 alone until asked', async () => {
    await show()
    await add('Another key')
    await type(field(on.container), '3')

    expect(stored().transpose).toBe(3)
    expect(stored().transposeDrums).toBe(false)
    expect(sentence(on.container, 'Every note moves'))
      .toBe('Every note moves up 3 semitones, and the drums on channel 10 stay where they are.')

    await press(word(on.container, 'stay where they are'))
    await press(button(on.container, 'move too'))
    expect(stored().transposeDrums).toBe(true)
  })

  it('says a hold, whoever made it, and holds and lets go through the runner’s one path', async () => {
    const toggle = vi.spyOn(cueEngine, 'togglePauseCue').mockReturnValue(true)
    const held = vi.spyOn(cueEngine, 'isHeld').mockReturnValue(false)
    await show()
    expect(has(on.container, 'Pause it')).toBe(false)
    expect(has(on.container, 'Resume it')).toBe(false)

    act(() => useStore.getState().setRunning('f1', { cueId: 'f1', state: 'playing', startedAt: Date.now(), progress: 0 }))
    expect(sentence(on.container, 'It is')).toBe('It is playing. Pause it')
    await press(button(on.container, 'Pause it'))
    expect(toggle).toHaveBeenCalledWith('f1')

    // Held by a control cue or from elsewhere: the line says so, and the button lets it go.
    act(() => useStore.getState().setRunning('f1', { cueId: 'f1', state: 'paused', startedAt: Date.now(), progress: 0 }))
    expect(sentence(on.container, 'It is')).toBe('It is held. Resume it')
    expect(button(on.container, 'Resume it').disabled).toBe(false)

    // Held with the whole show: only the show's own resume lets it go.
    held.mockReturnValue(true)
    act(() => useStore.getState().setRunning('f1', { cueId: 'f1', state: 'paused', startedAt: Date.now() - 1, progress: 0 }))
    expect(button(on.container, 'Resume it').disabled).toBe(true)
  })
})

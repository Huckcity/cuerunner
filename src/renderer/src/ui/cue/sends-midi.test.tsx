// A MIDI cue's SysEx is bytes, and it is said, typed and sent in hex. Shown in decimal, the
// next keystroke in that field would re-parse a number the operator never typed, and put
// bytes on the wire that mean something else.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import type { Cue, MidiCue } from '../../../../shared/cue'
import { field, key, Panel, press, sentences, stage, type, word, type Stage } from '../../../../test/cueHands'

describe('a MIDI cue’s SysEx bytes', () => {
  let on: Stage

  beforeEach(async () => {
    on = stage()
    const cue = { ...createCue('midi'), id: 'm1', messages: [{ kind: 'sysex', data: [0xf0, 0x41, 0x10, 0xf7] }] } as Cue
    useStore.setState({ cues: [cue], selectedId: cue.id, selectedIds: [cue.id] })
    await on.show(<Panel />)
  })

  afterEach(() => {
    on.close()
    useStore.setState({ cues: [], selectedId: null, selectedIds: [] })
  })

  const stored = (): MidiCue['messages'] => (useStore.getState().cues[0] as MidiCue).messages

  it('says the bytes in hex, and opens on them in hex', async () => {
    expect(sentences(on.container)[0]).toMatch(/^Send SysEx F0 41 10 F7 to /)

    await press(word(on.container, 'F0 41 10 F7'))
    expect(field(on.container).value).toBe('F0 41 10 F7')
  })

  it('does not rewrite the bytes when the word is opened and closed', async () => {
    const before = stored()
    await press(word(on.container, 'F0 41 10 F7'))
    await key('Enter')

    expect(stored()).toBe(before)
  })

  it('reads what is typed as hex: 10 is sixteen', async () => {
    await press(word(on.container, 'F0 41 10 F7'))
    await type(field(on.container), 'f0 7f 10 f7')
    await key('Enter')

    expect(stored()).toEqual([{ kind: 'sysex', data: [0xf0, 0x7f, 0x10, 0xf7] }])
    expect(sentences(on.container)[0]).toMatch(/^Send SysEx F0 7F 10 F7 to /)
  })
})

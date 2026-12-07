// An OSC value's kind is the word that says it and the value that is sent. A 0 left under a
// value the panel calls text would say one thing and send another.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import type { Cue, OscArg } from '../../../../shared/cue'
import { button, Panel, press, sentences, stage, word, type Stage } from '../../../../test/cueHands'

describe('the kind of an OSC value', () => {
  let on: Stage

  afterEach(() => {
    on.close()
    useStore.setState({ cues: [], selectedId: null, selectedIds: [] })
  })

  beforeEach(() => { on = stage() })

  async function show(arg: OscArg): Promise<void> {
    const cue = {
      ...createCue('osc'), id: 'o1',
      messages: [{ patchId: '', host: '127.0.0.1', port: 53000, address: '/x', args: [arg] }]
    } as Cue
    useStore.setState({ cues: [cue], selectedId: cue.id, selectedIds: [cue.id] })
    await on.show(<Panel />)
  }

  const stored = (): OscArg =>
    (useStore.getState().cues[0] as unknown as { messages: Array<{ args: OscArg[] }> }).messages[0].args[0]

  it('says a float as a float, so its kind can be read off it', async () => {
    await show({ type: 'f', value: 0 })
    expect(sentences(on.container)[0]).toMatch(/^Send \/x with 0\.0 to 127\.0\.0\.1:53000\./)
  })

  it('gives a number made into text a value that is text', async () => {
    await show({ type: 'f', value: 0 })
    await press(word(on.container, '0.0'))
    await press(button(on.container, 'text'))

    expect(stored()).toEqual({ type: 's', value: '0' })
    expect(sentences(on.container)[0]).toMatch(/^Send \/x with “0” to /)
  })

  it('starts text made from a true at nothing, not at a number', async () => {
    await show({ type: 'T', value: 0 })
    await press(word(on.container, 'true'))
    await press(button(on.container, 'text'))

    expect(stored()).toEqual({ type: 's', value: '' })
  })

  it('gives text made into a number a value that is a number', async () => {
    await show({ type: 's', value: 'go' })
    await press(word(on.container, '“go”'))
    await press(button(on.container, 'int'))

    expect(stored()).toEqual({ type: 'i', value: 0 })
  })
})

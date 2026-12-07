// A web request's headers. They are kept as one plain object, so two headers with the same
// name are one entry: what the panel lets a header be renamed to decides whether a value
// the operator typed survives the rename.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import type { Cue, NetworkCue } from '../../../../shared/cue'
import { button, field, has, key, Panel, plain, press, sentences, stage, type, word, type Stage } from '../../../../test/cueHands'

describe('the headers of a web request', () => {
  let on: Stage

  beforeEach(async () => {
    on = stage()
    const cue = { ...createCue('network'), id: 'n1', headers: { Accept: 'application/json', 'Content-Type': 'text/plain' } } as Cue
    useStore.setState({ cues: [cue], selectedId: cue.id, selectedIds: [cue.id] })
    await on.show(<Panel />)
  })

  afterEach(() => {
    on.close()
    useStore.setState({ cues: [], selectedId: null, selectedIds: [] })
  })

  const headers = (): Record<string, string> => (useStore.getState().cues[0] as NetworkCue).headers

  it('says each header as a sentence', () => {
    expect(sentences(on.container)).toEqual(expect.arrayContaining([
      'With the header Accept set to application/json.',
      'With the header Content-Type set to text/plain.'
    ]))
  })

  it('refuses a rename that would take another header’s value with it', async () => {
    // The rename would delete the other header, and its value, while the operator is still
    // typing, and typing on would not bring it back.
    await press(word(on.container, 'Content-Type'))
    await type(field(on.container), 'Accept')
    await key('Enter')

    expect(headers()).toEqual({ Accept: 'application/json', 'Content-Type': 'text/plain' })
  })

  it('does not offer a name another header already has among the usual ones', async () => {
    await press(word(on.container, 'Content-Type'))

    const quick = [...on.container.querySelectorAll('.rd-tok-pop .rd-pick button')].map(plain)
    expect(quick).toEqual(['Content-Type', 'Authorization'])
  })

  it('renames a header to a name nothing else has, keeping its value and its place', async () => {
    await press(word(on.container, 'Accept'))
    await type(field(on.container), 'X-Token')
    await key('Enter')

    expect(Object.entries(headers())).toEqual([['X-Token', 'application/json'], ['Content-Type', 'text/plain']])
  })

  it('drops a rename when the word is closed with Escape', async () => {
    await press(word(on.container, 'Accept'))
    await type(field(on.container), 'X-Token')
    await key('Escape')

    expect(headers()).toEqual({ Accept: 'application/json', 'Content-Type': 'text/plain' })
  })

  it('takes one header out and leaves the other', async () => {
    await press(button(on.container, 'Take the header Accept out'))

    expect(headers()).toEqual({ 'Content-Type': 'text/plain' })
    expect(has(on.container, 'Take the header Content-Type out')).toBe(true)
  })
})

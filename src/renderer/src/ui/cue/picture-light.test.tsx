// A light cue in the cue panel: its sentence says how many lights its look reaches and opens
// the look on the Lights page, and under it the cue says what it changes on stage, what it
// sets again that was already there, and what it leaves to the cues before it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { useStore } from '../../store'
import { useNav } from '../nav'
import { builtinFixtureTypes, defaultLightingSettings, type LightLevel } from '../../../../shared/dmx'
import type { LightCue } from '../../../../shared/cue'
import { Panel, plain, press, sentence, stage, type Stage } from '../../../../test/cueHands'

const BASE = {
  colorLabel: 'none' as const, parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
  advance: 'none' as const, isArmed: true, notes: '', duration: 3000, effects: [], curve: 'linear' as const,
  intensity: 'ltp' as const
}

function lightCue(id: string, look: LightLevel[]): LightCue {
  return { ...BASE, id, number: id, name: `Cue ${id}`, type: 'light', look }
}

describe('a light cue', () => {
  let on: Stage

  beforeEach(() => {
    on = stage()
    act(() => {
      useNav.setState({ view: 'order', lookCueId: null })
      useStore.setState({
        lighting: {
          ...defaultLightingSettings(),
          types: builtinFixtureTypes().filter(type => type.id === 'builtin:dimmer-rgb'),
          fixtures: [
            { id: 'p1', name: 'Par 1', typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address: 1 },
            { id: 'p2', name: 'Par 2', typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address: 5 }
          ],
          groups: [{ id: 'g1', name: 'Wash', fixtureIds: ['p1', 'p2'] }]
        },
        cues: [],
        selectedId: null,
        selectedIds: []
      })
    })
  })

  afterEach(() => {
    on.close()
    act(() => {
      useNav.setState({ view: 'order', lookCueId: null })
      useStore.setState({ lighting: defaultLightingSettings(), cues: [], selectedId: null, selectedIds: [] })
    })
  })

  async function open(cues: LightCue[], selectedId: string): Promise<void> {
    act(() => useStore.setState({ cues, selectedId, selectedIds: [selectedId] }))
    await on.show(<Panel />)
  }

  /** The words of the line that says what the cue does on stage, in order, each opened and read. */
  async function sheet(): Promise<Record<string, string[][]>> {
    const line = [...on.container.querySelectorAll('.rd-line')].find(entry => plain(entry).startsWith('This cue changes'))!
    const read: Record<string, string[][]> = {}
    for (const [index, name] of ['changed', 'repeated', 'tracked'].entries()) {
      const words = line.querySelectorAll<HTMLElement>('[role="button"].rd-tok')
      if (index >= words.length) break
      await press(words[index])
      read[name] = [...on.container.querySelectorAll('.rd-tok-pop .rd-pc-sheet > span')].map(row => [...row.children].map(plain))
      await press(line.querySelectorAll<HTMLElement>('[role="button"].rd-tok')[index])
    }
    return read
  }

  it('says how many lights its look reaches: a group’s level reaches each of its lights', async () => {
    await open([lightCue('1', [{ target: 'group', id: 'g1', param: 'dimmer', value: 0.5 }])], '1')
    expect(sentence(on.container, 'Fade the lights')).toMatch(/^Fade the lights to this look of 2 lights over 3s\./)

    await open([lightCue('2', [{ target: 'fixture', id: 'p2', param: 'red', value: 1 }])], '2')
    expect(sentence(on.container, 'Fade the lights')).toMatch(/^Fade the lights to this look of 1 light over 3s\./)
  })

  it('counts only the lights still in the rig: a look whose lights have all left reads as one still to set', async () => {
    await open([lightCue('1', [
      { target: 'fixture', id: 'p1', param: 'dimmer', value: 1 },
      { target: 'fixture', id: 'unpatched', param: 'dimmer', value: 1 }
    ])], '1')
    expect(sentence(on.container, 'Fade the lights')).toMatch(/^Fade the lights to this look of 1 light over 3s\./)

    await open([lightCue('2', [{ target: 'fixture', id: 'unpatched', param: 'dimmer', value: 1 }])], '2')
    expect(sentence(on.container, 'Fade the lights')).toMatch(/^Fade the lights to a look to set over 3s\./)
    // And a light that is gone is not counted as something the cue changes on stage.
    expect([...on.container.querySelectorAll('.rd-line')].some(entry => plain(entry).startsWith('This cue changes'))).toBe(false)
  })

  it('opens its look on the Lights page from the sentence', async () => {
    await open([lightCue('1', [{ target: 'group', id: 'g1', param: 'dimmer', value: 0.5 }])], '1')
    const look = [...on.container.querySelectorAll<HTMLElement>('.rd-sentence [role="button"].rd-tok')].find(entry => plain(entry) === 'this look of 2 lights')!
    await press(look)
    expect(useNav.getState().view).toBe('lights')
    expect(useNav.getState().lookCueId).toBe('1')
  })

  it('says what this cue changes, sets again and leaves to the cues before it', async () => {
    const first = lightCue('1', [{ target: 'group', id: 'g1', param: 'dimmer', value: 0.5 }])
    const second = lightCue('2', [
      { target: 'fixture', id: 'p1', param: 'dimmer', value: 0.5 },
      { target: 'fixture', id: 'p2', param: 'red', value: 1 }
    ])
    await open([first, second], '2')

    expect(sentence(on.container, 'This cue changes'))
      .toBe('This cue changes 1 level, sets 1 again that was already there, and 1 carries on from earlier cues.')
    expect(await sheet()).toEqual({
      changed: [['Par 2', 'Red', '100%']],
      repeated: [['Par 1', 'Dimmer', '50%']],
      tracked: [['Par 2', 'Dimmer', '50%', 'cue 1']]
    })
  })

  it('says only what there is to say: the first cue of a show changes levels and inherits none', async () => {
    await open([lightCue('1', [{ target: 'group', id: 'g1', param: 'dimmer', value: 0.5 }])], '1')
    expect(sentence(on.container, 'This cue changes')).toBe('This cue changes 2 levels.')
  })
})

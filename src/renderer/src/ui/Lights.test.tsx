// The Lights page: the rig drawn as the lights it is, with what clashes said and sorted out,
// lights added into the next free addresses, one flashed to find it, a look made on the stage
// and saved as a cue, and a kind of light read from a GDTF file. What main does with a command
// is the lighting engine's tests' business: here the engine is a small stand-in that holds what
// it is told and reads it back, as the real one does.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Lights } from './Lights'
import { useNav } from './nav'
import { useStore } from '../store'
import { builtinFixtureTypes, defaultLightingSettings, type LightLevel } from '../../../shared/dmx'
import type { DmxMonitor, DmxProgrammerValue } from '../../../shared/dmxWire'
import type { LightCue } from '../../../shared/cue'
import { button, field, key, plain, press, type, word } from '../../../test/cueHands'

const BASE = {
  colorLabel: 'none' as const, parentId: null, preWait: 0, postWait: 0, timelineOffset: 0,
  advance: 'none' as const, isArmed: true, notes: '', duration: 3000, effects: [], curve: 'linear' as const,
  intensity: 'ltp' as const
}

function lightCue(id: string, name: string, look: LightLevel[]): LightCue {
  return { ...BASE, id, number: id, name, type: 'light', look }
}

/** The stand-in engine: what the faders hold, and the bytes going out on line 1. */
let programmer: DmxProgrammerValue[]
let frame: number[]
let blackout: boolean

function engine(_service: string, action: string, payload?: unknown): Promise<{ ok: true; result?: unknown }> {
  if (action === 'monitor') {
    const lines = (payload as { universes: number[] }).universes
    const monitor: DmxMonitor = {
      at: 0, blackout, universes: [1], programmer, holding: [], packets: 0, error: null,
      frames: lines.map(universe => ({ universe, output: frame, input: null, inputSource: null, sent: true }))
    }
    return Promise.resolve({ ok: true, result: monitor })
  }
  if (action === 'program') {
    const values = (payload as { values: DmxProgrammerValue[] }).values
    for (const value of values) {
      programmer = [...programmer.filter(held => held.fixtureId !== value.fixtureId || held.param !== value.param), value]
      frame = frame.map((byte, slot) => slot === value.s ? Math.round(value.v * 255) : byte)
    }
  }
  if (action === 'clearProgrammer') {
    programmer = []
    frame = frame.map(() => 0)
  }
  if (action === 'blackout') blackout = (payload as { on: boolean }).on
  return Promise.resolve({ ok: true })
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  // The page reads the engine back ten times a second; the clock is the test's, so a reading
  // happens when the test says so.
  vi.useFakeTimers()
  programmer = []
  frame = Array.from({ length: 512 }, () => 0)
  blackout = false
  vi.mocked(window.cuerunner.show.command).mockImplementation(engine)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    useNav.setState({ view: 'lights', lookCueId: null })
    useStore.setState({
      lighting: {
        ...defaultLightingSettings(),
        types: builtinFixtureTypes().filter(entry => entry.id === 'builtin:dimmer-rgb'),
        fixtures: [
          { id: 'p1', name: 'Par 1', typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address: 1 },
          { id: 'p2', name: 'Par 2', typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address: 5 }
        ],
        groups: [{ id: 'g1', name: 'Wash', fixtureIds: ['p1', 'p2'] }]
      },
      cues: [],
      selectedId: null,
      selectedIds: [],
      isDirty: false,
      past: [],
      future: []
    })
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  act(() => {
    useNav.setState({ view: 'order', lookCueId: null })
    useStore.setState({ lighting: defaultLightingSettings(), cues: [], selectedId: null, selectedIds: [] })
  })
  vi.clearAllMocks()
  vi.mocked(window.cuerunner.show.command).mockImplementation(() => Promise.resolve({ ok: true }))
  vi.useRealTimers()
})

/** Lets the page's clock run: one reading of the engine by default. */
async function tick(ms = 100): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

async function show(): Promise<void> {
  await act(async () => { root.render(<Lights />) })
  await tick()
}

const light = (name: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll<HTMLButtonElement>('.rd-lx-light')].find(entry => plain(entry.querySelector('.rd-lx-name')) === name)
  if (!found) throw new Error(`no light is called "${name}"`)
  return found
}
const lights = (): string[] => [...container.querySelectorAll('.rd-lx-light .rd-lx-name')].map(plain)
const level = (name: string): string => plain(light(name).querySelector('.rd-lx-level'))
const chip = (says: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll<HTMLButtonElement>('.rd-lx-chip')].find(entry => plain(entry) === says)
  if (!found) throw new Error(`no chip says "${says}"`)
  return found
}
const lead = (): string => plain(container.querySelector('.rd-lead p'))
const sent = (action: string): unknown[] =>
  vi.mocked(window.cuerunner.show.command).mock.calls.filter(call => call[1] === action).map(call => call[2])
const fixtures = () => useStore.getState().lighting.fixtures
const looks = (): LightLevel[][] => useStore.getState().cues.filter((cue): cue is LightCue => cue.type === 'light').map(cue => cue.look)
const levelOf = (look: LightLevel[], id: string, param: string): number | undefined =>
  look.find(entry => entry.target === 'fixture' && entry.id === id && entry.param === param)?.value

async function slide(label: string, value: number): Promise<void> {
  await type(container.querySelector<HTMLInputElement>(`input[type="range"][aria-label="${label}"]`)!, String(value))
}

describe('the rig', () => {
  it('draws each light, and says how many there are and that they go nowhere yet', async () => {
    await show()
    expect(lights()).toEqual(['Par 1', 'Par 2'])
    expect(lead()).toBe('2 lights, not sent anywhere yet.')
    expect(light('Par 2').title).toBe('Address 5')

    await press(button(container, 'Connect them'))
    expect(useStore.getState().lighting.outputs.map(output => [output.universe, output.protocol, output.enabled])).toEqual([[1, 'sacn', true]])
    expect(lead()).toBe('2 lights, sent over sACN.')
  })

  it('flags a light addressed over another, and sorts it out in one press', async () => {
    act(() => useStore.setState(s => ({
      lighting: {
        ...s.lighting,
        fixtures: [...s.lighting.fixtures, { id: 'p3', name: 'Par 3', typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address: 1 }]
      }
    })))
    await show()
    expect(lights()).toEqual(['Par 1', 'Par 2', 'Par 3'])
    expect(container.querySelector('.rd-lx-trouble')?.textContent).toMatch(/^Par 1 and Par 3 share an address\./)
    expect(['Par 1', 'Par 2', 'Par 3'].map(name => light(name).dataset.warn)).toEqual(['true', 'false', 'true'])

    // The first to hold an address keeps it: the one put over it moves to the next free place.
    await press(button(container, 'Move Par 3 to address 9'))
    expect(fixtures().map(fixture => [fixture.name, fixture.address])).toEqual([['Par 1', 1], ['Par 2', 5], ['Par 3', 9]])
    expect(container.querySelector('.rd-lx-trouble')).toBeNull()
    expect(light('Par 3').dataset.warn).toBe('false')
    expect(useStore.getState().past).toHaveLength(1)
  })

  it('shows what each light is really putting out, as the engine reads it back', async () => {
    await show()
    expect(level('Par 1')).toBe('off')
    // Another hand on the rig: a cue, a second window. Dimmer at half, red full.
    frame[0] = 128
    frame[1] = 255
    await tick()
    expect(level('Par 1')).toBe('50%')
    expect(level('Par 2')).toBe('off')
  })

  it('says blackout is on, and turns it on and off from the stage', async () => {
    await show()
    const blackoutSwitch = container.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Blackout"]')!
    expect(blackoutSwitch.getAttribute('aria-checked')).toBe('false')
    await press(blackoutSwitch)
    expect(sent('blackout')).toEqual([{ on: true }])
    await tick()
    expect(blackoutSwitch.getAttribute('aria-checked')).toBe('true')
    expect(plain(container.querySelector('.rd-lx-dark'))).toBe('Blackout is on, so nothing reaches the stage.')
  })
})

describe('adding lights', () => {
  it('puts them at the next free addresses under the next free names, as one step, and gives their line somewhere to go', async () => {
    await show()
    await press(button(container, 'Add lights'))
    expect(plain(container.querySelector('.rd-lx-add .rd-say'))).toMatch(/^Add 4 colour \(RGB\) lights called Par, from address 9\b/)

    await press(button(container, 'Add'))

    expect(fixtures().slice(2).map(fixture => [fixture.name, fixture.address, fixture.typeId]))
      .toEqual([['Par 3', 9, 'builtin:rgb'], ['Par 4', 12, 'builtin:rgb'], ['Par 5', 15, 'builtin:rgb'], ['Par 6', 18, 'builtin:rgb']])
    const lighting = useStore.getState().lighting
    // The kind of light travels with the show, and the line it is on is sent somewhere.
    expect(lighting.types.map(entry => entry.id)).toContain('builtin:rgb')
    expect(lighting.outputs.map(output => [output.universe, output.protocol])).toEqual([[1, 'sacn']])
    expect(useStore.getState().isDirty).toBe(true)
    expect(useStore.getState().past).toHaveLength(1)
    // What was just added is what is in the hand.
    expect(['Par 2', 'Par 3', 'Par 6'].map(name => light(name).getAttribute('aria-pressed'))).toEqual(['false', 'true', 'true'])

    act(() => useStore.getState().undo())
    expect(fixtures().map(fixture => fixture.name)).toEqual(['Par 1', 'Par 2'])
  })

  it('adds as many as the sentence says', async () => {
    await show()
    await press(button(container, 'Add lights'))
    await press(word(container, '4'))
    await type(field(container), '1')
    await key('Enter')
    expect(plain(container.querySelector('.rd-lx-add .rd-say'))).toMatch(/^Add 1 colour \(RGB\) light called Par, from address 9\b/)
    await press(button(container, 'Add'))
    expect(fixtures().slice(2).map(fixture => [fixture.name, fixture.address])).toEqual([['Par', 9]])
  })
})

describe('the lights in the hand', () => {
  it('flashes a light to find it', async () => {
    await show()
    expect(plain(container.querySelector('.rd-lx-hint'))).toBe('Press the lights you want to change.')
    await press(light('Par 1'))
    expect(light('Par 1').getAttribute('aria-pressed')).toBe('true')
    expect(plain(container.querySelector('.rd-lx-who'))).toBe('Par 1')

    await press(button(container, 'Flash'))

    expect(window.cuerunner.show.command).toHaveBeenCalledWith('dmx', 'identify', {
      values: [
        { u: 1, s: 0, f: null, i: true, h: 0, v: 1 },
        { u: 1, s: 1, f: null, i: false, h: 0, v: 1 },
        { u: 1, s: 2, f: null, i: false, h: 0, v: 1 },
        { u: 1, s: 3, f: null, i: false, h: 0, v: 1 }
      ],
      ms: 3000
    })
  })

  it('takes a group’s lights from its chip, and lets them go again', async () => {
    await show()
    await press(chip('Wash'))
    expect(plain(container.querySelector('.rd-lx-who'))).toBe('2 lights')
    expect(['Par 1', 'Par 2'].map(name => light(name).getAttribute('aria-pressed'))).toEqual(['true', 'true'])
    await press(chip('None'))
    expect(['Par 1', 'Par 2'].map(name => light(name).getAttribute('aria-pressed'))).toEqual(['false', 'false'])
  })

  it('brings the lights up and holds them there until they are let go', async () => {
    await show()
    await press(chip('Wash'))
    await slide('Brightness', 0.5)

    // A colour light with no colour in it comes up white, so the slider is never a dead one.
    const programmed = (sent('program') as Array<{ values: DmxProgrammerValue[] }>).flatMap(entry => entry.values)
    expect(programmed.filter(value => value.fixtureId === 'p1').map(value => [value.param, value.s, value.v]))
      .toEqual([['dimmer', 0, 0.5], ['red', 1, 1], ['green', 2, 1], ['blue', 3, 1]])
    expect(programmed.filter(value => value.fixtureId === 'p2').map(value => value.s)).toEqual([4, 5, 6, 7])
    expect(plain(container.querySelector('.rd-lx-held p'))).toBe('2 lights are held like this until you let go.')
    await tick()
    expect(level('Par 1')).toBe('50%')
    expect(light('Par 1').dataset.held).toBe('true')

    await press(button(container, 'Let go'))
    expect(sent('clearProgrammer')).toHaveLength(1)
    expect(container.querySelector('.rd-lx-held')).toBeNull()
    await tick()
    expect(level('Par 1')).toBe('off')
  })
})

describe('a look, made on the stage', () => {
  it('is saved as a cue: every light that was touched, whole, named for what it looks like', async () => {
    await show()
    await press(chip('Wash'))
    await slide('Brightness', 0.5)
    await press(button(container, 'Blue'))
    await tick()

    await press(button(container, 'Save as a cue'))

    const [cue] = useStore.getState().cues as LightCue[]
    expect(cue).toMatchObject({ type: 'light', name: 'Blue wash' })
    expect(['dimmer', 'red', 'green', 'blue'].map(param => levelOf(cue.look, 'p1', param))).toEqual([0.5, 0, 0.15, 1])
    expect(['dimmer', 'red', 'green', 'blue'].map(param => levelOf(cue.look, 'p2', param))).toEqual([0.5, 0, 0.15, 1])
    expect(cue.look).toHaveLength(8)
    // Saved, it is let go: the cue holds the look now, and the faders hold nothing.
    expect(sent('clearProgrammer')).toHaveLength(1)
    expect(container.querySelector('.rd-lx-held')).toBeNull()
    expect(plain(container.querySelector('.rd-lx-note'))).toBe(`Saved as cue ${cue.number}, Blue wash.Show it`)
  })

  it('is added to a cue already in the show, over what that cue had', async () => {
    act(() => useStore.setState({
      cues: [lightCue('1', 'Warm', [
        { target: 'fixture', id: 'p1', param: 'dimmer', value: 1 },
        { target: 'fixture', id: 'p2', param: 'dimmer', value: 1 }
      ])]
    }))
    await show()
    await press(light('Par 2'))
    await slide('Brightness', 0.25)
    await tick()

    await press(button(container, 'Add to a cue'))
    await press(button(container, '1 Warm'))

    const [look] = looks()
    // Par 1 is as the cue had it; Par 2 is as it stands on stage.
    expect(levelOf(look, 'p1', 'dimmer')).toBe(1)
    expect(levelOf(look, 'p1', 'red')).toBeUndefined()
    expect(['dimmer', 'red', 'green', 'blue'].map(param => levelOf(look, 'p2', param))).toEqual([0.25, 1, 1, 1])
    expect(plain(container.querySelector('.rd-lx-note'))).toBe('Cue 1 now has this look too.Show it')
  })

  it('is opened from its cue, changed on the stage, and goes back to the cue', async () => {
    act(() => {
      useStore.setState({ cues: [lightCue('1', 'Warm', [{ target: 'group', id: 'g1', param: 'dimmer', value: 0.8 }, { target: 'group', id: 'g1', param: 'red', value: 1 }])] })
      useNav.getState().editLook('1')
    })
    await show()

    // The cue's look is put on the stage, on the lights it reaches.
    expect(sent('clearProgrammer')).toHaveLength(1)
    expect(plain(container.querySelector('.rd-lx-held p'))).toBe('Changing cue 1, Warm.')
    expect(['Par 1', 'Par 2'].map(name => light(name).getAttribute('aria-pressed'))).toEqual(['true', 'true'])
    await tick()
    expect(level('Par 1')).toBe('80%')

    await press(button(container, 'Green'))
    await tick()
    await press(button(container, 'Update cue 1'))

    const [look] = looks()
    expect(['dimmer', 'red', 'green', 'blue'].map(param => levelOf(look, 'p1', param))).toEqual([0.8, 0, 1, 0.15])
    expect(['dimmer', 'red', 'green', 'blue'].map(param => levelOf(look, 'p2', param))).toEqual([0.8, 0, 1, 0.15])
    // The look is what stands on stage and nothing else: what the cue had before is replaced.
    expect(look).toHaveLength(8)
    expect(look.every(entry => entry.target === 'fixture')).toBe(true)
    expect(useStore.getState().cues).toHaveLength(1)
    // It came from the cue, and goes back to it.
    expect(useNav.getState().lookCueId).toBeNull()
    expect(useNav.getState().view).toBe('order')
    expect(useStore.getState().selectedId).toBe('1')
  })

  const takeOut = (): HTMLButtonElement | undefined =>
    [...container.querySelectorAll<HTMLButtonElement>('.rd-lx-acts button')].find(entry => plain(entry).startsWith('Take out of'))

  it('takes one light out of a cue’s look: it is let go on the stage, and the cue is kept without it', async () => {
    act(() => {
      useStore.setState({ cues: [lightCue('1', 'Warm', [{ target: 'group', id: 'g1', param: 'dimmer', value: 0.8 }, { target: 'group', id: 'g1', param: 'red', value: 1 }])] })
      useNav.getState().editLook('1')
    })
    await show()
    await tick()
    expect(['Par 1', 'Par 2'].map(name => light(name).dataset.held)).toEqual(['true', 'true'])

    // Only Par 2 in the hand.
    await press(chip('None'))
    await press(light('Par 2'))
    expect(plain(takeOut())).toBe('Take out of cue 1')
    await press(takeOut()!)
    await tick()

    // Let go, it is as the show has it without this cue, and Par 1 is still held as the cue has it.
    expect(programmer.map(value => [value.fixtureId, value.param, value.v])).toEqual([['p1', 'dimmer', 0.8], ['p1', 'red', 1]])
    expect(['Par 1', 'Par 2'].map(level)).toEqual(['80%', 'off'])
    expect(['Par 1', 'Par 2'].map(name => light(name).dataset.held)).toEqual(['true', 'false'])
    // It has left the hand, so the next slider moved does not put it back.
    expect(light('Par 2').getAttribute('aria-pressed')).toBe('false')
    expect(plain(container.querySelector('.rd-lx-held p'))).toBe('Changing cue 1, Warm.')
    // Nothing is written until the cue is updated.
    expect(looks()[0].every(entry => entry.target === 'group')).toBe(true)

    await press(button(container, 'Update cue 1'))

    const [look] = looks()
    expect(look.map(entry => entry.id)).not.toContain('p2')
    expect(look.every(entry => entry.target === 'fixture' && entry.id === 'p1')).toBe(true)
    expect(levelOf(look, 'p1', 'dimmer')).toBe(0.8)
    expect(useNav.getState().view).toBe('order')
  })

  it('offers that only for a light in the look being changed', async () => {
    act(() => useStore.setState({ cues: [lightCue('1', 'Warm', [{ target: 'fixture', id: 'p1', param: 'dimmer', value: 1 }])] }))
    await show()
    // Lights held on the stage with no cue open are let go, all of them, from the bar: there is no look to take them out of.
    await press(light('Par 1'))
    await slide('Brightness', 0.5)
    expect(takeOut()).toBeUndefined()
    await press(button(container, 'Let go'))

    act(() => useNav.getState().editLook('1'))
    await tick()
    expect(plain(container.querySelector('.rd-lx-who'))).toBe('Par 1')
    expect(takeOut()).toBeDefined()
    // Par 2 is not in cue 1's look.
    await press(light('Par 1'))
    await press(light('Par 2'))
    expect(plain(container.querySelector('.rd-lx-who'))).toBe('Par 2')
    expect(takeOut()).toBeUndefined()
  })

  it('keeps a look with its last light taken out, as a look still to set', async () => {
    act(() => {
      useStore.setState({ cues: [lightCue('1', 'Warm', [{ target: 'fixture', id: 'p1', param: 'dimmer', value: 1 }])] })
      useNav.getState().editLook('1')
    })
    await show()
    await tick()

    await press(takeOut()!)
    await tick()

    expect(programmer).toEqual([])
    expect(plain(container.querySelector('.rd-lx-hint'))).toBe('Press the lights you want to change.')
    // Nothing is held, and there is still a change to keep.
    expect(button(container, 'Update cue 1').disabled).toBe(false)
    expect(button(container, 'Save as a new cue').disabled).toBe(true)
    await press(button(container, 'Update cue 1'))
    expect(looks()).toEqual([[]])
    expect(useStore.getState().cues).toHaveLength(1)
  })

  it('puts a cue’s look on the stage again when it is opened a second time, the page having gone away between', async () => {
    act(() => {
      useStore.setState({ cues: [lightCue('1', 'Warm', [{ target: 'fixture', id: 'p1', param: 'dimmer', value: 0.6 }, { target: 'fixture', id: 'p1', param: 'red', value: 1 }])] })
      useNav.getState().editLook('1')
    })
    await show()
    await tick()
    expect(level('Par 1')).toBe('60%')

    // Another page is pressed: the look is closed as this page goes.
    act(() => {
      root.unmount()
      useNav.getState().go('order')
    })
    programmer = []
    root = createRoot(container)
    act(() => useNav.getState().editLook('1'))
    await show()
    await tick()

    expect(plain(container.querySelector('.rd-lx-held p'))).toBe('Changing cue 1, Warm.')
    expect(programmer.map(value => [value.fixtureId, value.param, value.v])).toEqual([['p1', 'dimmer', 0.6], ['p1', 'red', 1]])
    expect(light('Par 1').dataset.held).toBe('true')
    expect(level('Par 1')).toBe('60%')
  })

  it('does not offer to keep a look with nothing in it that was opened that way', async () => {
    act(() => {
      useStore.setState({ cues: [lightCue('1', 'Warm', [])] })
      useNav.getState().editLook('1')
    })
    await show()
    expect(plain(container.querySelector('.rd-lx-held p'))).toBe('Changing cue 1, Warm.')
    expect(button(container, 'Update cue 1').disabled).toBe(true)
  })
})

describe('a kind of light read from a GDTF file', () => {
  const spot = {
    id: 'gdtf-1',
    name: 'Test Spot',
    manufacturer: 'Test Lights',
    source: 'import' as const,
    modes: [{
      name: 'Standard',
      channels: 2,
      params: [
        { key: 'dim', label: 'Dim', kind: 'intensity' as const, offset: 0, fineOffset: null, home: 0 },
        {
          key: 'sh1', label: 'Sh1', kind: 'other' as const, offset: 1, fineOffset: null, home: 0.13,
          functions: [{ name: 'Closed', from: 0 }, { name: 'Open', from: 0.125 }, { name: 'Strobe', from: 0.25 }]
        }
      ]
    }]
  }

  /** Opens the sentence that adds lights, and the place a kind that is not in the list comes from. */
  async function openNewKind(): Promise<HTMLInputElement> {
    await press(button(container, 'Add lights'))
    await press(word(container, 'colour (RGB)'))
    await press(button(container, 'A kind that is not here'))
    return container.querySelector<HTMLInputElement>('input[aria-label="GDTF file"]')!
  }

  async function choose(input: HTMLInputElement, file: File): Promise<void> {
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { await Promise.resolve() })
  }

  it('asks main to read the file, adds the kind, and says what the file had to say', async () => {
    vi.mocked(window.cuerunner.show.command).mockImplementation((service, action, payload) => action === 'importGdtf'
      ? Promise.resolve({ ok: true, result: { ok: true, type: spot, notes: ['Dim in Standard is 24-bit: its two most significant bytes are driven and the rest held at zero.'] } })
      : engine(service, action, payload))
    vi.mocked(window.cuerunner.getPathForFile).mockReturnValue('/rig/Test@Spot.gdtf')
    await show()

    await choose(await openNewKind(), new File(['zip'], 'Test@Spot.gdtf'))

    expect(window.cuerunner.show.command).toHaveBeenCalledWith('dmx', 'importGdtf', { path: '/rig/Test@Spot.gdtf' })
    expect(useStore.getState().lighting.types.map(entry => entry.name)).toContain('Test Spot')
    // The kind just read is the one about to be added, and what the file said stands beside it.
    expect(plain(container.querySelector('.rd-lx-add .rd-say'))).toMatch(/^Add 4 Test Lights Test Spot lights called Par, from address 9\b/)
    expect(plain(container.querySelector('.rd-lx-add-note[role="status"]')))
      .toBe('Dim in Standard is 24-bit: its two most significant bytes are driven and the rest held at zero.')

    // Added, the shutter's slider says which of its functions the number going out is in. (The
    // real engine sends 0 on a channel nothing has set; here the line is given the shutter's
    // resting value, as a cue that had set it would leave it.)
    await press(word(container, '4'))
    await type(field(container), '1')
    frame[9] = Math.round(0.13 * 255)
    await press(button(container, 'Add'))
    await tick()
    const shutter = container.querySelector<HTMLElement>('.rd-lx-channel')!
    expect(plain(shutter.querySelector('span'))).toBe('Sh1')
    expect(plain(shutter.querySelector('output'))).toBe('Open')
    await slide('Sh1', 0.3)
    expect(plain(container.querySelector('.rd-lx-channel output'))).toBe('Strobe')
  })

  it('says why a file was refused, where it was chosen, and adds nothing', async () => {
    vi.mocked(window.cuerunner.show.command).mockImplementation((service, action, payload) => action === 'importGdtf'
      ? Promise.resolve({ ok: true, result: { ok: false, error: 'that archive has no description.xml, so it is not a GDTF file' } })
      : engine(service, action, payload))
    vi.mocked(window.cuerunner.getPathForFile).mockReturnValue('/rig/empty.gdtf')
    const before = useStore.getState().lighting.types.length
    await show()

    await choose(await openNewKind(), new File(['x'], 'empty.gdtf'))

    expect(plain(container.querySelector('.rd-lx-newkind [role="alert"]')))
      .toBe('empty.gdtf: that archive has no description.xml, so it is not a GDTF file')
    expect(useStore.getState().lighting.types).toHaveLength(before)
    expect(useStore.getState().isDirty).toBe(false)
  })
})

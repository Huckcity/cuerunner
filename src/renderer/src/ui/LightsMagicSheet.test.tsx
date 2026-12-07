import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Lights } from './Lights'
import { useNav } from './nav'
import { useStore } from '../store'
import { builtinFixtureTypes, defaultLightingSettings } from '../../../shared/dmx'
import { defaultEosSettings, emptyEosLiveState, type EosLiveState } from '../../../shared/eos'
import type { DmxMonitor } from '../../../shared/dmxWire'
import { button, field, key, plain, press, type } from '../../../test/cueHands'

let container: HTMLDivElement
let root: Root
let eosState: EosLiveState

function mockCommand(service: string, action: string, payload?: unknown): Promise<{ ok: true; result?: unknown }> {
  if (service === 'dmx' && action === 'monitor') {
    const lines = (payload as { universes: number[] }).universes
    const monitor: DmxMonitor = {
      at: 0,
      blackout: false,
      universes: [1],
      programmer: [],
      holding: [],
      packets: 0,
      error: null,
      frames: lines.map(universe => ({ universe, output: Array(512).fill(0), input: null, inputSource: null, sent: true }))
    }
    return Promise.resolve({ ok: true, result: monitor })
  }
  if (service === 'eos' && action === 'state') {
    return Promise.resolve({ ok: true, result: eosState })
  }
  if (service === 'eos' && action === 'sync') {
    return Promise.resolve({ ok: true, result: { started: true } })
  }
  return Promise.resolve({ ok: true })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  eosState = {
    ...emptyEosLiveState({ ...defaultEosSettings(), enabled: true, host: '10.0.0.50' }),
    connected: true,
    version: '3.3.6.0',
    activeCue: '1/12 Blackout 2.0',
    pendingCue: '1/13 Act Two 5.0',
    commandLine: 'LIVE: Chan 101 At 75 #',
    patch: [
      { channel: 101, part: 1, uid: 'u1', label: 'FOH Key L', manufacturer: 'ETC', model: 'Source Four LED', universe: 1, address: 1, intensityAddress: 1, level: 75, gel: 'L201', text1: 'FOH 1', text2: '' },
      { channel: 102, part: 1, uid: 'u2', label: 'Back Spot', manufacturer: 'Martin', model: 'MAC Viper', universe: 2, address: 1, intensityAddress: 513, level: 0, gel: '', text1: 'LX 1', text2: '' }
    ],
    groups: [{ number: 1, label: 'Front Wash', channels: [101] }],
    cues: [{ list: 1, number: '12', label: 'Blackout', durationMs: 2000, scene: '', notes: '' }],
    palettes: [{ number: 2, label: 'Congo Blue' }],
    subs: [{ number: 1, label: 'Houselights', level: 0.4 }],
    macros: [{ number: 5, label: 'Worklights' }],
    channelLevels: { 101: 75 }
  }
  vi.mocked(window.cuerunner.show.command).mockImplementation(mockCommand)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    useNav.setState({ view: 'lights', lookCueId: null })
    useStore.setState({
      lighting: {
        ...defaultLightingSettings(),
        eos: { ...defaultEosSettings(), enabled: true, host: '10.0.0.50' },
        types: builtinFixtureTypes().filter(t => t.id === 'builtin:dimmer-rgb'),
        fixtures: [
          { id: 'f1', name: 'Par 1', typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address: 1, eosChannel: 101, position: 'FOH 1', gel: 'L201' }
        ],
        groups: [{ id: 'g1', name: 'Front', fixtureIds: ['f1'] }]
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
  vi.clearAllMocks()
  vi.mocked(window.cuerunner.show.command).mockImplementation(() => Promise.resolve({ ok: true }))
  vi.useRealTimers()
})

async function show(): Promise<void> {
  await act(async () => { root.render(<Lights />) })
  await act(async () => { await vi.advanceTimersByTimeAsync(450) })
}

describe('ETC Eos Magic Sheet and live console bar', () => {
  it('shows live Eos status, active/pending cues, Eos channel badge, and sends GO + command line', async () => {
    await show()
    expect(container.querySelector('.rd-lx-eosbar')?.textContent).toContain('ETC Eos 3.3.6.0')
    expect(container.querySelector('.rd-lx-eosbar')?.textContent).toContain('1/12 Blackout 2.0')
    expect(plain(container.querySelector('.rd-lx-ch'))).toBe('101')
    expect(plain(container.querySelector('.rd-lx-gel'))).toBe('L201')
    // Live Eos level 75% shows on the Magic Sheet even while local DMX is 0.
    expect(plain(container.querySelector('.rd-lx-light .rd-lx-level'))).toBe('75%')

    await press(button(container, 'GO'))
    expect(window.cuerunner.show.command).toHaveBeenCalledWith('eos', 'key', { key: 'go_0' })

    const cmdInput = container.querySelector<HTMLInputElement>('input[aria-label="ETC Eos command line"]')!
    await type(cmdInput, 'Chan 101 At 50')
    await act(async () => {
      cmdInput.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(window.cuerunner.show.command).toHaveBeenCalledWith('eos', 'command', { command: 'Chan 101 At 50' })
  })

  it('imports synced Eos patch and groups into the Magic Sheet with one click', async () => {
    await show()
    await press(button(container, 'Import 2 patched'))
    const lighting = useStore.getState().lighting
    expect(lighting.fixtures).toHaveLength(2)
    expect(lighting.fixtures.map(f => [f.eosChannel, f.name, f.universe, f.address])).toEqual([
      [101, 'FOH Key L', 1, 1],
      [102, 'Back Spot', 2, 1]
    ])
    expect(lighting.groups.some(g => g.name === 'Front Wash')).toBe(true)
    // Auto-layout generates stage bars from Eos positions (FOH 1, LX 1).
    const bars = [...container.querySelectorAll('.rd-lx-bar-label')].map(plain)
    expect(bars).toEqual(['FOH 1', 'LX 1'])
  })

  it('switches to Arrange mode, adds interactive Magic Sheet tiles, and fires them in Live mode', async () => {
    await show()
    await press(button(container, 'Arrange'))
    await press(button(container, 'Object'))
    await press(button(container, 'Cue button'))
    expect(useStore.getState().lighting.sheets?.[0].objects.some(o => o.kind === 'cue')).toBe(true)

    await press(button(container, 'Live'))
    const cueTile = container.querySelector<HTMLButtonElement>('.rd-lx-tile[data-kind="cue"]')!
    await press(cueTile)
    expect(window.cuerunner.show.command).toHaveBeenCalledWith('eos', 'executeCue', expect.objectContaining({
      action: 'fireCue',
      cueList: '1',
      cueNumber: '12'
    }))
  })

  it('creates an additional named Magic Sheet tab', async () => {
    await show()
    await press(button(container, 'Sheet'))
    await type(field(container), 'Front Wash')
    await key('Enter')
    const tabs = [...container.querySelectorAll('[role="tab"]')].map(plain)
    expect(tabs).toEqual(['Main plot', 'Front Wash'])
  })

  it('imports an ETC Eos CSV patch file offline from Add lights', async () => {
    await show()
    await press(button(container, 'Add lights'))
    const csvInput = container.querySelector<HTMLInputElement>('input[aria-label="ETC Eos patch CSV file"]')!
    const csv = 'CHANNEL,ADDRESS,FIXTURE_TYPE,LABEL,POSITION\n201,1/40,ColorSource Par,Cyc L,Upstage\n202,1/48,ColorSource Par,Cyc R,Upstage\n'
    const file = new File([csv], 'show-patch.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(csv) })
    Object.defineProperty(csvInput, 'files', { value: [file], configurable: true })
    await act(async () => { csvInput.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { await Promise.resolve() })

    const chans = useStore.getState().lighting.fixtures.map(f => f.eosChannel)
    expect(chans).toEqual([101, 201, 202])
  })
})

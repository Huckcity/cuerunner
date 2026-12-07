// The cues that act on other things, each said in one sentence: a wait, a radio mic muted at
// its receiver, a mic scene sent to the desk, and a stop with the cues it names. These hold
// what the sentence says, what its words offer, and what choosing writes to the cue.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import { useNav } from '../nav'
import { defaultShowSettings } from '../../../../shared/show'
import type { CastSettings, DeviceState, MicScene, Performer, RfPack, ScenesSettings } from '../../../../shared/show'
import type { Cue, MicCue, SceneCue, StopCue, WaitCue } from '../../../../shared/cue'
import { button, field, has, Panel, plain, press, sentences, stage, type, word, type Stage } from '../../../../test/cueHands'

let on: Stage

beforeEach(() => {
  on = stage()
  useNav.setState({ view: 'order', setting: null })
})

afterEach(() => {
  on.close()
  vi.clearAllMocks()
  useStore.setState({ cues: [], selectedId: null, selectedIds: [], showDevices: [], showSettings: defaultShowSettings(), log: [] })
})

/** Puts a show on the page with one of its cues chosen. */
async function show(cues: Cue[], chosen: Cue): Promise<void> {
  useStore.setState({ cues, selectedId: chosen.id, selectedIds: [chosen.id] })
  await on.show(<Panel />)
}

/** The cue's own sentence. */
const said = (): string => sentences(on.container)[0]

/** What the open word offers, each as it reads. */
const offered = (): string[] => [...on.container.querySelectorAll('.rd-tok-pop button')].map(plain)

// ── A wait ──────────────────────────────────────────────────────────────────

describe('a wait', () => {
  // A wait's length is said and typed in seconds, like every other length. A 5 typed here
  // by somebody who had just set a five-second delay is five seconds, not five thousandths.
  const wait = (duration: number): WaitCue => ({ ...createCue('wait'), id: 'w1', duration } as WaitCue)
  const length = (): number => useStore.getState().cues[0].duration

  it('says its length in seconds', async () => {
    await show([wait(2000)], wait(2000))
    expect(said()).toBe('Wait 2s. Then wait for GO.')
  })

  it('writes what is typed as seconds: 5 is five seconds', async () => {
    await show([wait(2000)], wait(2000))
    await press(word(on.container, '2s'))
    expect(field(on.container).value).toBe('2')

    await type(field(on.container), '5')

    expect(length()).toBe(5000)
    expect(said()).toBe('Wait 5s. Then wait for GO.')
  })

  it('keeps a wait exact to the hundredth of a second', async () => {
    await show([wait(2000)], wait(2000))
    await press(word(on.container, '2s'))
    await type(field(on.container), '0.15')

    expect(length()).toBe(150)
    expect(said()).toBe('Wait 0.15s. Then wait for GO.')
  })

  it('opens on a length an older show holds to the millisecond as it is, and does not rewrite it by looking', async () => {
    await show([wait(1234)], wait(1234))
    await press(word(on.container, '1.23s'))

    expect(field(on.container).value).toBe('1.234')
    expect(length()).toBe(1234)
  })

  it('is given a delay first like any cue, and inside a timeline that delay is where it starts', async () => {
    const group = { ...createCue('group'), id: 'g1', mode: 'timeline' } as Cue
    const inside = { ...wait(2000), parentId: 'g1' } as WaitCue
    await show([group, inside], inside)
    expect(said()).toBe('Wait 2s.')

    await press(on.container.querySelector<HTMLElement>('.rd-tok-add')!)
    expect(offered()).toEqual(['A delay first'])
    await press(button(on.container, 'A delay first'))
    await type(field(on.container), '1.5')

    expect(useStore.getState().cues[1]).toMatchObject({ timelineOffset: 1500, preWait: 0, duration: 2000 })
    expect(said()).toBe('After 1.5s, wait 2s.')
  })
})

// ── A radio mic ─────────────────────────────────────────────────────────────

describe('a radio mic muted at its receiver', () => {
  const SERIAL = '5364000906'
  const CH0 = `ew-dx:${SERIAL}:0`
  const CH1 = `ew-dx:${SERIAL}:1`

  const micCue = (overrides: Partial<MicCue> = {}): MicCue => ({
    ...(createCue('mic') as MicCue), id: 'mi1', number: '14', name: 'Mic Cue', channelId: '', label: '', action: 'mute', ...overrides
  })
  const device = (id: string, name: string, overrides: Partial<DeviceState> = {}): DeviceState => ({
    id, service: 'rf', name, online: true, lastSeen: 1, ...overrides
  })
  const pack = (label: string, channelId: string | null, performerId: string | null = null): RfPack => ({
    id: `p-${label}`, label, channelId, performerId, notes: ''
  })

  async function mic(cue: MicCue, state: { devices?: DeviceState[]; packs?: RfPack[]; performers?: Performer[] } = {}): Promise<void> {
    const defaults = defaultShowSettings()
    useStore.setState({
      showSettings: {
        ...defaults,
        rf: { ...defaults.rf, plot: { packs: state.packs ?? [] } },
        cast: { ...defaults.cast, performers: state.performers ?? [] }
      },
      showDevices: state.devices ?? []
    })
    await show([cue], cue)
  }

  /** The mics the word offers, without the way back to none. */
  async function mics(): Promise<string[]> {
    await press(word(on.container, 'a mic to choose'))
    return offered()
  }

  it('offers the EW-DX channels that are reporting, by what the receiver calls them', async () => {
    await mic(micCue(), { devices: [device(`rf:${CH0}`, '37'), device(`rf:${CH1}`, '38')] })
    expect(await mics()).toEqual(['37', '38'])
  })

  it('names a patched pack by the pack and who wears it, and still offers it when its pack is switched off', async () => {
    await mic(micCue(), {
      packs: [pack('Pack 7', CH0, 'who')],
      performers: [{ id: 'who', name: 'Aldonza', role: '', notes: '', channelId: null }]
    })
    expect(await mics()).toEqual(['Pack 7 (Aldonza)'])
  })

  it('offers a patched pack that is also reporting once, under the name the show gave it', async () => {
    await mic(micCue(), { packs: [pack('Pack 7', CH0)], devices: [device(`rf:${CH0}`, '37')] })
    expect(await mics()).toEqual(['Pack 7'])
  })

  it('offers only what can be muted from here: no other service’s device, and no other kind of source', async () => {
    await mic(micCue(), {
      devices: [
        device('presence:amp', 'Amp', { service: 'presence' }),
        device('rf:demo-pack-1', 'Demo pack 1'),
        device(`rf:${CH0}`, '37')
      ],
      packs: [pack('Spare', null), pack('Demo', 'demo-pack-1')]
    })
    expect(await mics()).toEqual(['37'])
  })

  it('writes the channel and the name it was chosen under into the cue, and says it', async () => {
    await mic(micCue(), { devices: [device(`rf:${CH0}`, '37')] })
    await press(word(on.container, 'a mic to choose'))
    await press(button(on.container, '37'))

    expect(useStore.getState().cues[0]).toMatchObject({ channelId: CH0, label: '37' })
    expect(said()).toBe('Mute 37 at its receiver. Then wait for GO.')
  })

  it('offers Mute and Unmute and nothing like a toggle, and writes the choice', async () => {
    await mic(micCue(), { devices: [device(`rf:${CH0}`, '37')] })
    await press(word(on.container, 'Mute'))
    expect(offered()).toEqual(['Mute', 'Unmute'])

    await press(button(on.container, 'Unmute'))

    expect((useStore.getState().cues[0] as MicCue).action).toBe('unmute')
    expect(said()).toBe('Unmute a mic to choose at its receiver. Then wait for GO.')
  })

  it('keeps a mic the show no longer has, said as not found, rather than moving the cue off it', async () => {
    await mic(micCue({ channelId: CH1, label: 'Lead (38)' }), { devices: [device(`rf:${CH0}`, '37')] })

    expect(said()).toBe('Mute Lead (38), which is not found at its receiver. Then wait for GO.')
    expect(useStore.getState().cues[0]).toMatchObject({ channelId: CH1, label: 'Lead (38)' })

    // The way off it is the operator's to take.
    await press(word(on.container, 'Lead (38), which is not found'))
    expect(offered()).toEqual(['37', 'no mic'])
  })

  it('says what can be muted, and leads to where a receiver is added, when there is none to choose', async () => {
    await mic(micCue())

    expect(sentences(on.container)).toContain('Only a mic on a Sennheiser EW-DX receiver can be muted from a cue.')
    await press(word(on.container, 'a mic to add'))
    expect(useNav.getState().view).toBe('wireless')
  })

  it('says nothing more once there is something to choose', async () => {
    await mic(micCue(), { devices: [device(`rf:${CH0}`, '37')] })

    expect(said()).toBe('Mute a mic to choose at its receiver. Then wait for GO.')
    expect(on.container.textContent).not.toContain('Sennheiser')
  })
})

// ── A mic scene ─────────────────────────────────────────────────────────────

describe('a mic scene sent to the desk', () => {
  const scene = (id: string, name: string, dcas: MicScene['dcas'] = []): MicScene => ({ id, name, dcas, notes: '' })
  const sceneCue = (sceneId: string): SceneCue => ({
    ...(createCue('scene') as SceneCue), id: 'sc1', number: '12', name: 'Wedding Scene', sceneId
  })

  beforeEach(() => {
    vi.mocked(window.cuerunner.midi.send).mockResolvedValue({ ok: true })
    vi.mocked(window.cuerunner.osc.send).mockResolvedValue({ ok: true })
  })

  async function recall(cue: SceneCue, scenes: Partial<ScenesSettings> = {}, cast: Partial<CastSettings> = {}): Promise<void> {
    const defaults = defaultShowSettings()
    useStore.setState({
      showSettings: {
        ...defaults,
        // The show reaches its desk over MIDI; what the scene places decides what goes,
        // addressed by each channel's own number.
        desk: { ...defaults.desk, kind: 'midi', midiPort: 'Yamaha' },
        cast: {
          channels: [{ id: 'ch-1', name: 'Ada' }],
          performers: [{ id: 'p-1', name: 'Ada', role: 'Lead', notes: '', channelId: 'ch-1' }],
          ensembles: [],
          dcas: [{ id: 'dca-1', deskNumber: null }],
          ...cast
        },
        scenes: {
          list: scenes.list ?? [scene('s-1', 'Wedding', [{ dcaId: 'dca-1', kind: 'channel', memberId: 'ch-1' }])],
          allowDuplicateAssignment: scenes.allowDuplicateAssignment ?? true
        }
      },
      deskState: { mutes: {}, assignments: {} },
      deskSceneId: null,
      log: []
    })
    await show([cue], cue)
  }

  it('offers every scene, and stores the one that is picked', async () => {
    await recall(sceneCue(''), { list: [scene('s-1', 'Wedding'), scene('s-2', 'Finale')] })
    expect(said()).toBe('Send a mic scene to choose to the desk. Then wait for GO.')

    await press(word(on.container, 'a mic scene to choose'))
    expect(offered()).toEqual(['Wedding', 'Finale'])
    await press(button(on.container, 'Finale'))

    const stored = useStore.getState().cues[0]
    expect(stored.type === 'scene' && stored.sceneId).toBe('s-2')
    expect(said()).toBe('Send the mic scene Finale to the desk. Then wait for GO.')
  })

  it('says what sending it will do, in the mics’ own names', async () => {
    await recall(sceneCue('s-1'))
    expect(sentences(on.container)).toContain('It turns on Ada, and every other mic off.')
  })

  it('offers nothing to send, and says nothing about closing mics, while no scene is chosen', async () => {
    // A scene cue with nothing chosen does nothing, rather than closing every mic on the desk.
    await recall(sceneCue(''))

    expect(has(on.container, 'Send it now')).toBe(false)
    expect(on.container.textContent).not.toContain('every mic off')
    expect(on.container.textContent).not.toContain('every other mic off')
  })

  it('says a scene that has been deleted is gone, and offers nothing to send', async () => {
    await recall(sceneCue('s-9'))

    expect(said()).toBe('Send a mic scene that is gone to the desk. Then wait for GO.')
    expect(has(on.container, 'Send it now')).toBe(false)
  })

  it('names everyone an ensemble placed on a fader carries', async () => {
    // Applying an ensemble to a row is how a scene carries a whole section, so what the
    // operator reads before pressing GO has to be everyone it places.
    await recall(
      sceneCue('s-1'),
      { list: [scene('s-1', 'Wedding', [{ dcaId: 'dca-1', kind: 'ensemble', memberId: 'ens-1' }])] },
      {
        channels: [{ id: 'ch-1', name: 'Ada' }, { id: 'ch-2', name: 'Bea' }],
        performers: [
          { id: 'p-1', name: 'Ada', role: 'Lead', notes: '', channelId: 'ch-1' },
          { id: 'p-2', name: 'Bea', role: 'Chorus', notes: '', channelId: 'ch-2' }
        ],
        ensembles: [{ id: 'ens-1', name: 'Chorus', channelIds: ['ch-1', 'ch-2'] }]
      }
    )

    expect(sentences(on.container)).toContain('It turns on Ada and Bea, and every other mic off.')
  })

  it('names a mic once however many faders a file left it on', async () => {
    await recall(
      sceneCue('s-1'),
      {
        list: [scene('s-1', 'Wedding', [
          { dcaId: 'dca-1', kind: 'channel', memberId: 'ch-1' },
          { dcaId: 'dca-2', kind: 'channel', memberId: 'ch-1' }
        ])],
        allowDuplicateAssignment: false
      },
      { dcas: [{ id: 'dca-1', deskNumber: null }, { id: 'dca-2', deskNumber: null }] }
    )

    expect(sentences(on.container)).toContain('It turns on Ada, and every other mic off.')
  })

  it('says an empty scene turns every mic off rather than touching nothing', async () => {
    // A scene that places nothing is still a change for every channel: sending it closes
    // each one the desk has open.
    await recall(sceneCue('s-1'), { list: [scene('s-1', 'Wedding')] })

    expect(sentences(on.container)).toContain('It turns every mic off.')
  })

  it('sends the scene by hand, written to Activity under the cue that will fire it', async () => {
    await recall(sceneCue('s-1'))
    await press(button(on.container, 'Send it now'))
    await vi.waitFor(() => expect(useStore.getState().log.some(entry => entry.label === '12 Wedding Scene')).toBe(true))

    expect(window.cuerunner.midi.send).toHaveBeenCalledWith({
      portName: 'Yamaha',
      messages: [{ kind: 'noteOn', channel: 1, note: 1, velocity: 127 }]
    })
    expect(useStore.getState().log.find(entry => entry.label === '12 Wedding Scene'))
      .toMatchObject({ message: 'Scene "Wedding" — 1 opened' })
  })

  it('leads to the Mics page when the show has no scene to choose', async () => {
    await recall(sceneCue(''), { list: [] })
    await press(word(on.container, 'a mic scene to make'))
    expect(useNav.getState().view).toBe('mics')
  })
})

// ── A stop and the cues it names ────────────────────────────────────────────

describe('the cues a stop names', () => {
  const audio = { ...createCue('audio', '1'), id: 'a1', name: 'Walk-in' } as Cue

  /** The cues the open word lists, as "number name", and whether each is chosen. */
  const listed = (): Array<[string, boolean]> =>
    [...on.container.querySelectorAll<HTMLElement>('.rd-tok-pop .rd-pick-list button')]
      .filter(row => row.querySelector('b') !== null)
      .map(row => [`${row.querySelector('b')!.textContent} ${row.querySelector('span')!.textContent}`, row.dataset.on === 'true'])

  it('says a deleted target is gone on a stop saved before lists, rather than reading it as everything', async () => {
    const stop = { ...createCue('stop'), id: 's1', targetCueId: 'deleted' } as StopCue
    await show([stop], stop)

    expect(said()).toBe('Stop a cue that is gone at once. Then wait for GO.')
  })

  it('keeps the gone target in its list, to be taken off', async () => {
    const stop = { ...createCue('stop', '2'), id: 's1', targetCueId: undefined, targetCueIds: ['a1', 'deleted'] } as StopCue
    await show([audio, stop], stop)
    expect(said()).toBe('Stop Walk-in and a cue that is gone at once. Then wait for GO.')

    await press(word(on.container, 'Walk-in and a cue that is gone'))
    await press(button(on.container, 'Take it off'))

    expect((useStore.getState().cues[1] as StopCue).targetCueIds).toEqual(['a1'])
    expect(said()).toBe('Stop Walk-in at once. Then wait for GO.')
  })

  it('says nothing is gone while the target is there, or was never chosen', async () => {
    const stopAll = { ...createCue('stop', '2'), id: 's1' } as StopCue
    const stopOne = { ...createCue('stop', '3'), id: 's2', targetCueId: 'a1' } as StopCue

    await show([audio, stopAll, stopOne], stopAll)
    expect(said()).toBe('Stop everything at once. Then wait for GO.')

    await show([audio, stopAll, stopOne], stopOne)
    expect(said()).toBe('Stop Walk-in at once. Then wait for GO.')
    expect(on.container.textContent).not.toContain('gone')
  })

  it('lists each cue by its number and its whole name, so two long names are still two entries, and never itself', async () => {
    const long = [
      { ...createCue('audio', '12'), id: 'a1', name: 'Act 2 Scene 3 underscore (long)' },
      { ...createCue('audio', '13'), id: 'a2', name: 'Act 2 Scene 3 underscore (short)' }
    ] as Cue[]
    const stop = { ...createCue('stop', '14'), id: 's1', targetCueId: undefined, targetCueIds: [] } as StopCue
    await show([...long, stop], stop)

    await press(word(on.container, 'a cue to choose'))

    // Nearest first: the cue just before this one is nearly always the one meant.
    expect(listed()).toEqual([
      ['13 Act 2 Scene 3 underscore (short)', false],
      ['12 Act 2 Scene 3 underscore (long)', false]
    ])
  })

  it('rewrites a stop saved before lists in the list’s spelling only when its targets are edited', async () => {
    const cues = [
      { ...createCue('audio', '1'), id: 'a1', name: 'Walk-in' },
      { ...createCue('audio', '2'), id: 'a2', name: 'Storm' }
    ] as Cue[]
    const legacy = { ...createCue('stop', '3'), id: 's1', targetCueId: 'a1' } as StopCue
    delete (legacy as Partial<StopCue>).targetCueIds
    await show([...cues, legacy], legacy)

    // Read as a list of one, and not touched by being shown or by its list being opened.
    await press(word(on.container, 'Walk-in'))
    expect(listed()).toEqual([['2 Storm', false], ['1 Walk-in', true]])
    expect(useStore.getState().cues[2]).toBe(legacy)

    await press(button(on.container, '2Storm'))

    const edited = useStore.getState().cues[2] as StopCue
    expect(edited.targetCueIds).toEqual(['a1', 'a2'])
    expect('targetCueId' in edited).toBe(false)
    expect(said()).toBe('Stop Walk-in and Storm at once. Then wait for GO.')
  })

  it('goes back to the single spelling every build reads when a stop is set to everything', async () => {
    const stop = { ...createCue('stop', '1'), id: 's1', targetCueId: undefined, targetCueIds: ['x'] } as StopCue
    delete (stop as Partial<StopCue>).targetCueId
    await show([stop], stop)

    await press(word(on.container, 'a cue that is gone'))
    await press(button(on.container, 'everything'))

    const edited = useStore.getState().cues[0] as StopCue
    expect(edited.targetCueId).toBe('all')
    expect('targetCueIds' in edited).toBe(false)
    expect(said()).toBe('Stop everything at once. Then wait for GO.')
  })
})

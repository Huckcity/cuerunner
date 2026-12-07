// The one Check lamp: everything the app knows that would spoil a show, read in plain words.
// The lamp's number is how many of those lines are not all right, a service the show does not
// use is not mentioned, and each line that can be put right carries the press that does it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { AudioEngineInfo } from '../../../shared/audio'
import type { PatchFallback } from '../../../shared/audioRouting'
import type { Cue, CueType } from '../../../shared/cue'
import { defaultLightingSettings, type LightingSettings } from '../../../shared/dmx'
import type { DeviceState, ServiceStatus } from '../../../shared/show'
import { createCue } from '../utils/cueDefaults'
import { useStore } from '../store'
import { useNav } from './nav'
import { trouble, useChecks, type Check } from './checks'

// What the engine and the outputs say is handed in: the two hooks poll, and what is under
// test is what the lamp makes of their answers.
const engine = vi.hoisted(() => ({
  info: null as unknown,
  available: true,
  fallbacks: [] as unknown[]
}))
vi.mock('../hooks/useAudioEngineInfo', () => ({
  useAudioEngineInfo: () => ({ info: engine.info, available: engine.available, accept: () => {} }),
  // The lamp waits for the engine to have stayed silent before it says so; that wait is held
  // in the window's own test, and here an engine that is not answering has been for long enough.
  useEngineSilent: (available: boolean) => !available
}))
vi.mock('../hooks/useOutputDevices', () => ({
  useOutputDevices: () => ({ statuses: [], devices: [], fallbacks: engine.fallbacks, main: { id: null, name: '' }, refresh: () => {}, relist: () => {} })
}))

function cue(type: CueType, id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, number: id, name: '', ...patch } as Cue
}
const sound = (id: string, patch: Record<string, unknown> = {}): Cue =>
  cue('audio', id, { filePath: `C:\\show\\${id}.wav`, duration: 4000, ...patch })

/** An engine playing through a real card. */
const playing = (patch: Partial<AudioEngineInfo> = {}): AudioEngineInfo => ({
  backend: 'wasapi', deviceName: 'Desk USB', sampleRate: 48000, channels: 2, warnings: [], ...patch
} as AudioEngineInfo)

const pack = (id: string, percent: number, patch: Partial<DeviceState> = {}): DeviceState =>
  ({ id, service: 'rf', name: id, online: true, lastSeen: 0, battery: { percent }, ...patch })

const service = (id: string, state: ServiceStatus['state'], patch: Partial<ServiceStatus> = {}): ServiceStatus =>
  ({ id, label: `${id} link`, state, detail: `${id} detail`, since: 0, ...patch })

const lights = (patch: Partial<LightingSettings> = {}): LightingSettings => ({ ...defaultLightingSettings(), ...patch })
const fixture = (id: string): LightingSettings['fixtures'][number] => ({ id, name: id, typeId: 'dimmer', mode: '1ch', universe: 1, address: 1 })
const output = (enabled: boolean): LightingSettings['outputs'][number] =>
  ({ id: 'out', universe: 1, protocol: 'sacn', transport: 'multicast', address: '', enabled } as LightingSettings['outputs'][number])

describe('the Check lamp', () => {
  let container: HTMLDivElement
  let root: Root
  let checks: Check[] = []
  const shown: string[] = []
  const onShowCue = (cueId: string): void => { shown.push(cueId) }

  function Probe() {
    checks = useChecks(onShowCue)
    return null
  }

  /** The checks for the show as it stands, read once everything asked of the engine has answered. */
  async function read(): Promise<Check[]> {
    await act(async () => { root.render(<Probe />) })
    await act(async () => { await Promise.resolve() })
    return checks
  }
  const find = (id: string): Check | undefined => checks.find(check => check.id === id)
  const titles = (group: Check['group']): string[] => checks.filter(check => check.group === group).map(check => check.title)

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    checks = []
    shown.length = 0
    engine.info = playing()
    engine.available = true
    engine.fallbacks = []
    useStore.setState({
      cues: [], activeListId: 'main', missingMedia: [], mediaLengths: {}, showDevices: [], showServices: [], showAlerts: [], audioDeviceError: null,
      isDirty: false, workspacePath: 'C:\\show\\Show.cuerunner', lighting: lights()
    })
    useNav.setState({ view: 'order', sheet: null, lookCueId: null, setting: null })
    vi.mocked(window.cuerunner.show.command).mockReset().mockResolvedValue({ ok: true, result: { blackout: false, programmer: [] } })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.mocked(window.cuerunner.show.command).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(window.cuerunner.workspace.relink).mockClear()
  })

  describe('the number on the lamp', () => {
    it('counts every line that is not all right, whether it needs a look or is broken', () => {
      const lines: Check[] = [
        { id: 'a', group: 'The show', level: 'ok', title: 'fine' },
        { id: 'b', group: 'Sound', level: 'look', title: 'look' },
        { id: 'c', group: 'Mics', level: 'broken', title: 'broken' },
        { id: 'd', group: 'This file', level: 'ok', title: 'fine' }
      ]
      expect(trouble(lines)).toBe(2)
      expect(trouble([])).toBe(0)
    })

    it('is nothing for a saved show whose files are found, playing through a card', async () => {
      useStore.setState({ cues: [sound('1'), sound('2')] })
      await read()
      expect(trouble(checks)).toBe(0)
      expect(checks.map(check => check.title)).toEqual([
        'All 2 sound files found',
        'Every fade and stop has something to act on',
        'Playing through Desk USB',
        'Saved'
      ])
    })

    it('says nothing about the show itself when the show is empty', async () => {
      await read()
      expect(titles('The show')).toEqual([])
      expect(trouble(checks)).toBe(0)
    })
  })

  describe('the show', () => {
    it('names each cue that has lost its file, by the file’s own name, and offers to find it', async () => {
      useStore.setState({
        cues: [sound('1', { name: 'Rain' }), sound('2', { name: 'Thunder' })],
        missingMedia: [{ cueId: '1', path: 'audio/rain.wav', originalPath: 'D:\\Shows\\Storm\\audio\\rain.wav' }]
      })
      await read()
      const lost = find('missing:1')!
      expect(lost).toMatchObject({ level: 'broken', title: '1 Rain has lost its file', detail: 'rain.wav' })
      expect(lost.action?.label).toBe('Find it')
      // With a file lost, nothing claims that all of them were found.
      expect(titles('The show')).toEqual(['1 Rain has lost its file'])
      await act(async () => { lost.action?.run() })
      expect(vi.mocked(window.cuerunner.workspace.relink).mock.calls[0][2]).toBe('1')
    })

    it('reads a lost file’s name from a path written on a Mac as well', async () => {
      useStore.setState({ cues: [sound('1')], missingMedia: [{ cueId: '1', path: 'rain.wav', originalPath: '/Users/sm/Storm/rain.wav' }] })
      await read()
      expect(find('missing:1')?.detail).toBe('rain.wav')
    })

    it('still says a file is lost when the cue it belonged to cannot be named', async () => {
      useStore.setState({ cues: [sound('1')], missingMedia: [{ cueId: 'gone', path: 'x.wav', originalPath: 'C:\\x.wav' }] })
      await read()
      expect(find('missing:gone')?.title).toBe('A cue has lost its file')
    })

    it('names six lost files and counts the rest, so it never says less is lost than is', async () => {
      const lost = (count: number): void => {
        const cues = Array.from({ length: count }, (_, index) => sound(`${index + 1}`))
        useStore.setState({ cues, missingMedia: cues.map(entry => ({ cueId: entry.id, path: 'x.wav', originalPath: `C:\\${entry.id}.wav` })) })
      }
      lost(6)
      await read()
      expect(titles('The show')).toHaveLength(6)
      lost(7)
      await read()
      expect(titles('The show').slice(5)).toEqual(['6 has lost its file', '1 more cue has lost its file'])
      lost(10)
      await read()
      expect(titles('The show')[6]).toBe('4 more cues have lost their files')
      expect(find('missing:more')?.level).toBe('broken')
    })

    it('flags a sound that has no file, and its press goes to that cue', async () => {
      useStore.setState({ cues: [sound('1'), sound('7', { name: 'Door slam', filePath: '' })] })
      await read()
      const empty = find('empty:7')!
      expect(empty).toMatchObject({ level: 'look', title: '7 Door slam has no sound file' })
      empty.action?.run()
      expect(shown).toEqual(['7'])
    })

    it('counts only the sounds that have a file among the files found', async () => {
      useStore.setState({ cues: [sound('1'), sound('2'), sound('3', { filePath: '' })] })
      await read()
      expect(find('files')?.title).toBe('All 2 sound files found')
    })

    it('does not say a file was found for a show whose only sound has none', async () => {
      useStore.setState({ cues: [sound('1', { filePath: '' })] })
      await read()
      expect(find('files')).toBeUndefined()
      expect(titles('The show')).toEqual(['1 has no sound file'])
    })

    it('says one found file as one', async () => {
      useStore.setState({ cues: [sound('1')] })
      await read()
      expect(find('files')?.title).toBe('1 sound file found')
    })

    it('does not flag a missing file a second time as a sound with no file', async () => {
      useStore.setState({
        cues: [sound('1', { filePath: '' })],
        missingMedia: [{ cueId: '1', path: 'a.wav', originalPath: 'C:\\a.wav' }]
      })
      await read()
      expect(checks.filter(check => check.group === 'The show').map(check => check.id)).toEqual(['missing:1'])
    })

    // The file is where the show says it is, so nothing is lost and the count of files found
    // stands; it is the file itself that is no use, and only the cue's own panel said so.
    it('flags a file that is there and cannot be played, and its press goes to that cue', async () => {
      useStore.setState({
        cues: [sound('1', { name: 'Notes', duration: 0 }), sound('2')],
        mediaLengths: { '1': { path: 'C:\\show\\1.wav', state: 'missing' } }
      })
      await read()

      const check = find('unreadable:1')
      expect(check).toMatchObject({ group: 'The show', level: 'broken', title: '1 Notes has a file that cannot be played', detail: '1.wav' })
      expect(find('unreadable:2')).toBeUndefined()
      check?.action?.run()
      expect(shown).toEqual(['1'])
    })

    it('does not flag a file that cannot be played once the cue names another, or one that is lost', async () => {
      useStore.setState({
        cues: [sound('1', { duration: 0 }), sound('2', { duration: 0 })],
        // What was learned about the file cue 1 had before, and about a file that is not there at all.
        mediaLengths: { '1': { path: 'C:\\show\\old.wav', state: 'missing' }, '2': { path: 'C:\\show\\2.wav', state: 'missing' } },
        missingMedia: [{ cueId: '2', path: '2.wav', originalPath: 'C:\\show\\2.wav' }]
      })
      await read()

      expect(checks.filter(each => each.id.startsWith('unreadable:'))).toEqual([])
      expect(find('missing:2')?.level).toBe('broken')
    })

    it('flags a loop that nothing later fades or stops', async () => {
      useStore.setState({ cues: [sound('1', { name: 'Bed', loopCount: -1 }), sound('2')] })
      await read()
      const loose = find('loose:1')!
      expect(loose).toMatchObject({ level: 'look', title: '1 Bed never stops' })
      loose.action?.run()
      expect(shown).toEqual(['1'])
    })

    it('does not flag a loop that a later press stops', async () => {
      useStore.setState({ cues: [sound('1', { loopCount: -1 }), cue('stop', '2', { targetCueId: undefined, targetCueIds: ['1'] })] })
      await read()
      expect(find('loose:1')).toBeUndefined()
      expect(trouble(checks)).toBe(0)
    })

    it('reads loops in the list that is in front, not in another', async () => {
      useStore.setState({ cues: [sound('1', { loopCount: -1, listId: 'fx' }), sound('2')] })
      await read()
      expect(find('loose:1')).toBeUndefined()
      useStore.setState({ activeListId: 'fx' })
      await read()
      expect(find('loose:1')?.title).toBe('1 never stops')
    })

    it('flags a fade, a stop and a release that act on nothing, each in its own word', async () => {
      useStore.setState({
        cues: [
          sound('1'),
          cue('fade', '2', { targetCueIds: [] }),
          cue('stop', '3', { targetCueId: undefined, targetCueIds: [] }),
          cue('devamp', '4', { targetCueId: '' })
        ]
      })
      await read()
      expect(titles('The show')).toEqual(['1 sound file found', '2 fades nothing', '3 stops nothing', '4 releases nothing'])
      find('aim:3')?.action?.run()
      expect(shown).toEqual(['3'])
    })

    it('flags a fade whose cue has been deleted from under it', async () => {
      useStore.setState({ cues: [sound('1'), cue('fade', '2', { targetCueIds: ['1', 'deleted'] })] })
      await read()
      expect(find('aim:2')?.title).toBe('2 fades nothing')
    })

    it('does not flag a stop of everything, or one that names a cue that is there', async () => {
      useStore.setState({ cues: [sound('1'), cue('stop', '2'), cue('stop', '3', { targetCueId: '1' }), cue('fade', '4', { targetCueIds: ['1'] })] })
      await read()
      expect(checks.some(check => check.id.startsWith('aim:'))).toBe(false)
      expect(find('aims')?.level).toBe('ok')
    })

    it('uses "A cue" for one with neither number nor name', async () => {
      useStore.setState({ cues: [cue('fade', 'x', { number: '', name: '', targetCueIds: [] })] })
      await read()
      expect(find('aim:x')?.title).toBe('A cue fades nothing')
    })
  })

  describe('lights left as they were set by hand', () => {
    const rig = (blackout: boolean, programmer: Array<{ fixtureId: string; param: string }>): void => {
      vi.mocked(window.cuerunner.show.command).mockImplementation(async (_service, action) =>
        action === 'monitor' ? { ok: true, result: { blackout, programmer } } : { ok: true })
    }

    it('does not ask the lights anything for a show with none', async () => {
      useStore.setState({ cues: [sound('1')] })
      await read()
      expect(window.cuerunner.show.command).not.toHaveBeenCalled()
    })

    it('says a blackout is on, and its press switches it off', async () => {
      rig(true, [])
      useStore.setState({ lighting: lights({ fixtures: [fixture('par')], outputs: [output(true)] }) })
      await read()
      const blackout = find('blackout')!
      expect(blackout).toMatchObject({ level: 'broken', title: 'The lights are blacked out' })
      expect(blackout.action?.label).toBe('Switch it off')
      rig(false, [])
      await act(async () => { blackout.action?.run() })
      await act(async () => { await Promise.resolve() })
      expect(vi.mocked(window.cuerunner.show.command).mock.calls.some(call => call[1] === 'blackout' && (call[2] as { on: boolean }).on === false)).toBe(true)
      // Asked again straight after, so the line goes without waiting for the next look.
      expect(find('blackout')).toBeUndefined()
    })

    it('counts the lights held by hand, each light once however many of its channels are held', async () => {
      rig(false, [{ fixtureId: 'par', param: 'dimmer' }, { fixtureId: 'par', param: 'red' }, { fixtureId: 'spot', param: 'dimmer' }])
      useStore.setState({ lighting: lights({ fixtures: [fixture('par'), fixture('spot')], outputs: [output(true)] }) })
      await read()
      const held = find('held-lights')!
      expect(held).toMatchObject({ level: 'look', title: '2 lights are held by hand' })
      await act(async () => { held.action?.run() })
      expect(vi.mocked(window.cuerunner.show.command).mock.calls.some(call => call[1] === 'clearProgrammer')).toBe(true)
    })

    it('says one held light as one', async () => {
      rig(false, [{ fixtureId: 'par', param: 'dimmer' }])
      useStore.setState({ lighting: lights({ fixtures: [fixture('par')], outputs: [output(true)] }) })
      await read()
      expect(find('held-lights')?.title).toBe('1 light is held by hand')
    })

    it('says light cues have no lights to play on, and where to put that right', async () => {
      useStore.setState({ cues: [cue('light', '1')] })
      await read()
      const loose = find('lights-loose')!
      expect(loose).toMatchObject({ group: 'Connections', level: 'broken', title: 'The show has light cues and no lights' })
      loose.action?.run()
      expect(useNav.getState().view).toBe('lights')
    })

    it('says lights that are patched and sent nowhere are not connected', async () => {
      useStore.setState({ cues: [cue('light', '1')], lighting: lights({ fixtures: [fixture('par')], outputs: [output(false)] }) })
      await read()
      expect(find('lights-loose')?.title).toBe('The lights are not connected to anything')
    })

    it('says nothing of the connection once one output is sending, or when no cue uses the lights', async () => {
      useStore.setState({ cues: [cue('light', '1')], lighting: lights({ fixtures: [fixture('par')], outputs: [output(true)] }) })
      await read()
      expect(find('lights-loose')).toBeUndefined()
      useStore.setState({ cues: [sound('1')], lighting: lights({ fixtures: [fixture('par')], outputs: [] }) })
      await read()
      expect(find('lights-loose')).toBeUndefined()
    })
  })

  describe('sound', () => {
    it('says the engine is not answering', async () => {
      engine.available = false
      await read()
      expect(titles('Sound')).toEqual(['The sound engine is not answering'])
      expect(find('engine')?.level).toBe('broken')
    })

    it('says a silent copy is silent, once, and not that its card refused', async () => {
      engine.info = playing({ backend: 'silent', deviceName: 'Silent' })
      useStore.setState({ audioDeviceError: 'no such device' })
      await read()
      expect(titles('Sound')).toEqual(['This copy is running silent'])
      expect(find('device')?.level).toBe('look')
    })

    it('says the card refused, in the card’s words, and opens Sound', async () => {
      useStore.setState({ audioDeviceError: 'Desk USB is in use by another program' })
      await read()
      const device = find('device')!
      expect(device).toMatchObject({ level: 'broken', title: 'The sound card refused', detail: 'Desk USB is in use by another program' })
      device.action?.run()
      expect(useNav.getState().sheet).toBe('sound')
    })

    it('says no device is open when the engine has none', async () => {
      engine.info = playing({ warnings: ['audio engine has no device'] })
      await read()
      expect(find('device')).toMatchObject({ level: 'broken', title: 'No sound device is open' })
    })

    it('names the card it plays through, with its channels and rate', async () => {
      engine.info = playing({ deviceName: 'Desk USB', channels: 8, sampleRate: 44100 })
      await read()
      expect(find('device')).toMatchObject({ level: 'ok', title: 'Playing through Desk USB', detail: '8 channels at 44.1 kHz' })
    })

    it('says the output is ready when the card has no name to give', async () => {
      engine.info = playing({ deviceName: '', sampleRate: 0 })
      await read()
      const device = find('device')!
      expect(device.title).toBe('Sound output ready')
      expect(device.detail).toBeUndefined()
    })

    it('says nothing about the card until the engine has answered once', async () => {
      engine.info = null
      await read()
      expect(titles('Sound')).toEqual([])
    })

    it('says an output is playing somewhere else when its own device is missing', async () => {
      const fell = (patchName: string): PatchFallback =>
        ({ patchId: patchName, patchName, deviceId: 'usb', deviceName: 'usb', to: 'Desk USB', outputs: '3–4', reason: '' })
      engine.fallbacks = [fell('Foldback')]
      await read()
      expect(find('fallback')).toMatchObject({ level: 'look', title: 'Foldback is playing through Desk USB instead' })
      engine.fallbacks = [fell('Foldback'), fell('IEM')]
      await read()
      expect(find('fallback')?.title).toBe('2 sound outputs are playing through Desk USB instead')
      find('fallback')?.action?.run()
      expect(useNav.getState().sheet).toBe('sound')
    })
  })

  describe('mics', () => {
    it('flags each pack at a quarter or under, with the time it has left when it says', async () => {
      useStore.setState({ showDevices: [pack('Romeo', 25, { battery: { percent: 25, minutes: 40 } }), pack('Juliet', 12), pack('Nurse', 26)] })
      await read()
      expect(find('battery:Romeo')).toMatchObject({ level: 'look', title: 'Romeo is at 25%', detail: 'About 40 minutes left.' })
      expect(find('battery:Juliet')?.detail).toBeUndefined()
      expect(find('battery:Nurse')).toBeUndefined()
      expect(find('batteries')?.title).toBe('The other pack is above 25%')
    })

    it('judges a radio pack by the show’s own lines and calls it by who wears it, as the Packs page does', async () => {
      const show = useStore.getState().showSettings
      useStore.setState({
        showSettings: {
          ...show,
          cast: { ...show.cast, performers: [{ id: 'p-1', name: 'Ada', role: '', notes: '', channelId: null }] },
          rf: {
            ...show.rf,
            thresholds: { ...show.rf.thresholds, batteryWarning: 40, batteryCritical: 15 },
            plot: { ...show.rf.plot, packs: [{ id: 'k-1', label: 'Pack 1', channelId: '1', performerId: 'p-1', notes: '' }] }
          }
        },
        showDevices: [pack('rf:1', 35, { name: 'Pack 1' }), pack('rf:2', 12, { name: 'Pack 2' }), pack('rf:3', 41, { name: 'Pack 3' })]
      })
      await read()
      // 35% is above a quarter and under this show's line of 40.
      expect(find('battery:rf:1')).toMatchObject({ level: 'look', title: 'Ada’s pack is at 35%' })
      // Under the show's "has to come off" line it is more than a look, and nobody wears it.
      expect(find('battery:rf:2')).toMatchObject({ level: 'broken', title: 'Pack 2 is at 12%' })
      expect(find('battery:rf:3')).toBeUndefined()
      expect(find('batteries')?.title).toBe('The other pack is above 40%')
      useStore.setState({ showSettings: show })
    })

    it('calls a pack that is not answering by who wears it', async () => {
      const show = useStore.getState().showSettings
      useStore.setState({
        showSettings: {
          ...show,
          cast: { ...show.cast, performers: [{ id: 'p-1', name: 'Ada', role: '', notes: '', channelId: null }] },
          rf: { ...show.rf, plot: { ...show.rf.plot, packs: [{ id: 'k-1', label: 'Pack 1', channelId: '1', performerId: 'p-1', notes: '' }] } }
        },
        showDevices: [pack('rf:1', 80, { name: 'Pack 1', online: false })]
      })
      await read()
      expect(find('offline:rf:1')?.title).toBe('Ada’s pack is not answering')
      useStore.setState({ showSettings: show })
    })

    it('says in one line that every pack is above a quarter', async () => {
      useStore.setState({ showDevices: [pack('Romeo', 90), pack('Juliet', 60), pack('Nurse', 26)] })
      await read()
      expect(titles('Mics')).toEqual(['All 3 packs above 25%'])
      expect(trouble(checks)).toBe(0)
    })

    it('says the rest are fine when some are low, and nothing of the kind when all are', async () => {
      useStore.setState({ showDevices: [pack('Romeo', 10), pack('Juliet', 60), pack('Nurse', 80)] })
      await read()
      expect(find('batteries')?.title).toBe('The other 2 packs above 25%')
      useStore.setState({ showDevices: [pack('Romeo', 10), pack('Juliet', 20)] })
      await read()
      expect(find('batteries')).toBeUndefined()
    })

    it('says one pack as one', async () => {
      useStore.setState({ showDevices: [pack('Romeo', 90)] })
      await read()
      expect(find('batteries')?.title).toBe('The pack is above 25%')
    })

    it('does not count a device that reports no battery among the packs', async () => {
      useStore.setState({ showDevices: [pack('Romeo', 90), { id: 'desk', service: 'desk', name: 'Desk', online: true, lastSeen: 0 }] })
      await read()
      expect(find('batteries')?.title).toBe('The pack is above 25%')
    })

    it('says which devices are not answering', async () => {
      useStore.setState({ showDevices: [pack('Romeo', 90, { online: false }), pack('Juliet', 90)] })
      await read()
      expect(find('offline:Romeo')).toMatchObject({ level: 'look', title: 'Romeo is not answering' })
      expect(find('offline:Juliet')).toBeUndefined()
    })

    it('names four that are not answering and counts the rest', async () => {
      const silent = (count: number): void =>
        useStore.setState({ showDevices: Array.from({ length: count }, (_, index) => pack(`Pack ${index + 1}`, 90, { online: false })) })
      silent(4)
      await read()
      expect(titles('Mics').filter(title => title.includes('answering'))).toHaveLength(4)
      silent(5)
      await read()
      expect(titles('Mics').filter(title => title.includes('answering')).slice(3)).toEqual(['Pack 4 is not answering', '1 more is not answering'])
      silent(12)
      await read()
      expect(find('offline:more')).toMatchObject({ level: 'look', title: '8 more are not answering' })
    })
  })

  describe('connections', () => {
    it('does not mention a service the show does not use, running or stopped', async () => {
      useStore.setState({
        cues: [sound('1')],
        showServices: [service('midi-out', 'running'), service('osc', 'failed'), service('dmx', 'degraded')]
      })
      await read()
      expect(titles('Connections')).toEqual([])
    })

    it('says a service the show uses is running', async () => {
      useStore.setState({ cues: [cue('midi', '1')], showServices: [service('midi-out', 'running'), service('osc', 'running')] })
      await read()
      expect(checks.filter(check => check.group === 'Connections')).toMatchObject([{ id: 'service:midi-out', level: 'ok', title: 'midi-out link', detail: 'midi-out detail' }])
    })

    it('says a service the show uses is broken when it has failed or is struggling', async () => {
      useStore.setState({
        cues: [cue('osc', '1'), cue('midiFile', '2')],
        showServices: [service('osc', 'failed', { error: 'port 53000 is taken' }), service('midi-out', 'degraded')]
      })
      await read()
      expect(find('service:osc')).toMatchObject({ level: 'broken', detail: 'port 53000 is taken' })
      expect(find('service:midi-out')).toMatchObject({ level: 'broken', detail: 'midi-out detail' })
    })

    it('reads show control and MIDI files as MIDI, and light cues as the lights', async () => {
      useStore.setState({
        cues: [cue('msc', '1'), cue('light', '2')],
        showServices: [service('midi-out', 'failed'), service('dmx', 'failed'), service('osc', 'failed')],
        lighting: lights({ fixtures: [fixture('par')], outputs: [output(true)] })
      })
      await read()
      expect(checks.filter(check => check.id.startsWith('service:')).map(check => check.id)).toEqual(['service:midi-out', 'service:dmx'])
    })

    it('mentions a service the show does not use only when it gives an error, and then as a look', async () => {
      useStore.setState({ cues: [sound('1')], showServices: [service('rf', 'failed', { error: 'receiver unreachable' })] })
      await read()
      expect(find('service:rf')).toMatchObject({ level: 'look', detail: 'receiver unreachable' })
    })
  })

  describe('this file', () => {
    const file = (): Check => find('saved')!

    it('says a saved show is saved', async () => {
      await read()
      expect(file()).toMatchObject({ level: 'ok', title: 'Saved' })
    })

    it('says a saved show has changes not saved yet', async () => {
      useStore.setState({ isDirty: true })
      await read()
      expect(file()).toMatchObject({ level: 'look', title: 'There are changes not saved yet' })
    })

    it('says a new show with cues in it has not been saved', async () => {
      useStore.setState({ workspacePath: null, isDirty: true, cues: [sound('1')] })
      await read()
      expect(file()).toMatchObject({ level: 'look', title: 'The show has not been saved yet' })
    })

    it('does not count a new, empty show against the lamp', async () => {
      useStore.setState({ workspacePath: null, isDirty: false })
      await read()
      expect(file()).toMatchObject({ level: 'ok', title: 'Nothing to save yet' })
      useStore.setState({ isDirty: true })
      await read()
      expect(file().level).toBe('ok')
      expect(trouble(checks)).toBe(0)
    })
  })
})

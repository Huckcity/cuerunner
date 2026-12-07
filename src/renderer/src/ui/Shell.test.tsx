// The window itself: the bar with the show's name and the file menu behind the mark, the
// rail of pages, the transport that says what GO does next, the Show room that says what is
// sounding, and the one lamp that is on screen in every room and so has to carry whatever
// could spoil tonight — a standing alarm, sound that is not where the operator thinks it
// is, a copy of the app with no MIDI in it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, Profiler } from 'react'
import { Shell } from './Shell'
import { useNav } from './nav'
import { useStore, type RunningCue } from '../store'
import { audioEngine } from '../engine/audioEngineClient'
import type { AudioEngineInfo } from '../engine/audioEngineClient'
import { cueEngine } from '../engine/CueEngine'
import { ENGINE_SILENCE_GRACE_MS } from '../hooks/useAudioEngineInfo'
import { createCue } from '../utils/cueDefaults'
import { defaultShowSettings } from '../../../shared/show'
import { FILE_MENU } from '../../../shared/fileMenu'
import type { Cue, SceneCue } from '../../../shared/cue'
import type { DeviceState, ShowAlert } from '../../../shared/show'
import { button, hasButton, key, leave, plain, press, settle, stage, type Stage } from '../../../test/pageHands'

vi.mock('../engine/audioEngineClient')

const engine = vi.mocked(audioEngine)
const noop = (): void => {}

let page: Stage
let silent: AudioEngineInfo

/** A reading from an engine with a device in force: the mock's own is the silent backend. */
function reading(overrides: Partial<AudioEngineInfo> = {}): AudioEngineInfo {
  return { ...silent, backend: 'pulseaudio', deviceId: 'sink-9', deviceName: 'Acceptance Sink', ...overrides } as AudioEngineInfo
}

function cue(type: Cue['type'], number: string, name: string, patch: Partial<Cue> = {}): Cue {
  return { ...createCue(type), number, name, ...patch } as Cue
}

function running(entries: Array<[string, RunningCue['state'], number]>): Map<string, RunningCue> {
  return new Map(entries.map(([cueId, state, startedAt]) => [cueId, { cueId, state, startedAt, progress: 0 }]))
}

/** A show that is saved and has nothing wrong with it, so the lamp starts from "Check". */
function savedShow(cues: Cue[], selectedId: string | null = cues[0]?.id ?? null): void {
  useStore.setState({
    cues, selectedId, selectedIds: selectedId === null ? [] : [selectedId],
    workspaceName: 'Macbeth', workspacePath: '/shows/Macbeth.cuerunner', isDirty: false
  })
}

async function build(): Promise<void> {
  await page.show(<Shell showMode={false} toggleShowMode={noop} />)
  await settle()
}

async function showRoom(): Promise<void> {
  await page.show(<Shell showMode toggleShowMode={noop} />)
  await settle()
}

const q = <T extends HTMLElement = HTMLElement>(selector: string): T | null => page.container.querySelector<T>(selector)

beforeEach(async () => {
  silent = await engine.info.getMockImplementation()!() as AudioEngineInfo
  localStorage.clear()
  page = stage()
  engine.info.mockResolvedValue(reading())
  vi.mocked(window.cuerunner.midi.status).mockReset().mockResolvedValue({ available: true, error: null })
  // A show with lights in it asks the rig what is held by hand: nothing is.
  vi.mocked(window.cuerunner.show.command).mockImplementation(async (_service, action) =>
    action === 'monitor' ? { ok: true, result: { blackout: false, programmer: [], universes: [] } } : { ok: true })
  useNav.setState({ view: 'order', sheet: null, setting: null, lookCueId: null })
  useStore.setState({
    cues: [], selectedId: null, selectedIds: [], past: [], future: [], running: new Map(), lastRuns: {}, log: [],
    showSettings: defaultShowSettings(), showAlerts: [], showDevices: [], showServices: [], showEvents: [],
    audioSettings: { outputDeviceId: 'default' }, audioDeviceError: null, missingMedia: [], notice: null,
    workspaceName: 'Untitled', workspacePath: null, isDirty: false
  })
})

afterEach(() => {
  page.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
  engine.info.mockReset().mockImplementation(async () => silent)
  vi.mocked(window.cuerunner.show.command).mockImplementation(() => Promise.resolve({ ok: true }))
  useStore.setState({ cues: [], selectedId: null, selectedIds: [], running: new Map(), showAlerts: [], showDevices: [], audioDeviceError: null })
})

// ── The bar ──────────────────────────────────────────────────────────────────

describe('the show’s name and the file menu', () => {
  const name = (): HTMLButtonElement => q<HTMLButtonElement>('.rd-showname')!
  const rename = async (to: string | null): Promise<void> => {
    await act(async () => { name().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
    const field = q<HTMLInputElement>('.rd-showname-input')!
    if (to !== null) field.value = to
    await leave(field)
  }

  it('names the show by its own name, which is the one the window title carries', async () => {
    // A show kept in a file called something else: the name on screen is the show's, and the
    // file is a hover away.
    useStore.setState({ workspaceName: 'Macbeth', workspacePath: '/shows/Macbeth v2.cuerunner', isDirty: false })
    await build()

    expect(plain(name())).toBe('Macbeth')
    expect(document.title).toBe('Macbeth — Cuerunner')
    expect(name().title).toContain('/shows/Macbeth v2.cuerunner')
    expect(q('.rd-dirty')).toBeNull()

    act(() => { useStore.getState().setWorkspaceName('The Scottish Play') })
    expect(plain(name())).toBe('The Scottish Play')
    // Unsaved is a mark beside the name, and in the title.
    expect(q('.rd-dirty')).not.toBeNull()
    expect(document.title).toBe('The Scottish Play ● — Cuerunner')
  })

  it('keeps the unsaved mark outside the words of the name, so a name cut short does not take it', async () => {
    useStore.setState({ workspaceName: 'A Midsummer Night’s Dream, the touring cut for the smaller houses', workspacePath: null, isDirty: true })
    await build()

    const words = name().querySelector('.rd-showname-words')!
    expect(plain(words)).toBe('A Midsummer Night’s Dream, the touring cut for the smaller houses')
    // The mark is beside the words that are cut short, and is not one of them.
    expect(q('.rd-dirty')!.parentElement).toBe(name())
    expect(words.contains(q('.rd-dirty'))).toBe(false)
  })

  it('says a show that has no file yet has not been saved', async () => {
    await build()
    expect(name().title).toBe('Not saved yet')
  })

  it('renames the show from the bar, and shows the new name there', async () => {
    useStore.setState({ workspaceName: 'Macbeth', workspacePath: '/shows/Macbeth.cuerunner', isDirty: false })
    await build()
    await rename('Hamlet')

    expect(useStore.getState().workspaceName).toBe('Hamlet')
    expect(plain(name())).toBe('Hamlet')
    expect(useStore.getState().isDirty).toBe(true)
  })

  it('does not mark the show unsaved when its name is opened and left as it was', async () => {
    useStore.setState({ workspaceName: 'Macbeth', workspacePath: '/shows/Macbeth.cuerunner', isDirty: false })
    await build()
    await rename(null)

    expect(useStore.getState().isDirty).toBe(false)
    expect(plain(name())).toBe('Macbeth')
    expect(q('.rd-dirty')).toBeNull()
  })

  it('closes an open menu on Escape, and keeps the press from the transport', async () => {
    const stop = vi.spyOn(cueEngine, 'operatorStop').mockImplementation(noop)
    savedShow([cue('wait', '1', 'Hold')])
    await build()

    const menus: Array<[() => HTMLElement, string]> = [
      [() => q('.rd-mark')!, '.rd-file-menu'],
      [() => button(q('.rd-add')!, 'Add'), '.rd-add .rd-menu']
    ]
    for (const [opener, menu] of menus) {
      await press(opener())
      expect(q(menu), `${menu} did not open`).not.toBeNull()

      key('Escape', { code: 'Escape' })
      expect(q(menu), `${menu} stayed open`).toBeNull()
      expect(stop, `Escape stopped the show behind ${menu}`).not.toHaveBeenCalled()
    }

    // With nothing open the press is the transport's again.
    key('Escape', { code: 'Escape' })
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('gives Space to an open menu, so it presses a choice and does not fire GO behind it', async () => {
    const go = vi.spyOn(cueEngine, 'go').mockImplementation(noop)
    savedShow([cue('wait', '1', 'Hold')])
    await build()

    await press(q('.rd-mark')!)
    key(' ', { code: 'Space' })
    expect(go).not.toHaveBeenCalled()
    expect(q('.rd-file-menu')).not.toBeNull()

    key('Escape', { code: 'Escape' })
    key(' ', { code: 'Space' })
    expect(go).toHaveBeenCalledTimes(1)
  })

  it('says every item in the words of the one list, which the menu bar draws too', async () => {
    await build()
    await press(q('.rd-mark')!)
    const said = [...page.container.querySelectorAll<HTMLElement>('.rd-file-menu [data-action]')]
      .map(item => [item.getAttribute('data-action'), plain(item.querySelector('span'))])
    // Every item the window's menu has, in the list's order and the list's words: the menu bar
    // is built from the same labels, so the two cannot name one thing two ways.
    const listed = FILE_MENU.flatMap(entry => entry === 'separator' || entry.action === 'settings' || entry.action === 'show-settings' ? [] : [[entry.action, entry.label]])
    expect(said).toEqual(listed)
    // And the words are the ones an operator reads there.
    expect(said).toContainEqual(['open-demo', 'Open the demo show'])
    expect(said).toContainEqual(['export-bundle', 'Pack the show to hand over…'])
    expect(said).toContainEqual(['report-problem', 'Report a problem…'])
  })

  it('runs a file action from the menu and closes it', async () => {
    useStore.setState({ workspaceName: 'Macbeth', workspacePath: '/shows/Macbeth.cuerunner', isDirty: true })
    await build()
    await press(q('.rd-mark')!)
    // What the rail already holds is not said a second time in the menu.
    expect(plain(q('.rd-file-menu [data-action="save"] span'))).toBe('Save')
    expect(q('.rd-file-menu [data-action="settings"]')).toBeNull()
    expect(q('.rd-file-menu [data-action="show-settings"]')).toBeNull()

    await press(q('.rd-file-menu [data-action="save"]')!)
    expect(window.cuerunner.workspace.save).toHaveBeenCalled()
    expect(q('.rd-file-menu')).toBeNull()
  })

  it('is not redrawn for each line the show writes to its log', async () => {
    // A window that read the store whole would be drawn again for every log line, at the
    // rate a busy show writes them.
    let commits = 0
    savedShow([cue('wait', '1', 'Hold')])
    await page.show(
      <Profiler id="window" onRender={() => { commits++ }}>
        <Shell showMode={false} toggleShowMode={noop} />
      </Profiler>
    )
    await settle()
    const drawn = commits

    act(() => {
      for (let i = 0; i < 20; i++) useStore.getState().appendLog([{ level: 'info', message: `line ${i}` }])
    })
    expect(commits).toBe(drawn)

    // And it still follows what it does show.
    act(() => { useStore.getState().setWorkspaceName('Twelfth Night') })
    expect(commits).toBeGreaterThan(drawn)
    expect(plain(name())).toBe('Twelfth Night')
  })
})

// ── The rail ─────────────────────────────────────────────────────────────────

describe('the rail of pages', () => {
  const rail = (): HTMLElement => q('.rd-rail')!
  const marked = (): string[] => [...rail().querySelectorAll('button[data-on="true"]')].map(entry => plain(entry) || entry.getAttribute('title') || '')

  it('marks which page the window is showing, and only that one', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    expect(marked()).toEqual(['Order'])

    await press(button(rail(), 'Mics'))
    expect(marked()).toEqual(['Mics'])
    expect(q('.rd-main')?.getAttribute('data-view')).toBe('mics')
  })

  it('offers Add where there is a list to add to, and not on a page that has none', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    expect(hasButton(page.container, 'Add')).toBe(true)

    await press(button(rail(), 'Mics'))
    expect(hasButton(page.container, 'Add')).toBe(false)
  })

  it('opens Activity from the foot of the rail, and Order puts the list and the cue back', async () => {
    const hold = cue('wait', '3', 'Count 8')
    savedShow([hold])
    await build()
    expect(q('.rd-cue')?.getAttribute('data-type')).toBe('wait')

    await press(button(rail(), 'Activity: what is connected and what happened'))
    expect(q('[data-page="activity"]')).not.toBeNull()
    expect(q('.rd-cue')).toBeNull()
    expect(marked()).toEqual(['Activity: what is connected and what happened'])

    await press(button(rail(), 'Order'))
    expect(q('[data-page="activity"]')).toBeNull()
    expect(q('.rd-cue')?.getAttribute('data-type')).toBe('wait')
  })

  it('keeps the cue panel away in a show with nothing in it, and brings it when a cue arrives', async () => {
    await build()
    expect(q('.rd-cue')).toBeNull()

    act(() => { useStore.getState().addCue('wait') })
    expect(q('.rd-cue')).not.toBeNull()

    act(() => { useStore.setState({ cues: [], selectedId: null, selectedIds: [] }) })
    expect(q('.rd-cue')).toBeNull()
  })

  it('says on its own press that a cue failed, though Activity is not on screen', async () => {
    // The log is where a failed cue explains itself, and it is a page nobody has open while
    // running: a failure that only an unopened page could show was not shown.
    const hook = cue('network', '6', 'Trigger Video')
    savedShow([cue('wait', '1', 'Hold'), hook])
    await build()
    expect(q(`.rd-press[data-press="${hook.id}"]`)?.getAttribute('data-failed')).toBe('false')

    act(() => { useStore.getState().setLastRun(hook.id, { startedAt: 0, durationMs: 12, outcome: 'error', error: 'request failed' }) })
    const row = q(`.rd-press[data-press="${hook.id}"]`)!
    expect(row.getAttribute('data-failed')).toBe('true')
    expect(plain(row)).toContain('Failed: request failed')
  })
})

// ── Adding a cue ─────────────────────────────────────────────────────────────

describe('the Add menu', () => {
  async function add(what: string): Promise<void> {
    await press(button(q('.rd-add')!, 'Add'))
    await press(button(q('.rd-add .rd-menu')!, what))
  }

  it('draws a cue icon on every press that adds one, rather than a glyph', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    await press(button(q('.rd-add')!, 'Add'))
    await press(button(q('.rd-add .rd-menu')!, 'More'))

    const adds = [...q('.rd-add .rd-menu')!.querySelectorAll('button')].filter(entry => plain(entry) !== 'Another list')
    expect(adds.length).toBeGreaterThan(8)
    for (const entry of adds) expect(entry.querySelector('svg.rd-thing-icon'), `${plain(entry)} has no icon`).not.toBeNull()
  })

  it('adds a fade aimed at the selected cue as one edit, so one undo takes it away', async () => {
    act(() => { useStore.getState().addCue('audio') })
    const audio = useStore.getState().cues[0]
    act(() => { useStore.getState().updateCue(audio.id, { name: 'Walk-in' }) })
    const edits = useStore.getState().past.length
    await build()

    await add('Fade')
    const fade = useStore.getState().cues[1]
    expect(fade).toMatchObject({ type: 'fade', name: 'Fade Walk-in', targetCueIds: [audio.id] })
    expect(useStore.getState().past.length).toBe(edits + 1)
    expect(q('.rd-add .rd-menu')).toBeNull()

    await press(button(q('.rd-bar')!, 'Undo'))
    expect(useStore.getState().cues.map(entry => entry.type)).toEqual(['audio'])
  })

  it('aims a fade at a selected light cue too: its intensity is a level', async () => {
    act(() => { useStore.getState().addCue('light') })
    const light = useStore.getState().cues[0]
    await build()
    await add('Fade')
    expect(useStore.getState().cues[1]).toMatchObject({ type: 'fade', name: `Fade ${light.name}`, targetCueIds: [light.id] })
  })

  it('leaves a fade un-aimed when the selected cue has nothing to fade', async () => {
    act(() => { useStore.getState().addCue('wait') })
    await build()
    await add('Fade')
    const fade = useStore.getState().cues[1]
    expect(fade.type).toBe('fade')
    expect((fade as { targetCueIds?: string[] }).targetCueIds ?? []).toEqual([])
  })
})

// ── The transport ────────────────────────────────────────────────────────────

describe('what GO does next', () => {
  const go = (): HTMLButtonElement => q<HTMLButtonElement>('.rd-go')!

  it('has nothing to fire in an empty show', async () => {
    await build()
    expect(go().disabled).toBe(true)
  })

  it('names the cue GO fires, and follows the hand as it moves', async () => {
    const walkIn = cue('wait', '1', 'Walk-in')
    const act1 = cue('wait', '2', 'Act 1')
    savedShow([walkIn, act1], act1.id)
    await build()

    expect(plain(go().querySelector('em'))).toBe('2 Act 1')
    expect(go().disabled).toBe(false)

    await press(button(q('.rd-desk')!, 'Stand on the press before'))
    expect(useStore.getState().selectedId).toBe(walkIn.id)
    expect(plain(go().querySelector('em'))).toBe('1 Walk-in')
  })

  it('fires nothing when nothing is selected, and says the show has ended', async () => {
    // After the last cue the selection is empty. Naming cue 1 there would mean one more
    // press of GO restarted the show.
    const fire = vi.spyOn(cueEngine, 'go').mockImplementation(noop)
    savedShow([cue('wait', '1', 'One'), cue('wait', '2', 'Two')], null)
    await build()

    expect(plain(go().querySelector('em'))).toBe('End of the show')
    expect(go().disabled).toBe(true)
    go().click()
    expect(fire).not.toHaveBeenCalled()
  })

  it('fires nothing when the selection points nowhere', async () => {
    savedShow([cue('wait', '1', 'One')], 'gone')
    await build()
    expect(go().disabled).toBe(true)
  })

  it('fires the cue it names when pressed', async () => {
    const fire = vi.spyOn(cueEngine, 'go').mockImplementation(noop)
    savedShow([cue('wait', '1', 'One')])
    await build()
    await press(go())
    expect(fire).toHaveBeenCalledTimes(1)
  })
})

// ── The Show room ────────────────────────────────────────────────────────────

describe('the Show room', () => {
  const sounding = (): HTMLElement[] => [...page.container.querySelectorAll<HTMLElement>('.rd-snd')]
  const time = (row: HTMLElement): string => plain(row.querySelector('.rd-snd-time'))

  it('says nothing is playing until something is', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    await showRoom()
    expect(plain(q('.rd-quiet'))).toBe('Nothing playing')
    expect(sounding()).toHaveLength(0)

    const hold = useStore.getState().cues[0]
    act(() => { useStore.setState({ running: running([[hold.id, 'playing', Date.now()]]) }) })
    expect(q('.rd-quiet')).toBeNull()
    expect(sounding()).toHaveLength(1)
    // A cue nothing was written about has no line for it.
    expect(q('.rd-snd-note')).toBeNull()
  })

  it('names the cue GO fires, with the first line of its notes', async () => {
    const next = cue('wait', '2', 'Act 1', { notes: '\nHouse to half first.\nSecond line' })
    savedShow([cue('wait', '1', 'Walk-in'), next], next.id)
    await showRoom()

    expect(plain(q('.rd-next .rd-next-n'))).toBe('2')
    expect(plain(q('.rd-next h2'))).toBe('Act 1')
    expect(plain(q('.rd-next .rd-next-note'))).toBe('House to half first.')
    expect(plain(q('.rd-go em'))).toBe('2 Act 1')
  })

  it('marks the cue on standby when it is disarmed, because GO will pass over it', async () => {
    const off = cue('wait', '4', 'Hold', { isArmed: false })
    savedShow([off])
    await showRoom()
    expect(q('.rd-next')?.getAttribute('data-disarmed')).toBe('true')

    act(() => { useStore.getState().updateCue(off.id, { isArmed: true }) })
    expect(q('.rd-next')?.getAttribute('data-disarmed')).toBe('false')
  })

  it('names on GO the cue it will fire: standing on one skipped tonight, that is the next one in the show', async () => {
    const off = cue('wait', '4', 'Hold', { isArmed: false })
    savedShow([off, cue('wait', '5', 'Curtain')])
    await showRoom()
    expect(plain(q('.rd-go em'))).toBe('5 Curtain')
    expect(q<HTMLButtonElement>('.rd-go')?.disabled).toBe(false)

    // With nothing left in the show to fire, GO says so and cannot be pressed.
    act(() => { useStore.getState().updateCue(useStore.getState().cues[1].id, { isArmed: false }) })
    expect(plain(q('.rd-go em'))).toBe('End of the show')
    expect(q<HTMLButtonElement>('.rd-go')?.disabled).toBe(true)
  })

  it('says which scene a mic scene cue sends', async () => {
    const settings = defaultShowSettings()
    settings.scenes.list = [{ id: 's1', name: 'Wedding', dcas: [], notes: '' }]
    const sceneCue = { ...cue('scene', '9', 'Into the wedding'), sceneId: 's1' } as SceneCue
    savedShow([sceneCue])
    useStore.setState({ showSettings: settings })
    await showRoom()

    // The cue's name is the operator's; which scene it moves the desk to is the fact.
    expect(plain(q('.rd-next h2'))).toBe('Into the wedding')
    expect(plain(q('.rd-next .rd-willdo .rd-thing-words'))).toBe('Wedding')
  })

  it('counts a running cue down to its end, and carries the first line of its notes too', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    const wait = cue('wait', '3', 'Count 8', { duration: 8000, notes: 'Out on the line “goodnight”.\nSecond line' })
    savedShow([wait])
    useStore.setState({ running: running([[wait.id, 'playing', 7000]]) })
    await showRoom()

    expect(plain(sounding()[0].querySelector('strong'))).toBe('Count 8')
    expect(time(sounding()[0])).toBe('−0:05')
    expect(plain(sounding()[0].querySelector('.rd-snd-note'))).toBe('Out on the line “goodnight”.')

    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(time(sounding()[0])).toBe('−0:04')
  })

  it('lists everything that is running, oldest first, and leaves a group’s children inside it', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    const first = cue('wait', '1', 'Walk-in', { duration: 20_000 })
    const group = cue('group', '5', 'Storm')
    const child = cue('wait', '6', 'Thunder', { duration: 4000, parentId: group.id })
    const second = cue('wait', '7', 'Scene Change', { duration: 4000 })
    savedShow([first, group, child, second])
    useStore.setState({
      running: running([[second.id, 'playing', 9000], [child.id, 'playing', 8500], [group.id, 'playing', 8000], [first.id, 'playing', 5000]])
    })
    await showRoom()

    expect(sounding().map(row => plain(row.querySelector('strong')))).toEqual(['Walk-in', 'Storm', 'Scene Change'])
  })

  it('says a cue that has not started yet is waiting to, and for how long', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    const sting = cue('wait', '2', 'Sting', { duration: 3000, preWait: 5000 })
    savedShow([sting])
    useStore.setState({ running: running([[sting.id, 'pre-wait', 9000]]) })
    await showRoom()

    expect(time(sounding()[0])).toBe('starts in 0:04')
    expect(sounding()[0].dataset.state).toBe('pre-wait')
  })

  it('stops the one cue whose Stop is pressed', async () => {
    const stop = vi.spyOn(cueEngine, 'stop').mockImplementation(noop)
    const one = cue('wait', '1', 'One')
    const two = cue('wait', '2', 'Two')
    savedShow([one, two])
    useStore.setState({ running: running([[one.id, 'playing', Date.now() - 2000], [two.id, 'playing', Date.now() - 1000]]) })
    await showRoom()

    await press(button(sounding()[1], 'Stop'))
    expect(stop).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalledWith(two.id)
  })

  it('offers a fade out for a sound, and not for a cue that makes none', async () => {
    const sound = cue('audio', '1', 'Walk-in')
    const wait = cue('wait', '2', 'Hold')
    savedShow([sound, wait])
    useStore.setState({ running: running([[sound.id, 'playing', Date.now() - 2000], [wait.id, 'playing', Date.now() - 1000]]) })
    await showRoom()

    expect(hasButton(sounding()[0], 'Fade out')).toBe(true)
    expect(hasButton(sounding()[1], 'Fade out')).toBe(false)
  })
})

// ── The Check lamp ───────────────────────────────────────────────────────────

describe('the Check lamp', () => {
  const lamp = (): HTMLButtonElement => q<HTMLButtonElement>('.rd-lamp')!
  const sheet = (): HTMLElement | null => q('.rd-check')
  /** The lines of the check that are not all right: what each says, and how bad it is. */
  const troubles = (): Array<{ title: string; detail: string; level: string | null }> =>
    [...page.container.querySelectorAll<HTMLElement>('.rd-ck')]
      .filter(row => row.dataset.level !== 'ok')
      .map(row => ({ title: plain(row.querySelector('b')), detail: plain(row.querySelector('p')), level: row.getAttribute('data-level') }))
  const line = (title: string): HTMLElement => {
    const found = [...page.container.querySelectorAll<HTMLElement>('.rd-ck')].find(row => plain(row.querySelector('b')) === title)
    if (!found) throw new Error(`the check has no line "${title}"`)
    return found
  }

  function alarm(id: number, level: ShowAlert['level'], message: string, extra: Partial<ShowAlert> = {}): ShowAlert {
    return { id, at: id * 1000, level, source: 'rf', message, ...extra }
  }

  it('says Check, and Ready in the dark rooms, while nothing needs a look', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    expect(plain(lamp())).toBe('Check')
    expect(lamp().dataset.trouble).toBe('false')

    await press(lamp())
    expect(plain(sheet()!.querySelector('h2'))).toBe('Ready')
    expect(troubles()).toEqual([])
    page.close()

    page = stage()
    await showRoom()
    expect(plain(lamp())).toBe('Ready')
  })

  // An alarm the operator cannot see is no alarm, so the one thing that is on screen in
  // every room has to carry them.
  it('carries the alarms that are standing, the worst first, and leaves information to Activity', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({
      showAlerts: [
        alarm(1, 'critical', 'Pack 1 (Aldonza) battery critical — 6% left', { deviceId: 'rf:ch1' }),
        alarm(2, 'warning', 'older warning', { source: 'presence', at: 2000 }),
        alarm(3, 'warning', 'Dante endpoint left the network', { source: 'presence', at: 3000 }),
        alarm(4, 'info', 'OSC input listening', { source: 'osc-in' })
      ]
    })
    await showRoom()

    expect(plain(lamp())).toBe('3 to check')
    expect(lamp().dataset.trouble).toBe('true')

    await press(lamp())
    expect(plain(sheet()!.querySelector('h2'))).toBe('3 things to look at')
    // A critical alarm ahead of a newer warning; within a level the newest, which nobody has looked at.
    expect(troubles()).toEqual([
      { title: 'Pack 1 (Aldonza) battery critical', detail: '6% left', level: 'broken' },
      { title: 'Dante endpoint left the network', detail: '', level: 'look' },
      { title: 'Older warning', detail: '', level: 'look' }
    ])
  })

  it('names six alarms and counts the rest, so it never says fewer are standing than are', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ showAlerts: Array.from({ length: 9 }, (_, index) => alarm(index + 1, 'warning', `alarm ${index + 1}`, { source: 'presence' })) })
    await build()

    expect(plain(lamp())).toBe('7 to check')
    await press(lamp())
    expect(troubles().map(entry => entry.title)).toEqual(['Alarm 9', 'Alarm 8', 'Alarm 7', 'Alarm 6', 'Alarm 5', 'Alarm 4', '3 more alarms are standing'])

    await press(button(line('3 more alarms are standing'), 'Activity'))
    expect(useNav.getState().view).toBe('activity')
  })

  it('opens Packs for a pack alarm', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ showAlerts: [alarm(1, 'critical', 'Pack 1 battery critical', { deviceId: 'rf:ch1' })] })
    await build()
    await press(lamp())
    await press(button(line('Pack 1 battery critical'), 'Packs'))

    expect(useNav.getState().view).toBe('wireless')
    expect(sheet()).toBeNull()
  })

  it('opens Activity for anything else, where the alarm can be put away', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ showAlerts: [alarm(1, 'warning', 'MIDI input "Desk" disconnected', { source: 'midi-in' })] })
    await build()
    await press(lamp())
    await press(button(line('MIDI input "Desk" disconnected'), 'Activity'))

    expect(useNav.getState().view).toBe('activity')
    await press(button(q('[data-page="activity"]')!, 'Dismiss'))
    expect(plain(lamp())).toBe('Check')
  })

  it('goes back to Check when the alarm is dismissed', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ showAlerts: [alarm(1, 'warning', 'Dante endpoint left the network', { source: 'presence' })] })
    await build()
    expect(plain(lamp())).toBe('1 to check')

    act(() => useStore.getState().dismissAlert(1))
    expect(plain(lamp())).toBe('Check')
    expect(lamp().dataset.trouble).toBe('false')
  })

  it('does not say a pack’s alarm a second time when the pack is already on the list', async () => {
    const pack: DeviceState = { id: 'rf:ch2', service: 'rf', name: 'Sancho', online: true, lastSeen: 0, battery: { percent: 19 } }
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({
      showDevices: [pack],
      showAlerts: [alarm(1, 'warning', 'Pack 2 (Sancho) battery low — 19% left', { deviceId: 'rf:ch2' })]
    })
    await build()

    expect(plain(lamp())).toBe('1 to check')
    await press(lamp())
    expect(troubles().map(entry => entry.title)).toEqual(['Sancho is at 19%'])
  })

  // The sound not being where the operator thinks it is: no engine at all, or an engine that
  // refused the device the show asks for and stayed on the one it had.
  it('says the output device was refused, in the engine’s own words, and opens the sheet that fixes it', async () => {
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ audioDeviceError: "requested audio device 'Dante Virtual Soundcard' was not found" })
    await build()

    expect(plain(lamp())).toBe('1 to check')
    await press(lamp())
    expect(troubles()).toEqual([
      { title: 'The sound card refused', detail: "requested audio device 'Dante Virtual Soundcard' was not found", level: 'broken' }
    ])

    await press(button(line('The sound card refused'), 'Open Sound'))
    expect(useNav.getState().sheet).toBe('sound')
    expect(plain(q('.rd-sheet header h2'))).toBe('Sound')
  })

  it('does not report a refusal from a backend that has no device to refuse with', async () => {
    // The silent engine a test or a dev run uses refuses every device request by definition.
    // It is said once, as what it is, and never as a device that would not open.
    engine.info.mockResolvedValue(silent)
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ audioDeviceError: 'device configuration is unavailable with the silent backend' })
    await build()
    await press(lamp())

    expect(troubles().map(entry => entry.title)).toEqual(['This copy is running silent'])
  })

  it('says the engine is not answering once it has stayed silent, and not for one refused reading', async () => {
    vi.useFakeTimers()
    engine.info.mockRejectedValue(new Error('audio engine is not running'))
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    // An engine still starting as the window opens refuses the first reading.
    expect(plain(lamp())).toBe('Check')

    await act(async () => { await vi.advanceTimersByTimeAsync(ENGINE_SILENCE_GRACE_MS) })
    expect(plain(lamp())).toBe('1 to check')
    await press(lamp())
    expect(troubles()).toEqual([{ title: 'The sound engine is not answering', detail: '', level: 'broken' }])

    // And it goes when the engine is back.
    engine.info.mockResolvedValue(reading())
    await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
    expect(plain(lamp())).toBe('Check')
  })

  it('stays quiet when the engine answers before the grace is up', async () => {
    vi.useFakeTimers()
    engine.info.mockRejectedValueOnce(new Error('audio engine is not running'))
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    // The next poll, four seconds on, is answered.
    await act(async () => { await vi.advanceTimersByTimeAsync(ENGINE_SILENCE_GRACE_MS + 1000) })
    expect(plain(lamp())).toBe('Check')
  })

  // A build without the MIDI module has to say so: a MIDI cue that reaches nothing must not
  // look like one that worked.
  it('says this copy has no MIDI when the show uses it, with the reason, and leads to its set-up', async () => {
    vi.mocked(window.cuerunner.midi.status).mockResolvedValue({ available: false, error: 'the MIDI module is not installed in this build' })
    savedShow([cue('midi', '4', 'Strings Patch')])
    await build()

    expect(plain(lamp())).toBe('1 to check')
    await press(lamp())
    expect(troubles()).toEqual([
      { title: 'This copy of CueRunner has no MIDI', detail: 'the MIDI module is not installed in this build', level: 'broken' }
    ])

    await press(button(line('This copy of CueRunner has no MIDI'), 'MIDI'))
    expect(useNav.getState().view).toBe('settings')
    expect(plain(q('.rd-sheet header h2'))).toBe('MIDI')
  })

  it('says the same of a show that listens to a MIDI controller', async () => {
    vi.mocked(window.cuerunner.midi.status).mockResolvedValue({ available: false, error: 'no module' })
    const settings = defaultShowSettings()
    savedShow([cue('wait', '1', 'Hold')])
    useStore.setState({ showSettings: { ...settings, midiIn: { enabled: true, portNames: [] } } })
    await build()
    expect(plain(lamp())).toBe('1 to check')
  })

  it('does not claim MIDI works when the question itself fails', async () => {
    vi.mocked(window.cuerunner.midi.status).mockRejectedValue(new Error('no handler'))
    savedShow([cue('midi', '4', 'Strings Patch')])
    await build()
    await press(lamp())
    expect(troubles()).toEqual([{ title: 'This copy of CueRunner has no MIDI', detail: 'MIDI could not be checked', level: 'broken' }])
  })

  it('says nothing about MIDI on a machine where it works, or in a show that does not use it', async () => {
    savedShow([cue('midi', '4', 'Strings Patch')])
    await build()
    expect(plain(lamp())).toBe('Check')
    page.close()

    // A service the show does not use is not mentioned at all: it is not even asked about.
    vi.mocked(window.cuerunner.midi.status).mockClear().mockResolvedValue({ available: false, error: 'no module' })
    savedShow([cue('wait', '1', 'Hold')])
    page = stage()
    await build()
    expect(plain(lamp())).toBe('Check')
    expect(window.cuerunner.midi.status).not.toHaveBeenCalled()
  })

  it('closes on Escape without stopping the show', async () => {
    const stop = vi.spyOn(cueEngine, 'operatorStop').mockImplementation(noop)
    savedShow([cue('wait', '1', 'Hold')])
    await build()
    await press(lamp())
    expect(sheet()).not.toBeNull()

    key('Escape', { code: 'Escape' })
    expect(sheet()).toBeNull()
    expect(stop).not.toHaveBeenCalled()
  })
})

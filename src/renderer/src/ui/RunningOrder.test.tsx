// The running order as the operator reads it and puts a hand on it: what a row says about
// its cue (its number, a failed run, a sound with no file, a heading's note), renaming a press
// where it stands, the veil that is up while a file is dragged over the list, and the times
// the rows and an open press's timeline are written in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RunningOrder } from './RunningOrder'
import { buildOrder } from './presses'
import { useStore, type CueRunResult, type RunningCue } from '../store'
import { cuesOfList } from '../../../shared/cueLists'
import { createCue } from '../utils/cueDefaults'
import type { Cue } from '../../../shared/cue'

vi.mock('../engine/audioEngineClient')

/** The running order as the window draws it: the presses of the list in front. */
function Order() {
  const cues = useStore(s => s.cues)
  const activeListId = useStore(s => s.activeListId)
  return <RunningOrder order={buildOrder(cuesOfList(cues, activeListId))} />
}

function cue(type: Cue['type'], id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, ...patch } as Cue
}

const ran = (outcome: CueRunResult['outcome'], error?: string): CueRunResult =>
  ({ startedAt: 1_700_000_000_000, durationMs: 12, outcome, ...(error === undefined ? {} : { error }) })

const playing = (cueId: string): RunningCue => ({ cueId, state: 'playing', startedAt: Date.now(), progress: 0 })

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom lays nothing out: the row the hand is on is "scrolled to" by a method it lacks.
  Element.prototype.scrollIntoView = () => {}
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView
  act(() => useStore.setState({ running: new Map(), lastRuns: {} }))
  act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
})

/** Puts a show in the store and draws its running order. */
async function show(cues: Cue[], state: { selectedId?: string | null; lastRuns?: Record<string, CueRunResult>; running?: RunningCue[] } = {}): Promise<void> {
  act(() => {
    useStore.setState({
      cues,
      selectedId: state.selectedId ?? null,
      selectedIds: state.selectedId ? [state.selectedId] : [],
      lastRuns: state.lastRuns ?? {},
      running: new Map((state.running ?? []).map(run => [run.cueId, run])),
      isDirty: false,
      past: [],
      future: []
    })
  })
  await act(async () => { root.render(<Order />) })
}

const row = (id: string): HTMLElement => container.querySelector<HTMLElement>(`.rd-press[data-press="${id}"]`)!
const list = (): HTMLElement => container.querySelector<HTMLElement>('.rd-order')!

// A row says what its cue's last run did when that was a failure. GO moves the hand on as it
// fires, so by the time a cue fails the cue panel is showing the next one: the row is the only
// part of the cue still on screen.
describe('a press whose last run failed', () => {
  const failed = (id: string): HTMLElement | null => row(id).querySelector<HTMLElement>('.rd-failed')

  it('says so on its row, with the runner\'s reason', async () => {
    await show([cue('network', 'a', { name: 'Trigger Video' }), cue('wait', 'b')], {
      selectedId: 'b',
      lastRuns: { a: ran('error', 'connect ECONNREFUSED 127.0.0.1:8080') }
    })
    expect(failed('a')?.textContent).toBe('Failed: connect ECONNREFUSED 127.0.0.1:8080')
    // The whole reason is a hover away where the row has to cut it short.
    expect(failed('a')?.title).toBe('Last run failed: connect ECONNREFUSED 127.0.0.1:8080')
    expect(row('a').dataset.failed).toBe('true')
    // And nothing is said of the press beside it.
    expect(failed('b')).toBeNull()
    expect(row('b').dataset.failed).toBe('false')
  })

  it('says nothing about a cue that ran and did not fail', async () => {
    await show([cue('network', 'a')], { lastRuns: { a: ran('success') } })
    expect(failed('a')).toBeNull()
    expect(row('a').dataset.failed).toBe('false')
  })

  it('stands down while the cue is running again: the mark is about the last run', async () => {
    await show([cue('network', 'a')], { lastRuns: { a: ran('error', 'request failed') }, running: [playing('a')] })
    expect(failed('a')).toBeNull()
    expect(row('a').dataset.failed).toBe('false')
    expect(row('a').dataset.live).toBe('true')
  })

  it('says a reason even when the runner gave none', async () => {
    await show([cue('midi', 'a')], { lastRuns: { a: ran('error') } })
    expect(failed('a')?.textContent).toBe('Failed: the cue did not complete')
  })

  it('carries the failure of anything the press set going: a cue it handed over to, a group\'s child', async () => {
    await show([
      cue('wait', 'a', { advance: 'on-start' }), cue('osc', 'a2'),
      cue('group', 'g'), cue('midi', 'g1', { parentId: 'g' })
    ], { lastRuns: { a2: ran('error', 'no such host'), g1: ran('error', 'no MIDI port') } })
    expect(failed('a')?.textContent).toBe('Failed: no such host')
    expect(failed('g')?.textContent).toBe('Failed: no MIDI port')
  })
})

describe('what a row says about its cue', () => {
  it('carries its whole number in a tooltip, for a number the column has to cut short', async () => {
    await show([cue('wait', 'a', { number: '112.75.3' })])
    const number = row('a').querySelector<HTMLElement>('.rd-num')!
    expect(number.textContent).toBe('112.75.3')
    expect(number.title).toBe('112.75.3')
  })

  // A sound made from the Add menu has no file until it is given one, and its row must not
  // read the same as a sound that is ready.
  it('says a sound has no file where its wave would be drawn', async () => {
    await show([cue('audio', 'a')])
    expect(row('a').querySelector('.rd-thing-nofile')?.textContent).toBe('no file')
    expect(row('a').querySelector('.rd-wave')).toBeNull()
  })

  it('says nothing of the kind once the sound names a file, or for a cue that plays none', async () => {
    await show([cue('audio', 'a', { filePath: '/shows/walk-in.wav', duration: 4000 }), cue('wait', 'w')])
    expect(row('a').querySelector('.rd-thing-nofile')).toBeNull()
    expect(row('a').querySelector('.rd-wave')).not.toBeNull()
    expect(row('w').querySelector('.rd-thing-nofile')).toBeNull()
  })

  it('reads the first line of a press\'s note under its name', async () => {
    await show([cue('wait', 'a', { name: 'Blackout', notes: '\nOn the slap\nnot before' })])
    expect(row('a').querySelector('.rd-title')?.textContent).toBe('Blackout')
    expect(row('a').querySelector('.rd-note')?.textContent).toBe('On the slap')
  })
})

// A memo is a heading in the running order: a place in the list, and a note to whoever runs it.
describe('a heading', () => {
  const heading = (): HTMLElement => container.querySelector<HTMLElement>('.rd-section')!
  const said = (): HTMLElement | null => heading().querySelector<HTMLElement>('.rd-section-note')

  it('reads the first line of its note on its row, the whole note a hover away', async () => {
    await show([cue('memo', 'm', { name: 'Interval', notes: 'Hold for the bow\nHouse lights on the SM' }), cue('wait', 'w')])
    expect(heading().querySelector('h3')?.firstChild?.textContent).toBe('Interval')
    expect(said()?.textContent).toBe('Hold for the bow')
    expect(said()?.title).toBe('Hold for the bow\nHouse lights on the SM')
  })

  it('draws nothing for a heading with no note yet', async () => {
    await show([cue('memo', 'm', { name: 'Interval', notes: '   ' }), cue('wait', 'w')])
    expect(heading().querySelector('h3')?.textContent).toBe('Interval')
    expect(said()).toBeNull()
  })

  it('is not a press: GO is not counted for it', async () => {
    await show([cue('memo', 'm', { name: 'Act One' }), cue('wait', 'w')])
    expect(container.querySelectorAll('.rd-press')).toHaveLength(1)
    expect(container.querySelector('.rd-order-count')?.textContent).toMatch(/^1 × GO/)
  })
})

describe('renaming a press where it stands', () => {
  /** Opens the name field the way a double-click on the row does. */
  function openField(id: string): HTMLInputElement {
    act(() => { row(id).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })) })
    return row(id).querySelector<HTMLInputElement>('input.rd-rename')!
  }
  const leave = (field: HTMLInputElement): void => {
    act(() => { field.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
  }

  it('opens on the name as it is', async () => {
    await show([cue('wait', 'a', { name: 'Count 8' })], { selectedId: 'a' })
    expect(openField('a').value).toBe('Count 8')
  })

  it('leaves the show clean when the field is opened and left as it was', async () => {
    await show([cue('wait', 'a', { name: 'Count 8' })], { selectedId: 'a' })
    leave(openField('a'))
    expect(row('a').querySelector('input.rd-rename')).toBeNull()
    expect(row('a').querySelector('.rd-title')?.textContent).toBe('Count 8')
    expect(useStore.getState().isDirty).toBe(false)
    expect(useStore.getState().past).toHaveLength(0)
  })

  it('writes a name that changed, as one edit', async () => {
    await show([cue('wait', 'a', { name: 'Count 8' })], { selectedId: 'a' })
    const field = openField('a')
    field.value = 'Count 16'
    leave(field)
    expect(useStore.getState().cues[0].name).toBe('Count 16')
    expect(row('a').querySelector('.rd-title')?.textContent).toBe('Count 16')
    expect(useStore.getState().isDirty).toBe(true)
    expect(useStore.getState().past).toHaveLength(1)
  })

  it('puts the name back on Escape', async () => {
    await show([cue('wait', 'a', { name: 'Count 8' })], { selectedId: 'a' })
    const field = openField('a')
    field.value = 'Count 16'
    act(() => { field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(row('a').querySelector('input.rd-rename')).toBeNull()
    expect(useStore.getState().cues[0].name).toBe('Count 8')
    expect(useStore.getState().isDirty).toBe(false)
  })
})

// The veil over the list is up while a file is being dragged across it, and the list keeps
// count of the enters and leaves to know when that is. A press being moved crosses the same
// rows and its drop never reaches the count, so counting it would leave the count one high
// for good — and the next file dragged over and away could not bring the veil down.
describe('the veil over the list while a file is dragged across it', () => {
  const veil = (): HTMLElement | null => container.querySelector('.rd-dropveil')

  /** One drag event over the list, carrying what the drag says it carries. */
  function drag(type: 'dragenter' | 'dragleave', types: string[]): void {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { types, files: [] } })
    act(() => { list().dispatchEvent(event) })
  }

  const FILES = ['Files']
  const PRESS = ['application/x-rd-press']

  it('is up while a file is over the list and gone when it leaves', async () => {
    await show([cue('wait', 'a')])
    expect(veil()).toBeNull()

    drag('dragenter', FILES)
    expect(veil()?.textContent).toBe('Drop to add')
    expect(list().dataset.filesOver).toBe('true')

    drag('dragleave', FILES)
    expect(veil()).toBeNull()
    expect(list().dataset.filesOver).toBe('false')
  })

  it('still comes down after a press was dragged across the list and dropped in it', async () => {
    await show([cue('wait', 'a'), cue('wait', 'b')])
    // A move as the list sees it: the rows it crossed, and no leave for the one it was
    // dropped on.
    drag('dragenter', PRESS)
    drag('dragenter', PRESS)
    drag('dragleave', PRESS)
    expect(veil()).toBeNull()

    drag('dragenter', FILES)
    expect(veil()).not.toBeNull()
    drag('dragleave', FILES)
    expect(veil()).toBeNull()
    expect(list().dataset.filesOver).toBe('false')
  })

  it('counts the rows a file crosses, so the veil holds until the last of them is left', async () => {
    await show([cue('wait', 'a')])
    drag('dragenter', FILES)
    drag('dragenter', FILES)
    drag('dragleave', FILES)
    expect(veil()).not.toBeNull()
    drag('dragleave', FILES)
    expect(veil()).toBeNull()
  })

  it('lights the well of an empty show the same way', async () => {
    await show([])
    expect(container.querySelector('.rd-first h2')?.textContent).toBe('Drop your sound files here')
    drag('dragenter', FILES)
    expect(list().dataset.filesOver).toBe('true')
    drag('dragleave', FILES)
    expect(list().dataset.filesOver).toBe('false')
  })
})

describe('the times the running order is written in', () => {
  const time = (id: string): string => row(id).querySelector('.rd-thing-time')?.textContent ?? ''
  const sound = (id: string, ms: number): Cue => cue('audio', id, { filePath: `/shows/${id}.wav`, duration: ms })

  it('reads tenths under ten seconds, then whole seconds, then minutes and seconds', async () => {
    await show([sound('a', 2500), sound('b', 2000), sound('c', 38_000), sound('d', 90_000), cue('wait', 'e', { duration: 0 })])
    expect(['a', 'b', 'c', 'd', 'e'].map(time)).toEqual(['2.5s', '2s', '38s', '1:30', ''])
  })

  it('never writes a sixtieth second', async () => {
    // 59.96 s rounds to a minute, and 1:59.6 to two: rounded inside the part it had already
    // been split into, each read "60s" and "1:60".
    await show([sound('a', 59_960), sound('b', 119_600), sound('c', 59_400)])
    expect(['a', 'b', 'c'].map(time)).toEqual(['1:00', '2:00', '59s'])
  })

  it('rules an open press\'s timeline in the same times', async () => {
    await show([
      cue('group', 'g', { mode: 'timeline' }),
      cue('wait', 'g1', { parentId: 'g', duration: 90_000 }),
      cue('wait', 'g2', { parentId: 'g', duration: 2000, timelineOffset: 30_000 })
    ], { selectedId: 'g' })
    expect(row('g').dataset.open).toBe('true')
    expect([...row('g').querySelectorAll('.rd-tl-ruler i')].map(tick => tick.textContent)).toEqual(['0', '30s', '1:00', '1:30'])
  })
})

// A cue that something besides GO fires carries a mark on its row, so whoever reads down the
// running order sees which cues can go by themselves without opening each one.
describe('a press that something besides GO fires', () => {
  const fires = (id: string): HTMLElement | null => row(id).querySelector<HTMLElement>('.rd-fires')
  const key = (k: string) => ({ id: `k-${k}`, kind: 'hotkey' as const, key: k })
  const clock = (time: string) => ({ id: `c-${time}`, kind: 'clock' as const, time, days: [], missed: 'skip' as const, graceMinutes: 0 })
  const midi = (note: number) => ({ id: `m-${note}`, kind: 'midi' as const, device: 'Port', message: { kind: 'noteOn' as const, channel: 1, note } })
  const osc = (address: string) => ({ id: `o-${address}`, kind: 'osc' as const, address })

  it('draws nothing for a cue only GO fires', async () => {
    await show([cue('wait', 'a'), cue('wait', 'b', { triggers: [] })])
    expect(fires('a')).toBeNull()
    expect(fires('b')).toBeNull()
  })

  it('writes the key itself, and a time of day with a clock', async () => {
    await show([cue('wait', 'a', { triggers: [key('F5')] }), cue('wait', 'b', { triggers: [clock('19:30')] })])
    expect(fires('a')?.querySelector('kbd')?.textContent).toBe('F5')
    expect(fires('b')?.textContent).toBe('19:30')
    expect(fires('b')?.querySelector('.rd-ico')).not.toBeNull()
  })

  it('says the same wire once, and counts what does not fit', async () => {
    await show([cue('wait', 'a', { triggers: [midi(60), midi(61)] })])
    expect(fires('a')?.textContent).toBe('MIDI')
    await show([cue('wait', 'a', { triggers: [key('F5'), midi(60), osc('/go'), clock('19:30')] })])
    expect(fires('a')?.textContent).toBe('F5MIDI+2')
  })

  it('says every way in full a hover away', async () => {
    await show([cue('wait', 'a', { triggers: [key('F5'), osc('/thunder')] })])
    expect(fires('a')?.title).toBe('Also fires on the key F5 and the OSC message /thunder')
  })
})

// A press is picked up by its row and a cue inside a group by its name, wherever the group
// lists it; each is let go in front of a row, inside a group, or in front of one of its cues.
describe('moving cues into a group, out of it and inside it', () => {
  /** What a drag carries, as the page hands it over: what it says it holds, and the holding. */
  function carrier() {
    const data = new Map<string, string>()
    return {
      get types() { return [...data.keys()] },
      setData: (type: string, value: string) => { data.set(type, value) },
      getData: (type: string) => data.get(type) ?? '',
      effectAllowed: 'all', dropEffect: 'none', files: []
    }
  }
  function fire(el: Element, type: string, carrying: ReturnType<typeof carrier>, clientY = 0): void {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: carrying })
    Object.defineProperty(event, 'clientY', { value: clientY })
    act(() => { el.dispatchEvent(event) })
  }
  /** Lays a row out 46px tall at the top of the page, so where the hand is over it means something. */
  function laidOut(el: HTMLElement): HTMLElement {
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 46, right: 600, bottom: 46, x: 0, y: 0, toJSON: () => ({}) })
    return el
  }
  function drag(from: Element, onto: Element, clientY = 0): void {
    const carrying = carrier()
    fire(from, 'dragstart', carrying)
    fire(onto, 'dragover', carrying, clientY)
    fire(onto, 'drop', carrying, clientY)
    fire(from, 'dragend', carrying)
  }
  function shape(): string {
    const cues = useStore.getState().cues
    const say = (parentId: string | null): string => cues.filter(c => c.parentId === parentId)
      .map(c => c.type === 'group' ? `${c.id}[${say(c.id)}]` : c.id).join(' ')
    return say(null)
  }
  const named = (id: string, patch: Record<string, unknown> = {}): Cue => cue('wait', id, { name: id, ...patch })

  it('lets a press go inside a group dropped below the top of the group\'s row, as one undo', async () => {
    await show([named('a'), cue('group', 'g'), named('g1', { parentId: 'g' }), named('b')])
    drag(row('b'), laidOut(row('g')), 30)
    expect(shape()).toBe('a g[g1 b]')
    act(() => useStore.getState().undo())
    expect(shape()).toBe('a g[g1] b')
  })

  it('lets a press go in front of a group dropped on the top of the group\'s row', async () => {
    await show([named('a'), cue('group', 'g'), named('g1', { parentId: 'g' }), named('b')])
    drag(row('b'), laidOut(row('g')), 5)
    expect(shape()).toBe('a b g[g1]')
  })

  it('marks the group a press would go inside while it is held over it', async () => {
    await show([cue('group', 'g'), named('g1', { parentId: 'g' }), named('b')])
    const carrying = carrier()
    fire(row('b'), 'dragstart', carrying)
    fire(laidOut(row('g')), 'dragover', carrying, 30)
    expect(row('g').dataset.drop).toBe('into')
    fire(row('g'), 'dragover', carrying, 5)
    expect(row('g').dataset.drop).toBe('true')
    fire(row('b'), 'dragend', carrying)
    expect(row('g').dataset.drop).toBe('false')
  })

  it('never lets a group go inside itself', async () => {
    await show([named('a'), cue('group', 'g'), named('g1', { parentId: 'g' })])
    drag(row('g'), laidOut(row('g')), 30)
    expect(shape()).toBe('a g[g1]')
    expect(useStore.getState().past).toHaveLength(0)
  })

  it('takes a cue out of its group by its name on the open press\'s clock, and puts a group\'s cues in another order there', async () => {
    await show([named('a'), cue('group', 'g'), named('g1', { parentId: 'g' }), named('g2', { parentId: 'g' }), named('g3', { parentId: 'g' })], { selectedId: 'g' })
    const name = (index: number): Element => row('g').querySelectorAll('.rd-tl-name')[index]
    const thing = (index: number): Element => row('g').querySelectorAll('.rd-tl-row')[index]
    drag(name(2), thing(0))
    expect(shape()).toBe('a g[g3 g1 g2]')

    drag(name(0), laidOut(row('a')), 5)
    expect(shape()).toBe('g3 a g[g1 g2]')
  })

  it('reads a group\'s one cue on its row, and that line opens the cue once the group is the selected press', async () => {
    await show([cue('group', 'g'), named('only', { parentId: 'g' }), named('w')], { selectedId: 'w' })
    const lone = (): HTMLElement => row('g').querySelector<HTMLElement>('.rd-lone')!
    expect(row('g').querySelector('.rd-tl')).toBeNull()
    expect(lone().textContent).toContain('only')

    // The first press is on the group, as a press anywhere on a row is.
    act(() => lone().click())
    expect(useStore.getState().selectedId).toBe('g')
    expect(lone().dataset.sel).toBe('false')
    // The next is on the cue inside it, and the group is still the press the hand is on.
    act(() => lone().click())
    expect(useStore.getState().selectedId).toBe('only')
    expect(lone().dataset.sel).toBe('true')
    expect(row('g').dataset.sel).toBe('true')
    // Its number is the group again.
    act(() => row('g').querySelector<HTMLElement>('.rd-num')!.click())
    expect(useStore.getState().selectedId).toBe('g')
  })

  it('takes a group\'s one cue out of it by its line on the row', async () => {
    await show([cue('group', 'g'), named('only', { parentId: 'g' }), named('w')], { selectedId: 'g' })
    drag(row('g').querySelector('.rd-lone')!, container.querySelector('.rd-order')!)
    expect(shape()).toBe('g[] w only')
  })
})

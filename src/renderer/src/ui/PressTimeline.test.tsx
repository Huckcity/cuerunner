// The open press's clock while it runs and before it does: the line at the moment the press has
// reached, read off what is running in it, and a press on the ruler that sets where the next GO
// starts a group run together from, let go of again when the hand leaves the group.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RunningOrder } from './RunningOrder'
import { buildOrder } from './presses'
import { pressClock } from './PressTimeline'
import { useStore, type RunningCue } from '../store'
import { cueEngine } from '../engine/CueEngine'
import { cuesOfList } from '../../../shared/cueLists'
import { createCue } from '../utils/cueDefaults'
import type { Cue } from '../../../shared/cue'

vi.mock('../engine/audioEngineClient')

function cue(type: Cue['type'], id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, ...patch } as Cue
}

const run = (cueId: string, state: RunningCue['state'], startedAt: number): RunningCue => ({ cueId, state, startedAt, progress: 0 })

describe('where the press\'s clock started', () => {
  const cues = [
    cue('group', 'g', { mode: 'timeline', preWait: 500 }),
    cue('wait', 'g1', { parentId: 'g', duration: 1000 }),
    cue('wait', 'g2', { parentId: 'g', duration: 1000, timelineOffset: 2000 })
  ]
  const press = buildOrder(cues).presses[0]

  it('is nowhere while nothing in the press runs', () => {
    expect(pressClock(press, new Map())).toBeNull()
  })

  it('is GO itself while the press\'s cue sits in its wait', () => {
    expect(pressClock(press, new Map([['g', run('g', 'pre-wait', 10_000)]]))).toEqual({ at: 10_000, held: false })
  })

  it('is its wait before the moment the press\'s cue started playing', () => {
    expect(pressClock(press, new Map([['g', run('g', 'playing', 10_500)]]))).toEqual({ at: 10_000, held: false })
  })

  it('is read off a thing still playing once the press\'s cue is done with', () => {
    // g2 starts 2.5s after GO (the group's wait, then its place on the timeline).
    const running = new Map([['g', run('g', 'post-wait', 13_600)], ['g2', run('g2', 'playing', 12_500)]])
    expect(pressClock(press, running)).toEqual({ at: 10_000, held: false })
  })

  it('says when a pause holds it', () => {
    expect(pressClock(press, new Map([['g', run('g', 'paused', 10_500)]]))?.held).toBe(true)
  })
})

describe('the open press\'s clock', () => {
  let container: HTMLDivElement
  let root: Root

  function Order() {
    const cues = useStore(s => s.cues)
    const activeListId = useStore(s => s.activeListId)
    return <RunningOrder order={buildOrder(cuesOfList(cues, activeListId))} />
  }

  async function show(cues: Cue[], selectedId: string, running: RunningCue[] = []): Promise<void> {
    act(() => {
      useStore.setState({
        cues, selectedId, selectedIds: [selectedId], running: new Map(running.map(entry => [entry.cueId, entry])),
        isDirty: false, past: [], future: []
      })
    })
    await act(async () => { root.render(<Order />) })
  }

  const row = (id: string): HTMLElement => container.querySelector<HTMLElement>(`.rd-press[data-press="${id}"]`)!
  const ruler = (): HTMLElement => row('g').querySelector<HTMLElement>('.rd-tl-ruler > div')!

  /** A press on the ruler at a moment on the press's clock (the ruler is laid out 424px wide: 100ms a pixel). */
  function pressRuler(ms: number): void {
    const track = ruler()
    track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 424, height: 18, right: 424, bottom: 18, x: 0, y: 0, toJSON: () => ({}) })
    act(() => { track.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: ms / 10 })) })
  }

  const timeline = (): Cue[] => [
    cue('group', 'g', { mode: 'timeline' }),
    cue('wait', 'g1', { parentId: 'g', duration: 1000 }),
    cue('wait', 'g2', { parentId: 'g', duration: 1000, timelineOffset: 2000 }),
    cue('wait', 'w')
  ]

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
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
    vi.restoreAllMocks()
    act(() => useStore.setState({ running: new Map() }))
  })

  it('draws a line where the press has reached while it runs, and none when it is done', async () => {
    // A ruler of 4.24s (the shortest it draws, and a little room after it): 2.12s in is half way.
    await show(timeline(), 'g', [run('g', 'playing', Date.now() - 2120)])
    const line = row('g').querySelector<HTMLElement>('.rd-tl-now')!
    expect(line).not.toBeNull()
    expect(Number(line.dataset.ms)).toBeGreaterThanOrEqual(2120)
    expect(parseFloat(line.style.left)).toBeGreaterThanOrEqual(50)
    expect(parseFloat(line.style.left)).toBeLessThan(60)

    await show(timeline(), 'g')
    expect(row('g').querySelector('.rd-tl-now')).toBeNull()
  })

  it('takes a press on the ruler as where the next GO starts the group, and says it there', async () => {
    const seek = vi.spyOn(cueEngine, 'seekTimeline').mockImplementation(() => {})
    await show(timeline(), 'g')
    expect(row('g').querySelector('.rd-tl-from')).toBeNull()

    pressRuler(2500)
    expect(seek).toHaveBeenCalledWith('g', 2500)
    expect(row('g').querySelector('.rd-tl-from')?.textContent).toBe('2.5s')

    // Near the start of a bar, it is the start of that bar.
    pressRuler(2040)
    expect(seek).toHaveBeenLastCalledWith('g', 2000)
    expect(row('g').querySelector('.rd-tl-from')?.textContent).toBe('2s')
  })

  it('takes the place away when its time is pressed, and when the hand leaves the group', async () => {
    vi.spyOn(cueEngine, 'seekTimeline').mockImplementation(() => {})
    const clear = vi.spyOn(cueEngine, 'clearGroupStartOffset')
    await show(timeline(), 'g')
    pressRuler(2500)
    act(() => { row('g').querySelector<HTMLElement>('.rd-tl-from')!.click() })
    expect(clear).toHaveBeenCalledWith('g')
    expect(row('g').querySelector('.rd-tl-from')).toBeNull()

    pressRuler(2500)
    clear.mockClear()
    act(() => useStore.getState().select('w'))
    expect(clear).toHaveBeenCalledWith('g')
  })

  it('keeps the place when the hand moves on because GO started the group', async () => {
    vi.spyOn(cueEngine, 'seekTimeline').mockImplementation(() => {})
    const clear = vi.spyOn(cueEngine, 'clearGroupStartOffset')
    await show(timeline(), 'g')
    pressRuler(2500)
    clear.mockClear()
    act(() => useStore.setState({ running: new Map([['g', run('g', 'pre-wait', Date.now())]]), selectedId: 'w', selectedIds: ['w'] }))
    expect(clear).not.toHaveBeenCalled()
  })

  it('offers no place to start from on a group that runs its cues one after another', async () => {
    const seek = vi.spyOn(cueEngine, 'seekTimeline').mockImplementation(() => {})
    await show([cue('group', 'g'), cue('wait', 'g1', { parentId: 'g' }), cue('wait', 'g2', { parentId: 'g' })], 'g')
    expect(row('g').querySelector('.rd-tl-ruler')?.getAttribute('data-from')).toBe('false')
    pressRuler(1000)
    expect(seek).not.toHaveBeenCalled()
  })
})

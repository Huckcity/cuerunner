// The Show room: what each press says about where it stands (done, the one GO fires, still to
// come, running, failed), what the press about to go says about itself, and that the room
// reads the show without offering anything that edits it.
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ShowView } from './ShowView'
import { buildOrder } from './presses'
import { useStore, type CueRunResult, type RunningCue } from '../store'
import { cueEngine } from '../engine/CueEngine'
import { createCue } from '../utils/cueDefaults'
import { cuesOfList } from '../../../shared/cueLists'
import { defaultShowSettings } from '../../../shared/show'
import type { Cue } from '../../../shared/cue'

vi.mock('../engine/audioEngineClient')

const run = (cueId: string, state: RunningCue['state'] = 'playing'): RunningCue => ({ cueId, state, startedAt: Date.now(), progress: 0 })
const ran = (outcome: CueRunResult['outcome'], error?: string): CueRunResult =>
  ({ startedAt: 1_700_000_000_000, durationMs: 20, outcome, ...(error === undefined ? {} : { error }) })

/** The room as the window draws it: the presses of the list in front. */
function Room({ rehearse = false }: { rehearse?: boolean }) {
  const cues = useStore(s => s.cues)
  const activeListId = useStore(s => s.activeListId)
  return <ShowView order={buildOrder(cuesOfList(cues, activeListId))} rehearse={rehearse} />
}

describe('the Show room', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    // jsdom lays nothing out, and has no way to scroll a list to the press about to go.
    Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    delete (Element.prototype as unknown as { scrollTo?: unknown }).scrollTo
    act(() => useStore.setState({ cues: [], running: new Map(), lastRuns: {}, selectedId: null, selectedIds: [], showSettings: defaultShowSettings() }))
  })

  function cue(type: Cue['type'], id: string, patch: Record<string, unknown> = {}): Cue {
    return { ...createCue(type, id), id, name: `Cue ${id}`, ...patch } as Cue
  }

  interface Standing {
    selectedId?: string | null
    running?: RunningCue[]
    lastRuns?: Record<string, CueRunResult>
    rehearse?: boolean
  }

  async function draw(cues: Cue[], standing: Standing = {}): Promise<void> {
    act(() => {
      useStore.setState({
        cues,
        selectedId: standing.selectedId ?? null,
        selectedIds: standing.selectedId ? [standing.selectedId] : [],
        running: new Map((standing.running ?? []).map(entry => [entry.cueId, entry])),
        lastRuns: standing.lastRuns ?? {}
      })
    })
    await act(async () => { root.render(<Room rehearse={standing.rehearse} />) })
  }

  /** Every press in the room, in order: its number, and where it stands. */
  function presses(): Array<[string, string]> {
    return [...container.querySelectorAll<HTMLElement>('.rd-run > .rd-next, .rd-run > .rd-then')].map(row => {
      const number = row.querySelector('.rd-next-n, b')?.textContent ?? ''
      if (row.classList.contains('rd-next')) return [number, 'next']
      if (row.dataset.live === 'true') return [number, 'running']
      return [number, row.dataset.done === 'true' ? 'done' : 'to come']
    })
  }
  const then = (number: string): HTMLElement =>
    [...container.querySelectorAll<HTMLElement>('.rd-then')].find(row => row.querySelector('b')?.textContent === number)!
  const next = (): HTMLElement | null => container.querySelector<HTMLElement>('.rd-next')

  it('reads the presses before the one GO fires as done, it as next, and those after as still to come', async () => {
    await draw([cue('wait', '1'), cue('wait', '2'), cue('wait', '3')], { selectedId: '2' })
    expect(presses()).toEqual([['1', 'done'], ['2', 'next'], ['3', 'to come']])
    expect(next()?.querySelector('h2')?.textContent).toBe('Cue 2')
  })

  it('says a press is running wherever it stands', async () => {
    await draw([cue('wait', '1'), cue('wait', '2'), cue('wait', '3'), cue('wait', '4')], { selectedId: '3', running: [run('1'), run('4', 'pre-wait')] })
    expect(presses()).toEqual([['1', 'running'], ['2', 'done'], ['3', 'next'], ['4', 'running']])
  })

  it('reads what has run as done once the show has run off its end, and says the show is over', async () => {
    await draw([cue('wait', '1'), cue('wait', '2')], { selectedId: null, lastRuns: { '1': ran('success'), '2': ran('success') } })
    expect(presses()).toEqual([['1', 'done'], ['2', 'done']])
    expect(container.querySelector('.rd-end')?.textContent).toBe('End of the show')
  })

  it('stands by on the press under a heading: a heading is a place in the list and never costs a GO', async () => {
    await draw([cue('memo', 'm', { name: 'Act Two', notes: '\nHold for the bow\nthen house' }), cue('wait', '1'), cue('wait', '2')], { selectedId: 'm' })
    expect(presses()).toEqual([['1', 'next'], ['2', 'to come']])
    const heading = container.querySelector('.rd-section')!
    expect(heading.querySelector('h3')?.firstChild?.textContent).toBe('Act Two')
    // The heading's note is read where it stands: its first line.
    expect(heading.querySelector('.rd-section-note')?.textContent).toBe('Hold for the bow')
  })

  it('draws the press about to go in large type, with the first line of its note and what it will do', async () => {
    await draw([
      cue('wait', '1'),
      cue('audio', '2', { name: 'Thunder', notes: '\nOn the slap\nnot before', filePath: '/shows/thunder.wav', duration: 4000 }),
      cue('wait', '3')
    ], { selectedId: '2' })
    expect(next()?.querySelector('.rd-next-n')?.textContent).toBe('2')
    expect(next()?.querySelector('h2')?.textContent).toBe('Thunder')
    expect(next()?.querySelector('.rd-next-note')?.textContent).toBe('On the slap')
    expect([...next()!.querySelectorAll('.rd-willdo .rd-thing')].map(thing => thing.getAttribute('data-type'))).toEqual(['audio'])
    expect(next()?.querySelector('.rd-willdo .rd-thing-time')?.textContent).toBe('4s')
    // The presses around it are a line each: no note, no detail.
    expect(then('1').querySelector('.rd-next-note')).toBeNull()
  })

  it('reads the script up to the press about to go, where it is pinned to a line', async () => {
    ;(window.cuerunner.script.readDocument as unknown as Mock).mockResolvedValue({
      ok: true, lines: ['ACT ONE', '', 'She opens the door.', 'Who is there?', 'Nobody answers.']
    })
    act(() => useStore.setState({ showSettings: { ...defaultShowSettings(), script: { path: 'Act One.txt', fontSize: 13 } } }))
    await draw([cue('wait', '1', { scriptLine: 4, notes: 'On the knock' })], { selectedId: '1' })
    await act(async () => { await Promise.resolve() })
    expect([...next()!.querySelectorAll('.rd-said p')].map(line => line.textContent)).toEqual(['ACT ONE', 'She opens the door.', 'Who is there?'])
    expect(next()?.querySelector('.rd-said-cue')?.textContent).toBe('Who is there?')
    // The script stands in for the note: the line is what the operator is listening for.
    expect(next()?.querySelector('.rd-next-note')).toBeNull()
  })

  it('marks a skipped cue as skipped, whether it is about to go or still to come', async () => {
    await draw([cue('wait', '1', { isArmed: false }), cue('wait', '2', { isArmed: false }), cue('wait', '3')], { selectedId: '1' })
    expect(next()?.dataset.disarmed).toBe('true')
    expect(then('2').dataset.disarmed).toBe('true')
    expect(then('3').dataset.disarmed).toBe('false')
  })

  // GO has moved on by the time a cue fails: the press it left behind is the only part of it
  // still on screen.
  it('says a press that failed did, with the runner’s reason, until it runs again', async () => {
    const show = [cue('network', '1'), cue('wait', '2'), cue('wait', '3')]
    await draw(show, { selectedId: '2', lastRuns: { '1': ran('error', 'connect ECONNREFUSED 127.0.0.1:8080'), '3': ran('success') } })
    expect(then('1').dataset.failed).toBe('true')
    expect(then('1').querySelector('.rd-then-failed')?.textContent).toBe('Failed: connect ECONNREFUSED 127.0.0.1:8080')
    expect(then('3').dataset.failed).toBe('false')
    expect(then('3').querySelector('.rd-then-failed')).toBeNull()

    await draw(show, { selectedId: '2', lastRuns: { '1': ran('error', 'connect ECONNREFUSED 127.0.0.1:8080') }, running: [run('1')] })
    expect(then('1').dataset.failed).toBe('false')
    expect(then('1').querySelector('.rd-then-failed')).toBeNull()
  })

  it('offers nothing that edits the show: no field, nothing to press, and a press on a row does not move the standby', async () => {
    await draw([cue('wait', '1'), cue('wait', '2')], { selectedId: '1' })
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0)
    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect(container.querySelector('.rd-quiet')?.textContent).toBe('Nothing playing')
    act(() => { then('2').click() })
    expect(useStore.getState().selectedId).toBe('1')
    expect(presses()).toEqual([['1', 'next'], ['2', 'to come']])
  })

  it('gives what is sounding a stop of its own, and that is all it offers', async () => {
    const stop = vi.spyOn(cueEngine, 'stop').mockImplementation(() => {})
    await draw([cue('wait', '1', { name: 'Hold', duration: 8000 }), cue('wait', '2')], { selectedId: '2', running: [run('1')] })
    const sounding = container.querySelector('.rd-snd')!
    expect(sounding.querySelector('strong')?.textContent).toBe('Hold')
    expect(container.querySelector('.rd-quiet')).toBeNull()
    const buttons = [...container.querySelectorAll('button')]
    expect(buttons.map(button => button.textContent)).toEqual(['Stop'])
    act(() => { buttons[0].click() })
    expect(stop).toHaveBeenCalledWith('1')
  })

  it('holds one sound where it is and lets it go again, leaving the rest of the show alone', async () => {
    const toggle = vi.spyOn(cueEngine, 'togglePauseCue').mockReturnValue(true)
    const show = [cue('audio', '1', { name: 'Bed', duration: 20_000 }), cue('wait', '2')]
    await draw(show, { selectedId: '2', running: [run('1')] })
    const words = (): Array<string | null> => [...container.querySelectorAll('.rd-snd button')].map(button => button.textContent)
    expect(words()).toEqual(['Fade out', 'Pause', 'Stop'])
    act(() => { [...container.querySelectorAll<HTMLButtonElement>('.rd-snd button')][1].click() })
    expect(toggle).toHaveBeenCalledWith('1')

    // Held, it says so where its clock was, and the same press lets it go.
    await draw(show, { selectedId: '2', running: [run('1', 'paused')] })
    expect(container.querySelector('.rd-snd-time')?.textContent).toBe('paused')
    expect(words()).toEqual(['Fade out', 'Resume', 'Stop'])

    // A sound still counting down to its start has no place to be held at.
    await draw(show, { selectedId: '2', running: [run('1', 'pre-wait')] })
    expect(words()).toEqual(['Fade out', 'Stop'])
  })

  it('reads a sound as fading while a fade cue aimed at it is running', async () => {
    const show = [
      cue('audio', '1', { name: 'Bed', duration: 20_000 }),
      cue('audio', '2', { name: 'Storm', duration: 20_000 }),
      cue('fade', '3', { name: 'Bed out', targetCueIds: ['1'], duration: 3000 })
    ]
    const card = (name: string): HTMLElement =>
      [...container.querySelectorAll<HTMLElement>('.rd-snd')].find(entry => entry.querySelector('strong')?.textContent === name)!
    await draw(show, { selectedId: null, running: [run('1'), run('2')] })
    expect(card('Bed').dataset.fading).toBe('false')

    await draw(show, { selectedId: null, running: [run('1'), run('2'), run('3')] })
    expect(card('Bed').dataset.fading).toBe('true')
    // The sound the fade does not name plays on as it was.
    expect(card('Storm').dataset.fading).toBe('false')
  })

  it('lets a rehearsal stand on any press, and open the cue it is on', async () => {
    await draw([cue('wait', '1'), cue('wait', '2', { name: 'Count 8' })], { selectedId: '1', rehearse: true })
    act(() => { then('2').click() })
    expect(useStore.getState().selectedId).toBe('2')
    expect(presses()).toEqual([['1', 'done'], ['2', 'next']])

    const tab = [...container.querySelectorAll<HTMLButtonElement>('.rd-tabs button')].find(button => button.textContent === 'Cue')!
    await act(async () => { tab.click() })
    expect(container.querySelector<HTMLInputElement>('input[aria-label="Cue name"]')?.value).toBe('Count 8')
  })
})

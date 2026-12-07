// The wall of buttons: one button for each cue at the top of the list, played by a press or
// by its number key, stopped by a stop of its own.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Cart } from './ListsCart'
import { useStore, type RunningCue } from '../store'
import { cueEngine } from '../engine/CueEngine'
import { createCue } from '../utils/cueDefaults'
import type { Cue } from '../../../shared/cue'

vi.mock('../engine/audioEngineClient')

describe('the wall of buttons', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    act(() => useStore.setState({ cues: [], running: new Map(), selectedId: null, selectedIds: [] }))
  })

  function cue(type: Cue['type'], id: string, patch: Partial<Cue> = {}): Cue {
    return { ...createCue(type, id), id, name: `Cue ${id}`, ...patch } as Cue
  }

  const running = (cueId: string): RunningCue => ({ cueId, state: 'playing', startedAt: Date.now(), progress: 0 })

  function draw(cues: Cue[], state: { selectedId?: string; running?: string[]; locked?: boolean } = {}): void {
    act(() => {
      useStore.setState({
        cues,
        selectedId: state.selectedId ?? null,
        selectedIds: state.selectedId ? [state.selectedId] : [],
        running: new Map((state.running ?? []).map(id => [id, running(id)]))
      })
    })
    act(() => { root.render(<Cart locked={state.locked} />) })
  }

  const tiles = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.rd-ls-tile')]
  const tile = (id: string): HTMLElement => container.querySelector<HTMLElement>(`.rd-ls-tile[data-cue-id="${id}"]`)!
  const cap = (id: string): HTMLButtonElement => tile(id).querySelector<HTMLButtonElement>('.rd-ls-cap')!
  const key = (name: string): void => {
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
  }

  it('draws a button for each cue at the top of the list: a group is one button, its children none', () => {
    draw([cue('group', 'g'), cue('wait', 'c', { parentId: 'g' }), cue('audio', 'a')])
    expect(tiles().map(entry => entry.dataset.cueId)).toEqual(['g', 'a'])
    expect(tiles().map(entry => entry.querySelector('.rd-ls-tile-name')?.textContent)).toEqual(['Cue g', 'Cue a'])
    expect(cap('a').textContent).toBe('2')
    expect(container.querySelector('.rd-ls-count')?.textContent).toBe('2 buttons')
  })

  it('numbers the first ten buttons 1 to 9 and then 0, and none after', () => {
    draw(Array.from({ length: 11 }, (_, index) => cue('wait', `w${index}`)))
    expect(tiles().map(entry => entry.querySelector('.rd-ls-cap')?.textContent))
      .toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Key'])
  })

  it('does not make a button of a heading, or spend a number key on it', () => {
    const goById = vi.spyOn(cueEngine, 'goById').mockImplementation(() => {})
    draw([cue('wait', 'a'), cue('memo', 'm', { name: 'Doors' }), cue('wait', 'b')])
    expect(tiles().map(entry => entry.dataset.cueId)).toEqual(['a', 'b'])
    expect(container.querySelector('.rd-ls-heading')?.textContent).toBe('Doors')
    expect(cap('b').textContent).toBe('2')
    key('2')
    expect(goById).toHaveBeenLastCalledWith('b')
  })

  it('plays a button’s cue on a press and on its number key, wherever the show stands', () => {
    const goById = vi.spyOn(cueEngine, 'goById').mockImplementation(() => {})
    draw([cue('wait', '1'), cue('wait', '2')], { selectedId: '1' })
    act(() => { tile('2').click() })
    expect(goById).toHaveBeenLastCalledWith('2')
    // The button just played is the one the cue panel is about.
    expect(useStore.getState().selectedId).toBe('2')
    key('1')
    expect(goById).toHaveBeenLastCalledWith('1')
    key('0')
    key('a')
    expect(goById).toHaveBeenCalledTimes(2)
  })

  it('leaves the number keys alone while they are being typed into a field', () => {
    const goById = vi.spyOn(cueEngine, 'goById').mockImplementation(() => {})
    draw([cue('wait', '1')])
    const field = document.createElement('input')
    container.appendChild(field)
    act(() => { field.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true })) })
    expect(goById).not.toHaveBeenCalled()
  })

  it('says a skipped cue is skipped, and gives a running one a stop of its own', () => {
    const stop = vi.spyOn(cueEngine, 'stop').mockImplementation(() => {})
    draw([cue('wait', '1', { isArmed: false }), cue('wait', '2')], { running: ['2'] })

    expect(tile('1').getAttribute('aria-label')).toBe('Cue 1, skipped tonight')
    expect(tile('1').title).toBe('Skipped tonight')
    expect(tile('1').dataset.skipped).toBe('true')
    expect(tile('2').getAttribute('aria-label')).toBe('Play Cue 2')
    expect(tile('2').dataset.skipped).toBe('false')

    expect(tile('1').querySelector('.rd-ls-tile-stop')).toBeNull()
    expect(tile('2').dataset.state).toBe('playing')
    act(() => { container.querySelector<HTMLButtonElement>('button[aria-label="Stop Cue 2"]')!.click() })
    expect(stop).toHaveBeenCalledWith('2')
  })

  it('stops a running button without playing it again', () => {
    const goById = vi.spyOn(cueEngine, 'goById').mockImplementation(() => {})
    vi.spyOn(cueEngine, 'stop').mockImplementation(() => {})
    draw([cue('wait', '1')], { running: ['1'] })
    act(() => { tile('1').querySelector<HTMLButtonElement>('.rd-ls-tile-stop')!.click() })
    expect(goById).not.toHaveBeenCalled()
  })

  it('is only played while the show is run: nothing on it adds, changes or re-keys a button', () => {
    const goById = vi.spyOn(cueEngine, 'goById').mockImplementation(() => {})
    draw([cue('wait', '1'), cue('wait', '2')], { locked: true })
    expect(container.querySelector('.rd-ls-add')).toBeNull()
    expect(container.querySelector('.rd-ls-tile-open')).toBeNull()
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0)
    expect(cap('1').disabled).toBe(true)
    expect(tile('1').draggable).toBe(false)
    act(() => { tile('2').click() })
    expect(goById).toHaveBeenLastCalledWith('2')
  })

  it('opens a button to be changed without playing it', () => {
    const goById = vi.spyOn(cueEngine, 'goById').mockImplementation(() => {})
    draw([cue('wait', '1'), cue('wait', '2')], { selectedId: '1' })
    act(() => { container.querySelector<HTMLButtonElement>('button[aria-label="Change Cue 2"]')!.click() })
    expect(useStore.getState().selectedId).toBe('2')
    expect(goById).not.toHaveBeenCalled()
  })
})

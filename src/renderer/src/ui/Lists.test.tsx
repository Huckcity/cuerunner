// A show's lists. F6, and the View menu's item, flip the list in front between a running
// order and a wall of buttons: while building only, and never from behind a sheet. A show
// with one plain list has none of this on screen; with more, a press on a name goes to that
// list and a press on the one in front opens it to be renamed and changed. Running the show,
// the lists are only somewhere to go.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Cue } from '../../../shared/cue'
import type { CueListInfo } from '../../../shared/cueLists'
import type { MenuAction } from '../../../shared/fileMenu'
import { createCue } from '../utils/cueDefaults'
import { useStore } from '../store'
import { ListSwitch } from './Lists'

const MAIN: CueListInfo = { id: 'main', name: 'Main Cue List' }
const FX: CueListInfo = { id: 'fx', name: 'Effects' }
const WALK: CueListInfo = { id: 'walk', name: 'Walk-in' }

let container: HTMLDivElement
let root: Root
/** What the View menu sends, as main sends it. */
let menu: ((action: MenuAction) => void) | null = null
let heard: string[] = []
const show = (e: KeyboardEvent): void => { heard.push(e.key) }

const lists = (): CueListInfo[] => useStore.getState().cueLists
const list = (id: string): CueListInfo => lists().find(entry => entry.id === id)!
const front = (): string => useStore.getState().activeListId
const isWall = (id: string): boolean => list(id).cart === true

function open(cueLists: CueListInfo[], more: { locked?: boolean; active?: string; cues?: Cue[] } = {}): void {
  useStore.setState({ cueLists, activeListId: more.active ?? cueLists[0].id, cues: more.cues ?? [], modals: 0, running: new Map() })
  act(() => { root.render(<ListSwitch locked={more.locked} />) })
}
function key(name: string, init: KeyboardEventInit = {}, target: Element | null = document.activeElement): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  act(() => { (target ?? document.body).dispatchEvent(event) })
  return event
}
const click = (target: Element): void => act(() => { (target as HTMLElement).click() })
const mouseDown = (target: Element): void => act(() => { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
const tabs = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
const tab = (name: string): HTMLElement => tabs().find(entry => entry.textContent === name)!
const nameField = (): HTMLInputElement | null => container.querySelector<HTMLInputElement>('input[aria-label="List name"]')
const sentence = (): string => {
  const copy = container.querySelector('.rd-ls-say')?.cloneNode(true) as Element | undefined
  copy?.querySelectorAll('.rd-tok-pop').forEach(pop => pop.remove())
  return (copy?.textContent ?? '').replace(/\s+/g, ' ').trim()
}
const button = (says: string): HTMLButtonElement =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(entry => entry.textContent === says || entry.getAttribute('aria-label') === says)!
const cueIn = (listId: string, number: string): Cue => ({ ...createCue('audio', number), ...(listId === 'main' ? {} : { listId }) } as Cue)

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  heard = []
  menu = null
  vi.mocked(window.cuerunner.app.onMenuAction).mockImplementation(handler => { menu = handler; return () => { menu = null } })
  window.addEventListener('keydown', show)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  window.removeEventListener('keydown', show)
  vi.mocked(window.cuerunner.app.onMenuAction).mockReset().mockImplementation(() => () => {})
  useStore.setState({ cueLists: [MAIN], activeListId: 'main', cues: [], modals: 0, running: new Map() })
})

describe('F6 and the View menu: a running order or a wall of buttons', () => {
  it('flips the list in front to a wall, and back again', () => {
    open([MAIN, FX], { active: 'fx' })
    const event = key('F6')
    expect(isWall('fx')).toBe(true)
    expect(isWall('main')).toBe(false)
    // The key is the window's own: the browser's use of F6 is not wanted as well.
    expect(event.defaultPrevented).toBe(true)
    key('F6')
    expect(isWall('fx')).toBe(false)
  })

  it('does the same from the View menu', () => {
    open([MAIN, FX])
    act(() => menu?.('cart'))
    expect(isWall('main')).toBe(true)
    act(() => menu?.('cart'))
    expect(isWall('main')).toBe(false)
  })

  it('works in a show with one plain list, which has no lists on screen to press', () => {
    open([MAIN])
    expect(container.textContent).toBe('')
    key('F6')
    expect(isWall('main')).toBe(true)
  })

  it('flips once for a key that is held down', () => {
    open([MAIN, FX])
    key('F6')
    expect(isWall('main')).toBe(true)
    // Checked after each: two flips would land where none did.
    key('F6', { repeat: true })
    expect(isWall('main')).toBe(true)
    key('F6', { repeat: true })
    expect(isWall('main')).toBe(true)
  })

  it('does nothing from behind a sheet, by the key or by the menu', () => {
    open([MAIN, FX])
    act(() => useStore.setState({ modals: 1 }))
    key('F6')
    expect(isWall('main')).toBe(false)
    act(() => menu?.('cart'))
    expect(isWall('main')).toBe(false)
    act(() => useStore.setState({ modals: 0 }))
    key('F6')
    expect(isWall('main')).toBe(true)
  })

  it('does nothing in the rooms the show is run from: there a list stays what it was made', () => {
    open([MAIN, { ...FX, cart: true }], { locked: true, active: 'fx' })
    key('F6')
    expect(isWall('fx')).toBe(true)
    act(() => menu?.('cart'))
    expect(isWall('fx')).toBe(true)
    expect(isWall('main')).toBe(false)
  })

  it('answers to nothing else the menu sends, and to no other key', () => {
    open([MAIN, FX])
    const others: MenuAction[] = ['save', 'undo', 'show-mode']
    for (const action of others) {
      act(() => menu?.(action))
      expect(isWall('main')).toBe(false)
    }
    key('F5')
    expect(isWall('main')).toBe(false)
    key('6')
    expect(isWall('main')).toBe(false)
  })

  it('stops listening when the window has gone', () => {
    open([MAIN, FX])
    act(() => root.unmount())
    root = createRoot(container)
    expect(menu).toBeNull()
    key('F6')
    expect(isWall('main')).toBe(false)
  })
})

describe('walking the lists from the keyboard', () => {
  it('goes to the next list on Ctrl+PageDown and the one before on Ctrl+PageUp, round the ends', () => {
    open([MAIN, FX, WALK])
    key('PageDown', { ctrlKey: true })
    expect(front()).toBe('fx')
    key('PageDown', { ctrlKey: true }); key('PageDown', { ctrlKey: true })
    expect(front()).toBe('main')
    key('PageUp', { ctrlKey: true })
    expect(front()).toBe('walk')
  })

  it('leaves the plain keys alone, and does nothing from behind a sheet', () => {
    open([MAIN, FX])
    key('PageDown')
    expect(front()).toBe('main')
    act(() => useStore.setState({ modals: 1 }))
    key('PageDown', { ctrlKey: true })
    expect(front()).toBe('main')
  })
})

describe('the lists on screen', () => {
  it('shows nothing for a show with one plain list', () => {
    open([MAIN])
    expect(container.textContent).toBe('')
    expect(tabs()).toHaveLength(0)
  })

  it('shows a lone list once it says something a new list would not', () => {
    open([{ ...MAIN, cart: true }])
    expect(tabs().map(entry => entry.textContent)).toEqual(['Main Cue List'])
    expect(tab('Main Cue List').title).toBe('Rename it, or change what this list is')
  })

  it('names every list, with the one in front marked, and goes to the one pressed', () => {
    open([MAIN, FX, WALK])
    expect(tabs().map(entry => [entry.textContent, entry.getAttribute('aria-selected')])).toEqual([
      ['Main Cue List', 'true'], ['Effects', 'false'], ['Walk-in', 'false']
    ])
    click(tab('Effects'))
    expect(front()).toBe('fx')
    expect(tab('Effects').getAttribute('aria-selected')).toBe('true')
    // Going to a list does not open it.
    expect(nameField()).toBeNull()
  })

  it('says what a list is, and how many of its cues are playing, to whoever hovers its name', () => {
    const playing = cueIn('fx', '1')
    open([MAIN, { ...FX, cart: true, disarmed: true }], { cues: [playing] })
    act(() => useStore.setState({ running: new Map([[playing.id, { cueId: playing.id, state: 'playing' as const, startedAt: 0, progress: 0 }]]) }))
    expect(tab('Effects').title).toBe('Effects, a wall of buttons, left out tonight, 1 playing')
    expect(tab('Effects').querySelector('.rd-ls-live')?.getAttribute('aria-label')).toBe('1 playing')
    expect(tab('Main Cue List').querySelector('.rd-ls-live')).toBeNull()
  })

  it('makes another list from the plus, in front, open, with its name ready to be typed over', () => {
    open([MAIN, FX])
    click(button('Another list'))
    expect(lists().map(entry => entry.name)).toEqual(['Main Cue List', 'Effects', 'List 3'])
    expect(front()).toBe(lists()[2].id)
    const field = nameField()!
    expect(field.value).toBe('List 3')
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6])
  })

  it('moves a list along the row with Alt and an arrow', () => {
    open([MAIN, FX, WALK])
    key('ArrowLeft', { altKey: true }, tab('Walk-in'))
    expect(lists().map(entry => entry.id)).toEqual(['main', 'walk', 'fx'])
    key('ArrowRight', { altKey: true }, tab('Main Cue List'))
    expect(lists().map(entry => entry.id)).toEqual(['walk', 'main', 'fx'])
    key('ArrowRight', {}, tab('Main Cue List'))
    expect(lists().map(entry => entry.id)).toEqual(['walk', 'main', 'fx'])
  })
})

describe('the list in front, opened', () => {
  const openFront = (): void => click(tabs().find(entry => entry.getAttribute('aria-selected') === 'true')!)

  it('opens on a press of its name: the name to type on, and what the list is as a sentence', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    expect(nameField()?.value).toBe('Effects')
    expect(document.activeElement).toBe(nameField())
    expect(sentence()).toBe('This list is a running order.')
  })

  it('says a wall, a colour and a list left out in the same sentence', () => {
    open([MAIN, { ...FX, cart: true, color: 'red', disarmed: true }], { active: 'fx' })
    openFront()
    expect(sentence()).toBe('This list is a wall of buttons, marked red. It is left out tonight.')
  })

  it('makes the list a wall from the word that says what it is', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    click([...container.querySelectorAll('.rd-tok')].find(entry => entry.textContent === 'running order')!)
    click(button('Wall of buttons'))
    expect(isWall('fx')).toBe(true)
    expect(sentence()).toBe('This list is a wall of buttons.')
  })

  it('leaves a list out tonight from the offer under the sentence, and puts it back from the sentence', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    click(button('Leave it out tonight'))
    expect(list('fx').disarmed).toBe(true)
    click([...container.querySelectorAll('.rd-tok')].find(entry => entry.textContent === 'left out tonight')!)
    click(button('In the show'))
    expect(list('fx').disarmed).not.toBe(true)
  })

  it('offers timecode only to a show that has a clock coming in or a cue that waits for one', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    expect(button('Timecode')).toBeUndefined()
    const timed = { ...cueIn('fx', '1'), triggers: [{ kind: 'timecode', id: 't', enabled: true, frames: 0 }] } as unknown as Cue
    act(() => useStore.setState({ cues: [timed] }))
    expect(button('Timecode')).toBeDefined()
  })

  it('keeps a typed name on Enter', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    nameField()!.value = 'Storm effects'
    key('Enter', {}, nameField())
    expect(list('fx').name).toBe('Storm effects')
  })

  it('keeps a typed name when a press somewhere else closes the list', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    nameField()!.value = 'Storm effects'
    mouseDown(document.body)
    expect(list('fx').name).toBe('Storm effects')
    expect(nameField()).toBeNull()
  })

  it('puts the name back on Escape, closes, and the Escape does not stop the show', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    nameField()!.value = 'Typed by mistake'
    const event = key('Escape', {}, nameField())
    expect(nameField()).toBeNull()
    expect(list('fx').name).toBe('Effects')
    expect(heard).toEqual([])
    expect(event.defaultPrevented).toBe(true)
  })

  it('does not take an empty name', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    nameField()!.value = '   '
    click(button('Done'))
    expect(list('fx').name).toBe('Effects')
    expect(nameField()).toBeNull()
  })

  it('closes when another list is gone to', () => {
    open([MAIN, FX], { active: 'fx' })
    openFront()
    key('PageDown', { ctrlKey: true }, document.body)
    expect(front()).toBe('main')
    expect(nameField()).toBeNull()
  })

  describe('deleting it', () => {
    it('asks first, saying what goes with it, and Keep changes nothing', () => {
      open([MAIN, FX], { active: 'fx', cues: [cueIn('fx', '1'), cueIn('fx', '2'), cueIn('main', '3')] })
      openFront()
      click(button('Delete this list'))
      const ask = container.querySelector('[role="alertdialog"]')!
      expect(ask.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Delete Effects and its 2 cues? Undo brings them back.')
      // Keep has the focus: a stray Enter does not delete a list.
      expect(document.activeElement?.textContent).toBe('Keep')
      click(button('Keep'))
      expect(lists()).toHaveLength(2)
      expect(useStore.getState().cues).toHaveLength(3)
    })

    it('says one cue as one, and an empty list as only itself', () => {
      open([MAIN, FX], { active: 'fx', cues: [cueIn('fx', '1')] })
      openFront()
      click(button('Delete this list'))
      expect(container.querySelector('[role="alertdialog"] p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Delete Effects and its cue? Undo brings them back.')
      click(button('Keep'))
      act(() => useStore.setState({ cues: [] }))
      click(button('Delete this list'))
      expect(container.querySelector('[role="alertdialog"] p')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Delete Effects? Undo brings it back.')
    })

    it('takes the list and its cues on Delete, and leaves the others', () => {
      const kept = cueIn('main', '3')
      open([MAIN, FX], { active: 'fx', cues: [cueIn('fx', '1'), cueIn('fx', '2'), kept] })
      openFront()
      click(button('Delete this list'))
      click(button('Delete'))
      expect(lists().map(entry => entry.id)).toEqual(['main'])
      expect(useStore.getState().cues.map(entry => entry.id)).toEqual([kept.id])
      expect(front()).toBe('main')
    })

    it('takes back the question on Escape without closing the list or stopping the show', () => {
      open([MAIN, FX], { active: 'fx' })
      openFront()
      click(button('Delete this list'))
      key('Escape')
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
      expect(nameField()).not.toBeNull()
      expect(lists()).toHaveLength(2)
      expect(heard).toEqual([])
    })

    it('never offers to delete the list the show came with', () => {
      open([MAIN, FX])
      openFront()
      const bin = button('Delete this list')
      expect(bin.disabled).toBe(true)
      expect(bin.title).toBe('This list came with the show, and stays')
    })
  })
})

describe('running the show', () => {
  it('shows the lists only as somewhere to go: no plus, and the one in front does not open', () => {
    open([MAIN, { ...FX, cart: true }], { locked: true })
    expect(tabs().map(entry => entry.textContent)).toEqual(['Main Cue List', 'Effects'])
    expect(button('Another list')).toBeUndefined()
    click(tab('Main Cue List'))
    expect(nameField()).toBeNull()
    click(tab('Effects'))
    expect(front()).toBe('fx')
  })

  it('shows nothing for a show with one list, whatever that list is', () => {
    open([{ ...MAIN, cart: true }], { locked: true })
    expect(container.textContent).toBe('')
  })

  it('does not let a list be moved along the row', () => {
    open([MAIN, FX, WALK], { locked: true })
    key('ArrowLeft', { altKey: true }, tab('Walk-in'))
    expect(lists().map(entry => entry.id)).toEqual(['main', 'fx', 'walk'])
  })
})

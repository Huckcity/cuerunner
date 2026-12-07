// Track-rename suggestions after a multi-file import, and from the several-cues panel: one
// click renames every matching track in one undoable edit, Review opens an editable list where
// any track can be tweaked or kept as-is, and clean batches stay silent.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Notices } from './Notices'
import { CueSeveral } from './CueSeveral'
import { useStore } from '../store'

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const card = (): HTMLElement | null => container.querySelector('.rd-nt-card[data-note="rename"]')
const button = (label: string, scope: ParentNode = container): HTMLButtonElement | undefined =>
  [...scope.querySelectorAll('button')].find(each => each.textContent === label)

async function press(target: HTMLElement | null | undefined): Promise<void> {
  if (target === null || target === undefined) throw new Error('nothing there to press')
  await act(async () => { target.click() })
}

async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const DEH_FILES = [
  { filePath: '/downloads/Dear Evan Hansen - 01 - Anybody Have a Map.mp3', name: 'Dear Evan Hansen - 01 - Anybody Have a Map' },
  { filePath: '/downloads/Dear Evan Hansen - 02 - Waving Through a Window.mp3', name: 'Dear Evan Hansen - 02 - Waving Through a Window' },
  { filePath: '/downloads/Dear Evan Hansen - 03 - For Forever.mp3', name: 'Dear Evan Hansen - 03 - For Forever' }
]

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  useStore.setState({ ...FRESH, cues: [], selectedId: null, selectedIds: [], importRenameIds: [], past: [], future: [], isDirty: false })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => { root.unmount() })
  container.remove()
})

describe('track rename suggestions on import', () => {
  it('offers to rename imported tracks that share a prefix, and renames them in one undo', async () => {
    await act(async () => { root.render(<Notices showMode={false} />) })
    act(() => { useStore.getState().addAudioCuesFromFiles(DEH_FILES) })

    expect(card()?.querySelector('.rd-nt-say')?.textContent).toBe('3 tracks share “Dear Evan Hansen” and track numbers.')
    expect(card()?.querySelector('.rd-nt-more')?.textContent).toBe('“Dear Evan Hansen - 01 - Anybody Have a Map” → “Anybody Have a Map”')

    await press(button('Rename them'))

    expect(useStore.getState().cues.map(cue => cue.name)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
    expect(card()).toBeNull()

    // One undo puts every original filename back.
    act(() => { useStore.getState().undo() })
    expect(useStore.getState().cues.map(cue => cue.name)).toEqual(DEH_FILES.map(f => f.name))
  })

  it('lets the operator keep the imported names as they are', async () => {
    await act(async () => { root.render(<Notices showMode={false} />) })
    act(() => { useStore.getState().addAudioCuesFromFiles(DEH_FILES) })
    expect(card()).not.toBeNull()

    await press(button('Keep as they are'))
    expect(card()).toBeNull()
    expect(useStore.getState().cues.map(cue => cue.name)).toEqual(DEH_FILES.map(f => f.name))
  })

  it('opens Review to edit individual names and opt out of single tracks', async () => {
    await act(async () => { root.render(<Notices showMode={false} />) })
    act(() => { useStore.getState().addAudioCuesFromFiles(DEH_FILES) })

    await press(button('Review…'))
    const dialog = container.querySelector<HTMLElement>('.rd-sheet')!
    expect(dialog).not.toBeNull()

    const inputs = [...dialog.querySelectorAll<HTMLInputElement>('.rd-rn-in')]
    expect(inputs.map(i => i.value)).toEqual(['Anybody Have a Map', 'Waving Through a Window', 'For Forever'])

    // Edit the first track's proposed name, and keep the second track as it was.
    await typeInto(inputs[0], 'Anybody Have a Map?')
    const rows = [...dialog.querySelectorAll<HTMLElement>('.rd-rn-row')]
    await press(button('Keep', rows[1]))
    expect(rows[1].dataset.kept).toBe('true')
    expect(button('Rename 2 tracks', dialog)).not.toBeUndefined()

    await press(button('Rename 2 tracks', dialog))
    expect(container.querySelector('.rd-sheet')).toBeNull()
    expect(card()).toBeNull()
    expect(useStore.getState().cues.map(cue => cue.name)).toEqual([
      'Anybody Have a Map?',
      'Dear Evan Hansen - 02 - Waving Through a Window',
      'For Forever'
    ])
  })

  it('stays silent when imported files have nothing redundant, and clears on undo', async () => {
    await act(async () => { root.render(<Notices showMode={false} />) })
    act(() => {
      useStore.getState().addAudioCuesFromFiles([
        { filePath: '/sfx/Rain.wav', name: 'Rain' },
        { filePath: '/sfx/Thunder.wav', name: 'Thunder' }
      ])
    })
    expect(card()).toBeNull()

    act(() => { useStore.getState().addAudioCuesFromFiles(DEH_FILES) })
    expect(card()).not.toBeNull()
    act(() => { useStore.getState().undo() })
    expect(card()).toBeNull()
  })
})

describe('tidying names from the several-cues panel', () => {
  it('offers Tidy their names only when held cues share a redundant pattern', async () => {
    act(() => {
      useStore.getState().addAudioCuesFromFiles(DEH_FILES)
      useStore.getState().clearImportRename()
    })
    const ids = useStore.getState().cues.map(cue => cue.id)
    await act(async () => { root.render(<CueSeveral ids={ids} />) })

    expect(button('Tidy their names')).not.toBeUndefined()
    await press(button('Tidy their names'))
    const dialog = container.querySelector<HTMLElement>('.rd-sheet')!
    expect(dialog).not.toBeNull()
    await press(button('Rename 3 tracks', dialog))

    expect(useStore.getState().cues.map(cue => cue.name)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
    // Now that the names are clean, the button disappears.
    expect(button('Tidy their names')).toBeUndefined()
  })
})

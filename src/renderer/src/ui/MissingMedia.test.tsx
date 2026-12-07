// A cue pointing at a file that is not there is found out from the Check lamp, and nowhere
// else. What matters is that the lamp counts it, that the list says which cues, that one pick
// puts every file it accounts for back into the session in one edit, and that a file the pick
// did not account for keeps its place and stays in the list. (The list's own rules are
// `checks.test.tsx`; this is the lamp, the list and the pick as the window has them.)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Shell } from './Shell'
import { useNav } from './nav'
import { useStore } from '../store'
import type { AudioCue, Cue } from '../../../shared/cue'
import type { Workspace } from '../../../shared/workspace'

function audioCue(id: string, number: string, name: string, filePath: string): AudioCue {
  return {
    id, number, name, type: 'audio', colorLabel: 'none', parentId: null, preWait: 0, postWait: 0,
    timelineOffset: 0, duration: 0, advance: 'none', isArmed: true, notes: '', filePath, startTime: 0,
    endTime: null, fadeInDuration: 0, volume: 1, pan: 0, outputs: null, loopCount: 0, playbackRate: 1, trim: 1
  }
}

function workspaceWith(cues: Cue[]): Workspace {
  return {
    version: 1, id: 'w1', name: 'Tour Show', createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' }, cues
  }
}

const FRESH = useStore.getState()

let container: HTMLDivElement
let root: Root

const relink = () => vi.mocked(window.cuerunner.workspace.relink)
const lamp = (): HTMLButtonElement => container.querySelector('.rd-lamp') as HTMLButtonElement
/** How many things the lamp says there are to check. */
const troubles = (): number => Number(/^(\d+) to check$/.exec(lamp().textContent ?? '')?.[1] ?? 0)
const list = (): HTMLElement | null => container.querySelector('[role="dialog"][aria-label="Check the show"]')
/** The lines of the list about lost files: what each says, and the file it names. */
const lost = (): Array<[string, string]> => [...container.querySelectorAll('.rd-ck[data-level="broken"]')]
  .map(row => [row.querySelector('b')?.textContent ?? '', row.querySelector('p')?.textContent ?? ''])

async function openList(): Promise<void> {
  await act(async () => { lamp().click() })
}

/** Presses "Find it" on the line that names this cue. */
async function find(cueLabel: string): Promise<void> {
  const row = [...container.querySelectorAll('.rd-ck')].find(each => each.querySelector('b')?.textContent?.startsWith(cueLabel))
  await act(async () => { row?.querySelector<HTMLButtonElement>('button')?.click() })
}

beforeEach(async () => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  relink().mockReset()
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', sheet: null })
  useStore.setState({
    cues: [audioCue('a1', '1', 'Walk-in Music', '/old/media/walk-in.wav'), audioCue('a2', '2', 'Sting', '/old/media/sting.wav')],
    workspacePath: null,
    isDirty: false,
    missingMedia: [
      { cueId: 'a1', path: 'media/walk-in.wav', originalPath: '/old/media/walk-in.wav' },
      { cueId: 'a2', path: 'media/sting.wav', originalPath: '/old/media/sting.wav' }
    ]
  })
  await act(async () => { root.render(<Shell showMode={false} toggleShowMode={() => {}} />) })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useStore.setState(FRESH, true)
  useNav.setState({ view: 'order', sheet: null })
})

describe('a show that has lost its files', () => {
  it('counts them on the lamp and names each cue with the file it lost', async () => {
    expect(lamp().getAttribute('data-trouble')).toBe('true')
    expect(list()).toBeNull()

    await openList()

    // The lamp's number is the number of lines that are not fine, the lost files among them.
    expect(lamp().textContent).toBe(`${container.querySelectorAll('.rd-ck:not([data-level="ok"])').length} to check`)
    expect(lost()).toEqual([
      ['1 Walk-in Music has lost its file', 'walk-in.wav'],
      ['2 Sting has lost its file', 'sting.wav']
    ])
  })

  it('puts back every file one pick accounts for, in one edit', async () => {
    relink().mockResolvedValue({
      workspace: workspaceWith([
        audioCue('a1', '1', 'Walk-in Music', '/new/media/walk-in.wav'),
        audioCue('a2', '2', 'Sting', '/new/media/sting.wav')
      ]),
      missingMedia: []
    })
    const before = troubles()
    await openList()

    await find('1 Walk-in Music')

    // The picker is opened for the cue whose line was pressed, on the show as it stands.
    expect(relink()).toHaveBeenCalledTimes(1)
    const [sent, path, cueId] = relink().mock.calls[0]
    expect(sent.cues.map(cue => cue.id)).toEqual(['a1', 'a2'])
    expect(path).toBeNull()
    expect(cueId).toBe('a1')

    const state = useStore.getState()
    expect((state.cues[0] as AudioCue).filePath).toBe('/new/media/walk-in.wav')
    expect((state.cues[1] as AudioCue).filePath).toBe('/new/media/sting.wav')
    expect(state.missingMedia).toEqual([])
    // Finding the files changed the show, so it is unsaved.
    expect(state.isDirty).toBe(true)

    // The list stops naming them, says they are found, and the lamp counts two fewer lost
    // files (and one more thing, which is that the show now has changes to save).
    await openList()
    expect(lost()).toEqual([])
    expect(list()?.textContent).toContain('All 2 sound files found')
    expect(troubles()).toBe(before - 2 + 1)

    // One edit: one undo takes both back to where they pointed.
    await act(async () => { useStore.getState().undo() })
    expect(useStore.getState().cues.map(cue => (cue as AudioCue).filePath)).toEqual(['/old/media/walk-in.wav', '/old/media/sting.wav'])
  })

  it('keeps a file the pick did not account for in the list, at the path it was last seen at', async () => {
    relink().mockResolvedValue({
      workspace: workspaceWith([
        audioCue('a1', '1', 'Walk-in Music', '/new/media/walk-in.wav'),
        audioCue('a2', '2', 'Sting', '/old/media/sting.wav')
      ]),
      missingMedia: [{ cueId: 'a2', path: 'media/sting.wav', originalPath: '/old/media/sting.wav' }]
    })
    await openList()

    await find('1 Walk-in Music')

    const state = useStore.getState()
    expect((state.cues[0] as AudioCue).filePath).toBe('/new/media/walk-in.wav')
    expect((state.cues[1] as AudioCue).filePath).toBe('/old/media/sting.wav')
    expect(state.missingMedia).toEqual([{ cueId: 'a2', path: 'media/sting.wav', originalPath: '/old/media/sting.wav' }])
    expect(lamp().getAttribute('data-trouble')).toBe('true')
    await openList()
    expect(lost()).toEqual([['2 Sting has lost its file', 'sting.wav']])
  })

  it('changes nothing when the pick finds nothing, and says so when the pick fails', async () => {
    const before = useStore.getState().cues
    const troubled = troubles()
    // A cancelled picker hands the show back as it was.
    relink().mockResolvedValueOnce({ workspace: workspaceWith(before), missingMedia: useStore.getState().missingMedia })
    await openList()
    await find('2 Sting')

    expect(relink().mock.calls[0][2]).toBe('a2')
    expect(useStore.getState().cues).toBe(before)
    expect(useStore.getState().isDirty).toBe(false)
    expect(troubles()).toBe(troubled)

    relink().mockRejectedValueOnce(new Error('the folder could not be read'))
    await openList()
    await find('2 Sting')

    expect(useStore.getState().notice).toBe('Could not find the file: the folder could not be read')
    // Said where the app says what failed, and nothing is lost for it.
    expect(container.querySelector('.rd-nt-card')?.textContent).toContain('Could not find the file: the folder could not be read')
    expect(useStore.getState().missingMedia).toHaveLength(2)
  })

  it('names six and counts the rest, so the list never says less is lost than is', async () => {
    const cues = Array.from({ length: 9 }, (_, at) => audioCue(`s${at + 1}`, String(at + 1), `Sound ${at + 1}`, `/old/media/${at + 1}.wav`))
    await act(async () => {
      useStore.setState({
        cues,
        missingMedia: cues.map(cue => ({ cueId: cue.id, path: `media/${cue.number}.wav`, originalPath: cue.filePath }))
      })
    })

    await openList()

    expect(lost().map(([title]) => title)).toEqual([
      '1 Sound 1 has lost its file', '2 Sound 2 has lost its file', '3 Sound 3 has lost its file',
      '4 Sound 4 has lost its file', '5 Sound 5 has lost its file', '6 Sound 6 has lost its file',
      '3 more cues have lost their files'
    ])
  })
})

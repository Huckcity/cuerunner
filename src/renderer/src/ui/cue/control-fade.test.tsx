// A fade names the cues it fades. One of them deleted is said to be gone, in the sentence
// and in its list, rather than vanishing or being read as nothing chosen on a cue that will
// reach nothing. And a show saved before a fade could name several reads its one target as
// a list of one, and is rewritten in the list's spelling only when the targets are edited.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useStore } from '../../store'
import { createCue } from '../../utils/cueDefaults'
import type { Cue, FadeCue } from '../../../../shared/cue'
import { button, Panel, press, sentences, stage, word, type Stage } from '../../../../test/cueHands'

let on: Stage

beforeEach(() => { on = stage() })
afterEach(() => {
  on.close()
  useStore.setState({ cues: [], selectedId: null, selectedIds: [] })
})

async function show(cues: Cue[], chosen: Cue): Promise<void> {
  useStore.setState({ cues, selectedId: chosen.id, selectedIds: [chosen.id] })
  await on.show(<Panel />)
}

const said = (): string => sentences(on.container)[0]

/** The cues the open word lists, as "number name", and whether each is chosen. */
const listed = (): Array<[string, boolean]> =>
  [...on.container.querySelectorAll<HTMLElement>('.rd-tok-pop .rd-pick-list button')]
    .filter(row => row.querySelector('b') !== null)
    .map(row => [`${row.querySelector('b')!.textContent} ${row.querySelector('span')!.textContent}`, row.dataset.on === 'true'])

describe('a fade whose target is no longer in the show', () => {
  const audio = { ...createCue('audio', '1'), id: 'a1', name: 'Walk-in' } as Cue

  it('says so on a fade saved before lists, rather than reading it as nothing chosen', async () => {
    const fade = { ...createCue('fade', '2'), id: 'f1', targetCueIds: undefined, targetCueId: 'deleted' } as FadeCue
    await show([fade], fade)

    expect(said()).toMatch(/^Fade a cue that is gone to /)
    expect(sentences(on.container)).toContain('A cue this fades is gone from the show.')
  })

  it('says so among the targets that are still there', async () => {
    const fade = { ...createCue('fade', '2'), id: 'f1', targetCueIds: ['a1', 'deleted'] } as FadeCue
    await show([audio, fade], fade)

    expect(said()).toMatch(/^Fade Walk-in and a cue that is gone to /)
    expect(sentences(on.container)).toContain('A cue this fades is gone from the show.')
  })

  it('keeps it in the list to be taken off, and stops saying so once it is', async () => {
    const fade = { ...createCue('fade', '2'), id: 'f1', targetCueIds: ['a1', 'deleted'] } as FadeCue
    await show([audio, fade], fade)

    await press(word(on.container, 'Walk-in and a cue that is gone'))
    await press(button(on.container, 'Take it off'))

    expect((useStore.getState().cues[1] as FadeCue).targetCueIds).toEqual(['a1'])
    expect(on.container.textContent).not.toContain('gone')
  })

  it('says nothing of the kind while the target is there, or was never chosen', async () => {
    const fadeNone = { ...createCue('fade', '2'), id: 'f1' } as FadeCue
    await show([audio, fadeNone], fadeNone)

    expect(said()).toMatch(/^Fade a cue to choose to /)
    expect(on.container.textContent).not.toContain('gone')

    const fadeOne = { ...createCue('fade', '2'), id: 'f1', targetCueIds: ['a1'] } as FadeCue
    await show([audio, fadeOne], fadeOne)
    expect(said()).toMatch(/^Fade Walk-in to /)
    expect(on.container.textContent).not.toContain('gone')
  })
})

describe('the cues a fade can be aimed at', () => {
  it('are the cues with a level, and the groups that hold them', async () => {
    const cues = [
      { ...createCue('audio', '1'), id: 'a1', name: 'Walk-in' },
      { ...createCue('wait', '2'), id: 'w1', name: 'Count 8' },
      { ...createCue('group', '3'), id: 'g1', name: 'Act 1' },
      { ...createCue('audio', '4'), id: 'a2', name: 'Underscore' },
      { ...createCue('light', '5'), id: 'l1', name: 'Warm wash' }
    ] as Cue[]
    const fade = { ...createCue('fade', '6'), id: 'f1' } as FadeCue
    await show([...cues, fade], fade)

    await press(word(on.container, 'a cue to choose'))

    // Nearest first, and no wait: a wait has nothing to fade.
    expect(listed().map(([name]) => name)).toEqual(['5 Warm wash', '4 Underscore', '3 Act 1', '1 Walk-in'])
  })

  it('still names a cue of another kind that the fade already points at, and says it has no level', async () => {
    const wait = { ...createCue('wait', '2'), id: 'w1', name: 'Count 8' } as Cue
    const fade = { ...createCue('fade', '5'), id: 'f1', targetCueIds: undefined, targetCueId: 'w1' } as FadeCue
    await show([wait, fade], fade)

    expect(said()).toMatch(/^Fade Count 8 to /)
    expect(sentences(on.container)).toContain('Nothing chosen has a level to fade.')
  })

  it('marks the cue it already names, takes it off when pressed again, and never offers itself', async () => {
    const cues = [
      { ...createCue('audio', '1'), id: 'a1', name: 'Walk-in' },
      { ...createCue('audio', '2'), id: 'a2', name: 'Storm' }
    ] as Cue[]
    const fade = { ...createCue('fade', '3'), id: 'f1', targetCueIds: ['a1'] } as FadeCue
    await show([...cues, fade], fade)

    await press(word(on.container, 'Walk-in'))
    expect(listed()).toEqual([['2 Storm', false], ['1 Walk-in', true]])

    await press(button(on.container, '1Walk-in'))
    expect((useStore.getState().cues[2] as FadeCue).targetCueIds).toEqual([])
  })
})

describe('a fade saved before a cue could name several', () => {
  it('is rewritten in the list’s spelling only when its targets are edited, with the old field taken away', async () => {
    const audio = [
      { ...createCue('audio', '1'), id: 'a1', name: 'Walk-in' },
      { ...createCue('audio', '2'), id: 'a2', name: 'Storm' }
    ] as Cue[]
    const legacy = { ...createCue('fade', '3'), id: 'f1', targetCueIds: undefined, targetCueId: 'a1' } as FadeCue
    delete (legacy as Partial<FadeCue>).targetCueIds
    await show([...audio, legacy], legacy)

    // Read as a list of one, and not touched by being shown or by its list being opened.
    expect(said()).toMatch(/^Fade Walk-in to /)
    await press(word(on.container, 'Walk-in'))
    expect(useStore.getState().cues[2]).toBe(legacy)

    await press(button(on.container, '2Storm'))

    const edited = useStore.getState().cues[2] as FadeCue
    expect(edited.targetCueIds).toEqual(['a1', 'a2'])
    expect('targetCueId' in edited).toBe(false)
    expect(said()).toMatch(/^Fade Walk-in and Storm to /)
  })
})

// Several cues held at once: picked on the running order with Shift and Ctrl, and spoken of
// together in the cue panel. A word changed there is written to every held cue that has that
// fact, in the cue's own units, as one step to undo; numbers are handed out from a start by
// a step; one fade or one stop is made for all that are held; and a drag of several is one
// step to undo as well. (The plans themselves are held in utils/batchEdit.test.ts.)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { RunningOrder, movePresses } from './RunningOrder'
import { buildOrder } from './presses'
import { CuePanel } from './CuePanel'
import { useStore } from '../store'
import { createCue } from '../utils/cueDefaults'
import type { AudioCue, Cue, FadeCue, StopCue } from '../../../shared/cue'
import { button, field, has, key, plain, press, sentence, sentences, stage, type, word, type Stage } from '../../../test/cueHands'

vi.mock('../engine/audioEngineClient')

/** The running order and the cue panel beside it, as the Build room draws them. */
function Room() {
  const cues = useStore(s => s.cues)
  const order = buildOrder(cues)
  return <><RunningOrder order={order} /><CuePanel order={order} /></>
}

function cue(type: Cue['type'], id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, number: id, name: `Cue ${id}`, ...patch } as Cue
}

let on: Stage
// The store takes changes to the same cues inside one second as one step to undo, and keeps
// what it last saw between tests: the clock is the test's own, so a pause is a pause.
let clock = Date.UTC(2026, 0, 1)
const pause = (): void => { clock += 5000; vi.setSystemTime(clock) }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  pause()
  // jsdom lays nothing out: the row the hand is on is "scrolled to" by a method it lacks.
  Element.prototype.scrollIntoView = () => {}
  on = stage()
  act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
})

afterEach(() => {
  on.close()
  vi.useRealTimers()
  delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView
  act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
})

/** Puts a show in the store with nothing held and a clean history, and draws the room. */
async function show(cues: Cue[]): Promise<void> {
  act(() => useStore.setState({ cues, selectedId: null, selectedIds: [], selectionAnchorId: null, isDirty: false, past: [], future: [] }))
  await on.show(<Room />)
}

const row = (id: string): HTMLElement => on.container.querySelector<HTMLElement>(`.rd-press[data-press="${id}"]`)!
const panel = (): HTMLElement => on.container.querySelector<HTMLElement>('.rd-cue')!
const heldRows = (): string[] => [...on.container.querySelectorAll<HTMLElement>('.rd-press[data-sel="true"]')].map(entry => entry.dataset.press ?? '')
const stored = <T extends Cue = Cue>(id: string): T => useStore.getState().cues.find(entry => entry.id === id) as T
const numbers = (): string[] => useStore.getState().cues.map(entry => entry.number)
const history = (): number => useStore.getState().past.length
const undo = (): void => act(() => useStore.getState().undo())

/** A click on a row, with the keys held that make it take more than one. */
async function click(id: string, held: { shift?: boolean; ctrl?: boolean } = {}): Promise<void> {
  await act(async () => {
    row(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: held.shift === true, ctrlKey: held.ctrl === true }))
  })
}

/** Holds every row from one to another, as Shift does. */
async function hold(from: string, to: string): Promise<void> {
  await click(from)
  await click(to, { shift: true })
}

/** The line under the sentence that holds this text. */
function line(holding: string): HTMLElement {
  const found = [...panel().querySelectorAll<HTMLElement>('.rd-line')].filter(entry => plain(entry).includes(holding))
  if (found.length !== 1) throw new Error(`${found.length} lines hold "${holding}"`)
  return found[0]
}

/** Presses a word, types into the field it opens, and closes the word with Enter. */
async function retype(says: string, text: string, within: () => HTMLElement = panel): Promise<void> {
  await press(word(within(), says))
  await type(field(panel()), text)
  await key('Enter', field(panel()))
}

/** Takes one of the things the held cues can also do, from behind the quiet line when it is folded. */
async function offer(label: string): Promise<void> {
  if (!has(panel(), label)) await press(button(panel(), 'More they can do'))
  await press(button(panel(), label))
}

describe('picking several presses on the running order', () => {
  const waits = (): Cue[] => ['1', '2', '3', '4'].map(id => cue('wait', id))

  it('takes every row between two with Shift, and the panel speaks of them together', async () => {
    await show(waits())
    await click('1')
    expect(heldRows()).toEqual(['1'])
    expect(panel().classList.contains('rd-cue-several')).toBe(false)

    await click('3', { shift: true })

    expect(heldRows()).toEqual(['1', '2', '3'])
    expect(plain(panel().querySelector('.rd-cue-count'))).toBe('3 cues')
    expect(panel().dataset.several).toBe('3')
  })

  it('takes one row in, and lets it go again, with Ctrl', async () => {
    await show(waits())
    await click('1')
    await click('4', { ctrl: true })
    expect(heldRows()).toEqual(['1', '4'])
    expect(plain(panel().querySelector('.rd-cue-count'))).toBe('2 cues')

    await click('4', { ctrl: true })
    expect(heldRows()).toEqual(['1'])
    // One cue held is one cue's panel again, with its name to type over.
    expect(panel().querySelector('input[aria-label="Cue name"]')).not.toBeNull()
  })

  it('reaches one row further with Shift and an arrow, and a plain click holds one again', async () => {
    await show(waits())
    await click('2')
    await key('ArrowDown', on.container.querySelector('.rd-order')!)
    expect(heldRows()).toEqual(['3'])
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true })
    await act(async () => { on.container.querySelector('.rd-order')!.dispatchEvent(down) })
    expect(heldRows()).toEqual(['3', '4'])

    await click('1')
    expect(heldRows()).toEqual(['1'])
  })

  it('opens no press’s own timeline while several are held', async () => {
    const group = cue('group', 'g')
    await show([group, cue('wait', 'a', { parentId: 'g' }), cue('wait', 'b', { parentId: 'g' }), cue('wait', '2')])
    await click('g')
    expect(row('g').dataset.open).toBe('true')

    await click('2', { shift: true })
    expect(heldRows()).toEqual(['g', '2'])
    expect(row('g').dataset.open).toBe('false')
    expect(on.container.querySelector('.rd-tl')).toBeNull()
  })
})

describe('one word for all the held cues', () => {
  const mixed = (): Cue[] => [
    cue('audio', 'a1', { volume: 1, fadeInDuration: 0, fadeOutDuration: 0, preWait: 500 }),
    cue('wait', 'w1'),
    cue('audio', 'a2', { volume: 0.5, fadeInDuration: 0, fadeOutDuration: 3000 }),
    cue('wait', 'out')
  ]

  it('says where the cues agree, and where they do not says so in the word itself', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    expect(sentence(panel(), 'After each of them')).toBe(
      'After each of them, wait for GO. The 2 sounds play at their own levels, fading in over 0s and out over their own times.'
    )
    // One of them waits before it starts, so the line is there, and says they differ.
    expect(sentence(panel(), 'before it starts')).toBe('Each waits their own times before it starts.')
  })

  it('offers a sound’s words only when a sound is held', async () => {
    await show(mixed())
    await hold('w1', 'w1')
    await click('out', { ctrl: true })

    expect(sentences(panel())).toEqual(['After each of them, wait for GO.'])
  })

  it('writes a wait typed in seconds to every held cue, and leaves the rest of each as it was', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    await retype('their own times', '2')

    // The first word that says "their own times" is the fade out; the wait is its own line.
    expect(stored<AudioCue>('a1').fadeOutDuration).toBe(2000)
    expect(stored<AudioCue>('a2').fadeOutDuration).toBe(2000)
    expect(stored('w1')).toEqual(mixed()[1])
    expect(stored('out')).toEqual(mixed()[3])
    expect(stored<AudioCue>('a1').preWait).toBe(500)

    await retype('their own times', '1.5')
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).preWait).toBe(1500)
    expect(stored('out').preWait).toBe(0)
    expect(sentence(panel(), 'before it starts')).toBe('Each waits 1.5s before it starts.')
  })

  it('writes a level typed as a percentage to the sounds alone, and what follows each to them all', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    await retype('their own levels', '80')
    expect(stored<AudioCue>('a1').volume).toBe(0.8)
    expect(stored<AudioCue>('a2').volume).toBe(0.8)
    expect('volume' in stored('w1')).toBe(false)

    await press(word(panel(), 'wait for GO'))
    await press(button(panel(), 'start the next one when this ends'))
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).advance).toBe('on-end')
    expect(stored('out').advance).toBe('none')
    // They are still the held ones, however the rows have run together.
    expect(plain(panel().querySelector('.rd-cue-count'))).toBe('3 cues')
  })

  it('adds a wait after each as a line, and takes one undo to put every cue back', async () => {
    await show(mixed())
    await hold('a1', 'a2')
    expect(sentences(panel()).some(text => text.includes('after it is done'))).toBe(false)

    await offer('A wait after each')
    expect(sentence(panel(), 'after it is done')).toBe('Each waits 0s after it is done.')
    // The line alone has written nothing.
    expect(history()).toBe(0)

    await retype('0s', '4', () => line('after it is done'))
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).postWait).toBe(4000)
    expect(history()).toBe(1)

    undo()
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).postWait).toBe(0)
  })

  it('takes a number typed a key at a time as one step to undo', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    await press(word(panel(), 'their own levels'))
    // 5, then 55: each key is a level of its own on the way to the one that was meant.
    await type(field(panel()), '5')
    expect(stored<AudioCue>('a1').volume).toBe(0.05)
    await type(field(panel()), '55')
    expect(stored<AudioCue>('a1').volume).toBe(0.55)
    expect(stored<AudioCue>('a2').volume).toBe(0.55)
    expect(history()).toBe(1)

    undo()
    expect(stored<AudioCue>('a1').volume).toBe(1)
    expect(stored<AudioCue>('a2').volume).toBe(0.5)
  })

  it('keeps a change to another word as a step of its own', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    await retype('their own levels', '80')
    await retype('0s', '1')
    expect(history()).toBe(2)

    undo()
    expect(stored<AudioCue>('a1').fadeInDuration).toBe(0)
    expect(stored<AudioCue>('a1').volume).toBe(0.8)
  })

  it('colours them all with one swatch, skips them all with the eye, and each is one step', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    await press(button(panel(), 'blue'))
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).colorLabel).toBe('blue')
    expect(stored('out').colorLabel).toBe('none')

    pause()
    await press(button(panel(), 'Skip these tonight'))
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).isArmed).toBe(false)
    expect(stored('out').isArmed).toBe(true)
    // The same button is now the way back.
    expect(has(panel(), 'Put these back in the show')).toBe(true)
    expect(history()).toBe(2)

    undo()
    for (const id of ['a1', 'w1', 'a2']) expect(stored(id).isArmed).toBe(true)
    expect(stored('a1').colorLabel).toBe('blue')
  })
})

describe('new numbers for the held cues', () => {
  const waits = (): Cue[] => ['1', '2', '3', '4'].map(id => cue('wait', id))

  async function open(): Promise<void> {
    await show(waits())
    await hold('1', '3')
    await offer('New numbers')
  }

  it('starts from the first held cue’s own number, in ones, and writes nothing until it is asked', async () => {
    await open()
    expect(sentence(panel(), 'Numbered from')).toBe('Numbered from 1 in steps of 1. Renumber')
    expect(history()).toBe(0)
  })

  it('numbers them from a start by a step, in the decimals the step is written in, as one step to undo', async () => {
    await open()
    await retype('1', '10')
    // Both words read 1 until the first is changed; the step is the one that still does.
    await retype('1', '0.5')
    await press(button(panel(), 'Renumber'))

    expect(numbers()).toEqual(['10', '10.5', '11', '4'])
    expect(history()).toBe(1)
    undo()
    expect(numbers()).toEqual(['1', '2', '3', '4'])
  })

  it('refuses a number another cue keeps, says which cue has it, and changes nothing', async () => {
    await open()
    await retype('1', '2')

    // It is said as soon as it is typed, and the button will not be pressed.
    expect(plain(panel().querySelector('.rd-warn'))).toBe('Cue 4 is already called that')
    expect(button(panel(), 'Renumber').disabled).toBe(true)
    await press(button(panel(), 'Renumber'))
    expect(numbers()).toEqual(['1', '2', '3', '4'])
    expect(history()).toBe(0)

    // The refusal was of that plan: it goes when the plan is changed.
    await retype('2', '20')
    expect(panel().querySelector('.rd-warn')).toBeNull()
    await press(button(panel(), 'Renumber'))
    expect(numbers()).toEqual(['20', '21', '22', '4'])
  })
})

describe('a fade or a stop for the held cues', () => {
  const mixed = (): Cue[] => [
    cue('audio', 'a1', { name: 'Rain' }),
    cue('audio', 'a2', { name: 'Wind' }),
    cue('wait', 'w1', { name: 'Hold' }),
    cue('wait', 'w2', { name: 'After' })
  ]

  it('makes one fade aimed at every held cue that can be faded, after the last of them', async () => {
    await show(mixed())
    await hold('a1', 'w1')

    await press(button(panel(), 'Fade them out later'))

    const made = useStore.getState().cues.find(entry => entry.type === 'fade') as FadeCue
    expect(made.name).toBe('Fade out 2 cues')
    expect(made.targetCueIds).toEqual(['a1', 'a2'])
    // After the sound it fades last, in front of the wait that was held with them.
    expect(useStore.getState().cues.map(entry => entry.id)).toEqual(['a1', 'a2', made.id, 'w1', 'w2'])
    // The new cue is the one held, and it was one edit.
    expect(useStore.getState().selectedIds).toEqual([made.id])
    expect(history()).toBe(1)
    undo()
    expect(useStore.getState().cues.map(entry => entry.id)).toEqual(['a1', 'a2', 'w1', 'w2'])
  })

  it('makes one stop aimed at every held cue', async () => {
    await show(mixed())
    await hold('a2', 'w1')

    await press(button(panel(), 'Stop them later'))

    const made = useStore.getState().cues.find(entry => entry.type === 'stop') as StopCue
    expect(made.name).toBe('Stop 2 cues')
    expect(made.targetCueIds).toEqual(['a2', 'w1'])
    expect(useStore.getState().cues.map(entry => entry.id)).toEqual(['a1', 'a2', 'w1', made.id, 'w2'])
  })

  it('offers no fade for cues that have nothing to fade', async () => {
    await show(mixed())
    await hold('w1', 'w2')

    expect(has(panel(), 'Fade them out later')).toBe(false)
    expect(has(panel(), 'Stop them later')).toBe(true)
  })

  it('duplicates them and deletes them together from the panel’s head', async () => {
    await show(mixed())
    await hold('a1', 'a2')

    await press(button(panel(), 'Duplicate them'))
    expect(useStore.getState().cues.map(entry => entry.name)).toEqual(['Rain', 'Rain', 'Wind', 'Wind', 'Hold', 'After'])
    expect(history()).toBe(1)
    // The copies are the ones held now.
    expect(plain(panel().querySelector('.rd-cue-count'))).toBe('2 cues')

    await press(button(panel(), 'Delete them'))
    expect(useStore.getState().cues.map(entry => entry.name)).toEqual(['Rain', 'Wind', 'Hold', 'After'])
    expect(history()).toBe(2)
  })
})

describe('moving presses by hand', () => {
  const ids = (): string[] => useStore.getState().cues.map(entry => entry.id)
  const presses = () => buildOrder(useStore.getState().cues).presses
  const seed = (cues: Cue[]): void => act(() => useStore.setState({ cues, isDirty: false, past: [], future: [] }))

  it('moves several held presses in the order they stand in, as one step to undo', () => {
    seed(['1', '2', '3', '4'].map(id => cue('wait', id)))
    const [first, , third, fourth] = presses()

    act(() => movePresses([third, fourth], first))

    expect(ids()).toEqual(['3', '4', '1', '2'])
    expect(history()).toBe(1)
    undo()
    expect(ids()).toEqual(['1', '2', '3', '4'])
  })

  it('moves a press that runs on into the next cue with that cue, as one step to undo', () => {
    seed([cue('wait', '1', { advance: 'on-start' }), cue('wait', '2'), cue('wait', '3')])
    const [chained] = presses()
    expect(chained.chain.map(entry => entry.id)).toEqual(['1', '2'])

    act(() => movePresses([chained], null))

    expect(ids()).toEqual(['3', '1', '2'])
    expect(history()).toBe(1)
    undo()
    expect(ids()).toEqual(['1', '2', '3'])
  })

  it('takes a group with everything inside it, and leaves the history alone when nothing moved', () => {
    seed([cue('wait', '1'), cue('group', 'g'), cue('wait', 'a', { parentId: 'g' }), cue('wait', 'b', { parentId: 'g' })])
    const [wait, group] = presses()

    act(() => movePresses([group], wait))
    expect(ids()).toEqual(['g', 'a', 'b', '1'])
    expect(stored('a').parentId).toBe('g')
    expect(history()).toBe(1)

    // Let go where it already is: no edit, and nothing new to undo.
    act(() => movePresses([presses()[1]], null))
    expect(ids()).toEqual(['g', 'a', 'b', '1'])
    expect(history()).toBe(1)
  })
})

// The cue panel's shape: the cue said in a sentence, then only what this cue does beyond a
// new one, each as a sentence that can be taken away again. Nothing is on the page for a
// thing the cue does not do, and nothing is asked that only one kind of cue in one kind of
// group would ever use.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { useStore } from '../store'
import { createCue } from '../utils/cueDefaults'
import type { Cue, GroupCue } from '../../../shared/cue'
import { button, field, has, Panel, press, sentences, stage, type, word, type Stage } from '../../../test/cueHands'

function cue(type: Cue['type'], patch: Partial<Cue> = {}): Cue {
  return { ...createCue(type), ...patch } as Cue
}

describe('the cue panel', () => {
  let on: Stage

  beforeEach(() => { on = stage() })
  afterEach(() => {
    on.close()
    useStore.setState({ cues: [], selectedId: null, selectedIds: [] })
  })

  async function show(cues: Cue[], selected: Cue, alsoSelected: Cue[] = []): Promise<void> {
    useStore.setState({ cues, selectedId: selected.id, selectedIds: [selected.id, ...alsoSelected.map(entry => entry.id)] })
    await on.show(<Panel />)
  }

  const stored = (id: string): Cue => useStore.getState().cues.find(entry => entry.id === id)!
  const said = (): string => sentences(on.container)[0]

  /** Types into one of the head's fields and leaves it, which is when it is kept. */
  async function retype(label: string, text: string): Promise<void> {
    const input = on.container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
    await act(async () => { input.focus() })
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { input.blur() })
  }

  it('says a plain cue in one sentence, and keeps what it could also do behind one quiet line', async () => {
    const stop = cue('stop')
    await show([stop], stop)

    expect(sentences(on.container)).toEqual(['Stop everything at once. Then wait for GO.'])
    expect(has(on.container, 'How else it is fired')).toBe(true)
    expect(has(on.container, 'A time of day')).toBe(false)
  })

  it('draws nothing but a mark when no cue is chosen', async () => {
    const stop = cue('stop')
    useStore.setState({ cues: [stop], selectedId: null, selectedIds: [] })
    await on.show(<Panel />)

    expect(sentences(on.container)).toEqual([])
    expect(on.container.querySelector('input')).toBeNull()
  })

  // ── A delay: the cue's own wait, or its place on a timeline ──

  it('has no delay in the sentence until one is added, and writes the one added as the cue’s own wait', async () => {
    const stop = cue('stop')
    await show([stop], stop)
    expect(said()).not.toContain('After')

    await press(on.container.querySelector<HTMLElement>('.rd-tok-add')!)
    await press(button(on.container, 'A delay first'))
    await type(field(on.container), '1.5')

    expect(stored(stop.id)).toMatchObject({ preWait: 1500, timelineOffset: 0 })
    expect(said()).toBe('After 1.5s, stop everything at once. Then wait for GO.')
  })

  it('says a cue’s place on a timeline as its delay, in seconds, and writes it there', async () => {
    const group = cue('group', { mode: 'timeline' } as Partial<GroupCue>)
    const child = cue('stop', { parentId: group.id, timelineOffset: 2500 })
    await show([group, child], child)

    // Inside a group nothing follows it of its own accord, so the sentence ends there.
    expect(said()).toBe('After 2.5s, stop everything at once.')

    await press(word(on.container, '2.5s'))
    expect(field(on.container).value).toBe('2.5')
    await type(field(on.container), '4')

    expect(stored(child.id)).toMatchObject({ timelineOffset: 4000, preWait: 0 })
  })

  it('shows a wait of its own that an older show left on a timeline cue, so it can be seen and taken away', async () => {
    const group = cue('group', { mode: 'timeline' } as Partial<GroupCue>)
    const child = cue('stop', { parentId: group.id, timelineOffset: 2500, preWait: 500 })
    await show([group, child], child)

    expect(sentences(on.container)).toContain('From its place on the timeline, it waits 0.5s more before it starts.')

    await press(button(on.container, 'No wait of its own'))
    expect(stored(child.id)).toMatchObject({ preWait: 0, timelineOffset: 2500 })
    expect(on.container.textContent).not.toContain('From its place on the timeline')
  })

  it('says nothing about a timeline for a cue that is not on one', async () => {
    const loose = cue('stop', { preWait: 500 })
    await show([loose], loose)

    expect(said()).toBe('After 0.5s, stop everything at once. Then wait for GO.')
    expect(on.container.textContent).not.toContain('timeline')
  })

  // ── Only what differs from a new cue is on the page, with the way back ──

  it('says only what the cue does beyond a new one, and each can be taken away again', async () => {
    const fresh = cue('stop')
    await show([fresh], fresh)
    expect(on.container.querySelectorAll('.rd-drop')).toHaveLength(0)

    const changed = cue('stop', { advance: 'on-end', postWait: 500, refire: 'restart' })
    await show([changed], changed)
    expect(sentences(on.container).slice(1)).toEqual([
      'If it is fired again while it is running, it starts again.',
      'After it ends, wait 0.5s before the next one.'
    ])

    await press(button(on.container, 'No wait after it'))
    expect(stored(changed.id).postWait).toBe(0)
    await press(button(on.container, 'Leave it running when it is fired again'))
    expect(stored(changed.id).refire).toBe('ignore')

    expect(sentences(on.container)).toEqual(['Stop everything at once. Then start the next one when this ends.'])
    expect(on.container.querySelectorAll('.rd-drop')).toHaveLength(0)
  })

  it('offers a wait after the cue only where something is waiting for it to end', async () => {
    const stop = cue('stop')
    await show([stop], stop)
    await press(button(on.container, 'How else it is fired'))
    expect(has(on.container, 'A wait after it')).toBe(false)

    const follows = cue('stop', { advance: 'on-end' })
    await show([follows], follows)
    await press(button(on.container, 'How else it is fired'))
    expect(has(on.container, 'A wait after it')).toBe(true)
  })

  it('offers no way of firing a memo, which does nothing when it is fired', async () => {
    const memo = cue('memo')
    await show([memo], memo)

    expect(sentences(on.container)).toEqual([])
    expect(has(on.container, 'How else it is fired')).toBe(false)
  })

  // ── The head: what every cue has ──

  it('keeps a new number and a new name when their fields are left', async () => {
    const stop = cue('stop', { number: '7', name: 'Blackout' })
    await show([stop], stop)

    await retype('Cue number', '7.5')
    await retype('Cue name', 'Blackout, fast')

    expect(stored(stop.id)).toMatchObject({ number: '7.5', name: 'Blackout, fast' })
  })

  it('skips a cue for tonight and puts it back, saying which the press will do', async () => {
    const stop = cue('stop')
    await show([stop], stop)

    await press(button(on.container, 'Skip this cue tonight'))
    expect(stored(stop.id).isArmed).toBe(false)

    await press(button(on.container, 'Put this cue back in the show'))
    expect(stored(stop.id).isArmed).toBe(true)
  })

  it('colours every chosen cue when the one on the page is among them, and only it otherwise', async () => {
    const first = cue('stop')
    const second = cue('stop')
    const third = cue('stop')
    await show([first, second, third], first, [second])

    await press(button(on.container, 'red'))

    expect(stored(first.id).colorLabel).toBe('red')
    expect(stored(second.id).colorLabel).toBe('red')
    expect(stored(third.id).colorLabel).toBe('none')
  })

  it('deletes the cue from its head', async () => {
    const first = cue('stop')
    const second = cue('wait')
    await show([first, second], first)

    await press(button(on.container, 'Delete'))

    expect(useStore.getState().cues.map(entry => entry.id)).toEqual([second.id])
  })

  it('keeps the note typed under the sentence when it is left', async () => {
    const stop = cue('stop')
    await show([stop], stop)
    const note = on.container.querySelector<HTMLTextAreaElement>('textarea.rd-gowhen')!
    expect(note.placeholder).toBe('Go when…')

    await act(async () => { note.focus() })
    await type(note, 'the door slams')
    await act(async () => { note.blur() })

    expect(stored(stop.id).notes).toBe('the door slams')
  })

  // ── A press that does several things ──

  it('reads a press that sets several things going as a paragraph, each one changed where it stands', async () => {
    const head = cue('stop', { number: '1', name: 'Clear', advance: 'on-start' })
    const also = cue('wait', { number: '2', name: 'Hold', duration: 2000 })
    await show([head, also], head)

    expect(sentences(on.container)).toEqual([
      'Stop everything at once. Then start the next one too.',
      'Wait 2s. Then wait for GO.'
    ])

    await press(word(on.container, '2s'))
    await type(field(on.container), '3')
    expect(stored(also.id).duration).toBe(3000)

    await press(button(on.container, 'Open this one'))
    expect(useStore.getState().selectedId).toBe(also.id)
  })


  // ── A group's cues, picked up by their names ──

  it('puts a group\'s cues in another order when one is picked up by its name and let go on another, as one undo', async () => {
    const group = cue('group', { number: '1', name: 'Storm' })
    const kids = ['Rain', 'Wind', 'Thunder'].map((name, at) => cue('wait', { number: String(at + 2), name, parentId: group.id }))
    await show([group, ...kids], group)
    const names = (): string[] => [...on.container.querySelectorAll('.rd-para-name')].map(el => el.textContent ?? '')
    expect(names()).toEqual(['Rain', 'Wind', 'Thunder'])

    const data = new Map<string, string>()
    const carrying = {
      get types() { return [...data.keys()] }, setData: (k: string, v: string) => { data.set(k, v) },
      getData: (k: string) => data.get(k) ?? '', effectAllowed: 'all', dropEffect: 'none', files: []
    }
    const fire = (el: Element, kind: string): void => {
      const event = new Event(kind, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: carrying })
      act(() => { el.dispatchEvent(event) })
    }
    const name = (at: number): Element => on.container.querySelectorAll('.rd-para-name')[at]
    const item = (at: number): Element => on.container.querySelectorAll('.rd-para-item')[at]

    fire(name(2), 'dragstart')
    fire(item(0), 'dragover')
    expect(item(0).getAttribute('data-drop')).toBe('true')
    fire(item(0), 'drop')
    fire(name(2), 'dragend')
    expect(names()).toEqual(['Thunder', 'Rain', 'Wind'])
    expect(on.container.querySelector('[data-drop="true"]')).toBeNull()

    // Let go on the foot of the list, it goes last in the group.
    data.clear()
    fire(name(0), 'dragstart')
    fire(on.container.querySelector('.rd-para')!, 'dragover')
    fire(on.container.querySelector('.rd-para')!, 'drop')
    expect(names()).toEqual(['Rain', 'Wind', 'Thunder'])

    act(() => useStore.getState().undo())
    expect(names()).toEqual(['Thunder', 'Rain', 'Wind'])
  })
})

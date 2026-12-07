// What every cue's sentence is built from. A cue is said the same way whatever kind it is:
// "After 2s, play Rain. Then wait for GO." The delay opens the sentence only when there is
// one, what happens next closes it only for a cue GO can reach, and a clause the sentence
// does not have yet is offered by one quiet plus.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Cue, CueType } from '../../../../shared/cue'
import { createCue } from '../../utils/cueDefaults'
import { useStore } from '../../store'
import { ADVANCE, useKit, type Clause } from './kit'

function cue(type: CueType, id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, name: id, ...patch } as Cue
}

let container: HTMLDivElement
let root: Root
/** What the kit names a fade's or a stop's cues as, read off the last draw. */
let named: (ids: string[]) => string = () => ''

/** A sentence written the way a cue type's module writes one. */
function Sentence({ id, sub = false, clauses = [] }: { id: string; sub?: boolean; clauses?: Clause[] }) {
  const cues = useStore(s => s.cues)
  const kit = useKit(cues.find(entry => entry.id === id)!, cues, sub)
  named = kit.targetName
  return <p className={kit.className}>{kit.wait}{kit.lead('Play')} it.{kit.then}{kit.more([...clauses, kit.delayClause])}</p>
}

const show = (cues: Cue[], id = cues[0].id, more: { sub?: boolean; clauses?: Clause[] } = {}): void => {
  useStore.setState({ cues })
  act(() => { root.render(<Sentence id={id} {...more} />) })
}
const stored = (id: string): Cue => useStore.getState().cues.find(entry => entry.id === id)!
/** The sentence as it reads, without the editor an open word has hanging under it. */
function reads(): string {
  const copy = container.querySelector('p')!.cloneNode(true) as Element
  for (const pop of copy.querySelectorAll('.rd-tok-pop')) pop.remove()
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
}
const words = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.rd-tok')]
const word = (says: string): HTMLElement => words().find(entry => entry.textContent === says)!
const plus = (): HTMLElement | undefined => words().find(entry => entry.title === 'Add')
const click = (target: Element): void => act(() => { (target as HTMLElement).click() })
const offered = (): string[] => [...container.querySelectorAll('.rd-tok-pop .rd-pick button')].map(entry => entry.textContent ?? '')
const choose = (says: string): void => click([...container.querySelectorAll('.rd-tok-pop .rd-pick button')].find(entry => entry.textContent === says)!)
function type(text: string): void {
  const input = container.querySelector<HTMLInputElement>('.rd-tok-pop input')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setValue.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('how a sentence ends', () => {
  it('says what happens next for a cue GO can reach', () => {
    show([cue('audio', 'rain')])
    expect(reads()).toBe('Play it. Then wait for GO.')
    show([cue('audio', 'rain', { advance: 'on-start' })])
    expect(reads()).toBe('Play it. Then start the next one too.')
    show([cue('audio', 'rain', { advance: 'on-end' })])
    expect(reads()).toBe('Play it. Then start the next one when this ends.')
  })

  it('offers the three things a cue can do next, and writes the one chosen', () => {
    show([cue('audio', 'rain')])
    click(word('wait for GO'))
    expect(offered()).toEqual(ADVANCE.map(entry => entry.label))
    expect(offered()).toEqual(['wait for GO', 'start the next one too', 'start the next one when this ends'])
    choose('start the next one when this ends')
    expect(stored('rain').advance).toBe('on-end')
    // Chosen is done: the word closes on the choice.
    expect(container.querySelector('.rd-tok-pop')).toBeNull()
    expect(reads()).toBe('Play it. Then start the next one when this ends.')
  })

  it('says nothing about what happens next for a cue inside a group: the group decides', () => {
    show([cue('group', 'storm'), cue('audio', 'rain', { parentId: 'storm' })], 'rain')
    expect(reads()).toBe('Play it.')
  })
})

describe('how a sentence begins', () => {
  it('begins with the cue’s delay when it has one, and the next word loses its capital', () => {
    show([cue('audio', 'rain', { preWait: 2000 })])
    expect(reads()).toBe('After 2s, play it. Then wait for GO.')
  })

  it('offers "A delay first" behind the plus when it has none, and opens it to be typed', () => {
    show([cue('audio', 'rain')])
    expect(reads()).not.toContain('After')
    click(plus()!)
    expect(offered()).toEqual(['A delay first'])
    choose('A delay first')
    expect(reads()).toBe('After 0s, play it. Then wait for GO.')
    expect(document.activeElement).toBe(container.querySelector('.rd-tok-pop input'))
    type('1.5')
    expect(stored('rain').preWait).toBe(1500)
    expect(reads()).toBe('After 1.5s, play it. Then wait for GO.')
  })

  it('takes the offer away once the sentence has its delay', () => {
    show([cue('audio', 'rain', { preWait: 500 })])
    expect(plus()).toBeUndefined()
  })

  it('writes a typed delay in whole milliseconds', () => {
    show([cue('audio', 'rain', { preWait: 1000 })])
    click(word('1s'))
    type('0.3335')
    expect(stored('rain').preWait).toBe(334)
  })

  it('reads and writes where the cue sits on its group’s clock, for a cue on a timeline', () => {
    show([cue('group', 'storm', { mode: 'timeline' }), cue('audio', 'rain', { parentId: 'storm', timelineOffset: 4000, preWait: 0 })], 'rain')
    expect(reads()).toBe('After 4s, play it.')
    click(word('4s'))
    type('6')
    expect(stored('rain').timelineOffset).toBe(6000)
    expect(stored('rain').preWait).toBe(0)
  })

  it('uses the cue’s own wait in any other kind of group', () => {
    show([cue('group', 'storm', { mode: 'sequence' }), cue('audio', 'rain', { parentId: 'storm', timelineOffset: 4000, preWait: 1000 })], 'rain')
    expect(reads()).toBe('After 1s, play it.')
    click(word('1s'))
    type('2')
    expect(stored('rain')).toMatchObject({ preWait: 2000, timelineOffset: 4000 })
  })
})

describe('the quiet plus', () => {
  const clauses: Clause[] = [
    { id: 'fade', label: 'A fade in', present: false },
    { id: 'loop', label: 'Loops', present: true },
    { id: 'level', label: 'A level', present: false }
  ]

  it('offers only the clauses the sentence does not have', () => {
    show([cue('audio', 'rain')], 'rain', { clauses })
    click(plus()!)
    expect(offered()).toEqual(['A fade in', 'A level', 'A delay first'])
  })

  it('is not there at all when the sentence has every clause it could', () => {
    show([cue('audio', 'rain', { preWait: 500 })], 'rain', { clauses: clauses.map(clause => ({ ...clause, present: true })) })
    expect(plus()).toBeUndefined()
  })
})

describe('the sentence under another', () => {
  it('is marked as one, so it is set smaller', () => {
    show([cue('audio', 'rain')], 'rain', { sub: true })
    expect(container.querySelector('p')?.className).toBe('rd-sentence rd-sentence-sub')
    show([cue('audio', 'rain')])
    expect(container.querySelector('p')?.className).toBe('rd-sentence')
  })
})

describe('naming the cues a fade or a stop points at', () => {
  beforeEach(() => show([
    cue('fade', 'fade'),
    cue('audio', 'a', { name: 'Rain', number: '1' }),
    cue('audio', 'b', { name: '', number: '2' }),
    cue('audio', 'c', { name: 'Thunder', number: '3' })
  ]))

  it('asks for one when there are none', () => {
    expect(named([])).toBe('choose a cue')
  })

  it('names a cue by its name, or by its number when it has no name', () => {
    expect(named(['a'])).toBe('Rain')
    expect(named(['b'])).toBe('2')
  })

  it('names the first and counts the rest', () => {
    expect(named(['a', 'c'])).toBe('Rain +1')
    expect(named(['c', 'a', 'b'])).toBe('Thunder +2')
  })

  it('says a cue that is no longer in the show is missing', () => {
    expect(named(['deleted'])).toBe('a missing cue')
    expect(named(['deleted', 'a'])).toBe('a missing cue +1')
  })
})

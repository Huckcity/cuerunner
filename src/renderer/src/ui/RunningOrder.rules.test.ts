// Two rules the running order keeps that are not on the page until something is done: the
// number a cue is given when it is added part-way down the show, and whether a press is the
// one that is going. (What the rows show is RunningOrder.test.tsx's.)
import { describe, expect, it } from 'vitest'
import type { Cue, CueType } from '../../../shared/cue'
import type { RunningCue } from '../store'
import { createCue } from '../utils/cueDefaults'
import { buildOrder } from './presses'
import { numberAfter, runningIn } from './RunningOrder'

/** A cue whose id says where it is, numbered as the prompt book has it. */
function cue(id: string, number: string, patch: Record<string, unknown> = {}, type: CueType = 'audio'): Cue {
  return { ...createCue(type, number), id, number, ...patch } as Cue
}
const show = (...numbers: string[]): Cue[] => numbers.map((number, index) => cue(`c${index}`, number))

describe('the number a cue added part-way down the show is given', () => {
  it('sits half-way between two whole numbers, as a late cue is written into a prompt book', () => {
    expect(numberAfter(show('14', '15'), 'c0')).toBe('14.5')
    expect(numberAfter(show('1', '2', '3'), 'c1')).toBe('2.5')
  })

  it('carries on a run of points: 8.3 after 8.2, 2.26 after 2.25', () => {
    expect(numberAfter(show('8.1', '8.2', '9'), 'c1')).toBe('8.3')
    expect(numberAfter(show('2.25', '3'), 'c0')).toBe('2.26')
    // Not 1.2000000000000002.
    expect(numberAfter(show('1.1', '2'), 'c0')).toBe('1.2')
  })

  it('goes between two points that are next to each other', () => {
    expect(numberAfter(show('8.2', '8.3'), 'c0')).toBe('8.25')
    // 8.9 and a tenth is the 9 that is already there.
    expect(numberAfter(show('8.9', '9'), 'c0')).toBe('8.95')
  })

  it('leaves the number to the app at the end of the show, and with nothing chosen', () => {
    expect(numberAfter(show('1', '2'), 'c1')).toBeUndefined()
    expect(numberAfter(show('1', '2'), null)).toBeUndefined()
    expect(numberAfter(show('1', '2'), 'gone')).toBeUndefined()
    expect(numberAfter([], null)).toBeUndefined()
  })

  it('looks past a neighbour whose number is not a number', () => {
    expect(numberAfter(show('3', 'A', '4'), 'c1')).toBe('3.5')
    expect(numberAfter(show('3', 'A', 'B', '4'), 'c0')).toBe('3.5')
    // Nothing numbered follows: the app's next number stands.
    expect(numberAfter(show('3', 'A', 'B'), 'c0')).toBeUndefined()
    expect(numberAfter(show('A', 'B'), 'c0')).toBeUndefined()
  })

  it('goes under the first numbered cue, so 1 is still 1', () => {
    const cues = [cue('h', '', {}, 'memo'), cue('first', '1')]
    expect(numberAfter(cues, 'h')).toBe('0.5')
  })

  it('counts from the end of a group it is added after, where the new cue lands', () => {
    const cues = [
      cue('g', '1', {}, 'group'), cue('in1', '1.1', { parentId: 'g' }), cue('in2', '1.2', { parentId: 'g' }),
      cue('next', '2')
    ]
    expect(numberAfter(cues, 'g')).toBe('1.3')
    // A group inside the group is still inside it.
    const nested = [
      cue('g', '1', {}, 'group'), cue('inner', '1.1', { parentId: 'g' }, 'group'), cue('deep', '1.4', { parentId: 'inner' }),
      cue('next', '2')
    ]
    expect(numberAfter(nested, 'g')).toBe('1.5')
  })

  it('never gives a number the show already has, or one between cues that count the wrong way', () => {
    expect(numberAfter([cue('a', '14'), cue('b', '15'), cue('c', '14.5')], 'a')).toBeUndefined()
    expect(numberAfter(show('15', '14'), 'c0')).toBeUndefined()
    expect(numberAfter(show('7', '7'), 'c0')).toBeUndefined()
  })
})

describe('whether a press is the one that is going', () => {
  const going = (...ids: string[]): Map<string, RunningCue> => new Map(ids.map(id => [id, {} as RunningCue]))
  const cues = [
    cue('a', '1', { advance: 'on-start' }), cue('b', '2'),
    cue('g', '3', {}, 'group'), cue('child', '3.1', { parentId: 'g' }),
    cue('d', '4')
  ]
  const order = buildOrder(cues)
  const press = (id: string) => order.presses.find(entry => entry.id === id)!

  it('is going while the cue GO fired is', () => {
    expect(runningIn(press('a'), going('a'))).toBe(true)
  })

  it('is going while a cue it handed on to is, after its own first cue has ended', () => {
    expect(runningIn(press('a'), going('b'))).toBe(true)
  })

  it('is going while something inside its group is', () => {
    expect(runningIn(press('g'), going('child'))).toBe(true)
  })

  it('is not going for another press’s cue, or when nothing is', () => {
    expect(runningIn(press('a'), going('d', 'child'))).toBe(false)
    expect(runningIn(press('d'), going())).toBe(false)
  })
})

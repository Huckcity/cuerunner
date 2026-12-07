// Moving cues by the hand: into a group, out of one, to another place inside it, and a whole
// press with what it runs on into. Wherever a move starts and ends it is one step to undo, and a
// cue let go on itself or inside itself goes nowhere.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useStore } from '../store'
import { createCue } from '../utils/cueDefaults'
import type { Cue } from '../../../shared/cue'
import { canLand, carry, movable, moveCues, placeOf } from './moves'

function cue(type: Cue['type'], id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, name: id, ...patch } as Cue
}

/** The show as a line: a child is written inside its group's brackets. */
function shape(): string {
  const cues = useStore.getState().cues
  const say = (parentId: string | null): string => cues
    .filter(c => c.parentId === parentId)
    .map(c => c.type === 'group' ? `${c.id}[${say(c.id)}]` : c.id)
    .join(' ')
  return say(null)
}

function show(cues: Cue[]): void {
  useStore.setState({ cues, selectedId: null, selectedIds: [], isDirty: false, past: [], future: [] })
}

beforeEach(() => {
  useStore.getState().loadWorkspace([], 'Untitled', null)
  show([
    cue('wait', 'a'),
    cue('group', 'g'), cue('wait', 'g1', { parentId: 'g' }), cue('wait', 'g2', { parentId: 'g' }), cue('wait', 'g3', { parentId: 'g' }),
    cue('wait', 'b'),
    cue('group', 'h'), cue('wait', 'h1', { parentId: 'h' })
  ])
})

afterEach(() => carry([]))

describe('moving cues by the hand', () => {
  it('puts a loose cue inside a group, at its end', () => {
    expect(moveCues(['a'], { parentId: 'g', beforeId: null })).toBe(true)
    expect(shape()).toBe('g[g1 g2 g3 a] b h[h1]')
  })

  it('puts a loose cue inside a group in front of one of its cues', () => {
    moveCues(['b'], { parentId: 'g', beforeId: 'g2' })
    expect(shape()).toBe('a g[g1 b g2 g3] h[h1]')
  })

  it('takes a cue out of its group, in front of a press or at the end of the show', () => {
    moveCues(['g2'], { parentId: null, beforeId: 'a' })
    expect(shape()).toBe('g2 a g[g1 g3] b h[h1]')
    moveCues(['g3'], { parentId: null, beforeId: null })
    expect(shape()).toBe('g2 a g[g1] b h[h1] g3')
  })

  it('puts a group\'s cues in another order', () => {
    moveCues(['g3'], { parentId: 'g', beforeId: 'g1' })
    expect(shape()).toBe('a g[g3 g1 g2] b h[h1]')
    moveCues(['g3'], { parentId: 'g', beforeId: null })
    expect(shape()).toBe('a g[g1 g2 g3] b h[h1]')
  })

  it('moves a cue from one group into another', () => {
    moveCues(['g1'], { parentId: 'h', beforeId: 'h1' })
    expect(shape()).toBe('a g[g2 g3] b h[g1 h1]')
  })

  it('moves a group into another with everything inside it', () => {
    moveCues(['h'], { parentId: 'g', beforeId: 'g2' })
    expect(shape()).toBe('a g[g1 h[h1] g2 g3] b')
  })

  it('moves several in the order they stand in, as one step to undo', () => {
    moveCues(['b', 'a'], { parentId: 'g', beforeId: 'g3' })
    expect(shape()).toBe('g[g1 g2 a b g3] h[h1]')
    expect(useStore.getState().past).toHaveLength(1)
    useStore.getState().undo()
    expect(shape()).toBe('a g[g1 g2 g3] b h[h1]')
  })

  it('goes nowhere when let go on itself, inside itself, or where it already is', () => {
    expect(moveCues(['g'], { parentId: 'g', beforeId: null })).toBe(false)
    expect(moveCues(['g'], { parentId: null, beforeId: 'g2' })).toBe(false)
    expect(moveCues(['g2'], { parentId: 'g', beforeId: 'g2' })).toBe(false)
    expect(moveCues(['g3'], { parentId: 'g', beforeId: null })).toBe(false)
    expect(moveCues(['a'], { parentId: 'b', beforeId: null })).toBe(false)
    expect(shape()).toBe('a g[g1 g2 g3] b h[h1]')
    expect(useStore.getState().past).toHaveLength(0)
  })

  it('does not move a cue twice when its group is moved with it', () => {
    expect(movable(useStore.getState().cues, ['g1', 'g'], { parentId: null, beforeId: null })).toEqual(['g'])
  })

  it('reads a spot as a place, and refuses one inside what is carried', () => {
    const cues = useStore.getState().cues
    expect(placeOf({ kind: 'child', id: 'g2' }, cues)).toEqual({ parentId: 'g', beforeId: 'g2' })
    expect(placeOf({ kind: 'into', id: 'h' }, cues)).toEqual({ parentId: 'h', beforeId: null })
    carry(['g'])
    expect(canLand({ kind: 'child', id: 'g2' }, cues)).toBe(false)
    expect(canLand({ kind: 'into', id: 'h' }, cues)).toBe(true)
  })
})

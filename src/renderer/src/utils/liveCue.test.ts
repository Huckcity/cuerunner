// What counts as "playing" to the booth: the outermost runs, oldest first.
import { describe, it, expect } from 'vitest'
import { liveCue, outermostRuns } from './liveCue'
import { createCue } from './cueDefaults'
import type { Cue } from '../../../shared/cue'

function cue(type: Cue['type'], number: string, name: string, patch: Partial<Cue> = {}): Cue {
  return { ...createCue(type), number, name, ...patch } as Cue
}

function running(entries: Array<[string, number]>): Map<string, { cueId: string; startedAt: number }> {
  return new Map(entries.map(([cueId, startedAt]) => [cueId, { cueId, startedAt }]))
}

describe('outermostRuns', () => {
  it('keeps a running group and leaves its running children inside it', () => {
    const group = cue('group', '2', 'Act 1')
    const child = cue('wait', '3', 'Count 8', { parentId: group.id })
    const solo = cue('audio', '1', 'Walk-in')
    const runs = outermostRuns([solo, group, child], running([[child.id, 30], [group.id, 20], [solo.id, 10]]))
    expect(runs.map(r => r.cue.name)).toEqual(['Walk-in', 'Act 1'])
  })

  it('leaves out a run whose cue has gone from the show', () => {
    const solo = cue('audio', '1', 'Walk-in')
    expect(outermostRuns([solo], running([['gone', 5], [solo.id, 10]])).map(r => r.cue.name)).toEqual(['Walk-in'])
  })
})

describe('liveCue', () => {
  it('is the one that has been going longest, and nothing between cues', () => {
    const first = cue('audio', '1', 'Walk-in')
    const second = cue('audio', '7', 'Scene Change')
    expect(liveCue([first, second], running([[second.id, 9000], [first.id, 5000]]))?.name).toBe('Walk-in')
    expect(liveCue([first, second], running([]))).toBeNull()
  })
})

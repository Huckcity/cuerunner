// "Add an output" on the Sound page: what the new named output is called, and which of the
// device's sockets it is given so that it does not land on top of one already in use.
import { describe, expect, it } from 'vitest'
import { AUDIO_PATCH_SLOTS } from '../../../shared/audio'
import type { AudioRouting, OutputPatch } from '../../../shared/audioRouting'
import { newOutput } from './SoundOutputs'

const patch = (id: string, name: string, channels: number[], deviceId = ''): OutputPatch => ({ id, name, deviceId, channels, gainDb: 0, muted: false } as OutputPatch)
const routing = (...patches: OutputPatch[]): AudioRouting => ({ patches, outputs: [], auditionPatchId: null, loudnessTargetLufs: -16, truePeakCeilingDb: -1 })
const added = (from: AudioRouting, sockets: number): OutputPatch => {
  const made = newOutput(from, sockets)!
  return made.routing.patches.find(entry => entry.id === made.id)!
}

describe('a new named output', () => {
  it('takes the next pair of sockets nothing has taken yet', () => {
    const main = patch('patch-1', 'Main', [0, 1])
    expect(added(routing(main), 8).channels).toEqual([2, 3])
    expect(added(routing(main, patch('patch-2', 'Foldback', [2, 3])), 8).channels).toEqual([4, 5])
    // Counted past the highest socket in use, not the number of outputs.
    expect(added(routing(patch('patch-1', 'Sub', [5])), 8).channels).toEqual([6, 7])
  })

  it('takes the first pair in a show with no outputs yet', () => {
    expect(added(routing(), 8).channels).toEqual([0, 1])
  })

  it('goes back to the first pair when the device has no pair left', () => {
    expect(added(routing(patch('patch-1', 'Main', [0, 1])), 2).channels).toEqual([0, 1])
    expect(added(routing(patch('patch-1', 'Main', [0, 1]), patch('patch-2', 'Side', [2, 3])), 5).channels).toEqual([0, 1])
    // Seven sockets used of eight: one is not a pair.
    expect(added(routing(patch('patch-1', 'Wide', [0, 1, 2, 3, 4, 5, 6])), 8).channels).toEqual([0, 1])
  })

  it('does not count the sockets of another device: its own start at the first', () => {
    expect(added(routing(patch('patch-1', 'Booth', [0, 1, 2, 3], 'usb-booth')), 8).channels).toEqual([0, 1])
  })

  it('is on the show’s own device, at full level and not muted', () => {
    expect(added(routing(), 8)).toMatchObject({ deviceId: '', gainDb: 0, muted: false })
  })

  it('is named Output and its place, past any name already in use', () => {
    expect(added(routing(), 8).name).toBe('Output 1')
    expect(added(routing(patch('patch-1', 'Main', [0, 1])), 8).name).toBe('Output 2')
    expect(added(routing(patch('patch-1', 'Main', [0, 1]), patch('patch-2', 'Output 3', [2, 3])), 8).name).toBe('Output 4')
  })

  it('keeps every output the show had, and says which one is new', () => {
    const before = routing(patch('patch-1', 'Main', [0, 1]), patch('patch-3', 'Side', [2, 3]))
    const made = newOutput(before, 8)!
    expect(made.routing.patches.slice(0, 2)).toEqual(before.patches)
    expect(made.routing.patches).toHaveLength(3)
    expect(before.patches.map(entry => entry.id)).not.toContain(made.id)
    // The show it was made from is not written on.
    expect(before.patches).toHaveLength(2)
  })

  it('is refused when the show has as many as it can hold', () => {
    const full = routing(...Array.from({ length: AUDIO_PATCH_SLOTS }, (_, index) => patch(`patch-${index + 1}`, `Output ${index + 1}`, [0, 1])))
    expect(newOutput(full, 64)).toBeNull()
    expect(newOutput(routing(...full.patches.slice(1)), 64)).not.toBeNull()
  })
})

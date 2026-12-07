// What the Screens page says about a screen that has been lined up to a projector: one
// sentence, or nothing for a screen nobody has touched.
import { describe, expect, it } from 'vitest'
import { identityWarp, type OutputWarp } from '../../../shared/visual'
import { linedUp } from './ScreensLineUp'

const warp = (patch: Partial<OutputWarp['blend']> = {}, corner?: { x: number; y: number }): OutputWarp => {
  const made = identityWarp()
  made.blend = { ...made.blend, ...patch }
  if (corner !== undefined) made.corners[2] = corner
  return made
}

describe('what is said about a screen that has been lined up', () => {
  it('says nothing about one that has not', () => {
    expect(linedUp(identityWarp())).toBeNull()
    // The curve of a soft edge is nothing by itself.
    expect(linedUp({ ...identityWarp(), gamma: 2.2 })).toBeNull()
  })

  it('says its corners are pinned when any one has been moved, either way', () => {
    expect(linedUp(warp({}, { x: 0.02, y: 0 }))).toBe('Its corners are pinned.')
    expect(linedUp(warp({}, { x: 0, y: -0.01 }))).toBe('Its corners are pinned.')
  })

  it('names one soft edge', () => {
    expect(linedUp(warp({ right: 0.1 }))).toBe('Its right edge is soft.')
  })

  it('lists two or three the way they are said aloud', () => {
    expect(linedUp(warp({ left: 0.1, right: 0.1 }))).toBe('Its left and right edges are soft.')
    expect(linedUp(warp({ bottom: 0.2, left: 0.1, top: 0.05 }))).toBe('Its left, top and bottom edges are soft.')
  })

  it('says all four as all four', () => {
    expect(linedUp(warp({ left: 0.1, right: 0.1, top: 0.1, bottom: 0.1 }))).toBe('All four edges are soft.')
  })

  it('says both when a screen is pinned and has soft edges', () => {
    expect(linedUp(warp({ left: 0.1 }, { x: 0.02, y: 0.02 }))).toBe('Its corners are pinned and its left edge is soft.')
    expect(linedUp(warp({ left: 0.1, right: 0.1, top: 0.1, bottom: 0.1 }, { x: 0.02, y: 0 }))).toBe('Its corners are pinned and all four edges are soft.')
  })
})

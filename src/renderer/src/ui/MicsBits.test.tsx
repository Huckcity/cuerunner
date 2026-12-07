// The small parts the Mics page and its sheets are made of: how a run of names is said, and
// whether one of the show's DCAs is one the desk has.
import { describe, it, expect } from 'vitest'
import { faderOnDesk, listed, takesFaders } from './MicsBits'
import { defaultDeskSettings } from '../../../shared/show'
import type { DeskSettings } from '../../../shared/show'

const desk = (patch: Partial<DeskSettings>): DeskSettings => ({ ...defaultDeskSettings(), ...patch })

describe('listed', () => {
  it('says names as a sentence does', () => {
    expect(listed([])).toBe('')
    expect(listed(['Anna'])).toBe('Anna')
    expect(listed(['Anna', 'Ben'])).toBe('Anna and Ben')
    expect(listed(['Anna', 'Ben', 'Ruth'])).toBe('Anna, Ben and Ruth')
  })

  it('counts the rest once the list would run on, and never says "1 more" for a name that would fit', () => {
    expect(listed(['a', 'b', 'c'], 3)).toBe('a, b and c')
    expect(listed(['a', 'b', 'c', 'd'], 3)).toBe('a, b and 2 more')
    expect(listed(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])).toBe('a, b, c, d, e and 3 more')
  })
})

describe('whether the desk is told a mic’s DCA', () => {
  it('is told on an SQ over the network and on an Avantis, and nowhere else', () => {
    expect(takesFaders(desk({ kind: 'midi-tcp', profile: 'sq' }))).toBe(true)
    expect(takesFaders(desk({ kind: 'midi-tcp', profile: 'avantis' }))).toBe(true)
    expect(takesFaders(desk({ kind: 'midi', profile: 'avantis' }))).toBe(true)
    // An SQ's assignment is its control service's, which a MIDI port does not carry.
    expect(takesFaders(desk({ kind: 'midi', profile: 'sq' }))).toBe(false)
    expect(takesFaders(desk({ kind: 'midi', profile: 'note' }))).toBe(false)
    expect(takesFaders(desk({ kind: 'osc', profile: 'sq' }))).toBe(false)
    expect(takesFaders(desk({ kind: 'none', profile: 'sq' }))).toBe(false)
  })
})

describe('faderOnDesk', () => {
  const sq = desk({ kind: 'midi-tcp', profile: 'sq' })
  const avantis = desk({ kind: 'midi-tcp', profile: 'avantis' })

  it('has the desk’s own DCAs and none past its last', () => {
    expect(faderOnDesk(sq, { id: 'dca-8', deskNumber: null }, 7)).toBe(true)
    expect(faderOnDesk(sq, { id: 'dca-9', deskNumber: null }, 8)).toBe(false)
    expect(faderOnDesk(avantis, { id: 'dca-16', deskNumber: null }, 15)).toBe(true)
    expect(faderOnDesk(avantis, { id: 'dca-17', deskNumber: null }, 16)).toBe(false)
  })

  it('reads a DCA given another number by that number, and refuses one outside the desk’s block', () => {
    // An SQ numbers its DCAs 0 to 7.
    expect(faderOnDesk(sq, { id: 'dca-1', deskNumber: 7 }, 0)).toBe(true)
    expect(faderOnDesk(sq, { id: 'dca-1', deskNumber: 60 }, 0)).toBe(false)
    // A ninth DCA is past the desk's list whatever number it is given.
    expect(faderOnDesk(sq, { id: 'dca-9', deskNumber: 0 }, 8)).toBe(false)
  })
})

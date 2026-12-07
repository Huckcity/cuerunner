// How many lights a look touches: the number a lighting cue's sentence says. (What the Lights
// page shows and does is Lights.test.tsx's.)
import { describe, expect, it } from 'vitest'
import { builtinFixtureTypes, defaultLightingSettings, type LightingSettings, type LightLevel } from '../../../shared/dmx'
import { lookLights } from './Lights'

const par = (id: string, address: number) => ({ id, name: id, typeId: 'builtin:dimmer-rgb', mode: '4 channel', universe: 1, address })
const RIG: LightingSettings = {
  ...defaultLightingSettings(),
  types: builtinFixtureTypes().filter(entry => entry.id === 'builtin:dimmer-rgb'),
  fixtures: [par('p1', 1), par('p2', 5), par('p3', 9)],
  groups: [{ id: 'wash', name: 'Wash', fixtureIds: ['p1', 'p2'] }]
}
const light = (id: string, param: string, value = 1): LightLevel => ({ target: 'fixture', id, param, value })
const group = (id: string, param: string, value = 1): LightLevel => ({ target: 'group', id, param, value })

describe('how many lights a look touches', () => {
  it('is none for an empty look', () => {
    expect(lookLights(RIG, [])).toBe(0)
  })

  it('counts a light once however many of its levels the look sets', () => {
    expect(lookLights(RIG, [light('p1', 'dimmer'), light('p1', 'red'), light('p1', 'blue', 0.2)])).toBe(1)
    expect(lookLights(RIG, [light('p1', 'dimmer'), light('p3', 'dimmer')])).toBe(2)
  })

  it('counts every light of a group the look sets', () => {
    expect(lookLights(RIG, [group('wash', 'dimmer')])).toBe(2)
  })

  it('does not count a light twice for being set by itself and through its group', () => {
    expect(lookLights(RIG, [group('wash', 'dimmer'), light('p2', 'red'), light('p3', 'red')])).toBe(3)
  })

  it('counts a light held at nothing: the look still holds it', () => {
    expect(lookLights(RIG, [light('p1', 'dimmer', 0)])).toBe(1)
  })

  it('does not count a light or a group that is no longer in the rig, or a level the light has no channel for', () => {
    expect(lookLights(RIG, [light('gone', 'dimmer'), group('gone', 'dimmer')])).toBe(0)
    expect(lookLights(RIG, [light('p1', 'pan')])).toBe(0)
  })
})

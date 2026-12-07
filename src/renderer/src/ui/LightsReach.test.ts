// How the lights are sent, in the few words the Lights page's first sentence has room for.
import { describe, expect, it } from 'vitest'
import { defaultLightingSettings, type LightingSettings, type UniverseOutput } from '../../../shared/dmx'
import { reachWords } from './LightsReach'

const line = (patch: Partial<UniverseOutput>): UniverseOutput => ({
  id: `o${patch.universe ?? 1}`, universe: 1, protocol: 'sacn', transport: 'multicast', address: '', wireUniverse: 1, priority: 100, enabled: true, ...patch
} as UniverseOutput)
const rig = (...outputs: UniverseOutput[]): LightingSettings => ({ ...defaultLightingSettings(), outputs })

describe('how the lights are sent, in a few words', () => {
  it('says nothing is sent when there is no line, or none that is switched on', () => {
    expect(reachWords(rig())).toBe('nothing')
    expect(reachWords(rig(line({ enabled: false }), line({ universe: 2, protocol: 'artnet', transport: 'broadcast', enabled: false })))).toBe('nothing')
  })

  it('names the one way they are sent, however many lines go that way', () => {
    expect(reachWords(rig(line({})))).toBe('sACN')
    expect(reachWords(rig(line({}), line({ universe: 2 })))).toBe('sACN')
    expect(reachWords(rig(line({ protocol: 'artnet', transport: 'broadcast' })))).toBe('Art-Net')
  })

  it('says where to, for one line sent straight to one address', () => {
    expect(reachWords(rig(line({ transport: 'unicast', address: '10.0.0.40' })))).toBe('sACN to 10.0.0.40')
    expect(reachWords(rig(line({ protocol: 'artnet', transport: 'unicast', address: '2.0.0.9' })))).toBe('Art-Net to 2.0.0.9')
  })

  it('does not say where to before the address is filled in, for a broadcast, or for more than one line', () => {
    expect(reachWords(rig(line({ transport: 'unicast', address: '' })))).toBe('sACN')
    expect(reachWords(rig(line({ protocol: 'artnet', transport: 'broadcast', address: '2.255.255.255' })))).toBe('Art-Net')
    expect(reachWords(rig(line({ transport: 'unicast', address: '10.0.0.40' }), line({ universe: 2, transport: 'unicast', address: '10.0.0.41' })))).toBe('sACN')
  })

  it('says both when lines go both ways', () => {
    expect(reachWords(rig(line({}), line({ universe: 2, protocol: 'artnet', transport: 'broadcast' })))).toBe('sACN and Art-Net')
  })

  it('reads only the lines that are switched on', () => {
    expect(reachWords(rig(line({}), line({ universe: 2, protocol: 'artnet', transport: 'broadcast', enabled: false })))).toBe('sACN')
    // One line left on, sent to one address: said, though another is patched and off.
    expect(reachWords(rig(line({ transport: 'unicast', address: '10.0.0.40' }), line({ universe: 2, enabled: false })))).toBe('sACN to 10.0.0.40')
  })
})

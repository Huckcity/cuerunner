// Listening to a lighting desk without knowing its universe: the desks that say what they are
// sending are offered where the universe is typed, and pressing one of theirs fills it in.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { LightsReach } from './LightsReach'
import { useStore } from '../store'
import { defaultLightingSettings, type UniverseInput } from '../../../shared/dmx'
import type { SacnDesksResult } from '../../../shared/dmxWire'
import { button, plain, press, stage, type Stage, word } from '../../../test/cueHands'

const DESKS: SacnDesksResult = { ok: true, desks: [
  { cid: 'a', name: 'Main desk', address: '10.0.0.5', universes: [12] },
  { cid: 'b', name: 'Side desk', address: '10.0.0.6', universes: [3, 40] }
] }

let on: Stage
let answer: (result: { ok: boolean; result?: unknown; error?: string }) => Promise<void>

const universe = (): number => useStore.getState().lighting.inputs[0].wireUniverse
const offered = (): string => plain(on.container.querySelector('.rd-lx-boxes'))

async function open(patch: Partial<UniverseInput> = {}): Promise<void> {
  const input: UniverseInput = { id: 'desk', protocol: 'sacn', wireUniverse: 1, universe: 2, merge: false, enabled: true, ...patch }
  useStore.setState({ lighting: { ...defaultLightingSettings(), inputs: [input] } })
  await on.show(<LightsReach onClose={() => {}} />)
  await press(word(on.container, String(input.wireUniverse)))
}

beforeEach(() => {
  vi.mocked(window.cuerunner.show.command).mockImplementation((_service, action) => {
    if (action === 'interfaces') return Promise.resolve({ ok: true, result: { interfaces: [], selected: null, missing: false } })
    if (action !== 'desks') return Promise.resolve({ ok: true })
    return new Promise(resolve => {
      answer = async result => { await act(async () => { resolve(result as never) }) }
    })
  })
  on = stage()
})
afterEach(() => { on.close() })

describe('the sACN desks on the network', () => {
  it('are looked for, named with what they send, and listened to by pressing a universe', async () => {
    await open()
    await press(button(on.container, 'Look for desks on the network'))
    expect(button(on.container, 'Listening for ten seconds…').disabled).toBe(true)
    await answer({ ok: true, result: DESKS })
    expect(offered()).toBe('Look againMain desk at 10.0.0.5, sending universe12Side desk at 10.0.0.6, sending universes340')
    await press(button(on.container, 'Universe 40'))
    expect(universe()).toBe(40)
    expect(on.container.querySelector('.rd-lx-boxes')).toBeNull()
  })

  it('win over a number half typed beside them', async () => {
    await open()
    await press(button(on.container, 'Look for desks on the network'))
    await answer({ ok: true, result: DESKS })
    const field = on.container.querySelector<HTMLInputElement>('.rd-tok-pop input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '5')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await press(button(on.container, 'Universe 12'))
    expect(universe()).toBe(12)
  })

  it('say so when none spoke, and why when it could not look', async () => {
    await open()
    await press(button(on.container, 'Look for desks on the network'))
    await answer({ ok: true, result: { ok: true, desks: [] } })
    expect(offered()).toBe('Look againNo desk said what it is sending.')
    await press(button(on.container, 'Look again'))
    await answer({ ok: true, result: { ok: false, error: 'joining 239.255.250.214: addMembership ENODEV' } })
    expect(plain(on.container.querySelector('.rd-lx-boxes [role="alert"]'))).toBe('Could not look: joining 239.255.250.214: addMembership ENODEV.')
    expect(universe()).toBe(1)
  })

  it('are an sACN thing: a desk heard over Art-Net is not looked for this way', async () => {
    await open({ protocol: 'artnet' })
    expect(on.container.querySelector('.rd-tok-pop input')).not.toBeNull()
    expect(on.container.querySelector('.rd-lx-boxes')).toBeNull()
  })
})

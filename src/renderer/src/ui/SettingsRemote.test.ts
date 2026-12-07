// The addresses another machine in the room could reach this computer at: what the remote
// control and tablet sheets write into the address somebody types or scans.
import { describe, expect, it } from 'vitest'
import type { OscInterfaceState } from '../../../shared/ipc/osc'
import { reachable } from './SettingsRemote'

const ANY = { selected: null, boundAddress: null, missing: false }

describe('the addresses another machine could reach this one at', () => {
  it('leaves out the ones that only this computer can reach', () => {
    const state: OscInterfaceState = {
      interfaces: [
        { name: 'lo', address: '127.0.0.1', internal: true },
        { name: 'eth0', address: '192.168.1.20', internal: false },
        { name: 'wlan0', address: '10.0.0.7', internal: false }
      ],
      input: ANY, output: ANY
    }
    expect(reachable(state)).toEqual(['192.168.1.20', '10.0.0.7'])
  })

  it('has none on a computer with no network, and before the networks are known', () => {
    expect(reachable({ interfaces: [{ name: 'lo', address: '127.0.0.1', internal: true }], input: ANY, output: ANY })).toEqual([])
    expect(reachable(null)).toEqual([])
  })
})

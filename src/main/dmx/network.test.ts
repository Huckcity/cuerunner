// What the sending half says about a network that is not carrying it: a socket stood in for, so a
// destination can be made to fail and come back, and the clock is the test's own.
import { describe, expect, it } from 'vitest'
import { DmxLighting } from './lighting'
import { createMachineDmx } from './machine'
import type { DmxSocket } from './network'
import type { UniverseOutput } from '../../shared/dmx'

/** A network whose routes the test cuts: a send to a host in `down` fails with its error code. */
class Wire {
  readonly down = new Map<string, string>()
  readonly sent: Array<{ packet: Buffer; host: string; port: number }> = []

  /** Fails the socket opened last, the way the machine fails one. */
  fail: (error: Error) => void = () => undefined

  readonly createSocket = (): DmxSocket => ({
    on: (event: string, listener: (...args: never[]) => void) => {
      if (event === 'listening') (listener as () => void)()
      if (event === 'error') this.fail = listener as unknown as (error: Error) => void
      return undefined
    },
    bind: () => undefined,
    close: () => undefined,
    address: () => ({ address: '0.0.0.0', port: 50_000 }),
    send: (packet: Buffer, port: number, host: string, callback?: (error: Error | null) => void) => {
      const code = this.down.get(host)
      if (code === undefined) {
        this.sent.push({ packet: Buffer.from(packet), host, port })
        callback?.(null)
        return
      }
      const lookup = code === 'ENOTFOUND'
      callback?.(Object.assign(new Error(lookup ? `getaddrinfo ENOTFOUND ${host}` : `send ${code} ${host}:${port}`), {
        code, syscall: lookup ? 'getaddrinfo' : 'send'
      }))
    }
  }) as unknown as DmxSocket
}

function line(universe: number, patch: Partial<UniverseOutput> = {}): UniverseOutput {
  return {
    id: `line-${universe}`, universe, protocol: 'sacn', transport: 'multicast', address: '',
    wireUniverse: universe, priority: 100, enabled: true, ...patch
  }
}

/** The lighting on that wire, run by hand: what it reported, what it alarmed, and time passing. */
function rig(outputs: UniverseOutput[], sync = false) {
  const wire = new Wire()
  const states: string[] = []
  const alarms: string[] = []
  let now = 0
  const lighting = new DmxLighting({
    machine: createMachineDmx({ cid: '0f0e0d0c-0b0a-0908-0706-050403020100' }),
    interfaces: () => [
      { name: 'show-net', address: '10.0.0.2', netmask: '255.255.255.0', broadcast: '10.0.0.255', internal: false }
    ],
    now: () => now,
    transmitter: { createSocket: wire.createSocket },
    receiver: { createSocket: wire.createSocket }
  })
  lighting.configure({ outputs, inputs: [], sync, syncUniverse: 63999, panic: 'hold' })
  lighting.start({
    state: (state, detail) => states.push(`${state}: ${detail}`),
    alert: message => alarms.push(message)
  })
  return {
    wire, states, alarms, lighting,
    /** Runs the frame loop over this many milliseconds, a frame every 23. */
    run(ms: number): void {
      for (const end = now + ms; now < end;) {
        now += 23
        lighting.frame()
      }
    }
  }
}

describe('a lighting network that is not there', () => {
  it('is alarmed once for the outage, however many lines and frames it stops', () => {
    const r = rig([line(1), line(2), line(3)], true)
    r.run(1000)
    expect(r.alarms).toEqual([])
    for (const host of ['239.255.0.1', '239.255.0.2', '239.255.0.3', '239.255.249.255']) r.wire.down.set(host, 'ENETUNREACH')
    r.run(60_000)
    r.lighting.stop()
    expect(r.alarms).toEqual(['Lighting: sending to 239.255.0.1: send ENETUNREACH 239.255.0.1:5568'])
    expect(r.states.at(-1)).toMatch(/^degraded: sending to 239\.255\.0\.1/)
  })

  it('says it is sending again once every line is, and alarms the next outage', () => {
    const r = rig([line(1), line(2)])
    r.run(1000)
    r.wire.down.set('239.255.0.1', 'ENETUNREACH').set('239.255.0.2', 'ENETUNREACH')
    r.run(5000)
    // One line back is not the rig back: the state names the one still out.
    r.wire.down.delete('239.255.0.1')
    r.run(5000)
    expect(r.states.at(-1)).toMatch(/^degraded: sending to 239\.255\.0\.2/)
    expect(r.lighting.monitor([]).error).toMatch(/239\.255\.0\.2/)
    r.wire.down.clear()
    r.run(5000)
    expect(r.states.at(-1)).toBe('running: sending 2 universes')
    expect(r.lighting.monitor([]).error).toBeNull()
    expect(r.alarms).toHaveLength(1)
    r.wire.down.set('239.255.0.2', 'ENETUNREACH')
    r.run(5000)
    r.lighting.stop()
    expect(r.alarms).toHaveLength(2)
  })

  it('is one alarm while a send fails every other time', () => {
    const r = rig([line(1)])
    for (let turn = 0; turn < 20; turn++) {
      if (turn % 2 === 0) r.wire.down.set('239.255.0.1', 'ENOBUFS')
      else r.wire.down.clear()
      r.run(810)
    }
    r.lighting.stop()
    expect(r.alarms).toHaveLength(1)
  })

  it('names each box whose name is not found, once', () => {
    const r = rig([
      line(1, { transport: 'unicast', address: 'node-a' }),
      line(2, { transport: 'unicast', address: 'node-b' })
    ])
    r.wire.down.set('node-a', 'ENOTFOUND').set('node-b', 'ENOTFOUND')
    r.run(30_000)
    r.lighting.stop()
    expect(r.alarms).toEqual([
      'Lighting: sending to node-a: getaddrinfo ENOTFOUND node-a',
      'Lighting: sending to node-b: getaddrinfo ENOTFOUND node-b'
    ])
  })
  it('still says what is wrong with listening once the sending is back', () => {
    const r = rig([line(1)])
    // The listening socket is told its port is taken; then a line goes out and comes back.
    r.lighting.configure({
      outputs: [line(1)], sync: false, syncUniverse: 63999, panic: 'hold',
      inputs: [{ id: 'desk', protocol: 'sacn', wireUniverse: 9, universe: 1, merge: true, enabled: true }]
    })
    r.wire.fail(new Error('bind EADDRINUSE 0.0.0.0:5568'))
    expect(r.states.at(-1)).toBe('degraded: listening for sACN: bind EADDRINUSE 0.0.0.0:5568')
    r.wire.down.set('239.255.0.1', 'ENETUNREACH')
    r.run(5000)
    expect(r.states.at(-1)).toMatch(/^degraded: sending to/)
    r.wire.down.clear()
    r.run(5000)
    r.lighting.stop()
    expect(r.states.at(-1)).toBe('degraded: listening for sACN: bind EADDRINUSE 0.0.0.0:5568')
    expect(r.alarms).toHaveLength(2)
  })
})

describe('saying which sACN universes are being sent', () => {
  const GROUP = '239.255.250.214'
  /** Each announcement so far, as its list of universes. */
  const announced = (r: ReturnType<typeof rig>): number[][] => r.wire.sent
    .filter(sent => sent.host === GROUP)
    .map(({ packet }) => Array.from({ length: (packet.length - 120) / 2 }, (_, at) => packet.readUInt16BE(120 + at * 2)))
  const show = (outputs: UniverseOutput[], sync = false) =>
    ({ outputs, inputs: [], sync, syncUniverse: 63999, panic: 'hold' as const })

  it('is done at once and then every ten seconds, for the lines a console could join', () => {
    const r = rig([
      line(3),
      line(1),
      line(4, { enabled: false }),
      line(5, { transport: 'unicast', address: '10.0.0.9' }),
      line(6, { protocol: 'artnet', transport: 'broadcast' })
    ], true)
    r.run(9900)
    expect(announced(r)).toEqual([[1, 3, 63999]])
    r.run(200)
    expect(announced(r)).toHaveLength(2)
    r.run(50_000)
    r.lighting.stop()
    expect(announced(r)).toHaveLength(7)
    expect(r.wire.sent.find(sent => sent.host === GROUP)?.port).toBe(5568)
  })

  it('is done once more when the list changes, and not again until the ten seconds are up', () => {
    const r = rig([line(1)])
    r.run(1000)
    r.lighting.configure(show([line(1), line(2)]))
    r.run(1000)
    expect(announced(r)).toEqual([[1], [1, 2]])
    r.lighting.configure(show([line(1), line(2), line(3)]))
    r.run(7000)
    expect(announced(r)).toHaveLength(2)
    r.run(1500)
    r.lighting.stop()
    expect(announced(r)).toEqual([[1], [1, 2], [1, 2, 3]])
  })

  it('says once that nothing is being sent any more, and never speaks for a show without sACN to join', () => {
    const r = rig([line(1)])
    r.run(1000)
    r.lighting.configure(show([line(1, { enabled: false })]))
    r.run(60_000)
    r.lighting.stop()
    expect(announced(r)).toEqual([[1], []])
    const box = rig([line(1, { transport: 'unicast', address: '10.0.0.9' })], true)
    box.run(60_000)
    box.lighting.stop()
    expect(announced(box)).toEqual([])
  })

  it('is done at once on a network port the lights have just been moved to', async () => {
    const r = rig([line(1)])
    r.run(1000)
    await r.lighting.setInterface('show-net')
    r.run(1000)
    r.lighting.stop()
    expect(announced(r)).toEqual([[1], [1]])
  })

  it('raises no alarm of its own', () => {
    const r = rig([line(1)])
    r.wire.down.set(GROUP, 'ENETUNREACH')
    r.run(30_000)
    r.lighting.stop()
    expect(r.alarms).toEqual([])
    expect(r.states.at(-1)).toBe('running: sending 1 universe')
  })
})

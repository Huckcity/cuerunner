// Looking for the sACN desks that say what they are sending: a network stood in for, so what is
// opened, joined and let go of can be read, and what is heard is the test's own packets.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RemoteInfo } from 'node:dgram'
import { DESKS_PER_LOOK, DESKS_WAIT_MS, DmxReceiver, type DmxBinding, type DmxSocket } from './network'
import { encodeSacnData, encodeSacnDiscovery } from './packets'
import type { UniverseInput } from '../../shared/dmx'

const GROUP = '239.255.250.214'
const SHOW_NET: DmxBinding = { address: '10.0.0.2', broadcast: '10.0.0.255' }
const OWN = Buffer.alloc(16, 9)

type Opens = 'at once' | 'never' | Error

class FakeSocket {
  readonly groups: string[] = []
  closed = false
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>()

  constructor(private readonly opens: Opens, private readonly refused: Set<string>) {}

  on(event: string, listener: (...args: never[]) => void): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener as (...args: unknown[]) => void])
  }
  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args)
  }
  bind(): void {
    if (this.opens === 'at once') this.emit('listening')
    else if (this.opens instanceof Error) this.emit('error', this.opens)
  }
  addMembership(group: string, iface?: string): void {
    if (this.refused.has(group)) throw new Error('addMembership ENODEV')
    this.groups.push(`${group} on ${iface}`)
  }
  dropMembership(group: string, iface?: string): void {
    this.groups.splice(this.groups.indexOf(`${group} on ${iface}`), 1)
  }
  close(): void {
    this.closed = true
  }
}

function network(opens: Opens = 'at once') {
  const sockets: FakeSocket[] = []
  const refused = new Set<string>()
  const alarms: string[] = []
  const receiver = new DmxReceiver({
    createSocket: () => {
      const socket = new FakeSocket(opens, refused)
      sockets.push(socket)
      return socket as unknown as DmxSocket
    },
    onError: message => alarms.push(message),
    isOwn: (_remote, cid) => cid === OWN.toString('hex')
  })
  const hear = (packet: Buffer, address = '10.0.0.5'): void =>
    sockets.at(-1)!.emit('message', packet, { address, port: 5568 } as RemoteInfo)
  /** A desk says what it is sending: every page, or the ones asked for. */
  const announce = (id: number | Buffer, sourceName: string, universes: number[], only?: number[], address?: string): void => {
    const cid = typeof id === 'number' ? Buffer.alloc(16, id) : id
    encodeSacnDiscovery({ cid, sourceName, universes }).forEach((packet, page) => {
      if (only === undefined || only.includes(page)) hear(packet, address)
    })
  }
  return { receiver, sockets, refused, alarms, hear, announce }
}

const input = (wireUniverse: number): UniverseInput =>
  ({ id: `in-${wireUniverse}`, protocol: 'sacn', wireUniverse, universe: 1, merge: false, enabled: true })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('looking for the sACN desks that say what they are sending', () => {
  it('listens for longer than the ten seconds between two announcements, and names each desk once', async () => {
    expect(DESKS_WAIT_MS).toBeGreaterThan(10_000)
    const n = network()
    n.receiver.configure([], SHOW_NET)
    const look = n.receiver.desks()
    expect(n.sockets[0].groups).toEqual([`${GROUP} on 10.0.0.2`])
    n.announce(2, 'Side desk', [30, 7])
    n.announce(1, 'Main desk', [1])
    n.announce(OWN, 'Cuerunner', [2])
    n.announce(3, 'Idle desk', [])
    await vi.advanceTimersByTimeAsync(10_500)
    n.announce(2, 'Side desk', [30, 7])
    n.announce(4, '', [12], undefined, '10.0.0.8')
    await vi.advanceTimersByTimeAsync(1000)
    // This machine's own announcement is no desk, and neither is a source sending nothing.
    expect(await look).toEqual({ ok: true, desks: [
      { cid: '04'.repeat(16), name: '10.0.0.8', address: '10.0.0.8', universes: [12] },
      { cid: '01'.repeat(16), name: 'Main desk', address: '10.0.0.5', universes: [1] },
      { cid: '02'.repeat(16), name: 'Side desk', address: '10.0.0.5', universes: [7, 30] }
    ] })
    // Nothing the show listens to needed the port, so it is let go.
    expect(n.sockets).toHaveLength(1)
    expect(n.sockets[0].closed).toBe(true)
  })

  it('puts a list of several pages together, and lets a new list replace an old one', async () => {
    const n = network()
    n.receiver.configure([], SHOW_NET)
    const look = n.receiver.desks()
    const many = Array.from({ length: 600 }, (_, at) => at + 1)
    n.announce(1, 'Big desk', many, [1])
    n.announce(1, 'Big desk', many, [0])
    n.announce(2, 'A page lost', many, [1])
    n.announce(3, 'Repatched', many)
    n.announce(3, 'Repatched', [9])
    await vi.advanceTimersByTimeAsync(DESKS_WAIT_MS)
    const answer = await look
    expect(answer.ok && answer.desks.map(desk => [desk.name, desk.universes])).toEqual([
      ['A page lost', many.slice(512)], ['Big desk', many], ['Repatched', [9]]
    ])
  })

  it('shares the port with a desk being heard, and leaves it being heard', async () => {
    const n = network()
    n.receiver.configure([input(9)], SHOW_NET)
    const [socket] = n.sockets
    const levels = (value: number): Buffer => encodeSacnData({
      cid: Buffer.alloc(16, 7), sourceName: 'Main desk', priority: 100, syncAddress: 0, sequence: 0, options: 0,
      universe: 9, slots: new Uint8Array([value])
    })
    const look = n.receiver.desks()
    n.hear(levels(50))
    expect(n.receiver.frame(1)?.data[0]).toBe(50)
    await vi.advanceTimersByTimeAsync(DESKS_WAIT_MS)
    await look
    expect(n.sockets).toEqual([socket])
    expect(socket.closed).toBe(false)
    expect(socket.groups).toEqual(['239.255.0.9 on 10.0.0.2'])
    n.hear(levels(60))
    expect(n.receiver.frame(1)?.data[0]).toBe(60)
  })

  it('goes on through a change to what is listened to, and to another network port', async () => {
    const n = network()
    n.receiver.configure([input(9)], SHOW_NET)
    const look = n.receiver.desks()
    n.announce(1, 'Main desk', [1])
    n.receiver.configure([], { address: '10.0.1.2', broadcast: '10.0.1.255' })
    expect(n.sockets[0].closed).toBe(true)
    expect(n.sockets[1].groups).toEqual([`${GROUP} on 10.0.1.2`])
    n.announce(2, 'Side desk', [2])
    await vi.advanceTimersByTimeAsync(DESKS_WAIT_MS)
    const answer = await look
    expect(answer.ok && answer.desks.map(desk => desk.name)).toEqual(['Main desk', 'Side desk'])
    expect(n.sockets[1].closed).toBe(true)
  })

  it('serves two looks at once, and leaves the group when the last is done', async () => {
    const n = network()
    n.receiver.configure([input(9)], SHOW_NET)
    const first = n.receiver.desks()
    await vi.advanceTimersByTimeAsync(5000)
    const second = n.receiver.desks()
    await vi.advanceTimersByTimeAsync(DESKS_WAIT_MS - 5000)
    expect(await first).toEqual({ ok: true, desks: [] })
    expect(n.sockets[0].groups).toContain(`${GROUP} on 10.0.0.2`)
    n.announce(1, 'Main desk', [1])
    await vi.advanceTimersByTimeAsync(5000)
    expect(await second).toMatchObject({ ok: true, desks: [{ name: 'Main desk' }] })
    expect(n.sockets[0].groups).toEqual(['239.255.0.9 on 10.0.0.2'])
  })

  it('says at once why it could not look, and raises no alarm', async () => {
    const noRoute = network()
    noRoute.refused.add(GROUP)
    noRoute.receiver.configure([], SHOW_NET)
    expect(await noRoute.receiver.desks()).toEqual({ ok: false, error: `joining ${GROUP}: addMembership ENODEV` })
    const taken = network(new Error('bind EADDRINUSE 0.0.0.0:5568'))
    taken.receiver.configure([], SHOW_NET)
    expect(await taken.receiver.desks()).toEqual({ ok: false, error: 'listening for sACN: bind EADDRINUSE 0.0.0.0:5568' })
    expect([...noRoute.alarms, ...taken.alarms]).toEqual([])
    expect([...noRoute.sockets, ...taken.sockets].every(socket => socket.closed)).toBe(true)
  })

  it('answers for a port an input already failed to open, whose alarm has been raised', async () => {
    const n = network(new Error('bind EADDRINUSE 0.0.0.0:5568'))
    n.receiver.configure([input(9)], SHOW_NET)
    expect(await n.receiver.desks()).toEqual({ ok: false, error: 'listening for sACN: bind EADDRINUSE 0.0.0.0:5568' })
    expect(n.alarms).toHaveLength(1)
  })

  it('ends when the lights are stopped, and opens nothing after', async () => {
    const n = network()
    n.receiver.configure([input(9)], SHOW_NET)
    const look = n.receiver.desks()
    n.receiver.close()
    expect(await look).toEqual({ ok: false, error: 'the lights have been stopped' })
    await vi.advanceTimersByTimeAsync(DESKS_WAIT_MS)
    expect(n.sockets).toHaveLength(1)
    expect(n.sockets[0].closed).toBe(true)
  })

  it('keeps a bounded number of desks', async () => {
    const n = network()
    n.receiver.configure([], SHOW_NET)
    const look = n.receiver.desks()
    for (let at = 0; at < DESKS_PER_LOOK + 20; at++) {
      const cid = Buffer.alloc(16, 1)
      cid.writeUInt16BE(at, 0)
      n.announce(cid, `Desk ${at}`, [1])
    }
    await vi.advanceTimersByTimeAsync(DESKS_WAIT_MS)
    const answer = await look
    expect(answer.ok && answer.desks).toHaveLength(DESKS_PER_LOOK)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServer, type Server, type Socket } from 'node:net'
import { createSocket as createUdpSocket, type Socket as UdpSocket } from 'node:dgram'
import { EosClient, formatEosChannelSelection } from './EosClient'
import { encodeLengthPrefixed, encodeSlip, LengthPrefixDecoder, SlipDecoder } from './framing'
import { decodePacket, encodeMessage, type DecodedMessage } from '../osc/codec'
import { defaultEosSettings } from '../../shared/eos'
import { EosService } from '../services/EosService'
import { ShowBus } from '../bus/ShowBus'
import { defaultShowSettings } from '../../shared/show'

const cleanup: Array<() => Promise<void> | void> = []

afterEach(async () => {
  for (const fn of cleanup.splice(0)) {
    await fn()
  }
})

describe('ETC Eos TCP framing', () => {
  it('round-trips OSC packets through SLIP escaping and handles split chunks', () => {
    const packet = Buffer.from([0x2f, 0xc0, 0x65, 0xdb, 0x6f, 0x73, 0xc0, 0xdb])
    const framed = encodeSlip(packet)
    expect(framed[0]).toBe(0xc0)
    expect(framed[framed.length - 1]).toBe(0xc0)

    const decoder = new SlipDecoder()
    const out: Buffer[] = []
    for (let i = 0; i < framed.length; i += 3) {
      out.push(...decoder.push(framed.subarray(i, i + 3)))
    }
    expect(out).toEqual([packet])
  })

  it('round-trips OSC 1.0 length-prefixed frames across arbitrary chunk splits', () => {
    const p1 = encodeMessage('/eos/ping', [])
    const p2 = encodeMessage('/eos/out/cmd', [{ type: 's', value: 'LIVE: Chan 1 #' }, { type: 'i', value: 0 }])
    const stream = Buffer.concat([encodeLengthPrefixed(p1), encodeLengthPrefixed(p2)])

    const decoder = new LengthPrefixDecoder()
    const out: Buffer[] = []
    for (let i = 0; i < stream.length; i += 5) {
      out.push(...decoder.push(stream.subarray(i, i + 5)))
    }
    expect(out).toHaveLength(2)
    expect(decodePacket(out[0])[0].address).toBe('/eos/ping')
    expect(decodePacket(out[1])[0].address).toBe('/eos/out/cmd')
  })

  it('formats channel selections compactly with Thru ranges', () => {
    expect(formatEosChannelSelection([1, 2, 3, 4, 7, 10, 11])).toBe('1 Thru 4 + 7 + 10 Thru 11')
    expect(formatEosChannelSelection([5])).toBe('5')
  })
})

async function startFakeEosTcpServer(framing: 'slip' | 'len' = 'slip'): Promise<{
  port: number
  received: DecodedMessage[]
  sendToClient: (address: string, args?: Array<{ type: 'i' | 'f' | 's' | 'T' | 'F'; value: number | string | boolean }>) => void
}> {
  const received: DecodedMessage[] = []
  let activeSocket: Socket | null = null

  const sendToClient = (address: string, args: Array<{ type: 'i' | 'f' | 's' | 'T' | 'F'; value: number | string | boolean }> = []): void => {
    if (!activeSocket) return
    const raw = encodeMessage(address, args)
    activeSocket.write(framing === 'slip' ? encodeSlip(raw) : encodeLengthPrefixed(raw))
  }

  const server: Server = createServer(socket => {
    activeSocket = socket
    const slip = new SlipDecoder()
    const len = new LengthPrefixDecoder()
    socket.on('data', chunk => {
      const frames = framing === 'slip' ? slip.push(chunk) : len.push(chunk)
      for (const frame of frames) {
        for (const msg of decodePacket(frame)) {
          received.push(msg)
          if (msg.address === '/eos/ping') sendToClient('/eos/out/ping', [])
          else if (msg.address === '/eos/get/version') sendToClient('/eos/out/get/version', [{ type: 's', value: '3.3.6.0' }])
          else if (msg.address === '/eos/get/patch/count') sendToClient('/eos/out/get/patch/count', [{ type: 'i', value: 2 }])
          else if (msg.address === '/eos/get/patch/index/0') {
            sendToClient('/eos/out/get/patch/101/1/list/0/10', [
              { type: 'i', value: 0 }, { type: 's', value: 'uid-101' }, { type: 's', value: 'FOH Warm L' },
              { type: 's', value: 'ETC' }, { type: 's', value: 'Source Four LED' }, { type: 'i', value: 1 },
              { type: 'i', value: 75 }, { type: 's', value: 'L201' }, { type: 's', value: 'FOH 1' }, { type: 's', value: '' }
            ])
          } else if (msg.address === '/eos/get/patch/index/1') {
            sendToClient('/eos/out/get/patch/102/1/list/0/10', [
              { type: 'i', value: 1 }, { type: 's', value: 'uid-102' }, { type: 's', value: 'Spot C' },
              { type: 's', value: 'Martin' }, { type: 's', value: 'MAC Viper' }, { type: 'i', value: 513 },
              { type: 'i', value: 0 }, { type: 's', value: '' }, { type: 's', value: 'LX 1' }, { type: 's', value: '' }
            ])
          } else if (msg.address === '/eos/get/group/count') sendToClient('/eos/out/get/group/count', [{ type: 'i', value: 1 }])
          else if (msg.address === '/eos/get/group/index/0') {
            sendToClient('/eos/out/get/group/1/list/0/3', [{ type: 'i', value: 0 }, { type: 's', value: 'g-1' }, { type: 's', value: 'Front Wash' }])
            sendToClient('/eos/out/get/group/1/channels/list/0/4', [{ type: 'i', value: 0 }, { type: 's', value: 'g-1' }, { type: 'i', value: 101 }, { type: 'i', value: 102 }])
          } else if (msg.address === '/eos/get/cuelist/count') sendToClient('/eos/out/get/cuelist/count', [{ type: 'i', value: 1 }])
          else if (msg.address === '/eos/get/cuelist/index/0') sendToClient('/eos/out/get/cuelist/1/list/0/3', [{ type: 'i', value: 0 }, { type: 's', value: 'cl-1' }, { type: 's', value: 'Main' }])
          else if (msg.address === '/eos/get/cue/1/count') sendToClient('/eos/out/get/cue/1/count', [{ type: 'i', value: 1 }])
          else if (msg.address === '/eos/get/cue/1/index/0') {
            sendToClient('/eos/out/get/cue/1/12/0/list/0/4', [{ type: 'i', value: 0 }, { type: 's', value: 'c-12' }, { type: 's', value: 'Blackout' }, { type: 'i', value: 2000 }])
          } else if (msg.address === '/eos/get/cp/count') sendToClient('/eos/out/get/cp/count', [{ type: 'i', value: 1 }])
          else if (msg.address === '/eos/get/cp/index/0') sendToClient('/eos/out/get/cp/2/list/0/3', [{ type: 'i', value: 0 }, { type: 's', value: 'cp-2' }, { type: 's', value: 'Congo Blue' }])
          else if (msg.address === '/eos/get/sub/count') sendToClient('/eos/out/get/sub/count', [{ type: 'i', value: 1 }])
          else if (msg.address === '/eos/get/sub/index/0') sendToClient('/eos/out/get/sub/3/list/0/3', [{ type: 'i', value: 0 }, { type: 's', value: 'sub-3' }, { type: 's', value: 'Houselights' }])
          else if (msg.address === '/eos/get/macro/count') sendToClient('/eos/out/get/macro/count', [{ type: 'i', value: 1 }])
          else if (msg.address === '/eos/get/macro/index/0') sendToClient('/eos/out/get/macro/5/list/0/3', [{ type: 'i', value: 0 }, { type: 's', value: 'm-5' }, { type: 's', value: 'Worklights' }])
        }
      }
    })
  })

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()))
  const addr = server.address()
  if (typeof addr !== 'object' || addr === null) throw new Error('server did not bind')
  cleanup.push(() => new Promise<void>(resolve => { activeSocket?.destroy(); server.close(() => resolve()) }))
  return { port: addr.port, received, sendToClient }
}

async function waitFor(fn: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now()
  while (!fn()) {
    if (Date.now() - start > timeoutMs) throw new Error('timed out waiting for condition')
    await new Promise(resolve => setTimeout(resolve, 15))
  }
}

describe('EosClient and EosService over TCP SLIP', () => {
  it('handshakes, syncs patch/groups/cues/palettes/subs/macros, fires cues, pushes patch, and publishes cue events on ShowBus', async () => {
    const server = await startFakeEosTcpServer('slip')
    const client = new EosClient()
    const service = new EosService(client)
    const bus = new ShowBus({ flushMs: 10 })
    const setState = vi.fn()
    const published: Array<{ kind: string; address?: string }> = []
    bus.subscribe(events => {
      for (const ev of events) published.push(ev as { kind: string; address?: string })
    })
    cleanup.push(() => { service.stop(); bus.close() })

    service.start({ bus, setState }, defaultShowSettings())
    await service.command('configure', {
      ...defaultEosSettings(),
      enabled: true,
      host: '127.0.0.1',
      transport: 'tcp-slip',
      port: server.port,
      user: 1
    })

    await waitFor(() => client.snapshot().connected && client.snapshot().version === '3.3.6.0')
    expect(server.received.some(m => m.address === '/eos/subscribe')).toBe(true)

    const ping = await service.command('ping') as { ok: boolean; version: string }
    expect(ping).toEqual({ ok: true, version: '3.3.6.0' })

    await service.command('sync')
    await waitFor(() => {
      const snap = client.snapshot()
      return snap.patch.length === 2 && snap.groups.length === 1 && snap.cues.length === 1 &&
        snap.palettes.length === 1 && snap.subs.length === 1 && snap.macros.length === 1
    })

    const snap = client.snapshot()
    expect(snap.patch[0]).toMatchObject({ channel: 101, universe: 1, address: 1, label: 'FOH Warm L', gel: 'L201', text1: 'FOH 1', level: 75 })
    expect(snap.patch[1]).toMatchObject({ channel: 102, universe: 2, address: 1, label: 'Spot C', text1: 'LX 1' })
    expect(snap.groups[0]).toEqual({ number: 1, label: 'Front Wash', channels: [101, 102] })
    expect(snap.cues[0]).toMatchObject({ list: 1, number: '12', label: 'Blackout', durationMs: 2000 })
    expect(snap.palettes[0]).toEqual({ number: 2, label: 'Congo Blue' })
    expect(snap.subs[0]).toMatchObject({ number: 3, label: 'Houselights' })
    expect(snap.macros[0]).toEqual({ number: 5, label: 'Worklights' })

    // Cue execution + patch push + channel levels
    await service.command('executeCue', { action: 'fireCue', cueList: '1', cueNumber: '12', macro: 1, sub: 1, subLevel: 1, command: '' })
    await service.command('pushPatch', { channel: 101, universe: 1, address: 5, label: 'Warm Key' })
    await service.command('chanLevel', { channels: [101], level: 80 })
    await waitFor(() =>
      server.received.some(m => m.address === '/eos/cue/1/12/fire') &&
      server.received.some(m => m.address === '/eos/newcmd' && m.args[0]?.value === 'Patch Chan 101 Address 1/5 #') &&
      server.received.some(m => m.address === '/eos/chan/101' && m.args[0]?.value === 80)
    )

    // Console emits live cue fire event → published onto ShowBus as OSC event
    server.sendToClient('/eos/out/active/cue/text', [{ type: 's', value: '1/12 Blackout 2.0' }])
    server.sendToClient('/eos/out/event/cue/1/12/fire', [{ type: 's', value: 'Blackout' }])
    await waitFor(() =>
      client.snapshot().activeCue === '1/12 Blackout 2.0' &&
      published.some(ev => ev.kind === 'osc' && ev.address === '/eos/out/event/cue/1/12/fire')
    )
  })

  it('works over UDP transport as well', async () => {
    const udpPeer: UdpSocket = createUdpSocket('udp4')
    await new Promise<void>(resolve => udpPeer.bind(0, '127.0.0.1', () => resolve()))
    const peerPort = udpPeer.address().port
    const rxProbe: UdpSocket = createUdpSocket('udp4')
    await new Promise<void>(resolve => rxProbe.bind(0, '127.0.0.1', () => resolve()))
    const rxPort = rxProbe.address().port
    await new Promise<void>(resolve => rxProbe.close(() => resolve()))

    const got: DecodedMessage[] = []
    udpPeer.on('message', (buf, rinfo) => {
      for (const m of decodePacket(buf)) {
        got.push(m)
        if (m.address === '/eos/ping') {
          udpPeer.send(encodeMessage('/eos/out/ping', []), rinfo.port, rinfo.address)
        }
      }
    })
    cleanup.push(() => new Promise<void>(resolve => udpPeer.close(() => resolve())))

    const client = new EosClient()
    cleanup.push(() => client.stop())
    client.start({ state: () => {}, alert: () => {}, onCueFire: () => {} })
    client.configure({
      ...defaultEosSettings(),
      enabled: true,
      host: '127.0.0.1',
      transport: 'udp',
      port: peerPort,
      rxPort
    })

    await waitFor(() => got.some(m => m.address === '/eos/ping'))
    const ping = await client.ping(1500)
    expect(ping.ok).toBe(true)
  })
})

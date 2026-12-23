// What Cuerunner puts on the wire for lighting, read by somebody else's reader.
//
// `src/main/dmx/packets.test.ts` holds the packets to the E1.31 and Art-Net 4 tables, and
// `e2e/lighting.spec.ts` follows a look from the Lights page to the loopback — but both read the
// bytes back with Cuerunner's own decoder, so a misreading of the standard made once would pass
// both. This file hands the same bytes to Wireshark's ACN and Art-Net dissectors, written and
// maintained by other people against the same documents, and holds the app to what they say: no
// malformed packet and no expert warning, and every field where the show put it.
//
// No app runs: the datagrams come from main's own `DmxTransmitter` on real sockets, sent to two
// listeners this file holds on the loopback, and are written to a capture file as they arrived.
// The dissector is `tshark` (`TSHARK` names another command, such as a container wrapper), at
// least Wireshark 4.2: 4.0's ACN dissector does not know E1.31's synchronisation packet and calls
// it data. The lanes that install it set `TSHARK_REQUIRED`, so there a missing or older one fails
// the run; anywhere else this file says it skipped, and why, in the lane status.
import { test, expect } from '@playwright/test'
import { createSocket, type Socket } from 'node:dgram'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DmxTransmitter } from '../../src/main/dmx/network'
import { cidFromUuid } from '../../src/main/dmx/packets'
import { ARTNET_PORT, SACN_PORT, sacnMulticastAddress, type UniverseOutput } from '../../src/shared/dmx'
import type { DmxConfig } from '../../src/shared/dmxWire'

const TSHARK = process.env.TSHARK ?? 'tshark'
/** The oldest Wireshark that reads every packet this file sends. */
const LEAST: [number, number] = [4, 2]

/** What the dissector calls itself, or null when it does not answer. */
function dissectorVersion(): string | null {
  const run = spawnSync(TSHARK, ['-v'], { encoding: 'utf8', shell: process.env.TSHARK !== undefined })
  if (run.status !== 0) return null
  return run.stdout.split('\n')[0]?.trim() ?? null
}

/** Why this machine's dissector cannot hold the wire, or null when it can. */
function unfit(version: string | null): string | null {
  if (version === null) return `no tshark here ("${TSHARK}")`
  const found = /Wireshark\)\s+(\d+)\.(\d+)/.exec(version)
  if (found === null) return `"${version}" does not say which Wireshark it is`
  const [major, minor] = [Number(found[1]), Number(found[2])]
  if (major < LEAST[0] || (major === LEAST[0] && minor < LEAST[1])) return `${version} is older than Wireshark ${LEAST.join('.')}`
  return null
}

const version = dissectorVersion()
const why = unfit(version)
if (why !== null && process.env.TSHARK_REQUIRED) throw new Error(`This lane installs tshark for the lighting wire, and ${why}`)
test.skip(why !== null, `The lighting wire is not read by a second reader: ${why}`)

/** One datagram as it arrived: its bytes, the port it left from, and the port it was sent to. */
interface Heard {
  bytes: Buffer
  from: number
  to: number
}

/** A listener on the loopback keeping every datagram it hears. */
async function listen(heard: Heard[], standardPort: number): Promise<{ socket: Socket; port: number }> {
  const socket = createSocket('udp4')
  // The capture says the protocol's own port, which is where a node listens and where the
  // dissectors look; the listener itself takes whatever port is free.
  socket.on('message', (bytes, remote) => heard.push({ bytes: Buffer.from(bytes), from: remote.port, to: standardPort }))
  await new Promise<void>(resolve => socket.bind(0, '127.0.0.1', () => resolve()))
  return { socket, port: socket.address().port }
}

/**
 * A classic pcap file of raw IPv4 (LINKTYPE_IPV4, 228): each datagram in a 20-byte IPv4 header
 * and an 8-byte UDP header, loopback to loopback, in the order it arrived. The UDP checksum is
 * zero, which IPv4 allows and the dissectors do not check.
 */
function pcap(heard: readonly Heard[]): Buffer {
  const header = Buffer.alloc(24)
  header.writeUInt32LE(0xa1b2c3d4, 0)
  header.writeUInt16LE(2, 4)
  header.writeUInt16LE(4, 6)
  header.writeUInt32LE(65535, 16)
  header.writeUInt32LE(228, 20)
  const records = heard.map((datagram, index) => {
    const length = 28 + datagram.bytes.length
    const record = Buffer.alloc(16 + length)
    record.writeUInt32LE(1_766_400_000 + index, 0)
    record.writeUInt32LE(length, 8)
    record.writeUInt32LE(length, 12)
    const ip = record.subarray(16)
    ip[0] = 0x45
    ip.writeUInt16BE(length, 2)
    ip[8] = 64
    ip[9] = 17
    ip.writeUInt32BE(0x7f000001, 12)
    ip.writeUInt32BE(0x7f000001, 16)
    let sum = 0
    for (let at = 0; at < 20; at += 2) sum += ip.readUInt16BE(at)
    while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16)
    ip.writeUInt16BE(~sum & 0xffff, 10)
    ip.writeUInt16BE(datagram.from, 20)
    ip.writeUInt16BE(datagram.to, 22)
    ip.writeUInt16BE(8 + datagram.bytes.length, 24)
    datagram.bytes.copy(ip, 28)
    return record
  })
  return Buffer.concat([header, ...records])
}

/** Runs the dissector over a capture, with both readers switched on, and returns what it printed. */
function dissect(file: string, args: string[]): string {
  // ACN is found by a heuristic Wireshark leaves off; its slots are shown as a table, in decimal
  // with every zero written, so each slot has a number of its own.
  const all = [
    '-r', file, '--enable-heuristic', 'acn',
    '-o', 'acn.dmx_enable:TRUE', '-o', 'acn.dmx_display_view:Decimal', '-o', 'acn.dmx_display_zeros:TRUE',
    ...args
  ]
  const run = process.env.TSHARK !== undefined
    ? spawnSync(`${TSHARK} ${all.map(arg => `'${arg}'`).join(' ')}`, { encoding: 'utf8', shell: true })
    : spawnSync(TSHARK, all, { encoding: 'utf8' })
  expect(run.status, run.stderr).toBe(0)
  return run.stdout
}

/** One row per packet of the fields asked for, as the dissector shows them. */
function fields(file: string, filter: string, names: string[]): string[][] {
  const out = dissect(file, ['-Y', filter, '-T', 'fields', '-E', 'separator=/t', ...names.flatMap(name => ['-e', name])])
  return out.split('\n').filter(line => line.length > 0).map(line => line.split('\t'))
}

/** A field of bytes as the dissector prints it, in whatever separators it uses. */
function hex(field: string): Buffer {
  return Buffer.from(field.replace(/[^0-9a-f]/gi, ''), 'hex')
}

/**
 * The slots of an sACN packet as the ACN dissector tables them: a heading row of slot numbers,
 * then a row per twenty slots, each led by its range ("001-020:") and split in two by a bar,
 * the rows separated by commas.
 */
function tabledSlots(field: string): Buffer {
  const rows = field.split(',').slice(1)
  const values = rows.flatMap(row => row.replace(/^\s*\d+-\d+:/, '').replace(/\|/g, ' ').trim().split(/\s+/))
  return Buffer.from(values.map(Number))
}

/** The look under test: a ramp, so a slot moved by one either way reads as a different value. */
function ramp(length: number, step: number): Uint8Array {
  return Uint8Array.from({ length }, (_, slot) => (slot * step + 1) & 0xff)
}

const SACN_UNIVERSE = 7
/** Net 1, Sub-Net 2, Universe 3: a Port-Address whose two bytes differ, so their order shows. */
const ARTNET_PORT_ADDRESS = 0x123
const SYNC_UNIVERSE = 9
const SOURCE = 'Cuerunner wire test'
const PRIORITY = 150

test('sACN and Art-Net, as Wireshark reads them: nothing malformed, and every field where the show put it', async () => {
  const heard: Heard[] = []
  const sacn = await listen(heard, SACN_PORT)
  const artnet = await listen(heard, ARTNET_PORT)
  const dir = mkdtempSync(join(tmpdir(), 'cr-wire-'))
  const transmitter = new DmxTransmitter({ sacnPort: sacn.port, artnetPort: artnet.port })
  try {
    const outputs: UniverseOutput[] = [
      { id: 'sacn', universe: 1, protocol: 'sacn', transport: 'unicast', address: '127.0.0.1', wireUniverse: SACN_UNIVERSE, priority: PRIORITY, enabled: true },
      { id: 'artnet', universe: 2, protocol: 'artnet', transport: 'unicast', address: '127.0.0.1', wireUniverse: ARTNET_PORT_ADDRESS, priority: 100, enabled: true }
    ]
    const config: DmxConfig = { outputs, inputs: [], sync: true, syncUniverse: SYNC_UNIVERSE, panic: 'hold' }
    transmitter.configure(config, { cid: cidFromUuid('6f1d2c3b-4a59-4e6d-8c7b-0a1b2c3d4e5f'), sourceName: SOURCE }, { address: null, broadcast: null })

    const full = ramp(512, 3)
    // An odd length: Art-Net pads it to even, and sACN sends it as it is.
    const short = ramp(23, 7)
    await expect.poll(() => transmitter.send(1, full)).toBe(true)
    expect(transmitter.send(2, short)).toBe(true)
    transmitter.sync()
    transmitter.send(1, full)
    transmitter.terminate(new Map([[1, full]]))

    // On sACN two data packets, a sync and the three terminations; on Art-Net an ArtDmx and an ArtSync.
    await expect.poll(() => heard.length).toBe(8)
    const file = join(dir, 'lighting.pcap')
    writeFileSync(file, pcap(heard))

    // Nothing either dissector calls malformed or warns about.
    const complaints = dissect(file, ['-Y', '_ws.malformed || _ws.expert.severity >= "warning"'])
    expect(complaints, `${version} complained`).toBe('')

    // Every datagram is one of the two protocols, which is what a node's own reader asks first.
    const protocols = (): string => dissect(file, ['-T', 'fields', '-e', 'frame.number', '-e', 'frame.protocols'])
    expect(fields(file, 'acn || artnet', ['frame.number']), protocols()).toHaveLength(8)

    // sACN data: who sent it, at what priority, on which universe, in sequence, terminated last.
    const data = fields(file, 'acn.dmx.universe', [
      'acn.dmx.source_name', 'acn.dmx.priority', 'acn.dmx.universe', 'acn.dmx.seq_number', 'acn.dmx.option_s',
      'acn.dmx.start_code', 'acn.dmx.count', 'acn.cid', 'acn.dmx.sync', 'acn.dmx.data'
    ])
    expect(data).toHaveLength(5)
    data.forEach(([source, priority, universe, sequence, terminated, startCode, count, cid, syncUniverse, slots], index) => {
      expect(source).toBe(SOURCE)
      expect(Number(priority)).toBe(PRIORITY)
      expect(Number(universe)).toBe(SACN_UNIVERSE)
      expect(Number(sequence)).toBe(index)
      expect(terminated === '1' || terminated === 'True').toBe(index >= 2)
      expect(Number(startCode)).toBe(0)
      // The count is the START code and the slots.
      expect(Number(count)).toBe(513)
      expect(cid.replace(/[^0-9a-f]/gi, '').toLowerCase()).toBe('6f1d2c3b4a594e6d8c7b0a1b2c3d4e5f')
      expect(Number(syncUniverse)).toBe(SYNC_UNIVERSE)
      expect(tabledSlots(slots)).toEqual(Buffer.from(full))
    })

    // The layers as the dissector walks them, held to E1.31's own numbers for a full universe: a
    // 638-octet packet is a root PDU of 622, a framing PDU of 600 and a DMP PDU of 523, carrying
    // the DMX protocol (4), streaming DMX (2), and a set-property (2) whose address and data type
    // octet is 0xa1 (virtual, absolute, an equal-size array, one-octet addresses).
    const layers = fields(file, 'acn.dmx.universe', [
      'acn.pdu.length', 'acn.protocol_id', 'acn.dmx_vector', 'acn.dmp_vector',
      'acn.dmp_adt_v', 'acn.dmp_adt_r', 'acn.dmp_adt_d', 'acn.dmp_adt_x', 'acn.dmp_adt_a'
    ])
    for (const row of layers) expect(row).toEqual(['622,600,523', '4', '2', '2', '1', '0', '2', '0', '1'])

    // Both Art-Net packets say Art-Net 4's protocol revision, 14, which a node checks before anything else.
    expect(fields(file, 'artnet', ['artnet.header.protver']).map(([protver]) => protver)).toEqual(['14', '14'])

    // ArtDmx: the Port-Address, the sequence counting from 1, the padded length and the slots.
    const dmx = fields(file, 'artnet.output', ['artnet.output.sequence', 'artnet.output.universe', 'artnet.output.length', 'dmx_chan.data_filter'])
    expect(dmx).toHaveLength(1)
    const [sequence, universe, length, slots] = dmx[0]
    expect(Number(sequence)).toBe(1)
    expect(Number(universe)).toBe(ARTNET_PORT_ADDRESS)
    expect(Number(length)).toBe(24)
    expect(hex(slots)).toEqual(Buffer.concat([Buffer.from(short), Buffer.alloc(1)]))

    // The two sync packets the frame was released by, the sACN one naming the show's sync universe.
    expect(fields(file, 'acn.dmx.sync.universe', ['acn.dmx.sync.universe'])).toEqual([[String(SYNC_UNIVERSE)]])
    expect(fields(file, 'artnet.header.opcode == 0x5200', ['frame.number'])).toHaveLength(1)
  } finally {
    transmitter.terminate(new Map())
    sacn.socket.close()
    artnet.socket.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('sACN universe discovery, as Wireshark reads it: who is sending, and every universe a console could join', async () => {
  const heard: Heard[] = []
  // A real multicast that stays on this machine: sent from the loopback, joined on the loopback.
  // The socket is on every address, because one bound to 127.0.0.1 is handed no multicast.
  const socket = createSocket('udp4')
  socket.on('message', (bytes, remote) => heard.push({ bytes: Buffer.from(bytes), from: remote.port, to: SACN_PORT }))
  await new Promise<void>(resolve => socket.bind(0, () => resolve()))
  // E1.31's Table 9-1: universe 64214 is 239.255.250.214.
  socket.addMembership('239.255.250.214', '127.0.0.1')
  expect(sacnMulticastAddress(64214)).toBe('239.255.250.214')
  const dir = mkdtempSync(join(tmpdir(), 'cr-wire-'))
  const transmitter = new DmxTransmitter({ sacnPort: socket.address().port })
  try {
    // Out of order, past one byte, and more of them than fit on one page; one sent to an address
    // of its own, which no console could join.
    const multicast = [600, 7, ...Array.from({ length: 520 }, (_, at) => 1000 + at)]
    const line = (wireUniverse: number, unicast = false): UniverseOutput => ({
      id: `line-${wireUniverse}`, universe: 1, protocol: 'sacn', transport: unicast ? 'unicast' : 'multicast',
      address: unicast ? '127.0.0.1' : '', wireUniverse, priority: PRIORITY, enabled: true
    })
    transmitter.configure(
      { outputs: [...multicast.map(universe => line(universe)), line(5, true)], inputs: [], sync: true, syncUniverse: SYNC_UNIVERSE, panic: 'hold' },
      { cid: cidFromUuid('6f1d2c3b-4a59-4e6d-8c7b-0a1b2c3d4e5f'), sourceName: SOURCE },
      { address: '127.0.0.1', broadcast: null }
    )
    await expect.poll(() => { transmitter.announce(); return heard.length }).toBe(2)
    const file = join(dir, 'discovery.pcap')
    writeFileSync(file, pcap(heard))

    // The dissector warns of a list out of order (E1.31 §8.5), as well as anything malformed.
    expect(dissect(file, ['-Y', '_ws.malformed || _ws.expert']), `${version} complained`).toBe('')
    const pages = fields(file, 'acn.dmx.discovery.vector', [
      'acn.dmx.discovery.vector', 'acn.dmx.source_name', 'acn.cid', 'acn.dmx.discovery.reserved',
      'acn.dmx.discovery.page', 'acn.dmx.discovery.last_page', 'acn.pdu.length', 'acn.dmx.discovery.list'
    ])
    expect(pages).toHaveLength(2)
    const listed: number[] = []
    pages.forEach(([vector, source, cid, reserved, page, lastPage, lengths, list], index) => {
      expect(Number(vector)).toBe(1)
      expect(source).toBe(SOURCE)
      expect(cid.replace(/[^0-9a-f]/gi, '').toLowerCase()).toBe('6f1d2c3b4a594e6d8c7b0a1b2c3d4e5f')
      expect(Number(reserved)).toBe(0)
      expect([Number(page), Number(lastPage)]).toEqual([index, 1])
      // The three layers' lengths, from E1.31's offsets: the root from 16, the framing from 38, the list from 112.
      const octets = 120 + 2 * (index === 0 ? 512 : 11)
      expect(lengths).toBe([octets - 16, octets - 38, octets - 112].join())
      listed.push(...(list.match(/\d+/g) ?? []).map(Number))
    })
    expect(listed).toEqual([7, SYNC_UNIVERSE, 600, ...Array.from({ length: 520 }, (_, at) => 1000 + at)])
  } finally {
    transmitter.terminate(new Map())
    socket.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

// An ETC Eos family console, as far as a client on the wire can tell.
//
// Cuerunner's OSC integration is written against this rather than against a console on the
// bench. Every address, argument order and argument type below comes from ETC's own
// documentation for Eos v3.3.x — the OSC Dictionary (OSC Inputs / OSC Outputs) and the
// OSC Get page under "Show Control > OSC > Third-Party Integration" — so a spec can hold
// the app to the vendor's worked examples instead of to this file's opinion.
//
// Running the file directly starts the same peer as a tool: point QLab, Protokol or a
// Bitfocus Companion at the printed port and watch what an integration of your own says.
//
// Assumptions this peer makes, where the documentation is silent or a client is likely to
// differ, are marked "Assumption:" in the comments below.

import { createSocket } from 'node:dgram'
import type { RemoteInfo, Socket as UdpSocket } from 'node:dgram'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server as HttpServer } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import type { AddressInfo, Server as TcpServer, Socket as TcpSocket } from 'node:net'
import { hostname } from 'node:os'
import { encodeSlip, SlipDecoder } from '../../src/main/eos/framing'

// ── OSC 1.0 ─────────────────────────────────────────────────────────────────

/** A message argument: int32, float32, string, or the no-payload T/F pair. */
export type OscArg = number | string | boolean

export interface OscMessage {
  address: string
  args: OscArg[]
}

/** An OSC-string: UTF-8, NUL-terminated, then NUL-padded out to four bytes. */
function oscString(value: string): Buffer {
  const bytes = Buffer.from(value, 'utf8')
  const cell = Buffer.alloc((bytes.length + 4) & ~3)
  bytes.copy(cell)
  return cell
}

/** Read an OSC-string at `offset`, and say where the next one starts. */
function readString(buffer: Buffer, offset: number): { value: string; next: number } | null {
  const end = buffer.indexOf(0, offset)
  if (end === -1) return null
  return { value: buffer.toString('utf8', offset, end), next: (end + 4) & ~3 }
}

function typeTags(args: OscArg[]): string {
  let tags = ','
  for (const arg of args) {
    if (typeof arg === 'string') tags += 's'
    else if (typeof arg === 'number') tags += Number.isInteger(arg) ? 'i' : 'f'
    else tags += arg ? 'T' : 'F'
  }
  return tags
}

export function encodeOsc(message: OscMessage): Buffer {
  const cells: Buffer[] = [oscString(message.address), oscString(typeTags(message.args))]
  for (const arg of message.args) {
    if (typeof arg === 'string') {
      cells.push(oscString(arg))
    } else if (typeof arg === 'number') {
      const cell = Buffer.alloc(4)
      if (Number.isInteger(arg)) cell.writeInt32BE(arg)
      else cell.writeFloatBE(arg)
      cells.push(cell)
    }
  }
  return Buffer.concat(cells)
}

/**
 * Decode one packet. Nothing a client can put on a UDP socket may throw here: a peer
 * taken down by a malformed datagram takes the spec's own failure message with it, so an
 * unreadable packet decodes to no messages rather than an exception.
 *
 * Bundles are unwrapped and their timetag dropped: this stands in for a device, and a
 * device does not schedule its client's messages.
 */
export function decodeOscPacket(buffer: Buffer): OscMessage[] {
  if (buffer.subarray(0, 7).toString('ascii') === '#bundle') {
    const messages: OscMessage[] = []
    let offset = 16 // "#bundle" + NUL + the 8-byte timetag
    while (offset + 4 <= buffer.length) {
      const size = buffer.readInt32BE(offset)
      offset += 4
      if (size <= 0 || offset + size > buffer.length) break
      messages.push(...decodeOscPacket(buffer.subarray(offset, offset + size)))
      offset += size
    }
    return messages
  }

  const address = readString(buffer, 0)
  if (!address || !address.value.startsWith('/')) return []
  const message: OscMessage = { address: address.value, args: [] }
  // OSC 1.1 lets the type-tag string be dropped when there are no arguments.
  if (address.next >= buffer.length) return [message]

  const tags = readString(buffer, address.next)
  if (!tags || !tags.value.startsWith(',')) return [message]

  let offset = tags.next
  for (const tag of tags.value.slice(1)) {
    if (tag === 'T' || tag === 'F') {
      message.args.push(tag === 'T')
      continue
    }
    if (tag === 'i' || tag === 'f') {
      if (offset + 4 > buffer.length) break
      message.args.push(tag === 'i' ? buffer.readInt32BE(offset) : buffer.readFloatBE(offset))
      offset += 4
      continue
    }
    if (tag === 's') {
      const value = readString(buffer, offset)
      if (!value || value.next > buffer.length) break
      message.args.push(value.value)
      offset = value.next
      continue
    }
    // Blob, timetag, MIDI, ...: the length of the payload is not something to guess at,
    // so the arguments read so far are the message.
    break
  }
  return [message]
}

// ── The show ────────────────────────────────────────────────────────────────

export interface EosCue {
  /** Cue list number, as the console numbers them. */
  list: number
  number: number
  label: string
  /**
   * Cue time in seconds — the unit `/eos/out/active/cue/text` prints ("1/1 Label 5.0").
   * The list packets carry milliseconds, as the dictionary's own example does: 5000 for
   * a five-second cue.
   */
  upTime?: number
  /** Parts above the base cue. The dictionary's part count is "not including base cue". */
  parts?: number
  notes?: string
  scene?: string
}

/** A cue as it is being played back, which is what the active/pending strings describe. */
export interface EosPlaybackCue {
  list: number
  cue: number
  part: number
  label: string
}

export interface EosCueListBank {
  bank: number
  list: number
  /** Rows the console was asked to show before and after the current cue. */
  prev: number
  pending: number
  /** The 0-based cue the window starts at, after the current cue was accounted for. */
  offset: number
  rows: Array<{ index: number; cue: number; label: string; notes: string; scene: string; duration: number }>
}

/** What the peer thinks, which is what the control endpoint serves as JSON. */
export interface EosState {
  /** Which lane the peer is in: its own model, a console it proxies, or a recording. */
  mode: 'model' | 'upstream' | 'replay'
  version: string
  fixtureLibraryVersion: string
  cueSendString: string | null
  subscribers: number
  /** Per cue list, how many notifications have gone out. They only count upward. */
  sequences: Record<number, number>
  playback: Record<number, { active: EosPlaybackCue | null; pending: EosPlaybackCue | null }>
  banks: Record<number, EosCueListBank>
  lastKey: string | null
  lastCommand: string | null
  /** The last thing a handler choked on, so a human can curl it rather than guess. */
  lastError: string | null
}

export interface EosInbound extends OscMessage {
  at: number
  from: { address: string; port: number }
  /** The datagram exactly as it arrived, which is what a recording keeps. */
  bytes: string
}

export interface EosOutbound extends OscMessage {
  at: number
  to: { address: string; port: number }
  /** The datagram exactly as it went out, which is what a recording replays. */
  bytes: string
}

/** Which end of the wire a recorded message belongs to. */
export type EosDirection = 'to-console' | 'from-console'

export interface EosExchange {
  /** Milliseconds since the first message of the recording. */
  at: number
  direction: EosDirection
  address: string
  args: OscArg[]
  /** The datagram as it was sent, so a replay is byte-exact rather than a re-encoding of
   *  the parse. A hand-written fixture may leave it out and be re-encoded. */
  bytes: string
}

/**
 * A session with a console, in both directions, with enough provenance to judge before it
 * is trusted: which console, which firmware, who recorded it and what they were doing.
 */
export interface EosRecording {
  provenance: {
    kind: 'eos'
    /** The console this came from, as host:port, when the peer was proxying one. */
    target: string | null
    version: string
    /** Whether `version` is the console's own answer or the string the peer was started with. */
    versionSource: 'console' | 'option'
    recordedAt: string
    recordedBy: string
    note: string
    /** A recording is not a pacing file; see the replay lane. */
    timing: string
  }
  exchanges: EosExchange[]
}

const RECORDING_TIMING =
  'a replay sends each answer as fast as its consumer reads it; the offsets are for judging the fixture, not for pacing a reply'

export interface EosPeerPatch {
  channel: number
  part?: number
  label: string
  manufacturer?: string
  model?: string
  address: number
  level?: number
  gel?: string
  text1?: string
}

export interface EosPeerGroup {
  number: number
  label: string
  channels: number[]
}

export interface EosPeerTarget {
  number: number
  label: string
}

export interface EosPeerOptions {
  /** Default 127.0.0.1: a peer on the loopback is what a spec wants, and a device on the
   *  network is what `--host 0.0.0.0` is for. */
  host?: string
  /** 0 — the default — binds an ephemeral port, so two specs never fight over 8000. */
  port?: number
  /** Optional TCP OSC 1.1 SLIP listener (0 = ephemeral, 3032 = Eos default). */
  tcpPort?: number
  /** Undefined starts no control endpoint; 0 takes an ephemeral port, as the UDP side does. */
  controlPort?: number
  cues?: EosCue[]
  patch?: EosPeerPatch[]
  groups?: EosPeerGroup[]
  palettes?: EosPeerTarget[]
  subs?: EosPeerTarget[]
  macros?: EosPeerTarget[]
  /** Setup > System > Show Control > OSC > OSC Cue Send String. */
  cueSendString?: string
  /**
   * Setup > System > Show Control > OSC > OSC UDP TX IP Address and OSC UDP TX Port. With
   * one configured, everything the peer sends goes there — a console has a single OSC
   * output and does not care who asked. Without one the peer falls back to the client that
   * is talking to it, which is what makes it usable as a tool from a laptop.
   */
  tx?: { host: string; port: number }
  /**
   * A real console to sit in front of, as `host:port`. With one, the peer stops answering
   * from its own model: what a client sends is forwarded to the console verbatim, and what
   * the console sends back — to this peer, which is where its OSC TX has to point — is
   * relayed to `tx`. The client on the other side cannot tell the difference.
   */
  upstream?: { host: string; port: number }
  /** Write every datagram of the session, both directions, to this file as it happens. */
  record?: string
  /** Who is taking the recording, for its provenance. Defaults to this machine's name. */
  recordedBy?: string
  /** What the recording is of, for its provenance. */
  recordNote?: string
  /**
   * Answer from a recording instead of from the model: the console-side messages that
   * followed a request in the recording go to `tx`, in order and as fast as the consumer
   * reads them. An address the recording has no answer for gets no answer, exactly like
   * the console that was recorded.
   */
  replay?: string
  version?: string
  fixtureLibraryVersion?: string
  /** Every message either way, for a human watching the tool. */
  log?: (line: string) => void
}

export interface EosPeer {
  host: string
  /** The port the socket actually bound. */
  port: number
  /** The TCP SLIP port when `tcpPort` was requested, otherwise null. */
  tcpPort: number | null
  controlPort: number | null
  /** Where unsolicited output goes, when a destination was configured. */
  tx: { host: string; port: number } | null
  /** What clients sent, decoded, in the order it arrived. */
  received: EosInbound[]
  /** What the peer put on the wire, decoded, in the order it went out. */
  sent: EosOutbound[]
  state: EosState
  close(): Promise<void>
}

// Cue 12 is here because that is where the operator's cue send string example lands:
// `%1` of cue 12 is how `/go/12` gets on the wire.
const DEFAULT_SHOW: EosCue[] = [
  { list: 1, number: 1, label: 'Preshow', upTime: 3 },
  { list: 1, number: 2, label: 'Act One', upTime: 5, parts: 2, notes: 'wings' },
  { list: 1, number: 12, label: 'Blackout', upTime: 2 },
  { list: 2, number: 1, label: 'Encore', upTime: 4 }
]

/** The dictionary's cue packet, argument by argument: see `cueArguments`. */
const CUE_ARGUMENTS = 31

/** An address segment that has to be a number for the message to mean anything. */
function segment(value: string | undefined): number | null {
  if (value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** A stable UID: derived from list and cue number so a client sees the same one every
 *  run, where a console mints one per cue and quotes it back for the life of the show. */
function cueUid(list: number, cue: EosCue): string {
  const tail = (list * 1_000_000 + Math.round(cue.number * 1000)).toString(16).toUpperCase().padStart(12, '0')
  return `00000000-0000-0000-0000-${tail}`
}

/**
 * A fixture is a file someone copies between machines, so it is written through a rename —
 * a reader never sees half of one — and it is rewritten whole on every exchange, so what
 * is on disk is the session so far even if the process is killed. A session is hundreds of
 * datagrams, not millions, which is what makes that affordable.
 */
function writeRecording(path: string, recording: EosRecording): void {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(recording, null, 2)}\n`)
  renameSync(`${path}.tmp`, path)
}

/** The datagram to put back on the wire: the recording's own bytes when it has them, and
 *  otherwise an encoding of what it parsed, so a hand-written fixture needs no hex. */
function exchangeBytes(exchange: EosExchange): Buffer {
  return /^([0-9a-f]{2})+$/i.test(exchange.bytes)
    ? Buffer.from(exchange.bytes, 'hex')
    : encodeOsc({ address: exchange.address, args: exchange.args })
}

/**
 * What the recorded console said after each request, by request address. An answer belongs
 * to the last request recorded before it, which is the order a console answers in; a
 * console that spoke first, before any request, cannot be attributed to one and is left
 * out of the answers.
 */
function groupAnswers(exchanges: EosExchange[]): Map<string, EosExchange[][]> {
  const answers = new Map<string, EosExchange[][]>()
  let current: EosExchange[] = []
  for (const exchange of exchanges) {
    if (exchange.direction === 'from-console') {
      current.push(exchange)
      continue
    }
    current = []
    const groups = answers.get(exchange.address)
    if (groups) groups.push(current)
    else answers.set(exchange.address, [current])
  }
  return answers
}

/** Load a recording for replay. Every failure is a sentence a human can act on: the file
 *  came off another machine, and "there is no file there" is the usual fault. */
function loadRecording(path: string): Map<string, EosExchange[][]> {
  const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error))
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    throw new Error(`no recording at ${path}: ${describe(error)}`)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`${path} is not JSON: ${describe(error)}`)
  }
  if (typeof parsed !== 'object' || parsed === null || !('exchanges' in parsed) || !Array.isArray(parsed.exchanges)) {
    throw new Error(`${path} is not an Eos recording: no list of exchanges`)
  }

  const exchanges = parsed.exchanges.map((entry: unknown, index: number): EosExchange => {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      !('direction' in entry) ||
      !('address' in entry) ||
      !('args' in entry) ||
      !('bytes' in entry) ||
      !('at' in entry)
    ) {
      throw new Error(`${path}: exchange ${index} is not a recorded message`)
    }
    if (entry.direction !== 'to-console' && entry.direction !== 'from-console') {
      throw new Error(`${path}: exchange ${index} is neither to nor from a console`)
    }
    if (typeof entry.address !== 'string' || typeof entry.bytes !== 'string' || typeof entry.at !== 'number' || !Array.isArray(entry.args)) {
      throw new Error(`${path}: exchange ${index} has a field of the wrong type`)
    }
    const args: OscArg[] = []
    for (const arg of entry.args) {
      if (typeof arg === 'string' || typeof arg === 'number' || typeof arg === 'boolean') args.push(arg)
      else throw new Error(`${path}: exchange ${index} has an argument that is not a number, string or bool`)
    }
    return { at: entry.at, direction: entry.direction, address: entry.address, args, bytes: entry.bytes }
  })

  return groupAnswers(exchanges)
}

interface CueList {
  label: string
  cues: EosCue[]
  byNumber: Map<number, EosCue>
}

interface Target {
  address: string
  port: number
  subscribed: boolean
}

/** The port something is bound to. A socket reports a path when it is a unix socket and
 *  nothing at all before it listens; neither is a case this peer can be in. */
function boundPort(of: { address(): string | AddressInfo | null }, what: string): number {
  const bound = of.address()
  if (typeof bound === 'string' || bound === null) throw new Error(`${what} is not bound to a port`)
  return bound.port
}

// ── The peer ────────────────────────────────────────────────────────────────

export async function startEosPeer(options: EosPeerOptions = {}): Promise<EosPeer> {
  const host = options.host ?? '127.0.0.1'
  const cueSendString = options.cueSendString ?? null
  const log = options.log
  const startedAt = Date.now()

  const upstream: Target | null = options.upstream
    ? { address: options.upstream.host, port: options.upstream.port, subscribed: false }
    : null
  if (upstream !== null && options.replay !== undefined) {
    throw new Error('a peer cannot proxy a console and answer from a recording at once: set upstream or replay, not both')
  }
  const mode: EosState['mode'] = options.replay !== undefined ? 'replay' : upstream !== null ? 'upstream' : 'model'
  const answers = options.replay === undefined ? null : loadRecording(options.replay)
  const answerCursors = new Map<string, number>()

  const recordPath = options.record ?? null
  const recording: EosRecording | null = recordPath
    ? {
        provenance: {
          kind: 'eos',
          target: upstream === null ? null : `${upstream.address}:${upstream.port}`,
          version: options.version ?? '3.3.6.0',
          versionSource: 'option',
          recordedAt: new Date(startedAt).toISOString(),
          recordedBy: options.recordedBy ?? hostname(),
          note: options.recordNote ?? '',
          timing: RECORDING_TIMING
        },
        exchanges: []
      }
    : null
  // Written before the socket opens, so a path that cannot be written is this call's
  // error and not a surprise in the middle of a show.
  if (recording && recordPath) writeRecording(recordPath, recording)
  let consoleVersion: string | null = null

  const lists = new Map<number, CueList>()
  for (const cue of options.cues ?? DEFAULT_SHOW) {
    let list = lists.get(cue.list)
    if (!list) {
      list = { label: `Cue List ${cue.list}`, cues: [], byNumber: new Map() }
      lists.set(cue.list, list)
    }
    list.cues.push(cue)
    list.byNumber.set(cue.number, cue)
  }
  for (const list of lists.values()) list.cues.sort((a, b) => a.number - b.number)
  const listNumbers = [...lists.keys()].sort((a, b) => a - b)
  const patchList: EosPeerPatch[] = (options.patch ?? []).map(p => ({ ...p }))
  const groupList: EosPeerGroup[] = (options.groups ?? []).map(g => ({ ...g, channels: [...g.channels] }))
  const paletteList: EosPeerTarget[] = (options.palettes ?? []).map(p => ({ ...p }))
  const subList: EosPeerTarget[] = (options.subs ?? []).map(s => ({ ...s }))
  const macroList: EosPeerTarget[] = (options.macros ?? []).map(m => ({ ...m }))
  const tcpClients = new Set<TcpSocket>()

  const state: EosState = {
    mode,
    version: options.version ?? '3.3.6.0',
    fixtureLibraryVersion: options.fixtureLibraryVersion ?? '3.3.6.1',
    cueSendString,
    subscribers: 0,
    sequences: {},
    playback: {},
    banks: {},
    lastKey: null,
    lastCommand: null,
    lastError: null
  }

  const socket: UdpSocket = createSocket('udp4')
  await new Promise<void>((resolve, reject) => {
    socket.once('error', reject)
    socket.bind(options.port ?? 0, host, () => {
      socket.off('error', reject)
      resolve()
    })
  })
  const port = boundPort(socket, 'the OSC socket')

  const received: EosInbound[] = []
  const sent: EosOutbound[] = []
  const targets = new Map<string, Target>()
  let lastSender: Target | null = null
  const tx: Target | null = options.tx ? { address: options.tx.host, port: options.tx.port, subscribed: false } : null

  /**
   * Who gets a message: the configured OSC TX destination if there is one, otherwise the
   * clients that subscribed, otherwise whoever last spoke. Assumption: a client cannot
   * say where it wants a cue event — a console's output destination is configured in the
   * desk, not in the message — so with no TX destination the peer answers the client it
   * is talking to, which is what makes driving it by hand work. A notification is only
   * ever what a subscription buys, so with neither a destination nor a subscriber there
   * is nobody to notify.
   */
  function outputTargets(subscribedOnly: boolean): Target[] {
    if (tx) return [tx]
    const subscribed = [...targets.values()].filter((target) => target.subscribed)
    if (subscribed.length > 0) return subscribed
    return subscribedOnly || !lastSender ? [] : [lastSender]
  }

  /**
   * Put a datagram on the wire, and keep it: `sent` is this peer's own record of the
   * session, and a recording being written takes it as the console's voice only when the
   * peer is the one speaking — a forward or a relay is a message from one of the two ends
   * rather than from this peer.
   */
  function transmit(bytes: Buffer, message: OscMessage, target: Target, voice: boolean): void {
    // A client that stopped listening is not this peer's problem: the error a UDP send
    // would report is the socket's, and nothing here can act on it.
    socket.send(bytes, target.port, target.address, () => {})
    const outbound: EosOutbound = {
      ...message,
      at: Date.now(),
      to: { address: target.address, port: target.port },
      bytes: bytes.toString('hex')
    }
    sent.push(outbound)
    if (voice) record('from-console', outbound)
    log?.(`> ${describe(message)}`)
  }

  /** Output the peer voices itself: the model's answers, or a replayed console's. */
  function send(message: OscMessage, subscribedOnly = false): void {
    const bytes = encodeOsc(message)
    for (const target of outputTargets(subscribedOnly)) transmit(bytes, message, target, true)
    if (tcpClients.size > 0) {
      const framed = encodeSlip(bytes)
      for (const client of tcpClients) {
        if (!client.destroyed) client.write(framed)
      }
      const outbound: EosOutbound = {
        ...message,
        at: Date.now(),
        to: { address: host, port: tcpPort ?? 0 },
        bytes: bytes.toString('hex')
      }
      if (outputTargets(subscribedOnly).length === 0) sent.push(outbound)
    }
  }

  /** Output carried between the two ends: a client's words to a console, or vice versa. */
  function relay(bytes: Buffer, message: OscMessage): void {
    for (const target of outputTargets(false)) transmit(bytes, message, target, false)
  }

  /** Add an exchange and put the fixture back on disk, where it can be read at any moment. */
  function record(direction: EosDirection, message: EosInbound | EosOutbound): void {
    if (!recording || recordPath === null) return
    recording.exchanges.push({
      at: Math.max(0, message.at - startedAt),
      direction,
      address: message.address,
      args: message.args,
      bytes: message.bytes
    })
    // A fixture that says where its version came from is one a reader can judge, and the
    // console's own answer beats the string this peer was started with.
    if (consoleVersion !== null) {
      recording.provenance.version = consoleVersion
      recording.provenance.versionSource = 'console'
    }
    writeRecording(recordPath, recording)
  }

  /**
   * What the recorded console said last time this address was asked. Assumption: a console
   * is idempotent, so asking more often than the recording has answers repeats the last
   * answer it has rather than falling silent — the alternative makes a spec's third fire
   * of the same cue behave unlike the first two.
   */
  function replayAnswers(address: string): EosExchange[] {
    const groups = answers?.get(address)
    if (!groups || groups.length === 0) return []
    const index = Math.min(answerCursors.get(address) ?? 0, groups.length - 1)
    answerCursors.set(address, index + 1)
    return groups[index]
  }

  function describe(message: OscMessage): string {
    return message.args.length === 0 ? message.address : `${message.address} ${JSON.stringify(message.args)}`
  }

  function playbackFor(list: number): EosState['playback'][number] {
    const playback = state.playback[list]
    if (playback) return playback
    const created: EosState['playback'][number] = { active: null, pending: null }
    state.playback[list] = created
    return created
  }

  /**
   * The dictionary's empty target packet: the target address and no arguments. It is what
   * a console sends for a cue that does not exist. Assumption: this peer answers *any*
   * instruction naming a cue it cannot resolve with it, so a client sees the refusal on a
   * documented address instead of inferring it from silence.
   */
  function refuse(list: number, cue: number, part: number): void {
    send({ address: `/eos/out/get/cue/${list}/${cue}/${part}`, args: [] })
  }

  /**
   * The cue packet, in the dictionary's order and of its types: list index, UID, label,
   * the five time/delay pairs, preheat, curve, rate, mark, block, assert, link, follow,
   * hang, all fade, loop, solo, timecode, part count, notes, scene, scene end, part
   * index. That is 31 arguments, sent as one packet — the `/list/<arg index>/<arg count>`
   * convention is what lets a console split them, and zero is where this one starts.
   */
  function cueArguments(list: number, cue: EosCue, part: number): OscArg[] {
    return [
      list,
      cueUid(list, cue),
      cue.label,
      Math.round((cue.upTime ?? 0) * 1000), 0,
      0, 0,
      0, 0,
      0, 0,
      0, 0,
      false,
      0,
      100,
      '', '', '',
      -1,
      0, 0,
      false,
      0,
      false,
      '',
      cue.parts ?? 0,
      cue.notes ?? '',
      cue.scene ?? '',
      false,
      part === 0 ? -1 : part
    ]
  }

  function answerCue(list: number, cue: number, part: number): void {
    const found = lists.get(list)?.byNumber.get(cue)
    if (!found || part > (found.parts ?? 0)) {
      refuse(list, cue, part)
      return
    }
    const address = `/eos/out/get/cue/${list}/${cue}/${part}/list/0/${CUE_ARGUMENTS}`
    send({ address, args: cueArguments(list, found, part) })
  }

  /** The console's implicit cue string, which the active and pending output both use. */
  function cueText(list: number, cue: EosCue): string {
    return `${list}/${cue.number} ${cue.label} ${(cue.upTime ?? 0).toFixed(1)}`
  }

  /**
   * Tell subscribers that a cue changed. The dictionary's list convention is in the
   * address: the packet starts at argument 0, and the count is the whole logical list —
   * the sequence number and the ids that changed.
   */
  function notify(list: number, cue: number): void {
    if (outputTargets(true).length === 0) return
    const sequence = (state.sequences[list] ?? 0) + 1
    state.sequences[list] = sequence
    const args: OscArg[] = [sequence, cue]
    send({ address: `/eos/out/notify/cue/${list}/list/0/${args.length}`, args }, true)
  }

  /**
   * An OSC Cue Send String replaces the cue event message — that is how an operator makes
   * Eos say `/go/12` instead of `/eos/out/event/cue/1/12/fire`. Wildcards, as the online
   * help lists them: %1 cue number, %2 cue list number, %3 cue whole number, %4 cue point
   * number, %5 cue label. Assumption: they are substituted as written, since the console
   * does not escape them either — a label with a space in it makes an address that is not
   * legal OSC, and a format string that quotes labels should say so.
   */
  function cueSendAddress(format: string, list: number, cue: EosCue): string {
    const number = String(cue.number)
    const [whole, point = '0'] = number.split('.')
    const values: Record<string, string> = { '1': number, '2': String(list), '3': whole, '4': point, '5': cue.label }
    return format.replace(/%([1-5])/g, (match, index: string) => values[index] ?? match)
  }

  function fire(list: number, cue: number, part: number): void {
    const entry = lists.get(list)
    const found = entry?.byNumber.get(cue)
    if (!entry || !found || part > (found.parts ?? 0)) {
      refuse(list, cue, part)
      return
    }

    const playback = playbackFor(list)
    playback.active = { list, cue, part, label: found.label }
    const next = entry.cues[entry.cues.indexOf(found) + 1]
    playback.pending = next ? { list, cue: next.number, part: 0, label: next.label } : null

    const event: OscMessage = cueSendString
      ? { address: cueSendAddress(cueSendString, list, found), args: [] }
      : { address: `/eos/out/event/cue/${list}/${cue}/fire`, args: [found.label] }
    send(event)
    send({ address: '/eos/out/active/cue/text', args: [cueText(list, found)] })
    // Nothing is pending at the end of a list, and a console does not invent a cue to
    // say is next.
    if (next) send({ address: '/eos/out/pending/cue/text', args: [cueText(list, next)] })

    notify(list, cue)
  }

  /**
   * [Go] on the main playback: fire what is pending, and start the list if nothing has
   * ever run on it. At the end of a list nothing is pending and nothing happens, as on a
   * console. Keys the peer does not model are recorded and nothing else.
   */
  function pressKey(key: string): void {
    state.lastKey = key
    if (key !== 'go' && key !== 'go_0') return
    const list = listNumbers[0]
    if (list === undefined) return
    const playback = playbackFor(list)
    const next = playback.pending?.cue ?? (playback.active ? null : lists.get(list)?.cues[0]?.number)
    if (next !== null && next !== undefined) fire(list, next, 0)
  }

  /**
   * `/eos/cuelist/<bank>/config/<list>/<prev>/<pending>[/<offset>]`: which cue list an OSC
   * bank should show and how much of it. The console answers by pushing the bank's label
   * and then a row per cue in the window.
   */
  function configureBank(bank: number, list: number, prev: number, pending: number, offset: number | null): void {
    const entry = lists.get(list)
    const cues = entry?.cues ?? []
    const active = state.playback[list]?.active
    const activeIndex = active ? cues.findIndex((cue) => cue.number === active.cue) : -1
    // Rows before and after the current cue, per the dictionary; when the optional
    // offset is given the window starts at that 0-based cue instead, which is what a
    // caller paging a bank away from the current cue is asking for.
    const start = offset ?? Math.max(0, activeIndex - prev)
    const window = cues.slice(start, start + prev + 1 + pending)

    state.banks[bank] = {
      bank,
      list,
      prev,
      pending,
      offset: start,
      rows: window.map((cue, index) => ({
        index: index + 1,
        cue: cue.number,
        label: cue.label,
        notes: cue.notes ?? '',
        scene: cue.scene ?? '',
        duration: Math.round((cue.upTime ?? 0) * 1000)
      }))
    }

    // The dictionary types <total cues> as a String and its own example sends 10
    // unquoted; the example is what a client parses, so an int goes on the wire.
    send({ address: `/eos/out/cuelist/${bank}`, args: [entry?.label ?? `Cue List ${list}`, cues.length, 0] })
    for (const row of state.banks[bank].rows) {
      const args: OscArg[] = [
        `${row.cue} ${row.label}`, // <OSC label>: the cue number and the label
        String(row.cue),
        row.label,
        row.notes,
        row.scene,
        false, // scene end
        row.duration,
        -1 // remaining: -1 when the cue is not counting down
      ]
      send({ address: `/eos/out/cuelist/${bank}/${row.index}`, args })
    }
  }

  function handle(message: OscMessage, from: Target): void {
    // In the replay lane the recording is the console: whatever it said after this message
    // goes out in order, and an address it never answered is left unanswered.
    if (answers) {
      for (const answer of replayAnswers(message.address)) {
        const answerMessage: OscMessage = { address: answer.address, args: answer.args }
        for (const target of outputTargets(false)) transmit(exchangeBytes(answer), answerMessage, target, true)
      }
      return
    }

    const raw = message.address
    const equals = raw.indexOf('=')
    const segments = (equals === -1 ? raw : raw.slice(0, equals)).split('/')
    // ETC writes a message's first argument as `address=value`. Whether that value is in
    // the address or in the argument list is up to the client's OSC library, so both
    // spellings are read here: `/eos/subscribe=1` and `/eos/subscribe` with an int 1.
    const inline = equals === -1 ? null : raw.slice(equals + 1)
    const at = (...expected: string[]): boolean => expected.every((value, index) => segments[index + 2] === value)

    if (segments[1] !== 'eos') return

    if (segments.length === 3 && at('ping')) {
      send({ address: '/eos/out/ping', args: message.args })
      return
    }

    if (segments.length === 4 && at('get', 'version')) {
      send({ address: '/eos/out/get/version', args: [state.version, state.fixtureLibraryVersion, 0] })
      return
    }

    if (segments.length === 5 && at('get', 'cuelist', 'count')) {
      send({ address: '/eos/out/get/cuelist/count', args: [listNumbers.length] })
      return
    }

    if (segments.length === 6 && at('get', 'cuelist', 'index')) {
      const idx = segment(segments[5])
      const listNum = idx === null ? undefined : listNumbers[idx]
      if (listNum === undefined) return
      const label = lists.get(listNum)?.label ?? `Cue List ${listNum}`
      send({ address: `/eos/out/get/cuelist/${listNum}/list/0/3`, args: [idx!, `cl-${listNum}`, label] })
      return
    }

    if (at('get', 'cue') && segments.length === 6 && segments[5] === 'count') {
      const list = segment(segments[4])
      if (list === null) return
      send({ address: `/eos/out/get/cue/${list}/count`, args: [lists.get(list)?.cues.length ?? 0] })
      return
    }

    if (at('get', 'cue') && segments.length === 7 && segments[5] === 'index') {
      const list = segment(segments[4])
      const idx = segment(segments[6])
      const found = list === null || idx === null ? undefined : lists.get(list)?.cues[idx]
      if (!found || list === null) return
      answerCue(list, found.number, 0)
      return
    }

    if (segments.length === 5 && at('get', 'patch', 'count')) {
      send({ address: '/eos/out/get/patch/count', args: [patchList.length] })
      return
    }

    if (segments.length === 6 && at('get', 'patch', 'index')) {
      const idx = segment(segments[5])
      const item = idx === null ? undefined : patchList[idx]
      if (!item) return
      send({
        address: `/eos/out/get/patch/${item.channel}/${item.part ?? 1}/list/0/10`,
        args: [
          idx!,
          `patch-${item.channel}`,
          item.label,
          item.manufacturer ?? 'ETC',
          item.model ?? 'Source Four LED',
          item.address,
          item.level ?? 0,
          item.gel ?? '',
          item.text1 ?? '',
          ''
        ]
      })
      return
    }

    if (segments.length === 5 && at('get', 'group', 'count')) {
      send({ address: '/eos/out/get/group/count', args: [groupList.length] })
      return
    }

    if (segments.length === 6 && at('get', 'group', 'index')) {
      const idx = segment(segments[5])
      const grp = idx === null ? undefined : groupList[idx]
      if (!grp) return
      send({ address: `/eos/out/get/group/${grp.number}/list/0/3`, args: [idx!, `grp-${grp.number}`, grp.label] })
      send({ address: `/eos/out/get/group/${grp.number}/channels/list/0/${grp.channels.length + 2}`, args: [idx!, `grp-${grp.number}`, ...grp.channels] })
      return
    }

    if (segments.length === 5 && at('get', 'cp', 'count')) {
      send({ address: '/eos/out/get/cp/count', args: [paletteList.length] })
      return
    }

    if (segments.length === 6 && at('get', 'cp', 'index')) {
      const idx = segment(segments[5])
      const cp = idx === null ? undefined : paletteList[idx]
      if (!cp) return
      send({ address: `/eos/out/get/cp/${cp.number}/list/0/3`, args: [idx!, `cp-${cp.number}`, cp.label] })
      return
    }

    if (segments.length === 5 && at('get', 'sub', 'count')) {
      send({ address: '/eos/out/get/sub/count', args: [subList.length] })
      return
    }

    if (segments.length === 6 && at('get', 'sub', 'index')) {
      const idx = segment(segments[5])
      const sub = idx === null ? undefined : subList[idx]
      if (!sub) return
      send({ address: `/eos/out/get/sub/${sub.number}/list/0/3`, args: [idx!, `sub-${sub.number}`, sub.label] })
      return
    }

    if (segments.length === 5 && at('get', 'macro', 'count')) {
      send({ address: '/eos/out/get/macro/count', args: [macroList.length] })
      return
    }

    if (segments.length === 6 && at('get', 'macro', 'index')) {
      const idx = segment(segments[5])
      const macro = idx === null ? undefined : macroList[idx]
      if (!macro) return
      send({ address: `/eos/out/get/macro/${macro.number}/list/0/3`, args: [idx!, `macro-${macro.number}`, macro.label] })
      return
    }

    if (at('get', 'cue') && (segments.length === 6 || segments.length === 7)) {
      const list = segment(segments[4])
      const cue = segment(segments[5])
      const part = segments.length === 7 ? segment(segments[6]) : 0
      if (list === null || cue === null || part === null) return
      answerCue(list, cue, part)
      return
    }

    if (segments.length === 4 && at('cue', 'fire')) {
      // `/eos/cue/fire=<cue>`, where <cue> is a cue number on its own or the
      // `<list>/<cue>[/<part>]` form the other spellings use. Assumption: a bare number
      // is a cue on the first cue list, which is the one a console has selected.
      const target = inline ?? (typeof message.args[0] === 'number' ? String(message.args[0]) : null)
      if (target === null) return
      const [list, cue, part] = target.split('/')
      const listNumber = segment(list)
      const cueNumber = segment(cue)
      if (listNumber === null) return
      if (cueNumber === null) {
        fire(listNumbers[0] ?? listNumber, listNumber, segment(part ?? '0') ?? 0)
        return
      }
      fire(listNumber, cueNumber, segment(part ?? '0') ?? 0)
      return
    }

    if (at('cue') && segments[segments.length - 1] === 'fire' && (segments.length === 5 || segments.length === 6 || segments.length === 7)) {
      const [list, cue, part] =
        segments.length === 5
          ? [listNumbers[0] ?? 1, segment(segments[3]), 0]
          : segments.length === 6
            ? [segment(segments[3]), segment(segments[4]), 0]
            : [segment(segments[3]), segment(segments[4]), segment(segments[5])]
      if (list === null || cue === null || part === null) return
      fire(list, cue, part)
      return
    }

    if (segments.length === 4 && at('key')) {
      pressKey(segments[3])
      return
    }

    if (segments.length === 3 && (at('cmd') || at('newcmd'))) {
      const command = typeof message.args[0] === 'string' ? message.args[0] : null
      if (command === null) return
      state.lastCommand = command
      // The dictionary's output is `"LIVE: Cue 1 : Chan 1 #", 0` — the command line as
      // the console took it, and an error flag. This peer has no command line to echo,
      // so it repeats what it was handed, terminated the way a console terminates one.
      send({ address: '/eos/out/cmd', args: [command.endsWith('#') ? command : `${command} #`, 0] })
      return
    }

    if (segments.length === 4 && at('chan')) {
      const ch = segment(segments[3])
      const level = typeof message.args[0] === 'number' ? message.args[0] : null
      if (ch !== null && level !== null) {
        const entry = patchList.find(p => p.channel === ch)
        if (entry) entry.level = Math.round(level)
        send({ address: '/eos/out/active/chan', args: [`${ch}  [${Math.round(level)}]`] })
      }
      return
    }

    if (segments.length === 5 && at('macro') && segments[4] === 'fire') {
      const num = segment(segments[3])
      if (num !== null) state.lastCommand = `Macro ${num}`
      return
    }

    if (segments.length === 4 && at('sub')) {
      const num = segment(segments[3])
      if (num !== null) state.lastCommand = `Sub ${num} ${message.args[0] ?? 0}`
      return
    }

    if (at('cuelist') && segments[4] === 'config' && (segments.length === 8 || segments.length === 9)) {
      const bank = segment(segments[3])
      const list = segment(segments[5])
      const prev = segment(segments[6])
      const pending = segment(segments[7])
      const offset = segments.length === 9 ? segment(segments[8]) : null
      if (bank === null || list === null || prev === null || pending === null) return
      configureBank(bank, list, prev, pending, offset)
      return
    }

    if (segments.length === 3 && at('subscribe')) {
      const flag = inline === null ? message.args[0] : Number(inline)
      if (flag !== 0 && flag !== 1) return
      from.subscribed = flag === 1
      state.subscribers = [...targets.values()].filter((target) => target.subscribed).length
      return
    }
    // Anything else — a typo, an address this peer does not implement, a target it has
    // never heard of — is what a device does with it: nothing.
  }

  /**
   * The client behind an address. A console is not one: it must never become the address a
   * peer with no configured OSC destination answers, or a proxy would talk to itself.
   */
  function clientFor(rinfo: RemoteInfo): Target {
    const key = `${rinfo.address}:${rinfo.port}`
    const existing = targets.get(key)
    if (existing) {
      lastSender = existing
      return existing
    }
    const created: Target = { address: rinfo.address, port: rinfo.port, subscribed: false }
    targets.set(key, created)
    lastSender = created
    return created
  }

  socket.on('message', (packet: Buffer, rinfo: RemoteInfo) => {
    const messages = decodeOscPacket(packet)

    // Direction is what the datagram says, not where it came from: a real Eos answers from
    // an ephemeral port (v3.3.9.25 replied to a probe from 127.0.0.1:55166, not from 8000),
    // so the source address says nothing. ETC's dictionary files every console-side message
    // under /eos/out/ — events, active and pending text, get replies, notify — and that is
    // the contract this reads. Assumption: the dictionary's few output rows without that
    // prefix are echoes of a fader or cue list being reset, which are instructions as well,
    // so reading them as client traffic costs nothing.
    const fromConsole = upstream !== null && messages.some((message) => message.address.startsWith('/eos/out/'))
    if (messages.length === 0) log?.(`< ${packet.length} bytes that are not OSC`)
    for (const message of messages) {
      const inbound: EosInbound = {
        ...message,
        at: Date.now(),
        from: { address: rinfo.address, port: rinfo.port },
        bytes: packet.toString('hex')
      }
      received.push(inbound)
      log?.(`< ${describe(message)}`)
      if (fromConsole && message.address === '/eos/out/get/version' && typeof message.args[0] === 'string') {
        consoleVersion = message.args[0]
      }
      record(fromConsole ? 'from-console' : 'to-console', inbound)
    }

    // Forwarding and relaying are byte-exact: a datagram that will not parse is passed on
    // as it came in, and the far end is the one that gets to decide what it means.
    const carrying: OscMessage = messages[0] ?? { address: '<undecoded>', args: [] }

    if (fromConsole) {
      relay(packet, carrying)
      return
    }

    const client = clientFor(rinfo)
    if (upstream) {
      transmit(packet, carrying, upstream, false)
      return
    }

    for (const message of messages) {
      try {
        handle(message, client)
      } catch (error) {
        state.lastError = `${message.address}: ${error instanceof Error ? error.message : String(error)}`
        log?.(`! ${state.lastError}`)
      }
    }
  })

  // A socket error after binding is not something a peer can recover from, but it must
  // not become an uncaught exception in the spec process either.
  socket.on('error', (error: Error) => {
    state.lastError = `socket: ${error.message}`
    log?.(`! ${state.lastError}`)
  })

  let tcpServer: TcpServer | null = null
  let tcpPort: number | null = null
  if (options.tcpPort !== undefined) {
    tcpServer = createTcpServer(sock => {
      tcpClients.add(sock)
      const decoder = new SlipDecoder()
      const clientTarget: Target = { address: sock.remoteAddress ?? host, port: sock.remotePort ?? 0, subscribed: true }
      sock.on('data', chunk => {
        for (const frame of decoder.push(chunk)) {
          for (const msg of decodeOscPacket(frame)) {
            received.push({
              ...msg,
              at: Date.now(),
              from: { address: clientTarget.address, port: clientTarget.port },
              bytes: frame.toString('hex')
            })
            handle(msg, clientTarget)
          }
        }
      })
      sock.on('close', () => tcpClients.delete(sock))
      sock.on('error', () => tcpClients.delete(sock))
    })
    await new Promise<void>((resolve, reject) => {
      tcpServer?.once('error', reject)
      tcpServer?.listen(options.tcpPort, host, () => {
        tcpServer?.off('error', reject)
        resolve()
      })
    })
    tcpPort = boundPort(tcpServer, 'the TCP OSC socket')
  }

  let control: HttpServer | null = null
  let controlPort: number | null = null
  if (options.controlPort !== undefined) {
    control = createServer((request, response) => {
      if ((request.url ?? '').split('?')[0] !== '/state') {
        response.writeHead(404, { 'content-type': 'text/plain' })
        response.end('the peer serves its state at /state\n')
        return
      }
      const body = {
        ...state,
        tx: options.tx ?? null,
        cues: [...lists.values()].flatMap((list) => list.cues),
        received: received.slice(-20),
        sent: sent.slice(-20)
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(`${JSON.stringify(body, null, 2)}\n`)
    })
    await new Promise<void>((resolve, reject) => {
      control?.once('error', reject)
      control?.listen(options.controlPort, host, () => {
        control?.off('error', reject)
        resolve()
      })
    })
    controlPort = boundPort(control, 'the control endpoint')
  }

  return {
    host,
    port,
    tcpPort,
    controlPort,
    tx: options.tx ?? null,
    received,
    sent,
    state,
    async close(): Promise<void> {
      await new Promise<void>((resolve) => {
        if (!tcpServer) { resolve(); return }
        for (const sock of tcpClients) sock.destroy()
        tcpClients.clear()
        tcpServer.close(() => resolve())
      })
      await new Promise<void>((resolve) => {
        if (!control) {
          resolve()
          return
        }
        // A keep-alive connection would otherwise hold the close open, and a spec that
        // cannot shut its peer down hangs instead of failing.
        control.closeAllConnections()
        control.close(() => resolve())
      })
      await new Promise<void>((resolve) => socket.close(() => resolve()))
    }
  }
}

// ── CLI ─────────────────────────────────────────────────────────────────────

const USAGE = `An ETC Eos console on the wire.

  node integration/peers/eos.ts [--port N] [--host H] [--control N] [--cue-send-string S]
                                [--tx-host H --tx-port N]
                                [--upstream HOST:PORT] [--record FILE] [--replay FILE]

  --port N              UDP port for OSC; 0, the default, takes an ephemeral one
  --host H              address to bind; 127.0.0.1 by default
  --control N           serve the peer's state as JSON on http://H:N/state
  --cue-send-string S   OSC Cue Send String, e.g. '/go/%1'
  --tx-host H           OSC UDP TX IP Address: where output goes, as a console with an
  --tx-port N           OSC destination configured sends it - Setup > System > Show
                        Control > OSC. Both are needed; without them the peer answers
                        whoever is talking to it, which is what hand-driving wants.
  --upstream HOST:PORT  stand in front of a real console: what a client sends is forwarded
                        to it as it came in, and what it sends back is relayed to --tx
  --record FILE         write every datagram of the session, both directions, as JSON
  --replay FILE         answer from a recording instead of from the model, as fast as the
                        consumer reads it; the recorded offsets are not replayed
  --recorded-by NAME    who is taking a recording, for its provenance (default: this host)
  --record-note TEXT    what the recording is of, for its provenance`

/** `HOST:PORT`, the spelling a console's address is written in. */
function parseEndpoint(value: string, flag: string): { host: string; port: number } {
  const separator = value.lastIndexOf(':')
  const port = Number(value.slice(separator + 1))
  if (separator <= 0 || !Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`${flag} wants HOST:PORT, not ${JSON.stringify(value)}`)
  }
  return { host: value.slice(0, separator), port }
}

function parseFlags(argv: string[]): Map<string, string> {
  const flags = new Map<string, string>()
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (!arg.startsWith('--')) continue
    const equals = arg.indexOf('=')
    if (equals === -1) flags.set(arg.slice(2), argv[++index] ?? '')
    else flags.set(arg.slice(2, equals), arg.slice(equals + 1))
  }
  return flags
}

async function runCli(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2))
  if (flags.has('help')) {
    console.log(USAGE)
    return
  }
  const numeric = (name: string): number | undefined => {
    const value = flags.get(name)
    return value === undefined ? undefined : Number(value)
  }
  const txHost = flags.get('tx-host')
  const txPort = numeric('tx-port')
  const upstream = flags.get('upstream')

  const peer = await startEosPeer({
    host: flags.get('host'),
    port: numeric('port'),
    controlPort: numeric('control'),
    cueSendString: flags.get('cue-send-string'),
    tx: txHost !== undefined && txPort !== undefined ? { host: txHost, port: txPort } : undefined,
    upstream: upstream === undefined ? undefined : parseEndpoint(upstream, '--upstream'),
    record: flags.get('record'),
    replay: flags.get('replay'),
    recordedBy: flags.get('recorded-by'),
    recordNote: flags.get('record-note'),
    log: (line) => console.log(`${new Date().toISOString().slice(11, 23)} ${line}`)
  })

  console.log(`eos peer: osc udp ${peer.host}:${peer.port} (${peer.state.mode})`)
  if (peer.tx) console.log(`eos peer: output udp ${peer.tx.host}:${peer.tx.port}`)
  if (peer.controlPort !== null) console.log(`eos peer: state http://${peer.host}:${peer.controlPort}/state`)

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      void peer.close().then(() => process.exit(0))
    })
  }
}

// Running the file starts the peer; importing it — which is what a spec does — starts
// nothing. A failure here is a sentence about a file or a flag, not a stack trace.
if (process.argv[1]?.endsWith('eos.ts')) {
  runCli().catch((error: unknown) => {
    console.error(`eos peer: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
}

// Bidirectional ETC Eos family OSC client.
//
// Speaks TCP OSC 1.1 SLIP (port 3032, Eos default), TCP OSC 1.0 length-prefixed (port 3032),
// or UDP OSC (TX 8000 / RX 8001). Keeps a live snapshot of console status, active/pending cues,
// command line, patch, groups, cues, colour palettes, submasters, and macros.
//
// Every timer is unref()'d and cleared on stop() so the process never hangs on exit.

import { createSocket as createUdpSocket, type RemoteInfo } from 'node:dgram'
import { createConnection as createTcpConnection } from 'node:net'
import type { EventEmitter } from 'node:events'
import type { OscArg } from '../../shared/cue'
import type { ServiceState } from '../../shared/show'
import {
  cleanEosCueToken,
  defaultEosSettings,
  emptyEosLiveState,
  EOS_LIMITS,
  eosCueFirePath,
  parseEosAddress,
  parseEosChannelList,
  parseEosCueFireEvent,
  buildEosPatchCommands,
  type EosCueInfo,
  type EosGroupInfo,
  type EosLiveState,
  type EosMacroInfo,
  type EosPaletteInfo,
  type EosPatchedChannel,
  type EosSettings,
  type EosSubInfo
} from '../../shared/eos'
import type {
  EosCueExecutePayload,
  EosPushPatchPayload,
  EosRecordCuePayload
} from '../../shared/eosWire'
import { decodePacket, encodeMessage, type DecodedMessage } from '../osc/codec'
import { encodeLengthPrefixed, encodeSlip, LengthPrefixDecoder, SlipDecoder } from './framing'

export const EOS_RECONNECT_MS = 3000
export const EOS_PING_MS = 10_000
export const EOS_SYNC_SETTLE_MS = 2500

export interface EosTcpSocket extends EventEmitter {
  write(data: Buffer): boolean
  destroy(): void
  setNoDelay?(noDelay?: boolean): void
}

export interface EosUdpSocket extends EventEmitter {
  bind(port: number, address?: string, callback?: () => void): void
  send(msg: Buffer, port: number, address: string, callback?: (error: Error | null) => void): void
  close(callback?: () => void): void
}

export interface EosClientCallbacks {
  state: (state: ServiceState, detail: string, error?: string) => void
  alert: (message: string) => void
  /** Called whenever Eos fires a cue (`/eos/out/event/cue/<list>/<cue>/fire`). */
  onCueFire: (cueList: string, cueNumber: string, label: string, from: string) => void
}

export interface EosClientOptions {
  createTcp?: (host: string, port: number) => EosTcpSocket
  createUdp?: () => EosUdpSocket
  reconnectMs?: number
  pingMs?: number
}

function argString(arg: OscArg | undefined): string {
  if (arg === undefined) return ''
  return typeof arg.value === 'string' ? arg.value : String(arg.value)
}

function argNumber(arg: OscArg | undefined): number {
  if (arg === undefined) return 0
  const n = Number(arg.value)
  return Number.isFinite(n) ? n : 0
}

/** Formats a sorted channel list compactly for an Eos command line: `1 Thru 4 + 7`. */
export function formatEosChannelSelection(channels: readonly number[]): string {
  const unique = [...new Set(channels.filter(c => Number.isInteger(c) && c >= 1))].sort((a, b) => a - b)
  if (unique.length === 0) return ''
  const parts: string[] = []
  let start = unique[0]
  let end = unique[0]
  for (let i = 1; i < unique.length; i++) {
    if (unique[i] === end + 1) {
      end = unique[i]
    } else {
      parts.push(start === end ? String(start) : `${start} Thru ${end}`)
      start = unique[i]
      end = unique[i]
    }
  }
  parts.push(start === end ? String(start) : `${start} Thru ${end}`)
  return parts.join(' + ')
}

export class EosClient {
  private readonly createTcp: (host: string, port: number) => EosTcpSocket
  private readonly createUdp: () => EosUdpSocket
  private readonly reconnectMs: number
  private readonly pingMs: number

  private callbacks: EosClientCallbacks | null = null
  private started = false
  private config: EosSettings = defaultEosSettings()
  private state: EosLiveState = emptyEosLiveState()

  private tcp: EosTcpSocket | null = null
  private udp: EosUdpSocket | null = null
  private slip = new SlipDecoder()
  private len = new LengthPrefixDecoder()

  private reconnectTimer: NodeJS.Timeout | null = null
  private pingTimer: NodeJS.Timeout | null = null
  private syncTimer: NodeJS.Timeout | null = null
  private pingWaiters: Array<{ resolve: (ok: boolean) => void; timer: NodeJS.Timeout }> = []

  // Indexed maps while syncing so updates overwrite cleanly in place.
  private patchByKey = new Map<string, EosPatchedChannel>()
  private groupsByNum = new Map<number, EosGroupInfo>()
  private cuesByKey = new Map<string, EosCueInfo>()
  private palettesByNum = new Map<number, EosPaletteInfo>()
  private subsByNum = new Map<number, EosSubInfo>()
  private macrosByNum = new Map<number, EosMacroInfo>()

  constructor(options: EosClientOptions = {}) {
    this.createTcp = options.createTcp ?? ((host, port) => createTcpConnection({ host, port }) as unknown as EosTcpSocket)
    this.createUdp = options.createUdp ?? (() => createUdpSocket('udp4') as unknown as EosUdpSocket)
    this.reconnectMs = options.reconnectMs ?? EOS_RECONNECT_MS
    this.pingMs = options.pingMs ?? EOS_PING_MS
  }

  start(callbacks: EosClientCallbacks): void {
    this.callbacks = callbacks
    this.started = true
    if (this.config.enabled) {
      this.connect()
    } else {
      this.callbacks.state('stopped', 'not configured')
    }
  }

  stop(): void {
    this.started = false
    this.teardown()
    this.callbacks?.state('stopped', 'stopped')
  }

  configure(next: EosSettings): void {
    const same =
      this.config.enabled === next.enabled &&
      this.config.host === next.host &&
      this.config.transport === next.transport &&
      this.config.port === next.port &&
      this.config.rxPort === next.rxPort &&
      this.config.user === next.user &&
      this.config.syncLevels === next.syncLevels

    this.config = { ...next }
    this.state.host = next.host
    this.state.transport = next.transport

    if (!this.started) return
    if (same && (this.tcp !== null || this.udp !== null || !next.enabled)) return

    this.teardown()
    if (!next.enabled) {
      this.state = emptyEosLiveState(next)
      this.callbacks?.state('stopped', 'off')
      return
    }
    if (next.host.trim() === '') {
      this.state = { ...emptyEosLiveState(next), error: 'Set the Eos console address first' }
      this.callbacks?.state('degraded', 'no console address', 'Set the Eos console address first')
      return
    }
    this.clearSyncMaps()
    this.state = emptyEosLiveState(next)
    this.connect()
  }

  snapshot(): EosLiveState {
    return {
      ...this.state,
      patch: [...this.patchByKey.values()].sort((a, b) => a.channel - b.channel || a.part - b.part),
      groups: [...this.groupsByNum.values()].sort((a, b) => a.number - b.number),
      cues: [...this.cuesByKey.values()].sort((a, b) => a.list - b.list || Number(a.number) - Number(b.number)),
      palettes: [...this.palettesByNum.values()].sort((a, b) => a.number - b.number),
      subs: [...this.subsByNum.values()].sort((a, b) => a.number - b.number),
      macros: [...this.macrosByNum.values()].sort((a, b) => a.number - b.number),
      channelLevels: { ...this.state.channelLevels }
    }
  }

  // ── Connection Lifecycle ──────────────────────────────────────────────────

  private connect(): void {
    if (!this.started || !this.config.enabled) return
    this.clearTimers()

    if (this.config.transport === 'udp') {
      this.connectUdp()
    } else {
      this.connectTcp()
    }
  }

  private connectTcp(): void {
    const { host, port, transport } = this.config
    this.callbacks?.state('starting', `connecting to ${host}:${port}`)
    this.slip.reset()
    this.len.reset()

    const socket = this.createTcp(host, port)
    this.tcp = socket

    socket.on('connect', () => {
      if (this.tcp !== socket) return
      socket.setNoDelay?.(true)
      this.state.connected = true
      this.state.error = null
      this.callbacks?.state('running', `${host}:${port} (${transport === 'tcp-slip' ? 'SLIP' : 'OSC 1.0'})`)
      this.handshake()
      this.armPing()
    })

    socket.on('data', (chunk: Buffer) => {
      if (this.tcp !== socket) return
      let frames: Buffer[]
      try {
        frames = this.config.transport === 'tcp-slip' ? this.slip.push(chunk) : this.len.push(chunk)
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        this.state.error = `Eos stream framing error: ${msg}`
        this.callbacks?.alert(this.state.error)
        return
      }
      for (const frame of frames) {
        this.handlePacket(frame, `${host}:${port}`)
      }
    })

    socket.on('error', (error: Error) => {
      if (this.tcp !== socket) return
      const msg = error.message || 'connection failed'
      this.state.connected = false
      this.state.error = msg
      this.callbacks?.state('degraded', `${host}:${port} unreachable`, msg)
      this.callbacks?.alert(`ETC Eos (${host}:${port}): ${msg}`)
    })

    socket.on('close', () => {
      if (this.tcp !== socket) return
      this.tcp = null
      this.state.connected = false
      this.clearPingTimer()
      if (this.started && this.config.enabled) {
        if (this.state.error === null) {
          this.callbacks?.state('degraded', `reconnecting to ${host}:${port}`)
        }
        this.scheduleReconnect()
      }
    })
  }

  private connectUdp(): void {
    const { host, port, rxPort } = this.config
    this.callbacks?.state('starting', `binding UDP port ${rxPort}`)
    const socket = this.createUdp()
    this.udp = socket

    socket.on('message', (msg: Buffer, rinfo: RemoteInfo) => {
      if (this.udp !== socket) return
      if (!this.state.connected) {
        this.state.connected = true
        this.state.error = null
        this.callbacks?.state('running', `${host}:${port} (UDP)`)
      }
      this.handlePacket(msg, `${rinfo.address}:${rinfo.port}`)
    })

    socket.on('error', (error: Error) => {
      if (this.udp !== socket) return
      const msg = error.message || 'UDP error'
      this.state.connected = false
      this.state.error = msg
      this.callbacks?.state('failed', `UDP port ${rxPort} failed`, msg)
      this.callbacks?.alert(`ETC Eos UDP (${rxPort}): ${msg}`)
    })

    socket.on('listening', () => {
      if (this.udp !== socket) return
      this.state.error = null
      this.callbacks?.state('running', `UDP ${host}:${port} (listening on ${rxPort})`)
      this.handshake()
      this.armPing()
    })

    socket.bind(rxPort)
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || !this.started || !this.config.enabled) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.started && this.config.enabled && this.tcp === null && this.udp === null) {
        this.connect()
      }
    }, this.reconnectMs)
    this.reconnectTimer.unref()
  }

  private armPing(): void {
    this.clearPingTimer()
    this.pingTimer = setInterval(() => {
      if (!this.started || !this.config.enabled) return
      this.sendOsc('/eos/ping', [])
    }, this.pingMs)
    this.pingTimer.unref()
  }

  private clearPingTimer(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer)
      this.pingTimer = null
    }
  }

  private clearTimers(): void {
    this.clearPingTimer()
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.syncTimer !== null) {
      clearTimeout(this.syncTimer)
      this.syncTimer = null
    }
    for (const waiter of this.pingWaiters.splice(0)) {
      clearTimeout(waiter.timer)
      waiter.resolve(false)
    }
  }

  private teardown(): void {
    this.clearTimers()
    if (this.tcp !== null) {
      const sock = this.tcp
      this.tcp = null
      sock.destroy()
    }
    if (this.udp !== null) {
      const sock = this.udp
      this.udp = null
      try { sock.close() } catch { /* already closed */ }
    }
    this.slip.reset()
    this.len.reset()
    this.state.connected = false
  }

  private clearSyncMaps(): void {
    this.patchByKey.clear()
    this.groupsByNum.clear()
    this.cuesByKey.clear()
    this.palettesByNum.clear()
    this.subsByNum.clear()
    this.macrosByNum.clear()
  }

  // ── Wire I/O ──────────────────────────────────────────────────────────────

  sendOsc(address: string, args: readonly OscArg[] = []): boolean {
    if (!this.config.enabled) return false
    const packet = encodeMessage(address, args)
    if (this.config.transport === 'udp') {
      if (this.udp === null || this.config.host.trim() === '') return false
      this.udp.send(packet, this.config.port, this.config.host, err => {
        if (err) {
          this.state.error = err.message
          this.callbacks?.alert(`ETC Eos send error: ${err.message}`)
        }
      })
      return true
    }
    if (this.tcp === null || !this.state.connected) return false
    const framed = this.config.transport === 'tcp-slip' ? encodeSlip(packet) : encodeLengthPrefixed(packet)
    this.tcp.write(framed)
    return true
  }

  private requireLink(): void {
    if (!this.config.enabled) throw new Error('ETC Eos is not enabled for this show')
    if (this.config.host.trim() === '') throw new Error('No ETC Eos console address is set')
    if (this.config.transport !== 'udp' && !this.state.connected) {
      throw new Error(`ETC Eos at ${this.config.host}:${this.config.port} is not connected`)
    }
  }

  private handshake(): void {
    if (this.config.user > 0) {
      this.sendOsc(`/eos/user/${this.config.user}`, [])
    }
    this.sendOsc('/eos/subscribe', [{ type: 'i', value: 1 }])
    this.sendOsc('/eos/get/version', [])
    this.sendOsc('/eos/ping', [])
  }

  // ── Show Sync & Commands ──────────────────────────────────────────────────

  syncShow(): { started: boolean } {
    this.requireLink()
    this.clearSyncMaps()
    this.state.syncing = true
    this.bumpSyncTimer()
    this.sendOsc('/eos/get/version', [])
    this.sendOsc('/eos/get/patch/count', [])
    this.sendOsc('/eos/get/group/count', [])
    this.sendOsc('/eos/get/cuelist/count', [])
    this.sendOsc('/eos/get/cp/count', [])
    this.sendOsc('/eos/get/sub/count', [])
    this.sendOsc('/eos/get/macro/count', [])
    return { started: true }
  }

  private bumpSyncTimer(): void {
    if (this.syncTimer !== null) clearTimeout(this.syncTimer)
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null
      this.state.syncing = false
      this.state.lastSyncAt = Date.now()
    }, EOS_SYNC_SETTLE_MS)
    this.syncTimer.unref()
  }

  ping(timeoutMs = 2000): Promise<{ ok: boolean; version: string; error?: string }> {
    if (!this.config.enabled) return Promise.resolve({ ok: false, version: '', error: 'ETC Eos is not enabled' })
    if (this.config.transport !== 'udp' && !this.state.connected) {
      return Promise.resolve({ ok: false, version: '', error: `Not connected to ${this.config.host}:${this.config.port}` })
    }
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        const idx = this.pingWaiters.findIndex(w => w.timer === timer)
        if (idx >= 0) this.pingWaiters.splice(idx, 1)
        resolve({ ok: false, version: this.state.version, error: 'No answer from ETC Eos' })
      }, timeoutMs)
      timer.unref()
      this.pingWaiters.push({
        timer,
        resolve: ok => resolve(ok ? { ok: true, version: this.state.version } : { ok: false, version: this.state.version, error: 'Disconnected' })
      })
      this.sendOsc('/eos/get/version', [])
      this.sendOsc('/eos/ping', [])
    })
  }

  executeCue(payload: EosCueExecutePayload): void {
    this.requireLink()
    switch (payload.action) {
      case 'fireCue': {
        const path = eosCueFirePath(payload.cueList, payload.cueNumber)
        if (path === null) throw new Error('Give the Eos cue a cue number first')
        this.sendOsc(path, [])
        return
      }
      case 'go': {
        const list = cleanEosCueToken(payload.cueList)
        if (list !== '' && list !== '1') {
          this.sendOsc(`/eos/newcmd`, [{ type: 's', value: `Go_To_Cue ${list}/Next #` }])
        } else {
          this.sendOsc('/eos/key/go_0', [{ type: 'i', value: 1 }])
          this.sendOsc('/eos/key/go_0', [{ type: 'i', value: 0 }])
        }
        return
      }
      case 'back': {
        this.sendOsc('/eos/key/stop', [{ type: 'i', value: 1 }])
        this.sendOsc('/eos/key/stop', [{ type: 'i', value: 0 }])
        return
      }
      case 'stop': {
        this.sendOsc('/eos/key/stop', [{ type: 'i', value: 1 }])
        this.sendOsc('/eos/key/stop', [{ type: 'i', value: 0 }])
        return
      }
      case 'macro': {
        this.sendOsc(`/eos/macro/${payload.macro}/fire`, [])
        return
      }
      case 'sub': {
        this.sendOsc(`/eos/sub/${payload.sub}`, [{ type: 'f', value: payload.subLevel }])
        return
      }
      case 'command': {
        const cmd = payload.command.trim()
        if (cmd === '') throw new Error('Type an Eos command first')
        this.sendCommand(cmd)
        return
      }
    }
  }

  sendCommand(command: string): void {
    this.requireLink()
    const clean = command.trim()
    const terminated = clean.endsWith('#') ? clean : `${clean} #`
    this.sendOsc('/eos/newcmd', [{ type: 's', value: terminated }])
  }

  setChannelLevels(channels: readonly number[], level: number): void {
    this.requireLink()
    const pct = Math.max(0, Math.min(100, Math.round(level)))
    if (channels.length === 1) {
      this.sendOsc(`/eos/chan/${channels[0]}`, [{ type: 'i', value: pct }])
    } else {
      const sel = formatEosChannelSelection(channels)
      if (sel !== '') {
        this.sendOsc('/eos/newcmd', [{ type: 's', value: `Chan ${sel} At ${pct} #` }])
      }
    }
    for (const ch of channels) this.state.channelLevels[ch] = pct
  }

  setChannelColor(channels: readonly number[], hue: number, saturation: number): void {
    this.requireLink()
    const sel = formatEosChannelSelection(channels)
    if (sel === '') return
    this.sendOsc('/eos/newcmd', [{ type: 's', value: `Chan ${sel} #` }])
    this.sendOsc('/eos/color/hs', [{ type: 'f', value: hue }, { type: 'f', value: saturation }])
  }

  applyColorPalette(channels: readonly number[], palette: number): void {
    this.requireLink()
    if (channels.length > 0) {
      const sel = formatEosChannelSelection(channels)
      this.sendOsc('/eos/newcmd', [{ type: 's', value: `Chan ${sel} Color_Palette ${palette} #` }])
    } else {
      this.sendOsc('/eos/cmd', [{ type: 's', value: `Color_Palette ${palette} #` }])
    }
  }

  setSubLevel(sub: number, level: number): void {
    this.requireLink()
    const clamped = Math.max(0, Math.min(1, level))
    this.sendOsc(`/eos/sub/${sub}`, [{ type: 'f', value: clamped }])
    const existing = this.subsByNum.get(sub)
    if (existing) existing.level = clamped
    else this.subsByNum.set(sub, { number: sub, label: `Sub ${sub}`, level: clamped })
  }

  pressKey(key: string): void {
    this.requireLink()
    this.sendOsc(`/eos/key/${key}`, [{ type: 'i', value: 1 }])
    this.sendOsc(`/eos/key/${key}`, [{ type: 'i', value: 0 }])
  }

  pushPatch(payload: EosPushPatchPayload): void {
    this.requireLink()
    const cmds = buildEosPatchCommands(payload.channel, payload.universe, payload.address, payload.label)
    this.sendOsc('/eos/key/patch', [{ type: 'i', value: 1 }])
    this.sendOsc('/eos/key/patch', [{ type: 'i', value: 0 }])
    for (const cmd of cmds) {
      this.sendOsc('/eos/newcmd', [{ type: 's', value: cmd }])
    }
    this.sendOsc('/eos/key/live', [{ type: 'i', value: 1 }])
    this.sendOsc('/eos/key/live', [{ type: 'i', value: 0 }])
  }

  recordCue(payload: EosRecordCuePayload): void {
    this.requireLink()
    const list = cleanEosCueToken(payload.cueList) || '1'
    const cue = cleanEosCueToken(payload.cueNumber)
    if (cue === '') throw new Error('Give the Eos cue a number to record')
    const parts = [`Record Cue ${list}/${cue}`]
    if (payload.timeSeconds !== null) parts.push(`Time ${payload.timeSeconds}`)
    const safeLabel = payload.label.replace(/[\r\n#]/g, ' ').trim()
    if (safeLabel !== '') parts.push(`Label ${safeLabel}`)
    this.sendOsc('/eos/newcmd', [{ type: 's', value: `${parts.join(' ')} #` }])
  }

  // ── Incoming Packet Parser ────────────────────────────────────────────────

  private handlePacket(packet: Buffer, from: string): void {
    let messages: DecodedMessage[]
    try {
      messages = decodePacket(packet)
    } catch {
      return
    }
    for (const message of messages) {
      this.handleMessage(message, from)
    }
  }

  private handleMessage(message: DecodedMessage, from: string): void {
    const { address, args } = message
    if (!address.startsWith('/eos/out/')) return

    if (address === '/eos/out/ping') {
      for (const waiter of this.pingWaiters.splice(0)) {
        clearTimeout(waiter.timer)
        waiter.resolve(true)
      }
      return
    }

    if (address === '/eos/out/get/version') {
      const ver = argString(args[0])
      if (ver !== '') this.state.version = ver
      return
    }

    if (address === '/eos/out/active/cue/text') {
      this.state.activeCue = argString(args[0])
      return
    }

    if (address === '/eos/out/pending/cue/text') {
      this.state.pendingCue = argString(args[0])
      return
    }

    if (address === '/eos/out/cmd') {
      this.state.commandLine = argString(args[0])
      this.state.commandError = args[1] !== undefined && argNumber(args[1]) !== 0
      return
    }

    if (address === '/eos/out/active/chan') {
      const text = argString(args[0])
      this.state.activeChannels = text
      this.parseActiveChanLevels(text)
      return
    }

    // Cue fire event → notify ShowBus so first-party Eos triggers & OSC triggers fire.
    const cueEvent = parseEosCueFireEvent(address)
    if (cueEvent !== null && address.startsWith('/eos/out/event/')) {
      this.callbacks?.onCueFire(cueEvent.cueList, cueEvent.cueNumber, argString(args[0]), from)
      return
    }

    // ── Sync responses ──
    if (address === '/eos/out/get/patch/count') {
      const count = Math.min(EOS_LIMITS.maxPatch, Math.max(0, Math.floor(argNumber(args[0]))))
      this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/patch/index/${i}`, [])
      return
    }

    if (address === '/eos/out/get/group/count') {
      const count = Math.min(EOS_LIMITS.maxGroups, Math.max(0, Math.floor(argNumber(args[0]))))
      this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/group/index/${i}`, [])
      return
    }

    if (address === '/eos/out/get/cuelist/count') {
      const count = Math.min(EOS_LIMITS.maxCueLists, Math.max(0, Math.floor(argNumber(args[0]))))
      this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/cuelist/index/${i}`, [])
      return
    }

    if (address === '/eos/out/get/cp/count') {
      const count = Math.min(EOS_LIMITS.maxPalettes, Math.max(0, Math.floor(argNumber(args[0]))))
      this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/cp/index/${i}`, [])
      return
    }

    if (address === '/eos/out/get/sub/count') {
      const count = Math.min(EOS_LIMITS.maxSubs, Math.max(0, Math.floor(argNumber(args[0]))))
      this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/sub/index/${i}`, [])
      return
    }

    if (address === '/eos/out/get/macro/count') {
      const count = Math.min(EOS_LIMITS.maxMacros, Math.max(0, Math.floor(argNumber(args[0]))))
      this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/macro/index/${i}`, [])
      return
    }

    // Patch item: /eos/out/get/patch/<chan>/<part>/list/<idx>/<count>
    const patchMatch = /^\/eos\/out\/get\/patch\/(\d+)\/(\d+)\/list\/\d+\/\d+$/.exec(address)
    if (patchMatch !== null && args.length >= 6) {
      const channel = Number(patchMatch[1])
      const part = Number(patchMatch[2])
      if (channel >= 1 && channel <= EOS_LIMITS.maxChannel && this.patchByKey.size < EOS_LIMITS.maxPatch) {
        const uid = argString(args[1])
        const label = argString(args[2])
        const manufacturer = argString(args[3])
        const model = argString(args[4])
        const rawAddr = args[5]?.value
        const parsed = parseEosAddress(typeof rawAddr === 'boolean' ? null : rawAddr)
        const level = args[6] !== undefined ? Math.max(0, Math.min(100, Math.round(argNumber(args[6])))) : 0
        const gel = argString(args[7])
        const text1 = argString(args[8])
        const text2 = argString(args[9])
        const entry: EosPatchedChannel = {
          channel,
          part,
          uid,
          label: label || `Ch ${channel}`,
          manufacturer,
          model,
          universe: parsed?.universe ?? 0,
          address: parsed?.address ?? 0,
          intensityAddress: typeof rawAddr === 'number' ? rawAddr : parsed ? (parsed.universe - 1) * 512 + parsed.address : 0,
          level,
          gel,
          text1,
          text2
        }
        this.patchByKey.set(`${channel}:${part}`, entry)
        if (part === 1) this.state.channelLevels[channel] = level
        if (this.state.syncing) this.bumpSyncTimer()
      }
      return
    }

    // Group channels: /eos/out/get/group/<num>/channels/list/<idx>/<count>
    const groupChanMatch = /^\/eos\/out\/get\/group\/(\d+(?:\.\d+)?)\/channels\/list\/\d+\/\d+$/.exec(address)
    if (groupChanMatch !== null) {
      const num = Number(groupChanMatch[1])
      const channels: number[] = []
      for (const arg of args.slice(2)) {
        if (typeof arg.value === 'number' && Number.isInteger(arg.value) && arg.value >= 1) {
          channels.push(arg.value)
        } else if (typeof arg.value === 'string') {
          channels.push(...parseEosChannelList(arg.value))
        }
      }
      const existing = this.groupsByNum.get(num)
      if (existing) {
        existing.channels = [...new Set([...existing.channels, ...channels])].sort((a, b) => a - b)
      } else if (this.groupsByNum.size < EOS_LIMITS.maxGroups) {
        this.groupsByNum.set(num, { number: num, label: `Group ${num}`, channels: [...new Set(channels)].sort((a, b) => a - b) })
      }
      if (this.state.syncing) this.bumpSyncTimer()
      return
    }

    // Group summary: /eos/out/get/group/<num>/list/<idx>/<count>
    const groupMatch = /^\/eos\/out\/get\/group\/(\d+(?:\.\d+)?)\/list\/\d+\/\d+$/.exec(address)
    if (groupMatch !== null && args.length >= 3) {
      const num = Number(groupMatch[1])
      const label = argString(args[2]) || `Group ${num}`
      const existing = this.groupsByNum.get(num)
      if (existing) existing.label = label
      else if (this.groupsByNum.size < EOS_LIMITS.maxGroups) {
        this.groupsByNum.set(num, { number: num, label, channels: [] })
      }
      if (this.state.syncing) this.bumpSyncTimer()
      return
    }

    // Cue list summary → request its cue count
    const cuelistMatch = /^\/eos\/out\/get\/cuelist\/(\d+)\/list\/\d+\/\d+$/.exec(address)
    if (cuelistMatch !== null) {
      const list = Number(cuelistMatch[1])
      if (Number.isInteger(list) && list >= 1) {
        this.sendOsc(`/eos/get/cue/${list}/count`, [])
        if (this.state.syncing) this.bumpSyncTimer()
      }
      return
    }

    // Cue count per list → request each cue by index
    const cueCountMatch = /^\/eos\/out\/get\/cue\/(\d+)\/count$/.exec(address)
    if (cueCountMatch !== null) {
      const list = Number(cueCountMatch[1])
      const count = Math.min(EOS_LIMITS.maxCues, Math.max(0, Math.floor(argNumber(args[0]))))
      if (this.state.syncing) this.bumpSyncTimer()
      for (let i = 0; i < count; i++) this.sendOsc(`/eos/get/cue/${list}/index/${i}`, [])
      return
    }

    // Cue detail: /eos/out/get/cue/<list>/<cue>/<part>/list/<idx>/<count>
    const cueMatch = /^\/eos\/out\/get\/cue\/(\d+)\/([^/]+)\/(\d+)\/list\/\d+\/\d+$/.exec(address)
    if (cueMatch !== null && args.length >= 4) {
      const list = Number(cueMatch[1])
      const number = cueMatch[2]
      const part = Number(cueMatch[3])
      if (part === 0 && this.cuesByKey.size < EOS_LIMITS.maxCues) {
        this.cuesByKey.set(`${list}/${number}`, {
          list,
          number,
          label: argString(args[2]),
          durationMs: Math.max(0, Math.round(argNumber(args[3]))),
          notes: args[27] !== undefined ? argString(args[27]) : '',
          scene: args[28] !== undefined ? argString(args[28]) : ''
        })
        if (this.state.syncing) this.bumpSyncTimer()
      }
      return
    }

    // Colour Palette: /eos/out/get/cp/<num>/list/<idx>/<count>
    const cpMatch = /^\/eos\/out\/get\/cp\/(\d+(?:\.\d+)?)\/list\/\d+\/\d+$/.exec(address)
    if (cpMatch !== null && args.length >= 3) {
      const num = Number(cpMatch[1])
      if (this.palettesByNum.size < EOS_LIMITS.maxPalettes) {
        this.palettesByNum.set(num, { number: num, label: argString(args[2]) || `CP ${num}` })
        if (this.state.syncing) this.bumpSyncTimer()
      }
      return
    }

    // Submaster: /eos/out/get/sub/<num>/list/<idx>/<count>
    const subMatch = /^\/eos\/out\/get\/sub\/(\d+)\/list\/\d+\/\d+$/.exec(address)
    if (subMatch !== null && args.length >= 3) {
      const num = Number(subMatch[1])
      if (this.subsByNum.size < EOS_LIMITS.maxSubs) {
        const existing = this.subsByNum.get(num)
        this.subsByNum.set(num, { number: num, label: argString(args[2]) || `Sub ${num}`, level: existing?.level ?? 0 })
        if (this.state.syncing) this.bumpSyncTimer()
      }
      return
    }

    // Macro: /eos/out/get/macro/<num>/list/<idx>/<count>
    const macroMatch = /^\/eos\/out\/get\/macro\/(\d+)\/list\/\d+\/\d+$/.exec(address)
    if (macroMatch !== null && args.length >= 3) {
      const num = Number(macroMatch[1])
      if (this.macrosByNum.size < EOS_LIMITS.maxMacros) {
        this.macrosByNum.set(num, { number: num, label: argString(args[2]) || `Macro ${num}` })
        if (this.state.syncing) this.bumpSyncTimer()
      }
      return
    }
  }

  /** Reads Eos `/eos/out/active/chan` strings like `"1-4  [75] Source Four"` into live channel levels. */
  private parseActiveChanLevels(text: string): void {
    const match = /^([\d\s,\-Thru]+?)\s+\[(\d{1,3})\]/i.exec(text.trim())
    if (match === null) return
    const level = Math.max(0, Math.min(100, Number(match[2])))
    for (const ch of parseEosChannelList(match[1])) {
      this.state.channelLevels[ch] = level
    }
  }
}

let shared: EosClient | null = null
export function sharedEosClient(options?: EosClientOptions): EosClient {
  if (options !== undefined) return new EosClient(options)
  if (shared === null) shared = new EosClient()
  return shared
}

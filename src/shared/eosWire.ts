// What the window asks the ETC Eos service to do, and the validated payloads main reads.
//
// Every payload is validated before EosService touches a socket, mirroring src/shared/dmxWire.ts.

import {
  EOS_LIMITS,
  EOS_TRANSPORTS,
  type EosAction,
  type EosSettings,
  EOS_ACTIONS
} from './eos'

function fail(sentence: string): never {
  throw new Error(sentence)
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`${what} is not an object`)
  return value as Record<string, unknown>
}

function integer(value: unknown, what: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(`${what} must be a whole number from ${min} to ${max}`)
  }
  return value
}

function finiteNumber(value: unknown, what: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(`${what} must be a number from ${min} to ${max}`)
  }
  return value
}

function text(value: unknown, what: string, max: number): string {
  if (typeof value !== 'string' || value.length > max) {
    fail(`${what} must be text of at most ${max} characters`)
  }
  return value
}

function flag(value: unknown, what: string): boolean {
  if (typeof value !== 'boolean') fail(`${what} must be true or false`)
  return value
}

function oneOf<T extends string>(value: unknown, what: string, allowed: readonly T[]): T {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    fail(`${what} must be one of ${allowed.join(', ')}`)
  }
  return value as T
}

export function readEosConfig(payload: unknown): EosSettings {
  const raw = record(payload, 'the Eos configuration')
  return {
    enabled: flag(raw.enabled, 'enabled'),
    host: text(raw.host, 'the console address', 253),
    transport: oneOf(raw.transport, 'the transport', EOS_TRANSPORTS),
    port: integer(raw.port, 'the port', 1, 65535),
    rxPort: integer(raw.rxPort, 'the receive port', 1, 65535),
    user: integer(raw.user, 'the user id', 0, 999),
    syncLevels: flag(raw.syncLevels, 'syncLevels')
  }
}

export interface EosCueExecutePayload {
  action: EosAction
  cueList: string
  cueNumber: string
  macro: number
  sub: number
  subLevel: number
  command: string
}

export function readEosCueExecute(payload: unknown): EosCueExecutePayload {
  const raw = record(payload, 'an Eos cue')
  return {
    action: oneOf(raw.action, 'the action', EOS_ACTIONS),
    cueList: text(raw.cueList, 'the cue list', 32),
    cueNumber: text(raw.cueNumber, 'the cue number', 32),
    macro: integer(raw.macro, 'the macro number', 1, 99999),
    sub: integer(raw.sub, 'the submaster number', 1, 99999),
    subLevel: finiteNumber(raw.subLevel, 'the submaster level', 0, 1),
    command: text(raw.command, 'the command', EOS_LIMITS.maxCommandLength)
  }
}

export function readEosCommandText(payload: unknown): string {
  const raw = record(payload, 'an Eos command')
  const command = text(raw.command, 'the command', EOS_LIMITS.maxCommandLength).trim()
  if (command === '') fail('the command is empty')
  return command
}

export interface EosChanLevelPayload {
  channels: number[]
  /** Intensity 0–100. */
  level: number
}

export function readEosChanLevel(payload: unknown): EosChanLevelPayload {
  const raw = record(payload, 'a channel level')
  if (!Array.isArray(raw.channels) || raw.channels.length === 0 || raw.channels.length > 512) {
    fail('channels must be a list of 1 to 512 channel numbers')
  }
  const channels = raw.channels.map((ch, i) => integer(ch, `channel ${i}`, 1, EOS_LIMITS.maxChannel))
  const level = finiteNumber(raw.level, 'the level', 0, 100)
  return { channels, level }
}

export interface EosColorPayload {
  channels: number[]
  hue: number
  saturation: number
}

export function readEosColor(payload: unknown): EosColorPayload {
  const raw = record(payload, 'a channel colour')
  if (!Array.isArray(raw.channels) || raw.channels.length === 0 || raw.channels.length > 512) {
    fail('channels must be a list of 1 to 512 channel numbers')
  }
  return {
    channels: raw.channels.map((ch, i) => integer(ch, `channel ${i}`, 1, EOS_LIMITS.maxChannel)),
    hue: finiteNumber(raw.hue, 'the hue', 0, 360),
    saturation: finiteNumber(raw.saturation, 'the saturation', 0, 100)
  }
}

export interface EosPaletteApplyPayload {
  channels: number[]
  palette: number
}

export function readEosPaletteApply(payload: unknown): EosPaletteApplyPayload {
  const raw = record(payload, 'a colour palette')
  if (!Array.isArray(raw.channels) || raw.channels.length > 512) {
    fail('channels must be a list of at most 512 channel numbers')
  }
  return {
    channels: raw.channels.map((ch, i) => integer(ch, `channel ${i}`, 1, EOS_LIMITS.maxChannel)),
    palette: integer(raw.palette, 'the palette number', 1, 99999)
  }
}

export interface EosSubLevelPayload {
  sub: number
  /** 0–1. */
  level: number
}

export function readEosSubLevel(payload: unknown): EosSubLevelPayload {
  const raw = record(payload, 'a submaster level')
  return {
    sub: integer(raw.sub, 'the submaster number', 1, 99999),
    level: finiteNumber(raw.level, 'the submaster level', 0, 1)
  }
}

export interface EosPushPatchPayload {
  channel: number
  universe: number
  address: number
  label: string
}

export function readEosPushPatch(payload: unknown): EosPushPatchPayload {
  const raw = record(payload, 'a patch update')
  return {
    channel: integer(raw.channel, 'the channel', 1, EOS_LIMITS.maxChannel),
    universe: integer(raw.universe, 'the universe', 1, 63999),
    address: integer(raw.address, 'the address', 1, 512),
    label: text(raw.label, 'the label', EOS_LIMITS.maxLabelLength)
  }
}

export interface EosRecordCuePayload {
  cueList: string
  cueNumber: string
  label: string
  timeSeconds: number | null
}

export function readEosRecordCue(payload: unknown): EosRecordCuePayload {
  const raw = record(payload, 'a cue record')
  return {
    cueList: text(raw.cueList, 'the cue list', 32),
    cueNumber: text(raw.cueNumber, 'the cue number', 32),
    label: text(raw.label, 'the label', EOS_LIMITS.maxLabelLength),
    timeSeconds: raw.timeSeconds === null || raw.timeSeconds === undefined
      ? null
      : finiteNumber(raw.timeSeconds, 'the cue time', 0, 3600)
  }
}

export function readEosKey(payload: unknown): string {
  const raw = record(payload, 'an Eos key')
  const key = text(raw.key, 'the key', 64).trim()
  if (!/^[a-z0-9_]+$/i.test(key)) fail('the key name is not valid')
  return key
}

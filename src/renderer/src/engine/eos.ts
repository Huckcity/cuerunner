import type { EosCue } from '../../../shared/cue'
import { EOS_SERVICE_ID, type EosLiveState, type EosSettings } from '../../../shared/eos'

export interface EosResult<T = unknown> {
  ok: boolean
  result?: T
  error?: string
}

/** Sends one command to the main-process ETC Eos service. */
export async function eosCommand<T = unknown>(action: string, payload?: unknown): Promise<EosResult<T>> {
  try {
    const answer = await window.cuerunner.show.command(EOS_SERVICE_ID, action, payload)
    return answer.ok
      ? { ok: true, result: answer.result as T }
      : { ok: false, error: answer.error ?? 'ETC Eos did not take that command' }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function eosConfigure(settings: EosSettings): Promise<EosResult> {
  return eosCommand('configure', settings)
}

export function eosGetState(): Promise<EosResult<EosLiveState>> {
  return eosCommand<EosLiveState>('state')
}

export function eosSyncShow(): Promise<EosResult<{ started: boolean }>> {
  return eosCommand<{ started: boolean }>('sync')
}

export function eosPing(): Promise<EosResult<{ ok: boolean; version: string; error?: string }>> {
  return eosCommand<{ ok: boolean; version: string; error?: string }>('ping')
}

export function executeEosCue(cue: Pick<EosCue, 'action' | 'cueList' | 'cueNumber' | 'macro' | 'sub' | 'subLevel' | 'command'>): Promise<EosResult> {
  return eosCommand('executeCue', {
    action: cue.action,
    cueList: cue.cueList,
    cueNumber: cue.cueNumber,
    macro: cue.macro,
    sub: cue.sub,
    subLevel: cue.subLevel,
    command: cue.command
  })
}

export function eosSendCommand(command: string): Promise<EosResult> {
  return eosCommand('command', { command })
}

export function eosSetChannels(channels: readonly number[], level: number): Promise<EosResult> {
  return eosCommand('chanLevel', { channels: [...channels], level })
}

export function eosSetColor(channels: readonly number[], hue: number, saturation: number): Promise<EosResult> {
  return eosCommand('chanColor', { channels: [...channels], hue, saturation })
}

export function eosApplyPalette(channels: readonly number[], palette: number): Promise<EosResult> {
  return eosCommand('applyPalette', { channels: [...channels], palette })
}

export function eosSetSub(sub: number, level: number): Promise<EosResult> {
  return eosCommand('subLevel', { sub, level })
}

export function eosPressKey(key: string): Promise<EosResult> {
  return eosCommand('key', { key })
}

export function eosPushPatch(channel: number, universe: number, address: number, label: string): Promise<EosResult> {
  return eosCommand('pushPatch', { channel, universe, address, label })
}

export function eosRecordCue(cueList: string, cueNumber: string, label: string, timeSeconds: number | null): Promise<EosResult> {
  return eosCommand('recordCue', { cueList, cueNumber, label, timeSeconds })
}

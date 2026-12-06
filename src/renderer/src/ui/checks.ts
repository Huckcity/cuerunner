import { useCallback, useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import type { AudioCue, Cue } from '../../../shared/cue'
import { actedOnIds } from '../../../shared/cueTargets'
import { cuesOfList } from '../../../shared/cueLists'
import { useAudioEngineInfo } from '../hooks/useAudioEngineInfo'
import { useOutputDevices } from '../hooks/useOutputDevices'
import { backendHasNoDevice } from '../engine/audioDeviceSettings'
import { relinkMissingMedia } from '../hooks/useWorkspace'
import { lightingCommand } from '../engine/lighting'
import type { DmxMonitor } from '../../../shared/dmxWire'
import { useNav } from './nav'
import { buildOrder } from './presses'

/** One line of the pre-show check: what was looked at, how it stands, and what to do about it. */
export interface Check {
  id: string
  group: 'The show' | 'Sound' | 'Mics' | 'Connections' | 'This file'
  level: 'ok' | 'look' | 'broken'
  title: string
  detail?: string
  action?: { label: string; run: () => void }
}

const LOW_BATTERY = 25

/** What a cue type needs from the machine, by the service that carries it. */
const NEEDS: Partial<Record<Cue['type'], string>> = { midi: 'midi', midiFile: 'midi', msc: 'midi', osc: 'osc', light: 'dmx' }

/** How often the lights are asked what is being done to them by hand. Slow: it is a check, not a meter. */
const RIG_POLL_MS = 2500

interface RigByHand {
  blackout: boolean
  /** How many lights are held at a level by hand, over whatever the cues do. */
  held: number
  read: () => void
}

/**
 * The two things done to the lights by hand that outlast the page they were done on: the
 * blackout, and levels held on the Lights page. Both are invisible from the running order,
 * and both would spoil a show. Only asked about when the show has lights.
 */
function useRigByHand(active: boolean): RigByHand {
  const [state, setState] = useState({ blackout: false, held: 0 })
  const read = useCallback((): void => {
    void lightingCommand('monitor', { universes: [] }).then(answer => {
      if (!answer.ok) return
      const monitor = answer.result as DmxMonitor
      const held = new Set(monitor.programmer.map(value => value.fixtureId)).size
      setState(previous => previous.blackout === monitor.blackout && previous.held === held ? previous : { blackout: monitor.blackout, held })
    })
  }, [])
  useEffect(() => {
    if (!active) { setState(previous => previous.blackout || previous.held > 0 ? { blackout: false, held: 0 } : previous); return }
    read()
    const timer = window.setInterval(read, RIG_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active, read])
  return { ...state, read }
}

/**
 * The show read for trouble, in plain words. Everything here is something the app already
 * knew and said somewhere — a bar, a chip, a panel — gathered so one glance answers "are we
 * ready". A service the show does not use is not mentioned at all.
 */
export function useChecks(onShowCue: (cueId: string) => void): Check[] {
  const cues = useStore(s => s.cues)
  const activeListId = useStore(s => s.activeListId)
  const missing = useStore(s => s.missingMedia)
  const devices = useStore(s => s.showDevices)
  const services = useStore(s => s.showServices)
  const deviceError = useStore(s => s.audioDeviceError)
  const isDirty = useStore(s => s.isDirty)
  const path = useStore(s => s.workspacePath)
  const { info, available } = useAudioEngineInfo()
  const { fallbacks } = useOutputDevices()
  const lightCount = useStore(s => s.lighting.fixtures.length)
  const lightsSent = useStore(s => s.lighting.outputs.some(output => output.enabled))
  const hasLightCues = useMemo(() => cues.some(cue => cue.type === 'light'), [cues])
  const { blackout, held: heldLights, read: readRig } = useRigByHand(lightCount > 0 || hasLightCues)

  return useMemo(() => {
    const checks: Check[] = []
    const byId = new Map(cues.map(cue => [cue.id, cue]))
    const label = (cue: Cue): string => `${cue.number} ${cue.name}`.trim() || 'A cue'

    // ── The show ──
    const sounds = cues.filter((cue): cue is AudioCue => cue.type === 'audio')
    const missingIds = new Set(missing.map(entry => entry.cueId))
    if (missing.length > 0) {
      for (const entry of missing.slice(0, 6)) {
        const cue = byId.get(entry.cueId)
        checks.push({
          id: `missing:${entry.cueId}`, group: 'The show', level: 'broken',
          title: `${cue ? label(cue) : 'A cue'} has lost its file`,
          detail: entry.originalPath.split(/[\\/]/).pop(),
          action: { label: 'Find it', run: () => { void relinkMissingMedia(entry.cueId) } }
        })
      }
    } else if (sounds.length > 0) {
      checks.push({ id: 'files', group: 'The show', level: 'ok', title: `All ${sounds.length} sound files found` })
    }
    for (const cue of sounds) {
      if (cue.filePath !== '' || missingIds.has(cue.id)) continue
      checks.push({
        id: `empty:${cue.id}`, group: 'The show', level: 'look', title: `${label(cue)} has no sound file`,
        action: { label: 'Show', run: () => onShowCue(cue.id) }
      })
    }
    const order = buildOrder(cuesOfList(cues, activeListId))
    for (const thread of order.threads) {
      if (thread.to !== null) continue
      const cue = byId.get(thread.cueId)
      if (!cue) continue
      checks.push({
        id: `loose:${cue.id}`, group: 'The show', level: 'look', title: `${label(cue)} never stops`,
        detail: 'It loops, and nothing later fades or stops it.',
        action: { label: 'Show', run: () => onShowCue(cue.id) }
      })
    }
    for (const cue of cues) {
      if (cue.type !== 'fade' && cue.type !== 'stop' && cue.type !== 'devamp') continue
      if (cue.type === 'stop' && (cue.targetCueId === 'all' || cue.targetCueIds === undefined && cue.targetCueId === undefined)) continue
      const ids = actedOnIds(cue)
      if (ids.length > 0 && ids.every(id => byId.has(id))) continue
      checks.push({
        id: `aim:${cue.id}`, group: 'The show', level: 'look',
        title: `${label(cue)} ${cue.type === 'fade' ? 'fades' : cue.type === 'stop' ? 'stops' : 'releases'} nothing`,
        action: { label: 'Show', run: () => onShowCue(cue.id) }
      })
    }
    if (cues.length > 0 && !checks.some(check => check.group === 'The show' && check.level !== 'ok')) {
      checks.push({ id: 'aims', group: 'The show', level: 'ok', title: 'Every fade and stop has something to act on' })
    }

    // ── The lights, where something done by hand is still standing ──
    if (blackout) {
      checks.push({
        id: 'blackout', group: 'The show', level: 'broken', title: 'The lights are blacked out',
        detail: 'No light cue will be seen until blackout is switched off.',
        action: { label: 'Switch it off', run: () => { void lightingCommand('blackout', { on: false }).then(readRig) } }
      })
    }
    if (heldLights > 0) {
      checks.push({
        id: 'held-lights', group: 'The show', level: 'look',
        title: heldLights === 1 ? '1 light is held by hand' : `${heldLights} lights are held by hand`,
        detail: 'They stay as they are whatever the cues do.',
        action: { label: 'Let go', run: () => { void lightingCommand('clearProgrammer').then(readRig) } }
      })
    }
    if (hasLightCues && !lightsSent) {
      checks.push({
        id: 'lights-loose', group: 'Connections', level: 'broken',
        title: lightCount === 0 ? 'The show has light cues and no lights' : 'The lights are not connected to anything',
        action: { label: 'Lights', run: () => useNav.getState().go('lights') }
      })
    }

    // ── Sound ──
    if (!available) {
      checks.push({ id: 'engine', group: 'Sound', level: 'broken', title: 'The sound engine is not answering' })
    } else if (info !== null && backendHasNoDevice(info.backend)) {
      // A copy running silent refuses every device by design: that is said once, as what it is.
      checks.push({ id: 'device', group: 'Sound', level: 'look', title: 'This copy is running silent', detail: 'It plays to no device at all, so nothing will be heard.' })
    } else if (deviceError !== null) {
      checks.push({ id: 'device', group: 'Sound', level: 'broken', title: 'The sound card refused', detail: deviceError, action: { label: 'Open Sound', run: () => useNav.getState().openSheet('sound') } })
    } else if (info !== null && info.warnings.includes('audio engine has no device')) {
      checks.push({ id: 'device', group: 'Sound', level: 'broken', title: 'No sound device is open', action: { label: 'Open Sound', run: () => useNav.getState().openSheet('sound') } })
    } else if (info !== null) {
      checks.push({
        id: 'device', group: 'Sound', level: 'ok',
        title: info.deviceName ? `Playing through ${info.deviceName}` : 'Sound output ready',
        detail: info.sampleRate > 0 ? `${info.channels} channels at ${Math.round(info.sampleRate / 100) / 10} kHz` : undefined
      })
    }
    // A named output whose device is missing plays somewhere else: heard, and in the wrong place.
    if (fallbacks.length > 0) {
      checks.push({
        id: 'fallback', group: 'Sound', level: 'look',
        title: fallbacks.length === 1
          ? `${fallbacks[0].patchName} is playing through ${fallbacks[0].to} instead`
          : `${fallbacks.length} sound outputs are playing through ${fallbacks[0].to} instead`,
        action: { label: 'Open Sound', run: () => useNav.getState().openSheet('sound') }
      })
    }

    // ── Mics ──
    const packs = devices.filter(device => device.battery !== undefined)
    const low = packs.filter(device => (device.battery?.percent ?? 100) <= LOW_BATTERY)
    for (const device of low) {
      const minutes = device.battery?.minutes
      checks.push({
        id: `battery:${device.id}`, group: 'Mics', level: 'look',
        title: `${device.name} is at ${device.battery?.percent}%`,
        detail: minutes !== undefined ? `About ${minutes} minutes left.` : undefined
      })
    }
    if (packs.length > low.length) {
      checks.push({
        id: 'batteries', group: 'Mics', level: 'ok',
        title: low.length === 0 ? `All ${packs.length} packs above ${LOW_BATTERY}%` : `The other ${packs.length - low.length} packs above ${LOW_BATTERY}%`
      })
    }
    const offline = devices.filter(device => !device.online)
    for (const device of offline.slice(0, 4)) {
      checks.push({ id: `offline:${device.id}`, group: 'Mics', level: 'look', title: `${device.name} is not answering` })
    }

    // ── Connections: only the ones this show uses ──
    const used = new Set<string>()
    for (const cue of cues) {
      const need = NEEDS[cue.type]
      if (need !== undefined) used.add(need)
    }
    for (const service of services) {
      const relevant = [...used].some(need => service.id.toLowerCase().includes(need))
      if ((service.state === 'failed' || service.state === 'degraded') && (relevant || service.error !== undefined)) {
        checks.push({ id: `service:${service.id}`, group: 'Connections', level: relevant ? 'broken' : 'look', title: service.label, detail: service.error ?? service.detail })
      } else if (relevant && service.state === 'running') {
        checks.push({ id: `service:${service.id}`, group: 'Connections', level: 'ok', title: service.label, detail: service.detail })
      }
    }

    // ── This file ──
    if (path === null) {
      checks.push({ id: 'saved', group: 'This file', level: isDirty && cues.length > 0 ? 'look' : 'ok', title: isDirty ? 'The show has not been saved yet' : 'Nothing to save yet' })
    } else {
      checks.push(isDirty
        ? { id: 'saved', group: 'This file', level: 'look', title: 'There are changes not saved yet' }
        : { id: 'saved', group: 'This file', level: 'ok', title: 'Saved' })
    }
    return checks
  }, [cues, activeListId, missing, devices, services, deviceError, isDirty, path, info, available, fallbacks, onShowCue, blackout, heldLights, hasLightCues, lightsSent, lightCount, readRig])
}

export function trouble(checks: readonly Check[]): number {
  return checks.filter(check => check.level !== 'ok').length
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import type { AudioCue, Cue } from '../../../shared/cue'
import { actedOnIds } from '../../../shared/cueTargets'
import { cuesOfList } from '../../../shared/cueLists'
import { useAudioEngineInfo, useEngineSilent } from '../hooks/useAudioEngineInfo'
import { useOutputDevices } from '../hooks/useOutputDevices'
import { backendHasNoDevice } from '../engine/audioDeviceSettings'
import { relinkMissingMedia } from '../hooks/useWorkspace'
import { lightingCommand } from '../engine/lighting'
import { isRfAlert } from '../utils/rfPacks'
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
const NEEDS: Partial<Record<Cue['type'], string>> = { midi: 'midi', midiFile: 'midi', msc: 'midi', osc: 'osc', light: 'dmx', eos: 'eos' }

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
 * Why this copy of the app has no MIDI, or null while it has. A copy built without it sends
 * nothing and hears nothing, and a MIDI cue would look as if it had worked. Only asked when
 * the show uses MIDI.
 */
function useMidiFault(active: boolean): string | null {
  const [fault, setFault] = useState<string | null>(null)
  useEffect(() => {
    if (!active) { setFault(null); return }
    let live = true
    window.cuerunner.midi.status()
      .then(status => { if (live) setFault(status.available ? null : status.error ?? 'MIDI is unavailable') })
      .catch(() => { if (live) setFault('MIDI could not be checked') })
    return () => { live = false }
  }, [active])
  return fault
}

/** A critical alarm is said before a warning, and within a level the newest first: nobody has looked at it yet. */
const ALARM_RANK = { critical: 2, warning: 1, info: 0 } as const

/**
 * The show read for trouble, in plain words. Everything here is something the app already
 * knew and said somewhere — a bar, a chip, a panel — gathered so one glance answers "are we
 * ready". A service the show does not use is not mentioned at all.
 */
export function useChecks(onShowCue: (cueId: string) => void): Check[] {
  const cues = useStore(s => s.cues)
  const activeListId = useStore(s => s.activeListId)
  const missing = useStore(s => s.missingMedia)
  const lengths = useStore(s => s.mediaLengths)
  const devices = useStore(s => s.showDevices)
  const rf = useStore(s => s.showSettings.rf)
  const performers = useStore(s => s.showSettings.cast.performers)
  const services = useStore(s => s.showServices)
  const deviceError = useStore(s => s.audioDeviceError)
  const isDirty = useStore(s => s.isDirty)
  const path = useStore(s => s.workspacePath)
  const { info, available } = useAudioEngineInfo()
  const engineSilent = useEngineSilent(available)
  const alerts = useStore(s => s.showAlerts)
  const listensToMidi = useStore(s => s.showSettings.midiIn.enabled)
  const usesMidi = useMemo(() => cues.some(cue => NEEDS[cue.type] === 'midi'), [cues])
  const midiFault = useMidiFault(usesMidi || listensToMidi)
  const { fallbacks } = useOutputDevices()
  const lightCount = useStore(s => s.lighting.fixtures.length)
  const lightsSent = useStore(s => s.lighting.outputs.some(output => output.enabled))
  const eosEnabled = useStore(s => s.lighting.eos?.enabled === true)
  const hasLightCues = useMemo(() => cues.some(cue => cue.type === 'light'), [cues])
  const hasEosCues = useMemo(() => cues.some(cue => cue.type === 'eos'), [cues])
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
      // Six are named. The rest are counted, so the list never says less is lost than is.
      if (missing.length > 6) {
        const rest = missing.length - 6
        checks.push({
          id: 'missing:more', group: 'The show', level: 'broken',
          title: rest === 1 ? '1 more cue has lost its file' : `${rest} more cues have lost their files`
        })
      }
    } else {
      // A sound with no file yet has nothing to find: it is said below, as what it is.
      const filed = sounds.filter(cue => cue.filePath !== '').length
      if (filed > 0) checks.push({ id: 'files', group: 'The show', level: 'ok', title: filed === 1 ? '1 sound file found' : `All ${filed} sound files found` })
    }
    for (const cue of sounds) {
      if (cue.filePath !== '' || missingIds.has(cue.id)) continue
      checks.push({
        id: `empty:${cue.id}`, group: 'The show', level: 'look', title: `${label(cue)} has no sound file`,
        action: { label: 'Show', run: () => onShowCue(cue.id) }
      })
    }
    // A file that is where the show says and cannot be read: a renamed download, a copy cut
    // short. Finding it again would not help, so it is said apart from a lost one.
    for (const cue of sounds) {
      const read = lengths[cue.id]
      if (read === undefined || read.state !== 'missing' || read.path !== cue.filePath || missingIds.has(cue.id)) continue
      checks.push({
        id: `unreadable:${cue.id}`, group: 'The show', level: 'broken', title: `${label(cue)} has a file that cannot be played`,
        detail: cue.filePath.split(/[\\/]/).pop(),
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
    if (hasEosCues && !eosEnabled) {
      checks.push({
        id: 'eos-loose', group: 'Connections', level: 'broken',
        title: 'The show has ETC Eos cues, and Eos is not connected',
        action: { label: 'Lights', run: () => useNav.getState().go('lights') }
      })
    }

    // ── Sound ──
    if (!available) {
      // One refused reading is an engine still starting: it is said once it has stayed silent.
      if (engineSilent) checks.push({ id: 'engine', group: 'Sound', level: 'broken', title: 'The sound engine is not answering' })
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
    // What is said here about a radio mic is answered on the Packs page, where the pack is.
    const toPacks = (device: { id: string }): Check['action'] =>
      device.id.startsWith('rf:') ? { label: 'Packs', run: () => useNav.getState().go('wireless') } : undefined
    // A radio pack is judged by the show's own lines and called by who wears it, as the Packs
    // page judges and calls it: the two never say different things about one pack.
    const isPack = (device: { id: string }): boolean => device.id.startsWith('rf:')
    const lineOf = (device: { id: string }): number => (isPack(device) ? rf.thresholds.batteryWarning : LOW_BATTERY)
    const called = (device: { id: string; name: string }): string => {
      const worn = isPack(device) ? rf.plot.packs.find(pack => pack.channelId !== null && `rf:${pack.channelId}` === device.id) : undefined
      const who = worn === undefined ? undefined : performers.find(performer => performer.id === worn.performerId)
      const name = who === undefined ? '' : who.name.trim() || who.role.trim()
      return name === '' ? device.name : `${name}’s pack`
    }
    const packs = devices.filter(device => device.battery !== undefined)
    const low = packs.filter(device => (device.battery?.percent ?? 100) <= lineOf(device))
    for (const device of low) {
      const minutes = device.battery?.minutes
      const spent = isPack(device) && (device.battery?.percent ?? 100) <= rf.thresholds.batteryCritical
      checks.push({
        id: `battery:${device.id}`, group: 'Mics', level: spent ? 'broken' : 'look',
        title: `${called(device)} is at ${device.battery?.percent}%`,
        detail: minutes !== undefined ? `About ${minutes} minutes left.` : undefined,
        action: toPacks(device)
      })
    }
    if (packs.length > low.length) {
      const well = packs.filter(device => !low.includes(device))
      const fine = well.length
      const which = low.length === 0 ? (fine === 1 ? 'The pack is' : `All ${fine} packs`) : (fine === 1 ? 'The other pack is' : `The other ${fine} packs`)
      const lines = new Set(well.map(lineOf))
      checks.push({ id: 'batteries', group: 'Mics', level: 'ok', title: `${which} above ${lines.size === 1 ? `${[...lines][0]}%` : 'the line set for them'}` })
    }
    const offline = devices.filter(device => !device.online)
    for (const device of offline.slice(0, 4)) {
      checks.push({ id: `offline:${device.id}`, group: 'Mics', level: 'look', title: `${called(device)} is not answering`, action: toPacks(device) })
    }
    // Four are named, and the rest counted: a rack that has gone quiet is not said as four packs.
    if (offline.length > 4) {
      const rest = offline.length - 4
      checks.push({ id: 'offline:more', group: 'Mics', level: 'look', title: rest === 1 ? '1 more is not answering' : `${rest} more are not answering` })
    }

    // ── Connections: only the ones this show uses ──
    const used = new Set<string>()
    for (const cue of cues) {
      const need = NEEDS[cue.type]
      if (need !== undefined) used.add(need)
    }
    if (midiFault !== null) {
      checks.push({
        id: 'midi', group: 'Connections', level: 'broken', title: 'This copy of CueRunner has no MIDI', detail: midiFault,
        action: { label: 'MIDI', run: () => useNav.getState().openSetting('midi') }
      })
    }
    for (const service of services) {
      // With no MIDI in this copy, its services have nothing more to say than that.
      if (midiFault !== null && service.id.toLowerCase().includes('midi')) continue
      const relevant = [...used].some(need => service.id.toLowerCase().includes(need))
      if ((service.state === 'failed' || service.state === 'degraded') && (relevant || service.error !== undefined)) {
        checks.push({ id: `service:${service.id}`, group: 'Connections', level: relevant ? 'broken' : 'look', title: service.label, detail: service.error ?? service.detail })
      } else if (relevant && service.state === 'running') {
        checks.push({ id: `service:${service.id}`, group: 'Connections', level: 'ok', title: service.label, detail: service.detail })
      }
    }

    // ── Alarms still standing ──
    // This lamp is on screen in every room, so an alarm raised while nobody has Activity open
    // is said here. One about a pack or a connection already listed above is not said twice.
    const said = new Set(checks.filter(check => check.level !== 'ok').map(check => check.id))
    const standing = alerts
      .filter(alert => alert.level !== 'info')
      .filter(alert => alert.deviceId === undefined || (!said.has(`battery:${alert.deviceId}`) && !said.has(`offline:${alert.deviceId}`)))
      .filter(alert => !said.has(`service:${alert.source}`))
      .sort((a, b) => ALARM_RANK[b.level] - ALARM_RANK[a.level] || b.at - a.at)
    for (const alert of standing.slice(0, 6)) {
      const pack = isRfAlert(alert)
      const [title, ...rest] = alert.message.split(/\s+[—–]\s+/)
      checks.push({
        id: `alert:${alert.id}`, group: pack ? 'Mics' : 'Connections', level: alert.level === 'critical' ? 'broken' : 'look',
        title: title.charAt(0).toUpperCase() + title.slice(1), detail: rest.length > 0 ? rest.join('. ') : undefined,
        action: pack
          ? { label: 'Packs', run: () => useNav.getState().go('wireless') }
          : { label: 'Activity', run: () => useNav.getState().go('activity') }
      })
    }
    if (standing.length > 6) {
      // Never fewer said than are standing: the rest are counted, and Activity lists them.
      const rest = standing.length - 6
      checks.push({
        id: 'alert:more', group: 'Connections', level: 'look',
        title: rest === 1 ? '1 more alarm is standing' : `${rest} more alarms are standing`,
        action: { label: 'Activity', run: () => useNav.getState().go('activity') }
      })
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
  }, [cues, activeListId, missing, lengths, devices, rf, performers, services, deviceError, isDirty, path, info, available, engineSilent, alerts, midiFault, fallbacks, onShowCue, blackout, heldLights, hasLightCues, hasEosCues, eosEnabled, lightsSent, lightCount, readRig])
}

export function trouble(checks: readonly Check[]): number {
  return checks.filter(check => check.level !== 'ok').length
}

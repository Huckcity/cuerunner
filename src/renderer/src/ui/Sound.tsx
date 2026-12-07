import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from '../store'
import { audioEngine } from '../engine/audioEngineClient'
import type { AudioEngineInfo } from '../engine/audioEngineClient'
import { applyAudioDeviceSettings, backendHasNoDevice } from '../engine/audioDeviceSettings'
import { syncAudioRouting } from '../engine/audioRouting'
import { useAudioEngineInfo, useEngineSilent } from '../hooks/useAudioEngineInfo'
import { useOutputDevices } from '../hooks/useOutputDevices'
import { masterDb, setMasterDb, subscribeMaster } from '../utils/masterLevel'
import { currentPlatform } from '../utils/shortcuts'
import { formatDb, gainFromDb } from '../utils/levels'
import { defaultAudioStartOptions, type AudioDeviceInfo } from '../../../shared/audio'
import {
  audioRoutingOf, DEFAULT_LOUDNESS_TARGET_LUFS, DEFAULT_TRUE_PEAK_CEILING_DB, FADER_FLOOR_DB, FADER_TOP_DB,
  outputFader, withAudioRouting, withOutputFader, type AudioRouting, type PatchFallback
} from '../../../shared/audioRouting'
import { formatLufs } from '../../../shared/loudness'
import { ASIO_NOTICE } from '../../../shared/trademarks'
import type { AudioCue } from '../../../shared/cue'
import asioLogo from '../assets/asio-compatible.svg'
import { Ico, PlayGlyph, StopGlyph } from './icons'
import { Lamp, Sheet } from './page'
import { Num, Pick, useWords } from './words'
import { useNav } from './nav'
import { Bar, Fader, levelWord, kHz, Pop, setClipped, Switch, times, useClipped, Volume, Warn, watchMeters } from './SoundParts'
import { newOutput, SoundOutputs } from './SoundOutputs'
import { SoundEngine } from './SoundEngine'
import './sound.css'

// Sound, as the person at the desk meets it: is anything coming out, how loud, and of what.
// The meter and the volume are in the transport all the time; pressing the meter opens the
// sheet, which answers "why can't I hear anything" in one place. A show on one pair of
// speakers sees a sentence, a meter and a volume. The rest — more outputs, their names and
// levels, what the engine is doing — is there when the device or the show has it.

const TEST_MS = 5000
/** The buffers offered, in samples, smallest first. */
const BUFFERS = [128, 256, 512, 1024, 2048]

// ── Dropouts ─────────────────────────────────────────────────────────────────
// The engine counts them from its start. What matters at the desk is whether there have been
// more since someone last looked, so the count is kept against the last look.

interface Seen { session: string; crackles: number; gaps: number }
let seen: Seen | null = null
const seenListeners = new Set<() => void>()
function setSeen(next: Seen): void { seen = next; for (const listener of seenListeners) listener() }
const subscribeSeen = (listener: () => void): (() => void) => { seenListeners.add(listener); return () => seenListeners.delete(listener) }

interface Dropouts {
  /** Times the device was not served in time, since the last look: heard as a crackle. */
  crackles: number
  /** Times a sound waited for its file, since the last look: heard as a gap. */
  gaps: number
  clear: () => void
}

function useDropouts(info: AudioEngineInfo | null): Dropouts {
  const base = useSyncExternalStore(subscribeSeen, () => seen)
  const session = info?.sessionId
  const crackles = info?.media.xruns ?? 0
  const gaps = info?.media.decodeUnderruns ?? 0
  // An engine's first reading is where its count starts: what happened while it was starting
  // is not news.
  useEffect(() => {
    if (session === undefined) return
    if (seen === null || seen.session !== session || crackles < seen.crackles || gaps < seen.gaps) setSeen({ session, crackles, gaps })
  }, [session, crackles, gaps])
  const known = base !== null && base.session === session
  return {
    crackles: known ? Math.max(0, crackles - base.crackles) : 0,
    gaps: known ? Math.max(0, gaps - base.gaps) : 0,
    clear: () => { if (session !== undefined) setSeen({ session, crackles, gaps }) }
  }
}

/** The engine's own refusal of the device the show asks for, or null when there is nothing to act on. */
function refusalOf(deviceError: string | null, info: AudioEngineInfo | null, available: boolean): string | null {
  if (deviceError === null) return null
  // A copy running silent refuses every device by design, and nobody can act on that.
  return (info === null ? !available : !backendHasNoDevice(info.backend)) ? deviceError : null
}

/** The engine has no device open at all, by its own account. A device that gives no id is still a device. */
const noneOpen = (info: AudioEngineInfo | null): boolean =>
  info !== null && !backendHasNoDevice(info.backend) && info.warnings.includes('audio engine has no device')

const bufferWord = (frames: number): string => (frames <= 128 ? 'very small' : frames <= 256 ? 'small' : frames <= 512 ? 'medium' : frames <= 1024 ? 'large' : 'very large')
const list = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

// ── The transport ────────────────────────────────────────────────────────────

/**
 * The meter and the volume in the transport. It is the one place that tells the engine the
 * volume — now, and again to any engine that replaces this one — so it is always mounted.
 */
export function SoundKey() {
  const db = useSyncExternalStore(subscribeMaster, masterDb)
  const openSheet = useNav(s => s.openSheet)
  const deviceError = useStore(s => s.audioDeviceError)
  const { info, available } = useAudioEngineInfo()
  // The transport is always on screen, so it waits for the engine to have stayed silent: one
  // refused reading as the window opens is an engine still starting.
  const silent = useEngineSilent(available)
  const dropouts = useDropouts(info)
  const { fallbacks } = useOutputDevices()
  const hit = useClipped()
  useEffect(() => {
    const send = (): void => { void audioEngine.master(gainFromDb(db)).catch(() => {}) }
    send()
    return audioEngine.onSessionChange(send)
  }, [db])
  useEffect(() => watchMeters(reading => { if (reading.peaks.some(peak => peak >= 1)) setClipped(true) }), [])
  const trouble = silent || (available && refusalOf(deviceError, info, available) !== null) || noneOpen(info) || dropouts.crackles + dropouts.gaps > 0 || fallbacks.length > 0
  return (
    <div className="rd-so-key">
      <button className="rd-so-open" data-clipped={hit} data-trouble={trouble} onClick={() => openSheet('sound')} title={trouble ? 'Sound needs a look' : 'Sound'}>
        <Ico name={trouble ? 'warn' : 'speaker'} />
        <span className="rd-so-bars">{[0, 1].map(channel => <Bar key={channel} read={reading => reading.peaks[channel] ?? 0} />)}</span>
      </button>
      <Volume />
    </div>
  )
}

// ── The sheet ────────────────────────────────────────────────────────────────

/** The device's outputs as one meter, a bar each. Press a bar for that output's own level. */
function OutputMeter({ count, routing, open, setOpen, write }: { count: number; routing: AudioRouting; open: string | null; setOpen: (id: string | null) => void; write: (next: AudioRouting) => void }) {
  const hit = useClipped()
  const name = (output: number): string => (count === 2 ? (output === 0 ? 'Left' : 'Right') : `Output ${output + 1}`)
  const set = (output: number, fader: { gainDb?: number; muted?: boolean }): void => {
    const latest = audioRoutingOf(useStore.getState().audioSettings)
    write(withOutputFader(latest, output, { ...outputFader(latest, output), ...fader }))
  }
  return (
    <div className="rd-so-big" data-clipped={hit} data-count={count > 12 ? 'many' : count > 2 ? 'some' : 'pair'}>
      <div className="rd-so-rows" style={{ '--rows': Math.ceil(count / 2) } as React.CSSProperties}>
        {Array.from({ length: count }, (_, output) => {
          const fader = outputFader(routing, output)
          const id = `out:${output}`
          return (
            <Pop
              key={output} open={open === id} onOpen={next => setOpen(next ? id : null)}
              title={`${name(output)}. Press for its own level.`}
              label={<>
                {count > 2 && <i>{output + 1}</i>}
                <Bar read={reading => reading.peaks[output] ?? 0} />
                {(fader.muted || fader.gainDb !== 0) && <em data-off={fader.muted}>{fader.muted ? 'off' : formatDb(fader.gainDb)}</em>}
              </>}
            >
              <span className="rd-so-level">
                <b>{name(output)}</b>
                <Fader value={fader.gainDb} onChange={gainDb => set(output, { gainDb })} floor={FADER_FLOOR_DB} top={FADER_TOP_DB} label={`${name(output)} level`} />
                <span>{levelWord(fader.gainDb)}</span>
                <Switch on={!fader.muted} onChange={on => set(output, { muted: !on })} label={`${name(output)} on`} />
              </span>
            </Pop>
          )
        })}
      </div>
      <div className="rd-so-scale"><span>quiet</span><span>loud</span><span>too loud</span></div>
    </div>
  )
}

function deviceWord(id: string, devices: AudioDeviceInfo[], info: AudioEngineInfo | null): string {
  if (id === 'default') return "this computer's usual output"
  // A device that is not in the list is only named when the engine is really playing on it.
  return devices.find(device => device.id === id)?.name ?? (info !== null && info.deviceId === id && info.deviceName !== '' ? info.deviceName : 'an output that is not plugged in')
}

export function SoundSheet({ onClose: closeSheet }: { onClose: () => void }) {
  // The sheet listens for Escape for as long as it is given the same way to close, and an open
  // word must be asked first. A way to close that changed with every drawing of the window
  // would put the sheet's listener behind the word's, and one Escape would close both.
  const closer = useRef(closeSheet)
  closer.current = closeSheet
  const onClose = useCallback(() => closer.current(), [])
  const settings = useStore(s => s.audioSettings)
  const update = useStore(s => s.updateAudioSettings)
  const deviceError = useStore(s => s.audioDeviceError)
  const playing = useStore(s => s.running.size > 0)
  const firstSound = useStore(s => s.cues.find((cue): cue is AudioCue => cue.type === 'audio' && cue.filePath !== ''))
  const matched = useStore(s => s.cues.some(cue => cue.type === 'audio' && (cue as AudioCue).loudness != null))
  const db = useSyncExternalStore(subscribeMaster, masterDb)
  const { info, available, accept } = useAudioEngineInfo()
  const { tok, open, setOpen } = useWords()
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([])
  const [trying, setTrying] = useState(false)
  const [step, setStep] = useState<'sound' | 'engine'>('sound')
  const [aiming, setAiming] = useState(false)
  const hit = useClipped()
  const dropouts = useDropouts(info)
  const routing = useMemo(() => audioRoutingOf(settings), [settings])
  // The store lays a change over what it holds, so a field the routing no longer has (the last
  // named output removed, a level back at normal) is handed over as nothing, or it would stay.
  const write = (next: AudioRouting): void => update({
    outputPatches: undefined, outputFaders: undefined, auditionPatchId: undefined, loudnessTargetLufs: undefined, truePeakCeilingDb: undefined,
    ...withAudioRouting(useStore.getState().audioSettings, next)
  })

  // The list is read when the sheet opens, when the engine changes under it, and each time
  // the device word is opened: a device plugged in a minute ago is in it.
  const picking = open === 'device'
  useEffect(() => { audioEngine.devices().then(setDevices).catch(() => {}) }, [info?.backend, info?.deviceId, picking])

  // A change to the device is sent by the window's own bridge. The engine is read again just
  // after, so the sentence says what it is running at now and not four seconds ago.
  const deviceKey = [settings.backend, settings.outputDeviceId, settings.sampleRate, settings.bufferFrames, settings.channels, settings.exclusive].join('|')
  const firstKey = useRef(deviceKey)
  useEffect(() => {
    if (firstKey.current === deviceKey) return
    firstKey.current = ''
    const timers = [350, 1500].map(ms => window.setTimeout(() => { audioEngine.info().then(accept).catch(() => {}) }, ms))
    return () => { for (const timer of timers) window.clearTimeout(timer) }
  }, [deviceKey])  // eslint-disable-line react-hooks/exhaustive-deps

  const asioHere = currentPlatform() === 'win32'
  const asio = settings.backend === 'asio'
  const noDevice = info !== null && backendHasNoDevice(info.backend)
  const refusal = refusalOf(deviceError, info, available)
  const hardware = devices.find(device => device.id === settings.outputDeviceId)
    ?? (settings.outputDeviceId === 'default' ? devices.find(device => device.id === info?.deviceId) ?? devices.find(device => device.isDefault) : undefined)
  const running = info?.channels ?? 0
  const total = Math.max(hardware?.channels ?? 0, running)
  const meterCount = Math.min(32, Math.max(2, running))
  const many = running > 2

  const outs = useOutputDevices({ listDevices: many || routing.patches.length > 0 })
  const again = async (): Promise<void> => {
    setTrying(true)
    try { accept(await applyAudioDeviceSettings(useStore.getState().audioSettings)) } catch { /* the store has the engine's own words */ } finally { setTrying(false) }
  }

  // A test is a voice of its own: the show does not move and nothing is logged.
  const [testing, setTesting] = useState<string | null>(null)
  const timer = useRef<number | null>(null)
  const endTest = (): void => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null }
    setTesting(voice => { if (voice !== null) void audioEngine.stop(voice, 300).catch(() => {}); return null })
  }
  const [testRefusal, setTestRefusal] = useState<string | null>(null)
  const test = (): void => {
    if (firstSound === undefined) return
    if (testing !== null) { endTest(); return }
    const voice = `soundcheck:${Date.now()}`
    setTestRefusal(null)
    setTesting(voice)
    audioEngine.prepare(voice, firstSound.filePath)
      .then(() => audioEngine.start(voice, audioEngine.nowMs(), defaultAudioStartOptions()))
      .then(() => { timer.current = window.setTimeout(endTest, TEST_MS) })
      .catch((error: unknown) => { setTesting(null); setTestRefusal(error instanceof Error ? error.message : String(error)) })
  }
  useEffect(() => endTest, [])  // eslint-disable-line react-hooks/exhaustive-deps

  // ── The sentence's words ──
  const stops = playing ? <em className="rd-so-stops">Changing this stops what is playing.</em> : null
  const choose = (id: string): void => { update({ outputDeviceId: id }); setOpen(null) }
  const deviceOptions = [
    { value: 'default', label: "This computer's usual output" },
    ...devices.map(device => ({ value: device.id, label: `${device.name}${device.channels > 2 ? `, ${device.channels} outputs` : ''}${device.isDefault ? ' (the usual one)' : ''}` })),
    ...(settings.outputDeviceId !== 'default' && devices.length > 0 && !devices.some(device => device.id === settings.outputDeviceId)
      ? [{ value: settings.outputDeviceId, label: 'The one this show was set up on (not plugged in)' }] : [])
  ]

  const rate = info?.sampleRate ?? settings.sampleRate
  const rates = [...new Set([...(hardware?.sampleRates ?? []), ...(settings.sampleRate !== undefined ? [settings.sampleRate] : [])])].sort((a, b) => a - b)
  // The engine says so when the device's own rate is another one and it converts on the way out.
  const converting = info?.warnings.map(warning => /^device runs at (\d+) Hz; the engine resamples/.exec(warning)).find(match => match !== null && match !== undefined)
  const deviceRate = converting ? Number(converting[1]) : null

  const frames = info?.bufferFrames ?? settings.bufferFrames
  const perMs = (count: number): string => `${Math.max(1, Math.round((count / (rate ?? 48000)) * 1000))} ms`
  const bufferOptions = [
    { value: '', label: 'Let CueRunner choose' },
    ...BUFFERS.map((count, index) => ({
      value: String(count),
      label: `${bufferWord(count).replace(/^./, letter => letter.toUpperCase())}, ${perMs(count)}${index === 0 ? ': quickest, may crackle' : index === BUFFERS.length - 1 ? ': safest, slowest' : ''}`
    }))
  ]

  const channelsShown = total > 2 || settings.channels !== undefined
  const channelOptions = [
    { value: '', label: 'As the device is set up' },
    ...Array.from({ length: Math.max(total - 1, 0) }, (_, index) => ({ value: String(index + 2), label: `${index + 2} outputs` })),
    ...(settings.channels !== undefined && settings.channels > total ? [{ value: String(settings.channels), label: `${settings.channels} outputs` }] : [])
  ]

  // ASIO holds its device for itself by definition, so there is nothing to choose there.
  const engineAsio = info?.backend === 'asio'
  const exclusive = settings.exclusive === true || (info?.exclusive === true && !engineAsio)
  const exclusiveShown = !engineAsio && (exclusive || open === 'exclusive')
  const systemShown = asioHere || asio

  const custom = settings.sampleRate !== undefined || settings.bufferFrames !== undefined || settings.channels !== undefined || settings.exclusive === true
  const elsewhere = settings.outputDeviceId !== 'default' || asio

  // ── What is wrong, if anything ──
  const restarts = useSessionRestarts()
  const lost = groupByDevice(outs.fallbacks)
  // What the engine says that nothing here already says in its own way.
  const said = (info?.warnings ?? []).filter(warning =>
    !/^(device runs at \d+ Hz|no audio device: the silent backend|streaming underruns:|device callback xruns:|dropped media chunks:|output device .* lost|audio engine has no device)/.test(warning)
    && warning !== info?.lastError)
  // Nothing is open, or the device has said something about itself: a loss, or a stop to be opened again.
  const closed = noneOpen(info)
  const reported = info !== null && info.lastError !== null && info.lastError !== '' ? info.lastError : null
  const deviceGone = info !== null && !noDevice && refusal === null && (closed || reported !== null)
  const troubled = !available || refusal !== null || deviceGone || restarts > 0 || lost.length > 0 || dropouts.crackles + dropouts.gaps > 0 || hit
  const bigger = BUFFERS.find(count => count > (frames ?? 512))

  const [reconnecting, setReconnecting] = useState<string | null>(null)
  const [reconnectRefusal, setReconnectRefusal] = useState<{ device: string; message: string } | null>(null)
  const bringBack = async (device: string, failed: boolean): Promise<void> => {
    setReconnecting(device)
    setReconnectRefusal(null)
    try {
      // A device the engine lost is opened again; one it never had is looked for again. Either
      // way every output is sent again, so the ones on it go back to it.
      if (failed) await audioEngine.outputOpen({ device })
      else outs.relist()
      await syncAudioRouting(useStore.getState().audioSettings, true)
    } catch (error) {
      setReconnectRefusal({ device, message: error instanceof Error ? error.message : String(error) })
    } finally {
      setReconnecting(null)
      outs.refresh()
    }
  }

  const outputsShown = many || routing.patches.length > 0
  // A new output opens on its name, which is the first thing it wants.
  const addOutput = (): void => {
    const next = newOutput(audioRoutingOf(useStore.getState().audioSettings), Math.max(total, running))
    if (next === null) return
    write(next.routing)
    setOpen(`name:${next.id}`)
  }
  const loudnessShown = aiming || matched || routing.loudnessTargetLufs !== DEFAULT_LOUDNESS_TARGET_LUFS || routing.truePeakCeilingDb !== DEFAULT_TRUE_PEAK_CEILING_DB

  if (step === 'engine') {
    return (
      <Sheet title="Sound" onClose={onClose} icon={<Ico name="speaker" />} tone={troubled ? 'warn' : undefined}>
        <SoundEngine info={info} available={available} statuses={outs.statuses} refusal={refusal} onBack={() => setStep('sound')} onReopen={() => { void again() }} reopening={trying} />
      </Sheet>
    )
  }

  return (
    <Sheet title="Sound" onClose={onClose} icon={<Ico name="speaker" />} tone={troubled ? 'warn' : undefined}>
      <section className="rd-so-part" data-step="sound">
        <p className="rd-say rd-so-say">
          Sound comes out of {tok('device', deviceWord(settings.outputDeviceId, devices, info), (
            <span className="rd-so-devices">
              <span className="rd-pick-list"><Pick value={settings.outputDeviceId} options={deviceOptions} onChange={choose} /></span>
              {stops}
            </span>
          ))}
          <span className="rd-so-facts">
            {settings.outputDeviceId === 'default' && info?.deviceName && !noDevice ? <>, which is {info.deviceName}</> : null}
            {systemShown && <> through {tok('system', asio ? 'ASIO' : asioHere ? 'Windows audio' : "this computer's own sound", (
              <span className="rd-so-devices">
                <Pick
                  value={asio ? 'asio' : 'auto'}
                  options={[
                    { value: 'auto', label: asioHere ? 'Windows audio' : "This computer's own sound" },
                    { value: 'asio', label: asioHere ? 'ASIO' : 'ASIO (not on this computer)' }
                  ]}
                  // A device belongs to the system that lists it, so changing system goes back to the usual output.
                  onChange={backend => { if (backend !== (asio ? 'asio' : 'auto') && (backend === 'auto' || asioHere)) update({ backend: backend as 'auto' | 'asio', outputDeviceId: 'default' }); setOpen(null) }}
                />
                <em>ASIO is a sound interface's own driver. Changing this goes back to the usual output.</em>
                {asioHere && <span className="rd-so-asio"><img src={asioLogo} alt="ASIO Compatible" /><em>{ASIO_NOTICE}</em></span>}
                {stops}
              </span>
            ))}</>}
            , at {tok('rate', rate !== undefined ? kHz(rate) : 'its own rate', (
              <span className="rd-so-devices">
                <span className="rd-pick-list">
                  <Pick
                    value={settings.sampleRate !== undefined ? String(settings.sampleRate) : ''}
                    options={[{ value: '', label: "The device's own rate" }, ...rates.map(hz => ({ value: String(hz), label: kHz(hz) }))]}
                    onChange={value => { update({ sampleRate: value === '' ? undefined : Number(value) }); setOpen(null) }}
                  />
                </span>
                {deviceRate !== null && rate !== undefined && <em>The device itself runs at {kHz(deviceRate)}, so sound is converted on its way out. Choosing {kHz(deviceRate)} here avoids that.</em>}
                {stops}
              </span>
            ))} with {frames !== undefined && frames !== null ? 'a ' : ''}{tok('buffer', frames !== undefined && frames !== null ? bufferWord(frames) : 'the usual', (
              <span className="rd-so-devices">
                <Pick
                  value={settings.bufferFrames !== undefined ? String(settings.bufferFrames) : ''}
                  options={bufferOptions}
                  onChange={value => { update({ bufferFrames: value === '' ? undefined : Number(value) }); setOpen(null) }}
                />
                <em>
                  {info?.bufferFrames ? `It is running ${info.bufferFrames.toLocaleString()} samples at a time, ${perMs(info.bufferFrames)}. ` : ''}
                  A small buffer answers GO sooner. A large one is the cure for crackles.
                </em>
                {stops}
              </span>
            ))} buffer
            {channelsShown && <>, using {tok('channels', running > 0 ? (running === total ? `all ${running}` : String(running)) : String(settings.channels ?? 'its usual'), (
              <span className="rd-so-devices">
                <span className="rd-pick-list">
                  <Pick
                    value={settings.channels !== undefined ? String(settings.channels) : ''}
                    options={channelOptions}
                    onChange={value => { update({ channels: value === '' ? undefined : Number(value) }); setOpen(null) }}
                  />
                </span>
                {stops}
              </span>
            ))} of its {running > 0 && running !== total ? `${total} ` : ''}outputs</>}
            {exclusiveShown && <>, {tok('exclusive', info?.exclusive === true ? 'keeping other apps off it' : settings.exclusive === true && info !== null ? 'failing to keep other apps off it' : exclusive ? 'keeping other apps off it' : 'sharing it with other apps', (
              <span className="rd-so-devices">
                <Pick
                  value={settings.exclusive === true ? 'keep' : 'share'}
                  options={[{ value: 'share', label: 'Share it with other apps' }, { value: 'keep', label: 'Keep other apps off it' }]}
                  onChange={value => { update({ exclusive: value === 'keep' }); setOpen(null) }}
                />
                <em>Kept to itself, a device gives steadier timing and every output it has. Other apps go quiet meanwhile.</em>
                {stops}
              </span>
            ))}</>}
          </span>.
          {!engineAsio && !exclusiveShown && <>{'\u00a0'}{tok('more', <Ico name="plus" />, (
            <Pick value="" options={[{ value: 'exclusive', label: 'Keep other apps off this device' }]} onChange={() => { update({ exclusive: true }); setOpen(null) }} />
          ), true)}</>}
        </p>

        {!available ? (
          <Warn fixes={<button className="rd-btn" disabled={trying} onClick={() => { void again() }}>Try again</button>}>
            The sound engine is not answering.
            {/* Why another try did not start it: nothing else would say the press did anything. */}
            {refusal !== null && <small>{refusal}</small>}
          </Warn>
        ) : refusal !== null ? (
          <Warn fixes={<>
            {custom
              ? <button className="rd-btn" onClick={() => update({ sampleRate: undefined, bufferFrames: undefined, channels: undefined, exclusive: false })}>Use the device's own settings</button>
              : elsewhere ? <button className="rd-btn" onClick={() => update({ backend: 'auto', outputDeviceId: 'default' })}>Use the usual output</button> : null}
            <button className="rd-btn" disabled={trying} onClick={() => { void again() }}>Try again</button>
          </>}>
            {custom ? 'The device would not open with these settings.' : elsewhere ? 'This output would not open.' : 'The sound output would not open.'}
            <small>{refusal}</small>
          </Warn>
        ) : deviceGone ? (
          <Warn fixes={<button className="rd-btn" disabled={trying} onClick={() => { void again() }}>Try again</button>}>
            {closed ? 'No sound device is open, so nothing will be heard.' : 'The sound device reported a problem.'}
            {reported !== null && <small>{reported}</small>}
          </Warn>
        ) : noDevice ? (
          <p className="rd-say-soft rd-so-soft"><Lamp level="off" /> This copy is running silent, so nothing will be heard.</p>
        ) : null}
        {restarts > 0 && <Warn>The sound engine stopped and started again {times(restarts)}. The show's clock carried on, and what was playing went quiet.</Warn>}
        {lost.map(group => {
          const status = outs.statuses.find(entry => entry.device === group.deviceId)
          const failed = status?.failed === true
          return (
            <Warn key={group.deviceId} fixes={<button className="rd-btn" disabled={reconnecting !== null} onClick={() => { void bringBack(group.deviceId, failed) }}>{failed ? 'Reconnect' : 'Look again'}</button>}>
              {reconnectRefusal?.device === group.deviceId ? reconnectRefusal.message : group.reason}. Until it is back, {list(group.names)} {group.names.length === 1 ? 'plays' : 'play'} on the main output.
            </Warn>
          )
        })}
        {dropouts.crackles > 0 && (
          <Warn fixes={<>
            {bigger !== undefined && !noDevice && <button className="rd-btn" onClick={() => { update({ bufferFrames: bigger }); dropouts.clear() }}>Use a {bufferWord(bigger).replace('very ', '')}r buffer</button>}
            <button className="rd-btn" onClick={dropouts.clear}>Clear</button>
          </>}>The sound dropped out {times(dropouts.crackles)}: the computer was not ready in time.</Warn>
        )}
        {dropouts.gaps > 0 && (
          <Warn fixes={<button className="rd-btn" onClick={dropouts.clear}>Clear</button>}>A sound waited for its file {times(dropouts.gaps)}. A slow or sleeping disk does this.</Warn>
        )}
        {said.map(warning => <Warn key={warning}>{warning}</Warn>)}
      </section>

      <section className="rd-so-part">
        <OutputMeter count={meterCount} routing={routing} open={open} setOpen={setOpen} write={write} />
        {hit && <Warn fixes={<button className="rd-btn" onClick={() => setClipped(false)}>Clear</button>}>It hit the top and may have crackled. Turn the volume down a little.</Warn>}
        <label className="rd-so-volrow">
          <span>Volume</span>
          <Volume />
          <b>{levelWord(db)}</b>
        </label>
        {db !== 0 && <button className="rd-link rd-so-normal" onClick={() => setMasterDb(0)}>Back to normal</button>}
        {firstSound !== undefined && (
          <div className="rd-so-testrow">
            <button className="rd-btn rd-so-test" onClick={test}>
              {testing !== null ? <><StopGlyph />Stop the test</> : <><PlayGlyph />Play a test</>}
            </button>
            <p className="rd-say-soft">
              {testRefusal ?? `Plays the first few seconds of ${firstSound.name || 'the first sound'}. The show stays where it is.`}
            </p>
          </div>
        )}
      </section>

      <SoundOutputs
        tok={tok} open={open} setOpen={setOpen} routing={routing} write={write}
        outs={outs} many={many} mainRunning={running} mainTotal={total}
        useAll={total > running && running > 0 ? () => update({ channels: total }) : undefined}
        onAdd={addOutput}
      />

      {loudnessShown && (
        <p className="rd-say rd-so-aim">
          A sound matched to the show plays at {tok('lufs', formatLufs(routing.loudnessTargetLufs), (
            <span className="rd-so-devices">
              <Num value={routing.loudnessTargetLufs} unit="LUFS" min={-60} max={0} step={0.5} onChange={value => write({ ...audioRoutingOf(useStore.getState().audioSettings), loudnessTargetLufs: value })} />
              <em>−23 is what broadcasters use. Nearer 0 is louder: −16 is common for music.</em>
            </span>
          ))}, with its peaks kept under {tok('peak', formatDb(routing.truePeakCeilingDb), (
            <span className="rd-so-devices">
              <Num value={routing.truePeakCeilingDb} unit="dB" min={-20} max={0} step={0.5} onChange={value => write({ ...audioRoutingOf(useStore.getState().audioSettings), truePeakCeilingDb: value })} />
              <em>A little under 0 leaves room, so the loudest moments do not crackle.</em>
            </span>
          ))}.
        </p>
      )}

      <section className="rd-so-foot">
        {!outputsShown && <button className="rd-so-add" onClick={addOutput} title="Another pair of sockets, or another device, that cues can be sent to on their own"><Ico name="plus" />Another output</button>}
        {!loudnessShown && <button className="rd-so-add" onClick={() => setAiming(true)}><Ico name="plus" />The loudness sounds are matched to</button>}
        <button className="rd-so-step" onClick={() => setStep('engine')}><span>Chasing a crackle or a delay?</span><Ico name="chev" /></button>
      </section>
    </Sheet>
  )
}

/** How many times the engine has been replaced under this window. */
function useSessionRestarts(): number {
  const [count, setCount] = useState(() => audioEngine.sessionWarnings().length)
  useEffect(() => audioEngine.onSessionChange(() => setCount(audioEngine.sessionWarnings().length)), [])
  return count
}

interface LostDevice { deviceId: string; reason: string; names: string[] }

/** The outputs that are playing somewhere else for now, by the device that is missing. */
function groupByDevice(fallbacks: PatchFallback[]): LostDevice[] {
  const groups: LostDevice[] = []
  for (const fallback of fallbacks) {
    const group = groups.find(entry => entry.deviceId === fallback.deviceId)
    if (group) group.names.push(fallback.patchName)
    else groups.push({ deviceId: fallback.deviceId, reason: fallback.reason, names: [fallback.patchName] })
  }
  return groups
}

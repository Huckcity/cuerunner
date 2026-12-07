import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { openLogsFolder } from '../hooks/useLogFile'
import { useAudioEngineInfo } from '../hooks/useAudioEngineInfo'
import { useUpdateStatus } from '../engine/updateStatus'
import { STOP_FADE_MAX_MS, TRIGGER_GUARD_MAX_MS } from '../../../shared/workspace'
import type { ServiceStatus } from '../../../shared/show'
import { Page, Part, plainly, Row, Rows, type Level } from './page'
import { Num, Pick, seconds, useWords } from './words'
import { useNav } from './nav'
import { levelOf, Switch } from './SettingsParts'
import { RemoteSheet } from './SettingsRemote'
import { MidiSheet, useMidiPorts } from './SettingsMidi'
import { TabletSheet, tabletOn } from './SettingsTablet'
import { WatchSheet } from './SettingsWatch'
import { BackupSheet, useBackup } from './SettingsBackup'
import { TimecodeSheet, useTimecodeSetup } from './SettingsTimecode'
import { UpdatesSheet, updateStanding } from './SettingsUpdates'
import './settings.css'

// Settings as sentences. The few things a show changes are said in plain words and changed
// by pressing the word. Each connection to other gear is one row with a light and a switch;
// pressing it opens that connection's own set-up, written the same way.

type Topic = 'remote' | 'midi' | 'tablet' | 'network-watch' | 'backup' | 'timecode' | 'updates'
const TOPICS: readonly Topic[] = ['remote', 'midi', 'tablet', 'network-watch', 'backup', 'timecode', 'updates']

interface Connection {
  topic: Topic
  /** The background service that reports for it. */
  service: string
  name: string
  /** What it is for, said when it is off: the reason to turn it on. */
  what: string
  enabled: boolean
  /** Whether it is set by this computer or still being read. */
  ready?: boolean
  toggle: (on: boolean) => void
  /** Something the row has to say about itself, under its sentence. */
  note?: string | null
  /** Why it cannot work here at all, said in place of what the service reports. */
  cannot?: string | null
}

export function Settings() {
  const guard = useStore(s => s.triggerGuard)
  const updateGuard = useStore(s => s.updateTriggerGuard)
  const audio = useStore(s => s.audioSettings)
  const updateAudio = useStore(s => s.updateAudioSettings)
  const show = useStore(s => s.showSettings)
  const services = useStore(s => s.showServices)
  const updateOscIn = useStore(s => s.updateOscInSettings)
  const updateMidiIn = useStore(s => s.updateMidiInSettings)
  const updateCompanion = useStore(s => s.updateCompanionSettings)
  const updatePresence = useStore(s => s.updatePresenceSettings)
  const openReport = useStore(s => s.openReport)
  const openSheet = useNav(s => s.openSheet)
  const asked = useNav(s => s.setting)
  const openSetting = useNav(s => s.openSetting)
  const backup = useBackup()
  const timecode = useTimecodeSetup()
  const updates = useUpdateStatus()
  const midi = useMidiPorts()
  const { info } = useAudioEngineInfo()
  const { tok } = useWords()
  /** The connection whose set-up is open, and whether it was opened to be finished. */
  const [open, setOpen] = useState<{ topic: Topic; fresh: boolean } | null>(null)
  const openTopic = (topic: Topic, fresh = false): void => setOpen({ topic, fresh })

  // Another page asked for one of these: it is opened, and the asking is forgotten.
  useEffect(() => {
    if (asked === null) return
    const topic = TOPICS.find(entry => entry === asked)
    if (topic !== undefined) setOpen({ topic, fresh: false })
    openSetting(null)
  }, [asked, openSetting])

  const stopFade = guard.stopFadeMs ?? 0
  const trim = audio.autoTrimSilence === true

  const connections: Connection[] = [
    {
      topic: 'remote', service: 'osc-in', name: 'Remote control', what: 'lets other gear on the network press GO',
      enabled: show.oscIn.enabled, toggle: enabled => updateOscIn({ enabled })
    },
    {
      topic: 'midi', service: 'midi-in', name: 'MIDI', what: 'lets a MIDI controller fire cues',
      enabled: show.midiIn.enabled, toggle: enabled => { updateMidiIn({ enabled }); if (enabled) openTopic('midi') },
      cannot: midi.fault === null ? null : 'this copy of CueRunner has no MIDI'
    },
    {
      topic: 'tablet', service: 'companion', name: 'Tablet view', what: 'lets a tablet or phone follow the show',
      enabled: show.companion.enabled, toggle: enabled => { updateCompanion(tabletOn(show.companion, enabled)); if (enabled) openTopic('tablet') }
    },
    {
      topic: 'network-watch', service: 'presence', name: 'Network watch', what: 'notices sound gear on the network coming and going',
      enabled: show.presence.enabled, toggle: enabled => updatePresence({ enabled })
    },
    {
      topic: 'backup', service: 'redundancy', name: 'Backup machine', what: 'keeps a second computer in step, ready to take over',
      enabled: backup.settings?.enabled === true, ready: backup.settings !== null, note: backup.failed,
      toggle: enabled => { backup.update({ enabled }); if (enabled) openTopic('backup') }
    },
    {
      topic: 'timecode', service: 'timecode', name: 'Timecode', what: 'fires cues from a clock sent by other gear',
      enabled: timecode.settings !== null && timecode.settings.source !== 'none', ready: timecode.settings !== null, note: timecode.failed,
      // Switched on with no way in chosen yet, it opens asking for one.
      toggle: enabled => { const done = timecode.turn(enabled); if (enabled) openTopic('timecode', !done) }
    }
  ]

  const said = (connection: Connection, service: ServiceStatus | undefined): ReactNode => {
    if (!connection.enabled) return <><b>{connection.name}</b> <span className="rd-st-what">{connection.what}.</span></>
    if (connection.cannot != null) return <><b>{connection.name}</b> is on, but {connection.cannot}.</>
    if (service === undefined || service.state === 'stopped') return <><b>{connection.name}</b> is on.</>
    if (service.state === 'failed') return <><b>{connection.name}</b> is not working.<small>{plainly(service.error ?? service.detail)}</small></>
    if (service.state === 'degraded') return <><b>{connection.name}</b> is having trouble.<small>{plainly(service.error ?? service.detail)}</small></>
    if (service.state === 'starting') return <><b>{connection.name}</b> is starting…</>
    return <><b>{connection.name}</b> is on{service.detail ? <span className="rd-st-what">, {service.detail}</span> : null}.</>
  }

  const newer = updates === null ? null : updateStanding(updates)
  // The same function for as long as the page is up: a sheet listens for Escape with it, and
  // must not start listening again behind a word that has opened since.
  const close = useCallback((): void => setOpen(null), [])

  return (
    <Page name="settings">
      <Part title="Running the show">
        <Rows>
          <Row>
            {guard.windowMs > 0
              ? <>GO ignores a second press within {tok('guard', guardSaid(guard.windowMs), <GuardEdit value={guard.windowMs} onChange={windowMs => updateGuard({ windowMs })} />)}.</>
              : <>GO {tok('guard', 'takes every press', <GuardEdit value={0} onChange={windowMs => updateGuard({ windowMs })} />)}, however close together.</>}
          </Row>
          <Row>
            Stop {tok('stop', stopFade > 0 ? 'fades everything out' : 'cuts everything at once', (
              <Pick
                value={stopFade > 0 ? 'fade' : 'cut'}
                options={[{ value: 'cut', label: 'Cuts everything at once' }, { value: 'fade', label: 'Fades everything out' }]}
                onChange={next => updateGuard({ stopFadeMs: next === 'fade' ? 2000 : 0 })}
              />
            ))}
            {stopFade > 0 && <> over {tok('stopfor', seconds(stopFade), <Num value={stopFade / 1000} unit="seconds" min={0.1} max={STOP_FADE_MAX_MS / 1000} onChange={value => updateGuard({ stopFadeMs: Math.round(value * 1000) })} />)}</>}.
            {stopFade > 0 && <small>A second Stop during the fade cuts what is left.</small>}
          </Row>
          <Row>
            New sounds {tok('trim', trim ? 'lose' : 'keep', (
              <Pick
                value={trim ? 'lose' : 'keep'}
                options={[{ value: 'keep', label: 'Keep' }, { value: 'lose', label: 'Lose' }]}
                onChange={next => updateAudio({ autoTrimSilence: next === 'lose' })}
              />
            ))} the silence at their start and end.
          </Row>
        </Rows>
      </Part>

      <Part title="Other gear">
        <Rows>
          {connections.map(connection => {
            const service = services.find(entry => entry.id === connection.service)
            const level: Level = !connection.enabled ? 'off' : connection.cannot != null ? 'look' : levelOf(service)
            return (
              <Row
                key={connection.topic} level={level} dim={!connection.enabled}
                actions={<>
                  <button className="rd-link" onClick={() => openTopic(connection.topic)}>Set up</button>
                  {connection.ready !== false && <Switch on={connection.enabled} onChange={connection.toggle} label={connection.name} />}
                </>}
              >
                <span className="rd-st-press" data-topic={connection.topic} onClick={() => openTopic(connection.topic)}>
                  {said(connection, service)}
                  {connection.note != null && connection.note !== '' && <small>{connection.note}</small>}
                </span>
              </Row>
            )
          })}
        </Rows>
      </Part>

      <Part title="This computer">
        <Rows>
          <Row actions={<button className="rd-link" onClick={() => openSheet('sound')}>Change</button>}>
            Sound comes out of <b>{audio.outputDeviceId === 'default' ? "this computer's usual output" : info?.deviceName ?? 'the chosen output'}</b>.
          </Row>
          <Row
            level={newer !== null && updates?.available != null ? 'look' : undefined}
            actions={updates?.available != null
              ? <button className="rd-link" onClick={() => openTopic('updates')}>See it</button>
              : <button className="rd-link" onClick={() => openTopic('updates', true)}>Check</button>}
          >
            <span className="rd-st-press" data-topic="updates" onClick={() => openTopic('updates')}>
              {updates === null ? 'Is there a newer CueRunner?' : <>This is <b>CueRunner {updates.current}</b>. <span className="rd-st-what">{newer?.words}</span></>}
            </span>
          </Row>
          <Row actions={<>
            <button className="rd-link" onClick={() => { void openLogsFolder() }}>Open the log folder</button>
            <button className="rd-link" onClick={openReport}>Report it</button>
          </>}>
            Something went wrong?
          </Row>
        </Rows>
      </Part>

      {open?.topic === 'remote' && <RemoteSheet onClose={close} />}
      {open?.topic === 'midi' && <MidiSheet onClose={close} />}
      {open?.topic === 'tablet' && <TabletSheet onClose={close} />}
      {open?.topic === 'network-watch' && <WatchSheet onClose={close} />}
      {open?.topic === 'backup' && <BackupSheet onClose={close} />}
      {open?.topic === 'timecode' && <TimecodeSheet onClose={close} choose={open.fresh} />}
      {open?.topic === 'updates' && <UpdatesSheet onClose={close} checkFirst={open.fresh} />}
    </Page>
  )
}

/** The window as it was set: it is typed in steps of a twentieth of a second, so under a second it is said to the hundredth. */
const guardSaid = (ms: number): string => ms < 1000 ? `${Math.round(ms / 10) / 100}s` : seconds(ms)

function GuardEdit({ value, onChange }: { value: number; onChange: (ms: number) => void }) {
  return (
    <span className="rd-st-guard">
      <Num value={value / 1000} unit="seconds" min={0} max={TRIGGER_GUARD_MAX_MS / 1000} step={0.05} onChange={next => onChange(Math.round(next * 1000))} />
      <em>Catches a pedal that bounces or a key held down. 0 turns it off.</em>
    </span>
  )
}

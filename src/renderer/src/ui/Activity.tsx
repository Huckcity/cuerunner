import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import type { DeskSettings, DeviceState, ServiceStatus, ShowAlert } from '../../../shared/show'
import { DMX_SERVICE_ID } from '../../../shared/dmxWire'
import { formatClock } from '../utils/cueDefaults'
import { openLogsFolder } from '../hooks/useLogFile'
import { useTimecodeStatus } from '../engine/timecodeStatus'
import { logRows } from '../utils/activity'
import { describeEvent } from '../utils/activity'
import { Ico } from './icons'
import { Lead, Page, Part, plainly, Row, Rows, type Level } from './page'
import { useNav } from './nav'
import { Pick, useWords } from './words'
import { TimecodeReadout } from './SettingsTimecode'
import './activity.css'

// One page for two questions: is everything all right, and what happened. What stands now
// is at the top — anything that needs a look first, then what is connected — and the
// history of the session is underneath.

/** How close to the end of the list counts as reading the latest. */
const PIN_THRESHOLD_PX = 24

/** What each background connection is called by somebody who did not write it. */
const NAMES: Record<string, string> = {
  'osc-in': 'Remote control (OSC)',
  'midi-in': 'MIDI in',
  'midi-tcp': 'Sound desk',
  'sq-native': 'Sound desk’s DCA link',
  rf: 'Mic packs',
  presence: 'Network watch',
  companion: 'Tablet view',
  timecode: 'Timecode',
  redundancy: 'Backup machine',
  [DMX_SERVICE_ID]: 'Lights'
}
const EVENT_NAMES: Record<string, string> = { osc: 'Remote control', midi: 'MIDI', device: 'Device', redundancy: 'Backup machine' }

const nameOf = (service: ServiceStatus): string => NAMES[service.id] ?? service.label

/**
 * A desk on the network is reached by one link or two, and the machine names each by its
 * address alone. Here a link is called what it is for, with the address under it, and it
 * stands for its connection: the two are one thing to somebody looking for the desk.
 */
function deskLink(device: DeviceState): { name: string; where: string } | null {
  if (device.service !== 'midi-tcp' && device.service !== 'sq-native') return null
  const colon = device.name.lastIndexOf(':')
  return { name: NAMES[device.service], where: colon < 0 ? device.name : `${device.name.slice(0, colon)}, port ${device.name.slice(colon + 1)}` }
}
const called = (device: DeviceState): string => deskLink(device)?.name ?? device.name

/** Whether a desk link is to where the show's desk is now: its MIDI port, or its own route on the same host. */
function deskLinkIsCurrent(device: DeviceState, desk: DeskSettings): boolean {
  const colon = device.name.lastIndexOf(':')
  const host = colon < 0 ? device.name : device.name.slice(0, colon)
  if (host !== desk.host) return false
  return device.service !== 'midi-tcp' || colon < 0 || device.name.slice(colon + 1) === String(desk.tcpPort)
}

/**
 * What a device reports, each number with its name. Only what it reports, in a fixed order,
 * so a line does not reshuffle as readings come and go.
 */
function readout(device: DeviceState): string {
  const parts: string[] = []
  if (device.battery) {
    parts.push(`battery ${Math.round(device.battery.percent)}%`)
    const minutes = device.battery.minutes
    if (minutes !== undefined) parts.push(minutes >= 90 ? `about ${Math.round(minutes / 60)} h left` : `about ${minutes} min left`)
  }
  if (device.rf) parts.push(`signal ${device.rf.unit === 'dBm' ? `${String(Math.round(device.rf.level)).replace('-', '−')} dBm` : `${Math.round(device.rf.level)}%`}`)
  if (device.audio) parts.push(`level ${device.audio.level}%`)
  if (device.frequency !== undefined) parts.push(`${device.frequency.toFixed(3)} MHz`)
  if (device.audio?.muted) parts.push('muted')
  for (const warning of device.warnings ?? []) parts.push(warning.text)
  return parts.join(', ')
}

type Showing = 'all' | 'problems' | 'cues' | 'show'
const SHOWING: Array<{ value: Showing; label: string }> = [
  { value: 'all', label: 'everything' },
  { value: 'problems', label: 'problems' },
  { value: 'cues', label: 'what the cues did' },
  { value: 'show', label: 'what came in' }
]

type LogRow = ReturnType<typeof logRows>[number]

function rowParts(row: LogRow): { label: string; message: string; problem: boolean } {
  if (row.kind === 'event') return { label: EVENT_NAMES[row.event.kind] ?? row.event.kind, message: describeEvent(row.event), problem: false }
  const raw = row.entry.label ?? (row.entry.origin === 'main' ? 'CueRunner' : '')
  return { label: NAMES[raw] ?? raw.replace(' · ', ' '), message: row.entry.message, problem: row.entry.level === 'error' }
}

/** What happened this session: the cues' own lines and what arrived from outside, newest last. */
function History() {
  const log = useStore(s => s.log)
  const events = useStore(s => s.showEvents)
  const clearLog = useStore(s => s.clearLog)
  const clearShowEvents = useStore(s => s.clearShowEvents)
  const [showing, setShowing] = useState<Showing>('all')
  const [query, setQuery] = useState('')
  const [away, setAway] = useState(false)
  const [cleared, setCleared] = useState(false)
  const [copied, setCopied] = useState(false)
  const words = useWords()

  const rows = useMemo(() => {
    const all = showing === 'problems'
      ? logRows(log.filter(entry => entry.level === 'error'), [], 'cues')
      : logRows(log, events, showing)
    const needle = query.trim().toLowerCase()
    const parts = all.map(row => ({ row, ...rowParts(row) }))
    return needle === '' ? parts : parts.filter(part => `${part.label} ${part.message}`.toLowerCase().includes(needle))
  }, [log, events, showing, query])

  const list = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useEffect(() => {
    const el = list.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [rows])
  useEffect(() => { if (log.length > 0 || events.length > 0) setCleared(false) }, [log.length, events.length])
  const onScroll = (): void => {
    const el = list.current
    if (!el) return
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < PIN_THRESHOLD_PX
    setAway(!pinned.current)
  }
  const latest = (): void => {
    const el = list.current
    if (!el) return
    pinned.current = true
    setAway(false)
    el.scrollTop = el.scrollHeight
  }

  const empty = log.length === 0 && events.length === 0
  const copy = (): void => {
    const text = rows.map(part => [formatClock(part.row.at), part.label, part.message, part.row.repeat !== undefined ? `×${part.row.repeat}` : ''].filter(Boolean).join('  ')).join('\n')
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  const clear = (): void => {
    clearLog()
    clearShowEvents()
    setCleared(true)
  }

  return (
    <Part>
      <div className="rd-ac-bar">
        <p className="rd-say">
          Showing {words.tok('showing', SHOWING.find(option => option.value === showing)?.label, (
            <Pick value={showing} options={SHOWING} onChange={next => { setShowing(next); words.setOpen(null) }} />
          ))}
        </p>
        <label className="rd-ac-search">
          <Ico name="search" />
          <input type="text" value={query} placeholder="Find" spellCheck={false} aria-label="Find in what happened" onChange={e => setQuery(e.currentTarget.value)} />
        </label>
        <button className="rd-icon-btn" onClick={copy} disabled={rows.length === 0} title={copied ? 'Copied' : 'Copy these lines'}><Ico name={copied ? 'check' : 'copy'} /></button>
        <button className="rd-icon-btn" onClick={() => { void openLogsFolder() }} title="Open the log folder. The file there keeps everything, across sessions."><Ico name="folder" /></button>
        <button className="rd-icon-btn" onClick={clear} disabled={empty} title="Clear the screen. The log file keeps everything."><Ico name="trash" /></button>
      </div>
      <div className="rd-ac-logwrap">
        <div className="rd-ac-log" ref={list} onScroll={onScroll}>
          {rows.length === 0 ? (
            <p className="rd-ac-none">
              {cleared ? 'Cleared from the screen. The log file keeps everything.'
                : !empty ? 'Nothing matches.'
                : 'Nothing has happened yet. Press GO and it is written down here.'}
            </p>
          ) : rows.map(part => (
            <div className="rd-ac-line" key={part.row.key} data-problem={part.problem}>
              {part.problem ? <Ico name="warn" /> : <span />}
              <time>{formatClock(part.row.at)}</time>
              <b>{part.label}</b>
              <span>{part.message}{part.row.repeat !== undefined && <em>×{part.row.repeat}</em>}</span>
            </div>
          ))}
        </div>
        {away && <button className="rd-ac-latest" onClick={latest}><Ico name="dn" />Latest</button>}
      </div>
    </Part>
  )
}

export function Activity() {
  // The lighting service runs whether or not the show has a light in it; with none, it is
  // not a connection anybody made.
  const hasLights = useStore(s => s.lighting.fixtures.length > 0)
  const everyService = useStore(s => s.showServices)
  const services = hasLights ? everyService : everyService.filter(service => service.id !== DMX_SERVICE_ID)
  const reported = useStore(s => s.showDevices)
  const desk = useStore(s => s.showSettings.desk)
  const alerts = useStore(s => s.showAlerts)
  const dismissAlert = useStore(s => s.dismissAlert)
  const { receiver } = useTimecodeStatus()
  const [refused, setRefused] = useState<Record<string, string>>({})

  const down = services.filter(service => service.state === 'failed' || service.state === 'degraded')
  const linked = new Set(reported.filter(device => deskLink(device) !== null).map(device => device.service))
  // A desk link is shown only at the address the show points at now (the machine keeps one it
  // was moved off), and not while its service is already named among the troubles above.
  const devices = reported.filter(device => deskLink(device) === null ||
    (deskLinkIsCurrent(device, desk) && !down.some(service => service.id === device.service)))
  const up = services.filter(service => (service.state === 'running' || service.state === 'starting') && !linked.has(service.id))
  const off = services.filter(service => service.state === 'stopped')
  const quiet = devices.filter(device => !device.online)
  const raised = alerts.filter(alert => alert.level !== 'info')
  const count = down.length + raised.length + quiet.length
  const level: Level = down.some(service => service.state === 'failed') || raised.some(alert => alert.level === 'critical') ? 'broken' : count > 0 ? 'look' : 'ok'

  // Whether it worked is told by the service's next state; what comes back here is only
  // whether the machine would try, and a refusal is said under the row.
  const again = (id: string): void => {
    setRefused(current => ({ ...current, [id]: '' }))
    window.cuerunner.show.restart(id)
      .then(result => { if (!result.ok) setRefused(current => ({ ...current, [id]: result.error ?? 'It would not start.' })) })
      .catch(reason => setRefused(current => ({ ...current, [id]: reason instanceof Error ? reason.message : String(reason) })))
  }
  const from = (alert: ShowAlert): string => {
    const device = alert.deviceId === undefined ? undefined : devices.find(candidate => candidate.id === alert.deviceId)
    return (device === undefined ? undefined : called(device)) ?? NAMES[alert.source] ?? services.find(service => service.id === alert.source)?.label ?? alert.source
  }

  return (
    <Page name="activity">
      <Lead level={level}>
        {count > 0 ? (count === 1 ? '1 thing needs a look.' : `${count} things need a look.`)
          : up.length + devices.length > 0 ? 'Everything is connected.' : 'Nothing needs a look.'}
      </Lead>

      {(down.length > 0 || alerts.length > 0) && (
        <Part aside={alerts.length > 1 ? <button className="rd-link rd-ac-all" onClick={() => alerts.forEach(alert => dismissAlert(alert.id))}>Dismiss all</button> : undefined}>
          <Rows>
            {down.map(service => (
              <Row key={service.id} level={service.state === 'failed' ? 'broken' : 'look'} actions={<button className="rd-btn" onClick={() => again(service.id)}>Try again</button>}>
                {nameOf(service)} {service.state === 'failed' ? 'has stopped working.' : 'is having trouble.'}
                {(refused[service.id] || service.error || service.detail) && <small>{plainly(refused[service.id] || service.error || service.detail)}</small>}
              </Row>
            ))}
            {alerts.map(alert => (
              <Row
                key={alert.id} level={alert.level === 'critical' ? 'broken' : alert.level === 'warning' ? 'look' : 'off'}
                actions={<button className="rd-icon-btn" onClick={() => dismissAlert(alert.id)} title="Dismiss"><Ico name="x" /></button>}
              >
                {plainly(alert.message)}
                <small>{formatClock(alert.at)}, from {from(alert)}</small>
              </Row>
            ))}
          </Rows>
        </Part>
      )}

      {(up.length > 0 || devices.length > 0) && (
        <Part title="Connected">
          <Rows>
            {up.map(service => (
              <Row key={service.id} level="ok">
                {nameOf(service)}{service.state === 'starting' && ' is starting…'}
                {service.detail && <small>{plainly(service.detail)}</small>}
              </Row>
            ))}
            {devices.map(device => {
              const link = deskLink(device)
              return (
                <Row key={device.id} level={device.online ? 'ok' : 'look'} dim={!device.online}>
                  {called(device)}{!device.online && ' is not answering.'}
                  {link !== null ? <small>{link.where}</small> : device.online && readout(device) !== '' && <small>{readout(device)}</small>}
                </Row>
              )
            })}
          </Rows>
        </Part>
      )}
      {off.length > 0 && (
        <p className="rd-say-soft">
          <button className="rd-link" onClick={() => useNav.getState().go('settings')}>
            {up.length > 0 ? (off.length === 1 ? '1 more is switched off' : `${off.length} more are switched off`) : (off.length === 1 ? '1 connection is switched off' : `${off.length} connections are switched off`)}
          </button>
        </p>
      )}

      {receiver.state !== 'off' && (
        <Part title="Timecode" aside={<button className="rd-link rd-ac-all" onClick={() => useNav.getState().openSetting('timecode')}>Set up</button>}>
          <TimecodeReadout />
        </Part>
      )}

      <History />
    </Page>
  )
}

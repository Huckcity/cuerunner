import { useCallback, useState } from 'react'
import { useStore } from '../store'
import { isRfAlert, packState, rfPercent, type RfPackState } from '../components/rf/RfPanel'
import { addPack, assignPack, buildReport, describeSwap, recordSwaps, removePack, reportText, updatePack } from '../utils/rfPlot'
import { preshowCheck, preshowText } from '../utils/rfPreshow'
import { cueWords, type RfIncident } from '../utils/rfIncidents'
import { addPerformer } from '../utils/cast'
import { formatClock } from '../utils/cueDefaults'
import { defaultRfThresholds } from '../../../shared/show'
import type { DeviceState, Performer, RfPack, RfPlot, RfSwap, RfThresholds } from '../../../shared/show'
import { Blank, Lamp, Lead, Page, Part, plainly, Sheet, type Level } from './page'
import { Pick, useWords } from './words'
import { Ico } from './icons'
import { Choice, Menu, Shown, Typed, TypedNum } from './PacksWords'
import { ByHand, Found, ReceiverPart, ReceiverSheet, useReceivers } from './PacksReceivers'
import './packs.css'

// The radio mics, as the person minding them thinks of them: a card for each pack with who
// is wearing it and whether it will last the night, the worst at the front. Everything about
// a pack is on the pack (press its card), everything about a receiver is on the receiver
// (press its row), and the lines a battery or a signal is judged by are in the sentence
// under the cards that says what the colours mean.

const DEVICE = 'rf:'

interface PackRow {
  pack: RfPack
  index: number
  device: DeviceState | undefined
  state: RfPackState
  /** In the show's own list, as against only being heard on the air. */
  listed: boolean
  level: Level
  /** How it stands, in a few words; then anything else that is wrong with it. */
  words: string
  also: string[]
  who: Performer | undefined
  /** Every time it changed hands, and everything that went wrong with it, oldest first. */
  swaps: RfSwap[]
  incidents: RfIncident[]
}

const BAND: Record<RfPackState, number> = { critical: 0, offline: 1, silent: 2, low: 3, ok: 4, unpatched: 5 }
const RANK: Record<Level, number> = { broken: 0, look: 1, ok: 2, off: 3 }

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** The pre-show check's reason for a pack, as it is said on a card. */
function plain(reason: string): string {
  if (reason === 'no channel patched') return 'Not linked to a receiver yet'
  if (reason.startsWith('not reporting')) return 'Not heard from. Is it switched on?'
  if (reason === 'stopped reporting') return 'Stopped reporting'
  const whole = (text: string): number => Math.round(Number(text))
  const spent = /^battery ([\d.]+)% — a show used ([\d.]+)% last time$/.exec(reason)
  if (spent) return `Battery ${whole(spent[1])}%, and a show used ${whole(spent[2])}% last time`
  const battery = /^battery ([\d.]+)%$/.exec(reason)
  if (battery) return `Battery at ${whole(battery[1])}%`
  if (reason.startsWith('signal weak')) return 'Weak signal'
  if (reason === 'muted at the receiver') return 'Muted at the receiver'
  return capital(reason)
}

function listed(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function minutes(value: number): string {
  if (value < 60) return `about ${Math.round(value)} min left`
  const hours = Math.round(value / 30) / 2
  return `about ${hours} h left`
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
const clock = (at: number): string => formatClock(at).slice(0, 5)

/** A pack changing hands, as it is said on the pack it happened to. */
function swapSaid(swap: RfSwap): string {
  if (swap.from !== null && swap.to !== null) return `Went from ${swap.from} to ${swap.to}`
  if (swap.to !== null) return `Given to ${swap.to}`
  if (swap.from !== null) return `Came off ${swap.from}`
  return 'Changed hands'
}

/** What a pack has been through, in the few words there is room for on its card. */
function past(row: PackRow): string | null {
  const dropouts = row.device?.history?.dropouts ?? 0
  const parts = [
    ...(dropouts > 0 ? [count(dropouts, 'dropout', 'dropouts')] : []),
    ...(row.swaps.length > 0 ? [count(row.swaps.length, 'swap', 'swaps')] : [])
  ]
  return parts.length === 0 ? null : parts.join(' and ')
}

/** A battery, drawn: how full, and coloured by the show's own warning lines. */
function Battery({ percent, thresholds }: { percent: number; thresholds: RfThresholds }) {
  const level = percent <= thresholds.batteryCritical ? 'broken' : percent <= thresholds.batteryWarning ? 'look' : 'ok'
  return (
    <span className="rd-pk-batt" data-level={level} title={`Battery ${Math.round(percent)}%`}>
      <i><b style={{ width: `${Math.max(4, Math.min(100, percent))}%` }} /></i>
      <span>{Math.round(percent)}%</span>
    </span>
  )
}

/** Signal, as the four bars a phone has taught everybody to read. */
function Signal({ device, thresholds }: { device: DeviceState; thresholds: RfThresholds }) {
  const rf = device.rf
  if (rf === undefined) return null
  const percent = rf.unit === 'dBm' ? rfPercent(rf.level) : Math.round(rf.level)
  const weak = rf.weak ?? (rf.unit === 'dBm' && rf.level <= thresholds.rfWarningDbm)
  const lit = Math.max(1, Math.ceil(percent / 25))
  return (
    <span className="rd-pk-sig" data-weak={weak} title={`Signal ${rf.level}${rf.unit === 'dBm' ? ' dBm' : '%'}`}>
      {[1, 2, 3, 4].map(bar => <i key={bar} data-on={bar <= lit} style={{ height: `${4 + bar * 3}px` }} />)}
    </span>
  )
}

/**
 * The lines the verdict is drawn at, said where the verdict is given. The two battery lines
 * are always there; when a signal counts as weak and when a quiet pack counts as gone are
 * rarely touched, so they join the sentence when asked for or once they are not the usual.
 */
function Levels() {
  const thresholds = useStore(s => s.showSettings.rf.thresholds)
  const updateRfSettings = useStore(s => s.updateRfSettings)
  const { tok, setOpen } = useWords()
  const [asked, setAsked] = useState({ weak: false, gone: false })
  const usual = defaultRfThresholds()
  const set = (patch: Partial<RfThresholds>): void => updateRfSettings({ thresholds: { ...thresholds, ...patch } })
  const showWeak = asked.weak || thresholds.rfWarningDbm !== usual.rfWarningDbm
  const showGone = asked.gone || thresholds.offlineAfterSeconds !== usual.offlineAfterSeconds
  const more = [
    ...(showWeak ? [] : [{ value: 'weak', label: 'When a signal counts as weak' }]),
    ...(showGone ? [] : [{ value: 'gone', label: 'When a quiet pack counts as gone' }])
  ]
  return (
    <p className="rd-say-soft rd-pk-levels">
      A battery at{' '}
      {tok('look', `${thresholds.batteryWarning}%`, <TypedNum value={thresholds.batteryWarning} unit="percent" min={1} max={99} note="Worth a swap before the next entrance." onCommit={batteryWarning => set({ batteryWarning })} />)}
      {' '}or less needs a look, and at{' '}
      {tok('bad', `${thresholds.batteryCritical}%`, <TypedNum value={thresholds.batteryCritical} unit="percent" min={1} max={99} note="The pack has to come off its wearer." onCommit={batteryCritical => set({ batteryCritical })} />)}
      {' '}or less is not ready.
      {showWeak && (
        <>
          {' '}A signal at{' '}
          {tok('weak', `−${Math.abs(thresholds.rfWarningDbm)} dBm`, (
            <TypedNum
              value={thresholds.rfWarningDbm} unit="dBm" min={-120} max={-20} below
              note="For receivers that give a level and no verdict of their own."
              back={{ label: `Back to the usual −${Math.abs(usual.rfWarningDbm)} dBm`, value: usual.rfWarningDbm, done: () => { setAsked(now => ({ ...now, weak: false })); setOpen(null) } }}
              onCommit={rfWarningDbm => set({ rfWarningDbm })}
            />
          ))}
          {' '}or less counts as weak.
        </>
      )}
      {showGone && (
        <>
          {' '}A pack that says nothing for{' '}
          {tok('gone', count(thresholds.offlineAfterSeconds, 'second', 'seconds'), (
            <TypedNum
              value={thresholds.offlineAfterSeconds} unit="seconds" min={2} max={600}
              back={{ label: `Back to the usual ${usual.offlineAfterSeconds} seconds`, value: usual.offlineAfterSeconds, done: () => { setAsked(now => ({ ...now, gone: false })); setOpen(null) } }}
              onCommit={offlineAfterSeconds => set({ offlineAfterSeconds })}
            />
          ))}
          {' '}counts as gone.
        </>
      )}
      {more.length > 0 && (
        <>
          {' '}
          {tok('more', <Ico name="plus" />, (
            <Shown><Pick value="" options={more} onChange={next => { setAsked(now => ({ ...now, [next]: true })); setOpen(next) }} /></Shown>
          ), true)}
        </>
      )}
    </p>
  )
}

/** One pack, opened: who wears it and where it is heard, said as a sentence, and what it has been through. */
function PackSheet({ row, rows, onClose, apply, onListed }: {
  row: PackRow
  rows: PackRow[]
  onClose: () => void
  apply: (plot: RfPlot, swaps?: RfSwap[]) => void
  /** A pack that was only on the air has just been put in the list, under this id. */
  onListed: (id: string) => void
}) {
  const plot = useStore(s => s.showSettings.rf.plot)
  const thresholds = useStore(s => s.showSettings.rf.thresholds)
  const cast = useStore(s => s.showSettings.cast)
  const devices = useStore(s => s.showDevices)
  const updateCastSettings = useStore(s => s.updateCastSettings)
  const { pack, device, who } = row
  const { tok, setOpen } = useWords(pack.id)

  // A pack that is on the air and in nobody's list joins the list the moment something is said about it.
  const mine = (): { plot: RfPlot; id: string } => {
    if (row.listed) return { plot, id: pack.id }
    const id = crypto.randomUUID()
    onListed(id)
    return { id, plot: { ...plot, packs: [...plot.packs, { id, label: pack.label, channelId: pack.channelId, performerId: null, notes: '' }] } }
  }
  const change = (patch: Partial<Omit<RfPack, 'id'>>): void => {
    const own = mine()
    apply(updatePack(own.plot, own.id, patch))
  }
  const assign = (performerId: string | null, performers = cast.performers): void => {
    const own = mine()
    const next = assignPack(own.plot, performers, own.id, performerId, Date.now())
    apply(next.plot, next.swaps)
    setOpen(null)
  }
  const someoneNew = (name: string): void => {
    const next = addPerformer(cast, name, '')
    const added = next.performers[next.performers.length - 1]
    updateCastSettings({ performers: next.performers, channels: next.channels })
    assign(added.id, next.performers)
  }
  const wornBy = new Map(rows.flatMap(other => other.pack.performerId && other.pack.id !== pack.id ? [[other.pack.performerId, other.pack.label] as const] : []))
  const heardOn = new Map(rows.flatMap(other => other.listed && other.pack.channelId && other.pack.id !== pack.id ? [[other.pack.channelId, other.pack.label] as const] : []))
  const channels = devices.filter(entry => entry.service === 'rf' && entry.id.startsWith(DEVICE)).map(entry => ({ id: entry.id.slice(DEVICE.length), name: entry.name }))
  const onAir = channels.some(channel => channel.id === pack.channelId)
  if (pack.channelId && !onAir) channels.unshift({ id: pack.channelId, name: pack.channelId })
  const channelName = channels.find(channel => channel.id === pack.channelId)?.name ?? null

  const battery = device?.battery
  const rf = device?.rf
  const weak = rf !== undefined && (rf.weak ?? (rf.unit === 'dBm' && rf.level <= thresholds.rfWarningDbm))
  const history = device?.history
  const muted = device?.audio?.muted === true
  const read = device !== undefined && (battery !== undefined || rf !== undefined || device.frequency !== undefined || muted || history !== undefined)

  const events = [
    ...row.incidents.map(incident => ({
      at: incident.at,
      text: `${capital(incident.text)} ${incident.cue === null ? 'between cues' : `during ${cueWords(incident.cue)}`}`,
      level: (incident.kind === 'dropout' || incident.critical === true ? 'broken' : 'look') as Level
    })),
    ...row.swaps.map(swap => ({ at: swap.at, text: swapSaid(swap), level: 'off' as Level }))
  ].sort((a, b) => a.at - b.at)

  return (
    <Sheet title={who?.name || pack.label || 'A pack'} onClose={onClose} icon={<Ico name="radio" />} tone={row.level === 'ok' ? 'ok' : row.level === 'off' ? undefined : 'warn'}>
      <div className="rd-pk-stands">
        <p className="rd-pk-verdict" data-level={row.level}><Lamp level={row.level} />{row.words}</p>
        {row.also.map(reason => <p className="rd-pk-also" key={reason}>{reason}</p>)}
      </div>

      <p className="rd-sentence rd-pk-sentence">
        {tok('label', pack.label || 'This pack', <Typed value={pack.label} placeholder="Pack 1" onCommit={label => { if (label !== '') change({ label }) }} />)}
        {' '}is worn by{' '}
        {tok('who', who?.name ?? 'nobody yet', (
          <span className="rd-pk-people">
            <span className="rd-pick rd-pick-list">
              <button data-on={pack.performerId === null} onClick={() => assign(null)}>Nobody</button>
              {cast.performers.map(performer => (
                <button key={performer.id} data-on={performer.id === pack.performerId} onClick={() => assign(performer.id)}>
                  {performer.name || performer.role || 'Unnamed'}
                  {wornBy.has(performer.id) && <small> has {wornBy.get(performer.id)}</small>}
                </button>
              ))}
            </span>
            <Typed value="" placeholder="Someone new" enterOnly onCommit={name => { if (name !== '') someoneNew(name) }} />
          </span>
        ))}
        {who?.role ? <span className="rd-pk-role"> ({who.role})</span> : null}
        {' '}and is heard on{' '}
        {row.listed ? tok('channel', channelName ?? 'no receiver yet', (
          <span className="rd-pk-people">
            <span className="rd-pick rd-pick-list">
              <button data-on={pack.channelId === null} onClick={() => { change({ channelId: null }); setOpen(null) }}>No receiver yet</button>
              {channels.map(channel => (
                <button key={channel.id} data-on={channel.id === pack.channelId} onClick={() => { change({ channelId: channel.id }); setOpen(null) }}>
                  {channel.name}
                  {heardOn.has(channel.id) && <small> {heardOn.get(channel.id) === channel.name ? 'taken' : `taken by ${heardOn.get(channel.id)}`}</small>}
                  {channel.id === pack.channelId && !onAir && <small> not on the air</small>}
                </button>
              ))}
            </span>
            <Typed value="" placeholder="A channel that is off today" enterOnly onCommit={channelId => { if (channelId !== '') change({ channelId }) }} />
          </span>
        )) : <b>{channelName ?? pack.label}</b>}.
      </p>

      {read && (
        <dl className="rd-pk-read">
          {battery !== undefined && (
            <>
              <dt>Battery</dt>
              <dd>
                <Battery percent={battery.percent} thresholds={thresholds} />
                {battery.charging ? <span>charging</span> : battery.minutes !== undefined && <span>{minutes(battery.minutes)}</span>}
              </dd>
            </>
          )}
          {rf !== undefined && (
            <>
              <dt>Signal</dt>
              <dd><Signal device={device} thresholds={thresholds} /><span>{weak ? 'weak' : 'good'}</span><span className="rd-pk-raw">{rf.level}{rf.unit === 'dBm' ? ' dBm' : '%'}</span></dd>
            </>
          )}
          {device.frequency !== undefined && (<><dt>Frequency</dt><dd><span className="rd-pk-raw">{device.frequency.toFixed(3)} MHz</span></dd></>)}
          {muted && (<><dt>Sound</dt><dd><span>muted at the receiver</span></dd></>)}
          {history?.lowestPercent !== undefined && (
            <>
              <dt>Lowest</dt>
              <dd><span>{Math.round(history.lowestPercent)}%{history.lowestAt !== undefined ? ` at ${clock(history.lowestAt)}` : ''}</span></dd>
            </>
          )}
          {history?.lastUsedPercent !== undefined && (<><dt>Last show</dt><dd><span>used {Math.round(history.lastUsedPercent)}% of a battery</span></dd></>)}
          {history !== undefined && history.dropouts > 0 && (<><dt>Dropouts</dt><dd><span>{history.dropouts}</span></dd></>)}
        </dl>
      )}

      {events.length > 0 && (
        <ol className="rd-pk-events">
          {events.map((event, index) => (
            <li key={`${event.at}-${index}`}><time>{clock(event.at)}</time><Lamp level={event.level} /><span>{event.text}</span></li>
          ))}
        </ol>
      )}

      <textarea
        key={pack.id} className="rd-pk-notes" defaultValue={pack.notes} placeholder="A note about this pack" aria-label="Note" rows={2}
        onBlur={e => { if (e.currentTarget.value !== pack.notes) change({ notes: e.currentTarget.value }) }}
      />
      {row.listed && (
        <button className="rd-btn rd-btn-danger rd-pk-remove" onClick={() => { apply(removePack(plot, pack.id)); onClose() }}>
          <Ico name="trash" />Remove this pack
        </button>
      )}
    </Sheet>
  )
}

export function Packs() {
  const rf = useStore(s => s.showSettings.rf)
  const cast = useStore(s => s.showSettings.cast)
  const devices = useStore(s => s.showDevices)
  const alerts = useStore(s => s.showAlerts)
  const incidents = useStore(s => s.rfIncidents)
  const updateRfSettings = useStore(s => s.updateRfSettings)
  const dismissAlert = useStore(s => s.dismissAlert)
  const appendLog = useStore(s => s.appendLog)

  const rx = useReceivers()
  const [openId, setOpenId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const plot = rf.plot
  /** Every change to who wears what is written the same way: the list, the swap, and a line in the log. */
  const apply = (next: RfPlot, added: RfSwap[] = []): void => {
    updateRfSettings({ plot: next, swaps: recordSwaps(rf.swaps, added) })
    for (const swap of added) appendLog([{ level: 'info', label: 'RF', message: `Swap: ${describeSwap(swap)}` }])
  }

  // A channel that is reporting but is in nobody's list is still a pack somebody can see.
  const claimed = new Set(plot.packs.flatMap(pack => (pack.channelId ? [DEVICE + pack.channelId] : [])))
  const strays: RfPack[] = devices
    .filter(device => device.service === 'rf' && device.id.startsWith(DEVICE) && !claimed.has(device.id))
    .map(device => ({ id: device.id, label: device.name, channelId: device.id.slice(DEVICE.length), performerId: null, notes: '' }))
  const entries = [...plot.packs, ...strays].map((pack, index) => ({
    pack, index, device: pack.channelId ? devices.find(device => device.id === DEVICE + pack.channelId) : undefined
  }))
  const check = preshowCheck(entries.map(({ pack, device }) => ({ pack, device })), rf.thresholds)
  const rows: PackRow[] = entries
    .map(({ pack, index, device }): PackRow => {
      const item = check.items.find(candidate => candidate.packId === pack.id)
      const reasons = (item?.reasons ?? []).map(plain)
      return {
        pack, index, device,
        state: packState(pack, device, rf.thresholds),
        listed: index < plot.packs.length,
        level: item === undefined ? 'ok' : item.readiness === 'not-ready' ? 'broken' : 'look',
        words: reasons[0] ?? 'Ready',
        also: reasons.slice(1),
        who: cast.performers.find(performer => performer.id === pack.performerId),
        swaps: rf.swaps.filter(swap => swap.packId === pack.id),
        incidents: pack.channelId === null ? [] : incidents.filter(incident => incident.channelId === pack.channelId)
      }
    })
    // Worst first, and steady: a card moves only when its own state changes.
    .sort((a, b) => RANK[a.level] - RANK[b.level] || BAND[a.state] - BAND[b.state] || a.index - b.index)

  const fresh = (row: PackRow): RfPack => ({ id: crypto.randomUUID(), label: row.pack.label, channelId: row.pack.channelId, performerId: null, notes: '' })
  const unlisted = rows.filter(row => !row.listed)
  const adopt = (row: PackRow): void => apply({ ...plot, packs: [...plot.packs, fresh(row)] })
  const adoptAll = (): void => apply({ ...plot, packs: [...plot.packs, ...unlisted.map(fresh)] })
  /** A pack with nothing known about it yet, opened so the first thing said is who wears it. */
  const newPack = (): void => {
    const next = addPack(plot, `Pack ${plot.packs.length + 1}`)
    apply(next)
    setOpenId(next.packs[next.packs.length - 1].id)
  }

  const copy = (text: string): void => {
    navigator.clipboard.writeText(text).then(
      () => { setCopied(true); window.setTimeout(() => setCopied(false), 1600) },
      () => appendLog([{ level: 'error', message: 'Could not copy the wireless report to the clipboard' }])
    )
  }

  // The same function every time: a sheet that is handed a new one takes its keys again, after the open word's.
  const closePack = useCallback((): void => setOpenId(null), [])
  const receiver = rx.openId === null ? undefined : rx.sources.find(source => source.id === rx.openId)

  if (rows.length === 0 && rf.sources.length === 0) {
    return (
      <Page name="packs">
        <Blank title="No packs yet" icon={<Ico name="radio" />}>
          <p>Battery and signal for every radio mic, and who is wearing it.</p>
          <div className="rd-pk-blank-acts">
            <button className="rd-btn rd-btn-main" onClick={rx.finder.look} disabled={rx.finder.looking}><Ico name="search" />Look for receivers</button>
            <button className="rd-btn" onClick={rx.addPretend}>Try with a pretend rack</button>
            <Menu quiet label="Add one by hand">
              <ByHand rx={rx} />
              <hr />
              <Choice say="With no receiver, to say who wears it" onPick={newPack}>Just a pack</Choice>
            </Menu>
          </div>
          <div className="rd-pk-blank-found"><Found rx={rx} /></div>
        </Blank>
      </Page>
    )
  }

  // ── The verdict ──
  const notReady = rows.filter(row => row.level === 'broken')
  const toLook = rows.filter(row => row.level === 'look')
  const call = (row: PackRow): string => row.who?.name ? `${row.who.name}'s pack` : row.pack.label
  const some = (list: PackRow[]): string => list.length <= 2 ? listed(list.map(call)) : `${list.length} packs`
  const total = rows.length
  const verdict = total === 0 ? 'No pack has been heard from yet.'
    : notReady.length > 0
      ? `${some(notReady)} ${notReady.length === 1 ? 'is' : 'are'} not ready.${toLook.length > 0 ? ` ${toLook.length} more ${toLook.length === 1 ? 'needs' : 'need'} a look.` : ''}`
      : toLook.length > 0
        ? `${some(toLook)} ${toLook.length === 1 ? 'needs' : 'need'} a look.${total > toLook.length ? ` The other ${total - toLook.length === 1 ? 'one is' : `${total - toLook.length} are`} ready.` : ''}`
        : total === 1 ? 'The one pack is ready.' : `All ${total} packs are ready.`
  const verdictLevel: Level = total === 0 ? 'look' : notReady.length > 0 ? 'broken' : toLook.length > 0 ? 'look' : 'ok'

  const rfAlerts = alerts.filter(isRfAlert).slice(-3)
  const open = openId === null ? undefined : rows.find(row => row.pack.id === openId)

  return (
    <Page name="packs">
      <Lead
        level={verdictLevel}
        aside={total > 0 ? (
          <Menu side="right" label={<><Ico name="copy" />{copied ? 'Copied' : 'Copy'}</>}>
            <Choice say="Who is ready and who is not, to send to whoever is on the deck" onPick={() => copy(preshowText(check))}>The check</Choice>
            <Choice say="What each pack has been through, and every swap" onPick={() => copy(reportText(buildReport(plot, cast.performers, devices, rf.swaps, incidents), Date.now()))}>The report</Choice>
          </Menu>
        ) : undefined}
      >
        {capital(verdict)}
      </Lead>

      {rfAlerts.length > 0 && (
        <div className="rd-pk-alerts">
          {rfAlerts.map(alert => (
            <p key={alert.id} data-level={alert.level}>
              <Ico name="warn" /><span>{plainly(alert.message)}</span>
              <button className="rd-icon-btn" onClick={() => dismissAlert(alert.id)} title="Dismiss"><Ico name="x" /></button>
            </p>
          ))}
        </div>
      )}

      <Part>
        <div className="rd-pk-tiles">
          {rows.map(row => {
            const been = past(row)
            return (
              <div className="rd-pk-tile" key={row.pack.id} data-level={row.level} data-listed={row.listed}>
                <button className="rd-pk-tile-main" onClick={() => setOpenId(row.pack.id)} aria-label={`${row.who?.name ?? row.pack.label}: ${row.words}`}>
                  <span className="rd-pk-who" data-nobody={row.who === undefined}>{row.who?.name ?? (row.listed ? 'Nobody yet' : 'Not in your list')}</span>
                  <span className="rd-pk-label">{row.pack.label}</span>
                  <span className="rd-pk-meters">
                    {row.device?.battery !== undefined && <Battery percent={row.device.battery.percent} thresholds={rf.thresholds} />}
                    {row.device !== undefined && row.device.online && <Signal device={row.device} thresholds={rf.thresholds} />}
                  </span>
                  <span className="rd-pk-words"><Lamp level={row.level} />{row.words}</span>
                  {been !== null && <span className="rd-pk-past">{been}</span>}
                  {row.pack.notes.trim() !== '' && <span className="rd-pk-note">{row.pack.notes}</span>}
                </button>
                {!row.listed && <button className="rd-btn rd-pk-adopt" onClick={() => adopt(row)}><Ico name="plus" />Add to the list</button>}
              </div>
            )
          })}
          <button className="rd-pk-new" onClick={newPack}><Ico name="plus" />Add a pack</button>
        </div>
        {unlisted.length > 1 && (
          <button className="rd-link rd-pk-adopt-all" onClick={adoptAll}>Add all {unlisted.length} that are not in the list</button>
        )}
        {rows.length > 0 && <Levels />}
      </Part>

      <ReceiverPart rx={rx} />

      {open !== undefined && <PackSheet row={open} rows={rows} onClose={closePack} apply={apply} onListed={setOpenId} />}
      {open === undefined && receiver !== undefined && <ReceiverSheet source={receiver} rx={rx} />}
    </Page>
  )
}

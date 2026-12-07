import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { demoPacks, demoPerformers, demoSource } from '../utils/rfDemo'
import { isAdded, labelFor, targetFor } from '../utils/ewdx'
import { shortFingerprint } from '../utils/fingerprint'
import { DEFAULT_POLL_MS, DEFAULT_TIMEOUT_MS } from '../../../shared/show'
import type { ServiceStatus, TelemetrySource, TelemetrySourceKind } from '../../../shared/show'
import type { EwDxCredentialResult, EwDxCredentialStatus, EwDxDiscoverResult, EwDxFound } from '../../../shared/ipc/show'
import { Lamp, Part, plainly, Row, Rows, Sheet, type Level } from './page'
import { Pick, useWords } from './words'
import { Ico } from './icons'
import { Choice, Menu, Shown, Typed, TypedNum } from './PacksWords'

// Where the readings come from. A receiver is a row that says what it is and whether it is
// answering; press it and everything about that one receiver is there to change: its name,
// what kind of thing it is, where it is, and — for one that asks — its password and the
// certificate this computer trusts it by.

type RealKind = Exclude<TelemetrySourceKind, 'demo'>

/** What a kind of receiver is called, in the middle of a sentence. */
const KIND: Record<RealKind, string> = {
  'ew-dx': 'a Sennheiser EW-DX receiver',
  http: 'a web page of readings',
  file: 'a file of readings'
}

/** What an address looks like for each kind: the hint in an empty field. */
const WHERE: Record<RealKind, string> = {
  'ew-dx': '192.168.0.50',
  http: 'http://10.0.0.20/telemetry',
  file: '/path/to/telemetry.json'
}

const POLL = { min: 0.5, max: 60 }
const WAIT = { min: 0.2, max: 30 }

const secondsSaid = (ms: number): string => {
  const value = Math.round(ms / 100) / 10
  return `${value} ${value === 1 ? 'second' : 'seconds'}`
}

/** Why a receiver is not answering, as the service puts it, said as a sentence of its own. */
function plainReason(reason: string): string {
  if (reason === 'no address') return 'It has no address yet.'
  if (reason === 'no file chosen') return 'It has no file yet.'
  if (reason.startsWith('no password')) return 'It needs its password.'
  if (reason === 'not a valid address') return 'That is not an address it can be reached at.'
  if (reason === 'timed out' || reason === 'receiver did not answer in time') return 'It did not answer in time.'
  if (reason === 'connection refused' || reason === 'receiver unreachable') return 'Nothing answers at that address.'
  if (reason === 'fetch failed') return 'Nothing answers at that address.'
  if (reason.startsWith('ENOENT')) return 'There is no file at that place.'
  if (reason.startsWith('EACCES') || reason.startsWith('EPERM')) return 'This computer is not allowed to read that file.'
  if (reason === 'EW-DX receivers use https') return 'An EW-DX receiver is reached by https, or by its bare address.'
  if (reason === 'malformed telemetry document') return 'What it sent could not be read as readings.'
  const http = /^HTTP (\d+)$/.exec(reason)
  if (http) return `It answered with an error (HTTP ${http[1]}).`
  const said = reason.charAt(0).toUpperCase() + reason.slice(1)
  return /[.?!]$/.test(said) ? said : `${said}.`
}

interface Standing {
  level: Level
  /** What is wrong, or nothing when it is answering. */
  words: string | null
}

/**
 * How one receiver stands. The service has a single status for all of them and names the one
 * in trouble by its label, so that is how a row finds what is said about it.
 */
function standing(source: TelemetrySource, service: ServiceStatus | undefined): Standing {
  if (service === undefined || service.state === 'stopped' || service.state === 'starting' || service.state === 'failed') return { level: 'off', words: null }
  const named = (part: string): string | null => part.startsWith(`${source.label}: `) ? part.slice(source.label.length + 2) : null
  if (service.state === 'degraded') {
    const reason = named(service.detail)
    return reason === null ? { level: 'ok', words: null } : { level: 'broken', words: plainReason(reason) }
  }
  for (const part of service.detail.split('; ')) {
    const reason = named(part)
    if (reason !== null) return { level: 'look', words: plainReason(reason) }
  }
  return { level: 'ok', words: null }
}

/** Looking on the network for receivers that announce themselves. Only ever when asked. */
function useFinder(): { looking: boolean; result: EwDxDiscoverResult | null; look: () => void } {
  const [looking, setLooking] = useState(false)
  const [result, setResult] = useState<EwDxDiscoverResult | null>(null)
  const current = useRef(0)
  useEffect(() => () => { current.current += 1 }, [])
  const look = useCallback((): void => {
    const mine = ++current.current
    setLooking(true)
    window.cuerunner.show.ewDxDiscover().then(
      found => { if (current.current === mine) { setResult(found); setLooking(false) } },
      error => {
        if (current.current !== mine) return
        setResult({ receivers: [], error: error instanceof Error ? error.message : String(error) })
        setLooking(false)
      }
    )
  }, [])
  return { looking, result, look }
}

/** What is asked of a receiver's sheet as it opens: where the cursor should be. */
type Focus = 'password' | 'address' | null

export interface Receivers {
  finder: ReturnType<typeof useFinder>
  sources: TelemetrySource[]
  service: ServiceStatus | undefined
  openId: string | null
  focus: Focus
  open: (id: string | null, focus?: Focus) => void
  addFound: (found: EwDxFound) => void
  addByHand: (kind: RealKind) => void
  addPretend: () => void
  update: (id: string, patch: Partial<TelemetrySource>) => void
  remove: (source: TelemetrySource) => void
}

/** The receivers of this show and everything that can be done to the list of them. */
export function useReceivers(): Receivers {
  const rf = useStore(s => s.showSettings.rf)
  const cast = useStore(s => s.showSettings.cast)
  const services = useStore(s => s.showServices)
  const updateRfSettings = useStore(s => s.updateRfSettings)
  const updateCastSettings = useStore(s => s.updateCastSettings)
  const finder = useFinder()
  const [openId, setOpenId] = useState<string | null>(null)
  const [focus, setFocus] = useState<Focus>(null)
  const sources = rf.sources

  const open = useCallback((id: string | null, where: Focus = null): void => { setOpenId(id); setFocus(where) }, [])
  const add = (source: Omit<TelemetrySource, 'id' | 'pollMs' | 'timeoutMs'>, where: Focus): void => {
    const id = crypto.randomUUID()
    updateRfSettings({ sources: [...sources, { ...source, id, pollMs: DEFAULT_POLL_MS, timeoutMs: DEFAULT_TIMEOUT_MS }] })
    open(id, where)
  }

  return {
    finder, sources, openId, focus, open,
    service: services.find(entry => entry.id === 'rf'),
    // A found receiver has told us everything but its password, so that is where the cursor goes.
    addFound: found => add({ label: labelFor(found, sources.map(source => source.label)), kind: 'ew-dx', target: targetFor(found) }, 'password'),
    // One typed in by hand has no address yet, so that is where the cursor goes.
    addByHand: kind => {
      const taken = new Set(sources.map(source => source.label))
      const base = kind === 'ew-dx' ? 'EW-DX receiver' : 'Receiver rack'
      let label = base
      for (let n = 2; taken.has(label); n += 1) label = `${base} ${n}`
      add({ label, kind, target: '' }, 'address')
    },
    // The pretend rack brings its own packs and people, beside whatever is already here.
    addPretend: () => {
      if (sources.some(source => source.kind === 'demo')) return
      const packs = new Set(rf.plot.packs.map(pack => pack.id))
      const people = new Set(cast.performers.map(performer => performer.id))
      updateRfSettings({ sources: [...sources, demoSource()], plot: { packs: [...rf.plot.packs, ...demoPacks().filter(pack => !packs.has(pack.id))] } })
      // On a show that already has a cast the pretend people are given no strip of their own to fight over.
      const pretend = demoPerformers(cast.performers.length === 0 ? cast.channels : [])
      updateCastSettings({ performers: [...cast.performers, ...pretend.filter(performer => !people.has(performer.id))] })
    },
    update: (id, patch) => updateRfSettings({ sources: sources.map(source => source.id === id ? { ...source, ...patch } : source) }),
    remove: source => {
      // The password and the trusted certificate are this computer's and not the show's, so they are forgotten here.
      if (source.kind === 'ew-dx') void window.cuerunner.show.ewDxForget(source.id)
      const left = sources.filter(entry => entry.id !== source.id)
      if (source.kind !== 'demo') { updateRfSettings({ sources: left }); return }
      // The pretend rack came with its own packs and people, and takes them away with it.
      updateRfSettings({ sources: left, plot: { packs: rf.plot.packs.filter(pack => !pack.id.startsWith('demo-slot-')) } })
      updateCastSettings({ performers: cast.performers.filter(performer => !performer.id.startsWith('demo-performer-')) })
    }
  }
}

/** The ways to add a receiver that does not announce itself, as the choices of a menu. */
export function ByHand({ rx }: { rx: Receivers }) {
  return (
    <>
      <Choice say="By its address, when looking does not find it" onPick={() => rx.addByHand('ew-dx')}>A Sennheiser EW-DX receiver</Choice>
      <Choice say="A web address (HTTP) that a bridge answers at" onPick={() => rx.addByHand('http')}>A web page of readings</Choice>
      <Choice say="A file on this computer that a bridge keeps writing" onPick={() => rx.addByHand('file')}>A file of readings</Choice>
      {!rx.sources.some(source => source.kind === 'demo') && (
        <Choice say="Twelve packs that are not real, for trying things out" onPick={rx.addPretend}>A pretend rack</Choice>
      )}
    </>
  )
}

/** What a look found: each receiver not yet added, or a line saying there was nothing new. */
export function Found({ rx }: { rx: Receivers }) {
  const { looking, result } = rx.finder
  if (looking) return <p className="rd-say-soft rd-pk-found-say">Looking on the network…</p>
  if (result === null) return null
  const fresh = result.receivers.filter(found => !isAdded(rx.sources, found))
  if (result.error) return <p className="rd-say-soft rd-pk-found-say">Could not look: {result.error}</p>
  if (fresh.length === 0) {
    return (
      <p className="rd-say-soft rd-pk-found-say">
        {result.receivers.length === 0
          ? 'No receivers answered. They need to be on the same network as this computer.'
          : 'Every receiver that answered is already here.'}
      </p>
    )
  }
  return (
    <Rows>
      {fresh.map(found => (
        <Row key={found.serial} level="off" actions={<button className="rd-btn rd-btn-main" onClick={() => rx.addFound(found)}>Add</button>}>
          Found a <b>{found.model}</b> at {found.address}.
        </Row>
      ))}
    </Rows>
  )
}

function said(source: TelemetrySource): ReactNode {
  if (source.kind === 'demo') return <>A <b>pretend rack</b>, for trying things out.</>
  const name = <b>{source.label || 'A receiver'}</b>
  if (source.target.trim() === '') return <>{name}, with no {source.kind === 'file' ? 'file' : 'address'} yet.</>
  return source.kind === 'ew-dx' ? <>{name} at {source.target}.</> : <>{name}, read from <span className="rd-pk-where">{source.target}</span>.</>
}

/** The receivers, one to a row. Pressing a row opens that receiver. */
export function ReceiverPart({ rx }: { rx: Receivers }) {
  const { service, sources, finder } = rx
  const stands = sources.map(source => standing(source, service))
  // Trouble that names no receiver is still said, once, over the list.
  const trouble = service !== undefined && (service.state === 'failed' || (service.state === 'degraded' && !stands.some(stand => stand.level === 'broken')))
  return (
    <Part
      title="Receivers"
      aside={<>
        <Menu side="right" quiet label={<>Add one by hand</>}><ByHand rx={rx} /></Menu>
        <button className="rd-btn" onClick={finder.look} disabled={finder.looking}><Ico name="search" />{finder.looking ? 'Looking…' : 'Look for receivers'}</button>
      </>}
    >
      {trouble && <p className="rd-pk-service"><Lamp level={service.state === 'failed' ? 'broken' : 'look'} />{plainly(service.error ?? service.detail)}</p>}
      {sources.length > 0 && (
        <Rows>
          {sources.map((source, index) => (
            <button key={source.id} className="rd-row rd-pk-rx" data-lamp="true" onClick={() => rx.open(source.id)}>
              <Lamp level={stands[index].level} />
              <span className="rd-row-say">
                {said(source)}
                {/* A receiver with no address has already said so. */}
                {stands[index].words !== null && source.target.trim() !== '' && <small>{stands[index].words}</small>}
              </span>
              <span className="rd-row-acts"><Ico name="chev" /></span>
            </button>
          ))}
        </Rows>
      )}
      <Found rx={rx} />
    </Part>
  )
}

/** How often a row that is waiting to learn the receiver looks again, and how many times it will. */
const LOOK_AGAIN_MS = 1000
const MAX_LOOKS = 60

/**
 * What this computer holds for one EW-DX receiver: whether it has the password, and the serial
 * and certificate a first connection taught it. The password itself never comes back here.
 */
function useHeld(sourceId: string, serviceKey: string): {
  held: EwDxCredentialStatus | null
  busy: boolean
  error: string | null
  clearError: () => void
  save: (password: string) => Promise<boolean>
  trustAgain: () => Promise<void>
} {
  const [held, setHeld] = useState<EwDxCredentialStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    window.cuerunner.show.ewDxCredentials(sourceId).then(status => { if (current) setHeld(status) }, () => undefined)
    return () => { current = false }
  }, [sourceId, serviceKey])

  // A first connection teaches this computer the certificate and the serial and says nothing
  // else, so while a password is held and either is unknown it looks again: once a second,
  // and not for ever.
  const waiting = held !== null && held.hasPassword && (held.fingerprint === null || held.serial === null)
  const [looks, setLooks] = useState(0)
  useEffect(() => {
    if (!waiting || looks >= MAX_LOOKS) return
    let current = true
    const timer = window.setTimeout(() => {
      window.cuerunner.show.ewDxCredentials(sourceId).then(status => { if (current) setHeld(status) }, () => undefined)
      setLooks(count => count + 1)
    }, LOOK_AGAIN_MS)
    return () => { current = false; window.clearTimeout(timer) }
  }, [waiting, looks, sourceId])
  useEffect(() => setLooks(0), [serviceKey, sourceId])

  const take = (result: EwDxCredentialResult): boolean => {
    if (!result.ok) { setError(result.error); return false }
    setError(null); setHeld(result); setLooks(0)
    return true
  }
  const during = async (work: () => Promise<EwDxCredentialResult>): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    try { return take(await work()) } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
      return false
    } finally { setBusy(false) }
  }
  return {
    held, busy, error,
    clearError: () => setError(null),
    save: password => during(() => window.cuerunner.show.ewDxSetPassword(sourceId, password)),
    trustAgain: async () => { await during(() => window.cuerunner.show.ewDxTrustAgain(sourceId)) }
  }
}

/** Letting this computer into an EW-DX receiver: its password, and the certificate it is trusted by. */
function Access({ source, rx, focus }: { source: TelemetrySource; rx: Receivers; focus: boolean }) {
  const { service } = rx
  const { held, busy, error, clearError, save, trustAgain } = useHeld(source.id, `${service?.state ?? ''}:${service?.detail ?? ''}`)
  const [changing, setChanging] = useState(false)
  const [password, setPassword] = useState('')
  if (held === null) return null
  const keep = async (): Promise<void> => {
    if (password === '') return
    if (await save(password)) { setPassword(''); setChanging(false) }
  }
  // Only while the show still names the address it moved from: one typed since is the person saying where it is.
  const moved = held.moved !== null && held.moved.from === source.target.trim() ? held.moved : null
  return (
    <>
      {moved !== null && (
        <div className="rd-pk-moved">
          <p><Ico name="warn" />It is now at {moved.to}. The show still says {moved.from}.</p>
          <button className="rd-btn" onClick={() => rx.update(source.id, { target: moved.to })}>Use the new address</button>
        </div>
      )}
      {held.hasPassword && !changing ? (
        <p className="rd-pk-held">
          This computer holds its password.
          <button className="rd-link" onClick={() => setChanging(true)}>Change it</button>
          {!held.encrypted && <small>Kept without encryption, because this computer has no keychain.</small>}
          {held.serial === null && <small>This computer has not reached the receiver yet.</small>}
        </p>
      ) : (
        <div className="rd-pk-pass">
          <input
            type="password" autoFocus={focus || changing} autoComplete="off" spellCheck={false} value={password}
            placeholder="Its password" aria-label="Receiver password" aria-invalid={error !== null || undefined}
            onChange={e => { setPassword(e.currentTarget.value); clearError() }}
            onKeyDown={e => { if (e.key === 'Enter') void keep() }}
          />
          <button className="rd-btn rd-btn-main" disabled={busy || password === ''} onClick={() => { void keep() }}>Save</button>
          {changing && <button className="rd-link" onClick={() => { setChanging(false); setPassword(''); clearError() }}>Keep the old one</button>}
          <small data-bad={error !== null} role={error !== null ? 'alert' : undefined}>{error ?? 'The password is set in Sennheiser WSM, where third-party access is turned on. It stays on this computer.'}</small>
        </div>
      )}
      {(held.serial !== null || held.fingerprint !== null) && (
        <dl className="rd-pk-read">
          {held.serial !== null && (<><dt>Serial</dt><dd><span className="rd-pk-raw">{held.serial}</span></dd></>)}
          {held.fingerprint !== null && (
            <>
              <dt>Certificate</dt>
              <dd>
                <span className="rd-pk-raw" title={held.fingerprint}>{shortFingerprint(held.fingerprint)}</span>
                <button className="rd-btn" disabled={busy} onClick={() => { void trustAgain() }}>Trust again</button>
                <small>Trust again if you replaced the receiver.</small>
              </dd>
            </>
          )}
        </dl>
      )}
      {held.hasPassword && !changing && error !== null && <p className="rd-pk-service" role="alert"><Lamp level="broken" />{error}</p>}
    </>
  )
}

/** One receiver, opened: what it is and where, said as a sentence, and what it takes to be let in. */
export function ReceiverSheet({ source, rx }: { source: TelemetrySource; rx: Receivers }) {
  const { tok, setOpen } = useWords(source.id)
  const stand = standing(source, rx.service)
  const open = rx.open
  // The same function every time: a sheet that is handed a new one takes its keys again, after the open word's.
  const close = useCallback((): void => open(null), [open])
  // Clauses that are rarely wanted are in the sentence once they say something other than the usual, or are asked for.
  const [asked, setAsked] = useState({ poll: false, wait: false })
  const focus = rx.focus
  useEffect(() => { if (focus === 'address') setOpen('where') }, [focus, source.id])

  if (source.kind === 'demo') {
    return (
      <Sheet title="Pretend rack" onClose={close} icon={<Ico name="radio" />}>
        <p className="rd-sentence">Twelve packs that are not real, with a cast to wear them. Their batteries run down and their signal comes and goes, so you can see what this page does.</p>
        <button className="rd-btn rd-btn-danger rd-pk-remove" onClick={() => rx.remove(source)}><Ico name="trash" />Put the pretend rack away</button>
      </Sheet>
    )
  }

  const kind: RealKind = source.kind
  const timed = kind !== 'file'
  const showPoll = asked.poll || source.pollMs !== DEFAULT_POLL_MS
  const showWait = timed && (asked.wait || source.timeoutMs !== DEFAULT_TIMEOUT_MS)
  const more = [
    ...(showPoll ? [] : [{ value: 'poll', label: 'How often it is asked' }]),
    ...(!timed || showWait ? [] : [{ value: 'wait', label: 'How long it is given to answer' }])
  ]
  const where = source.target.trim()

  return (
    <Sheet
      title={source.label || 'A receiver'} onClose={close} icon={<Ico name="radio" />}
      tone={stand.level === 'ok' ? 'ok' : stand.level === 'off' ? undefined : 'warn'}
    >
      {stand.words !== null && <p className="rd-pk-verdict" data-level={stand.level}><Lamp level={stand.level} />{stand.words}</p>}

      <p className="rd-sentence rd-pk-sentence">
        {tok('name', source.label || 'This receiver', <Typed value={source.label} placeholder="Its name" onCommit={label => { if (label !== '') rx.update(source.id, { label }) }} />)}
        {' '}is{' '}
        {tok('kind', KIND[kind], (
          <Pick
            value={kind}
            options={[
              { value: 'ew-dx', label: 'A Sennheiser EW-DX receiver' },
              { value: 'http', label: 'A web page of readings (HTTP)' },
              { value: 'file', label: 'A file of readings' }
            ]}
            // Another kind of thing is reached another way, so its address is the next word to look at.
            onChange={next => { rx.update(source.id, { kind: next }); setOpen(next === kind ? null : 'where') }}
          />
        ))}
        {' '}at{' '}
        {tok('where', where === '' ? (kind === 'file' ? 'no file yet' : 'no address yet') : <span className="rd-pk-where">{where}</span>, (
          <Typed wide value={source.target} placeholder={WHERE[kind]} onCommit={target => rx.update(source.id, { target })} />
        ))}.
        {showPoll && (
          <>
            {' '}It is asked every{' '}
            {tok('poll', secondsSaid(source.pollMs), (
              <TypedNum
                value={source.pollMs / 1000} unit="seconds" min={POLL.min} max={POLL.max} places={1}
                back={{ label: `Back to the usual ${secondsSaid(DEFAULT_POLL_MS)}`, value: DEFAULT_POLL_MS / 1000, done: () => { setAsked(now => ({ ...now, poll: false })); setOpen(null) } }}
                onCommit={value => rx.update(source.id, { pollMs: Math.round(value * 1000) })}
              />
            ))}
            {showWait ? '' : '.'}
          </>
        )}
        {showWait && (
          <>
            {showPoll ? ' and' : ' It is'} given{' '}
            {tok('wait', secondsSaid(source.timeoutMs), (
              <TypedNum
                value={source.timeoutMs / 1000} unit="seconds" min={WAIT.min} max={WAIT.max} places={1}
                back={{ label: `Back to the usual ${secondsSaid(DEFAULT_TIMEOUT_MS)}`, value: DEFAULT_TIMEOUT_MS / 1000, done: () => { setAsked(now => ({ ...now, wait: false })); setOpen(null) } }}
                onCommit={value => rx.update(source.id, { timeoutMs: Math.round(value * 1000) })}
              />
            ))}
            {' '}to answer.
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

      {kind === 'ew-dx'
        ? <Access source={source} rx={rx} focus={focus === 'password'} />
        : <p className="rd-say-soft">For gear this cannot find by itself. A bridge gives the readings as JSON: a list called channels, each with an id and what it reports.</p>}

      <button className="rd-btn rd-btn-danger rd-pk-remove" onClick={() => rx.remove(source)}><Ico name="trash" />Remove this receiver</button>
    </Sheet>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useOutputState } from '../hooks/useOutputs'
import {
  DEFAULT_PLACEMENT, GRID_POSITIONS, MAX_OUTPUTS, identityWarp, isIdentityWarp, isVisualCue, outputFor,
  type DisplayInfo, type GridPosition, type OutputMask, type OutputPlacement, type OutputStatus, type TimerMode, type VideoOutput
} from '../../../shared/visual'
import { Ico } from './icons'
import { Blank, Lead, Page, Part, type Level } from './page'
import { Pick, Text, useWords } from './words'
import { Amount, LineUp, linedUp } from './ScreensLineUp'
import './screens.css'

// Screens: the projectors and TVs the show puts pictures on. Getting a picture onto the
// projector is one press — "Use Display 2" adds a screen and fills that display with it —
// and everything else about a screen is said on its own card: where it shows is a sentence
// whose words can be changed, what it copies, what it is cut to and the clock it carries are
// clauses added to that sentence from its "+", and pinning its corners and softening its edges
// is done on its picture ("Line it up").

/** How often each screen's picture is fetched while the page is up. */
const PREVIEW_MS = 1000
/** How often the list of connected displays is read again, so a projector plugged in turns up. */
const DISPLAYS_MS = 2000

const CLOCK: Array<{ value: TimerMode; label: string }> = [
  { value: 'off', label: 'nothing' },
  { value: 'clock', label: 'the time' },
  { value: 'elapsed', label: 'the show clock' },
  { value: 'remaining', label: 'time left in the cue' }
]

/** The clock a screen carries over its pictures: the same counts, and none. */
const OVERLAY: Array<{ value: TimerMode; label: string }> = [...CLOCK.filter(option => option.value !== 'off'), { value: 'off', label: 'no clock' }]

const PLACE: Record<GridPosition, string> = {
  'top-left': 'top left', top: 'top', 'top-right': 'top right',
  left: 'left', center: 'in the middle', right: 'right',
  'bottom-left': 'bottom left', bottom: 'bottom', 'bottom-right': 'bottom right'
}

/** How a mask says what shows: by how bright it is or how solid, either way round. */
const MASK_READS: Array<{ value: string; label: string; mode: OutputMask['mode']; invert: boolean }> = [
  { value: 'white', label: 'white', mode: 'luma', invert: false },
  { value: 'black', label: 'black', mode: 'luma', invert: true },
  { value: 'solid', label: 'solid', mode: 'alpha', invert: false },
  { value: 'clear', label: 'see-through', mode: 'alpha', invert: true }
]

/** The sizes a screen in a window is most often drawn at. */
const SIZES: Array<[number, number]> = [[1920, 1080], [1280, 720], [1024, 768], [3840, 2160]]

const size = (display: DisplayInfo): string => `${display.bounds.width} × ${display.bounds.height}`
/** A short word kept in one piece: a name or a size is not broken across two lines. */
const whole = (label: string): string => label.length > 24 ? label : label.replace(/ /g, '\u00a0')
const fileName = (filePath: string): string => filePath.split(/[\\/]/).pop() ?? filePath
const refresh = (): Promise<void> =>
  window.cuerunner.output.snapshot().then(snapshot => useOutputState.getState().apply(snapshot)).catch(() => {})

/**
 * Adds a screen and, when a display is named, fills that display with it. Main opens the
 * window a moment after the show gains the screen, so the placing is tried until main knows it.
 */
function addScreen(display: DisplayInfo | null, say: (message: string) => void): void {
  const store = useStore.getState()
  const number = store.videoOutputs.length + 1
  if (number > MAX_OUTPUTS) return
  const id = store.addVideoOutput()
  store.updateVideoOutput(id, { name: `Screen ${number}` })
  if (display === null) return
  const placement: OutputPlacement = { displayId: display.id, displayLabel: display.label, fullscreen: true, bounds: null }
  let tries = 0
  const attempt = (): void => {
    void window.cuerunner.output.place(id, placement).then(result => {
      if (result.ok) { useOutputState.getState().status(result.status); return }
      if (++tries < 20) setTimeout(attempt, 200)
      else say(`Screen ${number} could not be put on ${display.label}: ${result.error}.`)
    }).catch(() => {})
  }
  setTimeout(attempt, 150)
}

/** The ways to add a screen: one for each display that is not the one the desk is on, and a window. */
function AddChoices({ displays, onAdd, main }: { displays: DisplayInfo[]; onAdd: (display: DisplayInfo | null) => void; main: boolean }) {
  const others = displays.filter(display => !display.primary)
  return (
    <>
      {others.map(display => (
        <button key={display.id} className={main ? 'rd-btn rd-btn-main' : undefined} onClick={() => onAdd(display)}>
          {main && <Ico name="screen" />}<span>Use {display.label}, {size(display)}</span>
        </button>
      ))}
      <button className={main ? 'rd-btn' : undefined} onClick={() => onAdd(null)}><span>A window on this screen</span></button>
    </>
  )
}

/** Where a clock sits on a screen: the screen drawn small, with its nine places to press. */
function Places({ value, onChange }: { value: GridPosition; onChange: (value: GridPosition) => void }) {
  return (
    <span className="rd-sn-places" role="group" aria-label="Where on the screen">
      {GRID_POSITIONS.map(position => (
        <button key={position} data-on={position === value} title={PLACE[position]} aria-label={PLACE[position]} onClick={() => onChange(position)} />
      ))}
    </span>
  )
}

function Card({ output, status, preview, displays, outputs, say }: {
  output: VideoOutput
  status: OutputStatus | undefined
  preview: string | null
  displays: DisplayInfo[]
  outputs: VideoOutput[]
  say: (message: string) => void
}) {
  const update = useStore(s => s.updateVideoOutput)
  const remove = useStore(s => s.removeVideoOutput)
  const cues = useStore(s => s.cues)
  const words = useWords(output.id)
  const [asking, setAsking] = useState(false)
  const [lining, setLining] = useState(false)
  /** Whether the test picture is up because lining up put it there, and so goes when that is done. */
  const lent = useRef(false)
  useEffect(() => {
    if (!asking) return
    const timer = setTimeout(() => setAsking(false), 5000)
    return () => clearTimeout(timer)
  }, [asking])
  // Leaving the page part-way through lining up takes the borrowed test picture down too.
  useEffect(() => () => {
    if (lent.current) void window.cuerunner.output.testPattern(output.id, false).then(refresh).catch(() => {})
  }, [output.id])

  const set = (patch: Partial<Omit<VideoOutput, 'id'>>): void => update(output.id, patch)
  const placement = status?.placement ?? DEFAULT_PLACEMENT
  const place = (next: OutputPlacement): void => {
    void window.cuerunner.output.place(output.id, next).then(result => {
      if (result.ok) useOutputState.getState().status(result.status)
      else say(`${output.name} could not be moved: ${result.error}.`)
    }).catch(() => {})
  }
  const open = status !== undefined && status.open
  const testing = status?.testPattern === true
  const showTest = (on: boolean): void => {
    void window.cuerunner.output.testPattern(output.id, on)
      .then(result => { if (!result.ok) say(`${output.name} could not show the test picture: ${result.error}.`) })
      .then(refresh).catch(() => {})
  }

  const connected = displays.find(display => display.id === placement.displayId)
  const displayName = placement.displayId === null ? 'a window on this screen' : connected?.label ?? (placement.displayLabel || 'a display')
  const where: Array<{ value: string; label: string }> = [
    { value: '', label: 'A window on this screen' },
    ...displays.map(display => ({ value: String(display.id), label: `${display.label}, ${size(display)}${display.primary ? ', main screen' : ''}` })),
    ...(placement.displayId !== null && connected === undefined
      ? [{ value: String(placement.displayId), label: `${placement.displayLabel || 'A display'}, not connected` }]
      : [])
  ]
  const showing = (status?.layers ?? []).map(id => cues.find(cue => cue.id === id)).filter(cue => cue !== undefined)
  const users = cues.filter(cue => isVisualCue(cue) && outputFor(outputs, cue.outputId)?.id === output.id).length
  const source = output.mirrorOf === undefined ? undefined : outputs.find(other => other.id === output.mirrorOf)
  // A screen copies one that has pictures of its own, never one that is itself a copy.
  const copyable = outputs.filter(other => other.id !== output.id && other.mirrorOf === undefined)
  const width = open ? status.width : output.width
  const height = open ? status.height : output.height
  // Filling a display, a screen is that display's size. Its own size is what it is drawn at
  // in a window, or while its display is away; a copy is drawn at the size of what it copies.
  const windowed = placement.displayId === null || !placement.fullscreen
  const away = status?.displayMissing === true || (placement.displayId !== null && connected === undefined)
  const sized = source === undefined && (windowed || away)
  const sizeWord = words.tok('size', whole(`${output.width} × ${output.height}`), (
    <span className="rd-sn-size">
      <span className="rd-pick">
        {SIZES.map(([w, h]) => (
          <button key={w} data-on={output.width === w && output.height === h} onClick={() => { words.setOpen(null); if (output.width !== w || output.height !== h) set({ width: w, height: h }) }}>{w} × {h}</button>
        ))}
      </span>
      <span className="rd-num-edit">
        <Amount label="How wide" value={output.width} min={16} max={8192} focus={false} onKeep={next => set({ width: Math.round(next) })} />
        ×
        <Amount label="How high" value={output.height} min={16} max={8192} focus={false} onKeep={next => set({ height: Math.round(next) })} />
      </span>
    </span>
  ))

  const chooseMask = (): void => {
    words.setOpen(null)
    void window.cuerunner.output.pickMask().then(filePath => {
      if (filePath !== null) set({ mask: { filePath, mode: output.mask?.mode ?? 'luma', invert: output.mask?.invert ?? false } })
    }).catch(() => {})
  }
  const reads = output.mask === undefined ? undefined : MASK_READS.find(entry => entry.mode === output.mask?.mode && entry.invert === output.mask?.invert)

  // What this screen's sentence could say and does not yet.
  const more: Array<{ id: string; label: string; add: () => void }> = [
    ...(source === undefined && copyable.length > 0
      ? [{ id: 'copy', label: 'Copy another screen', add: () => { set({ mirrorOf: copyable[0].id }); words.setOpen(copyable.length > 1 ? 'copy' : null) } }]
      : []),
    ...(output.mask === undefined ? [{ id: 'mask', label: 'Cut the picture to a shape', add: chooseMask }] : []),
    ...(output.timer.mode === 'off'
      ? [{ id: 'clock', label: 'A clock over the picture', add: () => { set({ timer: { ...output.timer, mode: 'clock' } }); words.setOpen('clock') } }]
      : [])
  ]

  const adder = more.length === 0 ? null : words.tok('more', <Ico name="plus" />, (
    <span className="rd-pick">
      {more.map(clause => <button key={clause.id} onClick={clause.add}>{clause.label}</button>)}
    </span>
  ), true)
  const last = output.timer.mode !== 'off' ? 'clock' : output.mask !== undefined ? 'mask' : source !== undefined ? 'copy' : 'main'
  /** A clause's full stop. The last one keeps the "+" beside it, so the "+" is never left alone on a line. */
  const stop = (clause: string): ReactNode =>
    clause !== last || adder === null ? '.' : <span className="rd-sn-end">.{'\u00a0'}{adder}</span>

  const lineUp = (): void => {
    // A screen with nothing on it is black, and nothing can be lined up against black: the
    // test picture goes up for as long as the lining up takes.
    lent.current = open && !testing && showing.length === 0
    if (lent.current) showTest(true)
    words.setOpen(null)
    setAsking(false)
    setLining(true)
  }
  const done = (): void => {
    if (lent.current && testing) showTest(false)
    lent.current = false
    setLining(false)
  }
  const fitted = linedUp(output.warp)
  const untouched = isIdentityWarp(output.warp) && output.warp.gamma === 1

  const warnings = (
    <>
      {status?.windowClosed === true && (
        <p className="rd-sn-warn"><Ico name="warn" /><span>Its window was closed.</span><button className="rd-btn" onClick={() => place(placement)}>Open it again</button></p>
      )}
      {status?.displayMissing === true && (
        <p className="rd-sn-warn">
          <Ico name="warn" />
          <span>{placement.displayLabel || 'Its display'} is not connected, so it is in a window for now{sized && !windowed ? <>, drawn at {sizeWord}</> : null}.</span>
        </p>
      )}
      {(status?.cameraProblems ?? []).map(problem => <p className="rd-sn-warn" key={problem}><Ico name="warn" /><span>{problem}</span></p>)}
      {status?.maskMissing !== undefined && <p className="rd-sn-warn"><Ico name="warn" /><span>Its mask could not be read, so it is drawn without one.</span></p>}
    </>
  )
  const testButton = (
    <button className="rd-btn" data-on={testing} disabled={!open} onClick={() => { lent.current = false; showTest(!testing) }}>
      {testing ? 'Hide the test picture' : 'Test picture'}
    </button>
  )

  if (lining) {
    return (
      <article className="rd-sn-card" data-lining="true" data-trouble={status?.windowClosed === true || status?.displayMissing === true}>
        <p className="rd-say rd-sn-main">Lining up {output.name}</p>
        <LineUp output={output} status={status} preview={preview} />
        {warnings}
        <div className="rd-sn-acts">
          {testButton}
          {!untouched && <button className="rd-btn" onClick={() => set({ warp: identityWarp() })} title="Put every corner and edge back where it started">Start again</button>}
          <span />
          <button className="rd-btn rd-btn-main" onClick={done}>Done</button>
        </div>
      </article>
    )
  }

  return (
    <article className="rd-sn-card" data-trouble={status?.windowClosed === true || status?.displayMissing === true}>
      <div className="rd-sn-view" style={{ aspectRatio: `${width} / ${height}` }}>
        {preview !== null ? <img src={preview} alt={`What ${output.name} is showing`} /> : <span>{!open ? 'Opening…' : 'No picture yet'}</span>}
        {testing && <em>Test picture</em>}
      </div>
      <div className="rd-sn-facts">
        <p className="rd-say">
          <span className="rd-sn-main">
            {words.tok('name', whole(output.name), <Text value={output.name} placeholder="Its name" onChange={name => { if (name.trim() !== '') set({ name: name.trim() }) }} />)}
            {placement.displayId === null ? ' shows in ' : ' shows on '}
            {words.tok('where', displayName, (
              <Pick
                value={placement.displayId === null ? '' : String(placement.displayId)} options={where}
                onChange={value => {
                  words.setOpen(null)
                  const id = value === '' ? null : Number(value)
                  if (id === placement.displayId) return
                  const display = displays.find(candidate => candidate.id === id)
                  // Moving from a window to a display means the projector: it fills it, unless
                  // the screen was already on a display and kept in a window there.
                  const fullscreen = id !== null && (placement.displayId === null ? true : placement.fullscreen)
                  place({ ...placement, displayId: id, displayLabel: display?.label ?? (id === null ? '' : placement.displayLabel), fullscreen, bounds: null })
                }}
              />
            ))}
            {placement.displayId !== null && (
              <>
                {', '}
                {words.tok('fill', whole(placement.fullscreen ? 'filling it' : 'in a window'), (
                  <Pick
                    value={placement.fullscreen ? 'fill' : 'window'}
                    options={[{ value: 'fill', label: 'filling it' }, { value: 'window', label: 'in a window' }]}
                    onChange={value => { words.setOpen(null); place({ ...placement, fullscreen: value === 'fill' }) }}
                  />
                ))}
              </>
            )}
            {sized && windowed && <> at {sizeWord}</>}{stop('main')}
          </span>
          {source !== undefined && (
            <>
              {' '}It copies {words.tok('copy', whole(source.name), (
                <Pick
                  value={source.id}
                  options={[...copyable.map(other => ({ value: other.id, label: other.name })), { value: '', label: 'its own pictures' }]}
                  onChange={value => { words.setOpen(null); if (value !== source.id) set({ mirrorOf: value === '' ? undefined : value }) }}
                />
              ))}{stop('copy')}
            </>
          )}
          {output.mask !== undefined && (
            <>
              {' '}Its pictures show only where {words.tok('mask', fileName(output.mask.filePath), (
                <span className="rd-pick">
                  <button onClick={chooseMask}>Choose another picture…</button>
                  <button onClick={() => { words.setOpen(null); set({ mask: undefined }) }}>No shape, show the whole picture</button>
                </span>
              ))} is {words.tok('reads', reads?.label, (
                <Pick
                  value={reads?.value ?? 'white'} options={MASK_READS}
                  onChange={value => {
                    words.setOpen(null)
                    const next = MASK_READS.find(entry => entry.value === value)
                    if (next !== undefined && output.mask !== undefined) set({ mask: { ...output.mask, mode: next.mode, invert: next.invert } })
                  }}
                />
              ))}{stop('mask')}
            </>
          )}
          {output.timer.mode !== 'off' && (
            <>
              {' '}It also shows {words.tok('clock', OVERLAY.find(option => option.value === output.timer.mode)?.label, (
                <Pick value={output.timer.mode} options={OVERLAY} onChange={mode => { words.setOpen(null); if (mode !== output.timer.mode) set({ timer: { ...output.timer, mode } }) }} />
              ))}, {words.tok('place', whole(PLACE[output.timer.position]), (
                <Places value={output.timer.position} onChange={position => { words.setOpen(null); if (position !== output.timer.position) set({ timer: { ...output.timer, position } }) }} />
              ))}{stop('clock')}
            </>
          )}
        </p>

        {warnings}

        <p className="rd-say-soft">
          {showing.length === 0 ? 'Nothing up.' : `Showing ${showing.map(cue => `${cue.number} ${cue.name}`.trim()).join(', ')}.`}
          {users > 0 && ` Used by ${users === 1 ? '1 cue' : `${users} cues`}.`}
          {fitted !== null && ` ${fitted}`}
        </p>

        <div className="rd-sn-acts">
          {testButton}
          <button className="rd-btn" onClick={lineUp} title="Pin its corners to what it is thrown onto, and soften its edges">Line it up</button>
          <span />
          {asking ? (
            <>
              <button className="rd-btn rd-btn-danger" onClick={() => remove(output.id)}>
                {users === 0 ? 'Remove it' : users === 1 ? 'Remove it, 1 cue uses it' : `Remove it, ${users} cues use it`}
              </button>
              <button className="rd-btn" onClick={() => setAsking(false)}>Keep</button>
            </>
          ) : (
            <button className="rd-icon-btn" onClick={() => setAsking(true)} title="Remove this screen"><Ico name="trash" /></button>
          )}
        </div>
      </div>
    </article>
  )
}

export function Screens() {
  const outputs = useStore(s => s.videoOutputs)
  const cues = useStore(s => s.cues)
  const pictures = useStore(s => s.pictures)
  const setPictures = useStore(s => s.setPictures)
  const statuses = useOutputState(s => s.statuses)
  const displays = useOutputState(s => s.displays)
  const timerWindow = useOutputState(s => s.timerWindow)
  const errors = useOutputState(s => s.errors)
  const [previews, setPreviews] = useState<Record<string, string | null>>({})
  const [said, setSaid] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<unknown>(null)
  const [adding, setAdding] = useState(false)
  const addRef = useRef<HTMLDivElement>(null)
  const words = useWords()

  // The displays and screens as main has them now, and again every little while: a projector
  // plugged in while the page is up is in the list without being asked for.
  useEffect(() => {
    void refresh()
    const timer = setInterval(() => { void refresh() }, DISPLAYS_MS)
    return () => clearInterval(timer)
  }, [])

  // A picture of each screen, fetched while the page is on show and not after.
  useEffect(() => {
    let cancelled = false
    const fetch = (): void => {
      for (const output of useStore.getState().videoOutputs) {
        void window.cuerunner.output.preview(output.id).then(url => {
          if (!cancelled) setPreviews(current => current[output.id] === url ? current : { ...current, [output.id]: url })
        }).catch(() => {})
      }
    }
    fetch()
    const timer = setInterval(fetch, PREVIEW_MS)
    return () => { cancelled = true; clearInterval(timer) }
  }, [outputs.length])

  useEffect(() => {
    if (!adding) return
    const away = (e: MouseEvent): void => { if (addRef.current && !addRef.current.contains(e.target as Node)) setAdding(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [adding])

  const add = (display: DisplayInfo | null): void => { setAdding(false); addScreen(display, setSaid) }

  if (outputs.length === 0) {
    const others = displays.filter(display => !display.primary)
    return (
      <Page name="screens">
        <Blank title="Put pictures on a projector or TV" icon={<Ico name="screen" />}>
          {others.length === 0 && <p>Nothing else is plugged in yet. Connect a projector or TV and it turns up here.</p>}
          <div className="rd-sn-first"><AddChoices displays={displays} onAdd={add} main /></div>
          {said !== null && <p className="rd-sn-warn"><Ico name="warn" /><span>{said}</span></p>}
        </Blank>
      </Page>
    )
  }

  const troubled = outputs.filter(output => statuses[output.id]?.windowClosed === true || statuses[output.id]?.displayMissing === true).length
  const level: Level = troubled > 0 ? 'look' : 'ok'
  const only = outputs[0]
  const onlyAt = statuses[only.id]?.placement ?? DEFAULT_PLACEMENT
  const latest = errors.length > 0 && errors[errors.length - 1] !== dismissed ? errors[errors.length - 1] : null
  const latestCue = latest === null ? undefined : cues.find(cue => cue.id === latest.cueId)
  const latestScreen = latest === null ? undefined : outputs.find(output => output.id === latest.outputId)
  const setClock = (mode: TimerMode): void => {
    words.setOpen(null)
    const next = mode === 'off' ? { ...timerWindow, open: false } : { open: true, mode }
    void window.cuerunner.output.timerWindow(next).then(state => useOutputState.getState().setTimerWindow(state)).catch(() => {})
  }

  return (
    <Page name="screens">
      <Lead level={level} aside={(
        <>
          <button className="rd-btn" onClick={() => { void window.cuerunner.output.identify() }} title="Write each screen's name across it for three seconds">Show names</button>
          <div className="rd-sn-add" ref={addRef}>
            <button className="rd-btn" onClick={() => setAdding(value => !value)} disabled={outputs.length >= MAX_OUTPUTS} aria-expanded={adding}><Ico name="plus" />Add a screen</button>
            {adding && <div className="rd-menu"><AddChoices displays={displays} onAdd={add} main={false} /></div>}
          </div>
        </>
      )}>
        {outputs.length === 1
          ? `${only.name} is ${onlyAt.displayId === null ? 'in a window' : `on ${onlyAt.displayLabel || 'a display'}`}.`
          : troubled > 0 ? `${outputs.length} screens, ${troubled === 1 ? '1 needs' : `${troubled} need`} a look.` : `${outputs.length} screens.`}
      </Lead>

      {said !== null && (
        <p className="rd-sn-warn rd-sn-bar"><Ico name="warn" /><span>{said}</span><button className="rd-icon-btn" onClick={() => setSaid(null)} title="Dismiss"><Ico name="x" /></button></p>
      )}
      {latest !== null && (
        <p className="rd-sn-warn rd-sn-bar">
          <Ico name="warn" />
          <span>
            {latestCue ? `${latestCue.number} ${latestCue.name}`.trim() : 'A cue'} could not be shown{latestScreen ? ` on ${latestScreen.name}` : ''}: {latest.message}
          </span>
          <button className="rd-icon-btn" onClick={() => setDismissed(latest)} title="Dismiss"><Ico name="x" /></button>
        </p>
      )}

      <div className="rd-sn-cards">
        {outputs.map(output => (
          <Card key={output.id} output={output} status={statuses[output.id]} preview={previews[output.id] ?? null} displays={displays} outputs={outputs} say={setSaid} />
        ))}
      </div>

      <Part>
        <p className="rd-say">
          Pictures stay up until {words.tok('stay', pictures.stopOnNextGo ? 'the next GO' : 'their own cue takes them down', (
            <Pick
              value={pictures.stopOnNextGo ? 'go' : 'cue'}
              options={[{ value: 'cue', label: 'their own cue takes them down' }, { value: 'go', label: 'the next GO' }]}
              onChange={value => { words.setOpen(null); if ((value === 'go') !== pictures.stopOnNextGo) setPictures({ stopOnNextGo: value === 'go' }) }}
            />
          ))}.
        </p>
        <p className="rd-say">
          A floating clock on this screen shows {words.tok('clock', CLOCK.find(option => option.value === (timerWindow.open ? timerWindow.mode : 'off'))?.label, (
            <Pick value={timerWindow.open ? timerWindow.mode : 'off'} options={CLOCK} onChange={setClock} />
          ))}.
        </p>
      </Part>
    </Page>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useStore, type RunningCue } from '../store'
import type { AudioCue, Cue } from '../../../shared/cue'
import { audioEngine } from '../engine/audioEngineClient'
import { cueEngine } from '../engine/CueEngine'
import { outermostRuns } from '../utils/liveCue'
import { fadedBy } from '../utils/actingOn'
import { runTiming } from '../utils/runTiming'
import { groupDurationMs } from '../utils/cueDuration'
import { CueIcon } from '../utils/cueIcons'
import { Ico, StopGlyph } from './icons'
import { MiniWave } from './MiniWave'
import { failureOf, runningIn, ThingLine } from './RunningOrder'
import { CuePanel } from './CuePanel'
import { ShowMics } from './ShowMics'
import { firstLine, standbyPress, shortTime, type LaneMark, type Order, type Press } from './presses'

const FADE_OUT_MS = 3000

/** The script the show is pinned to, as lines, or null when there is none. */
function useScriptLines(): string[] | null {
  const path = useStore(s => s.showSettings.script.path)
  const [lines, setLines] = useState<string[] | null>(null)
  useEffect(() => {
    setLines(null)
    if (path === '') return
    let current = true
    window.cuerunner.script.readDocument(path, useStore.getState().workspacePath)
      .then(document => { if (current && document.ok) setLines(document.lines) })
      .catch(() => {})
    return () => { current = false }
  }, [path])
  return lines
}

function Lanes({ marks }: { marks: Array<{ mark: LaneMark; colour: number } | null> }) {
  return <div className="rd-lanes">{marks.map((entry, lane) => <i key={lane} data-mark={entry?.mark} data-c={entry?.colour} />)}</div>
}

/** m:ss, for a clock read across a booth. */
function clock(ms: number): string {
  const whole = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** One thing that is sounding: what it is, how long is left, and a way to take it out. */
function Sounding({ cue, run, cues, colour, faded }: { cue: Cue; run: RunningCue; cues: Cue[]; colour: number | undefined; faded: boolean }) {
  const [, tick] = useState(0)
  const [fading, setFading] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => tick(count => count + 1), 200)
    return () => clearInterval(timer)
  }, [])
  const audio = cue.type === 'audio' ? cue as AudioCue : null
  const total = cue.type === 'group' ? groupDurationMs(cues, cue.id) : cue.duration
  const timing = runTiming(cue, run, total, Date.now(), audio !== null ? audioEngine.getProgress(cue.id) : null)
  const loops = audio !== null && audio.loopCount < 0
  // What was written about a cue is as true while it runs as it was before GO.
  const note = firstLine(cue.notes)

  const fadeOut = (): void => {
    setFading(true)
    void audioEngine.fade(cue.id, 'volume', 0, FADE_OUT_MS, 'linear').catch(() => {})
    setTimeout(() => cueEngine.stop(cue.id), FADE_OUT_MS)
  }

  return (
    <div className="rd-snd" data-c={colour} data-state={run.state} data-fading={fading || faded}>
      <div className="rd-snd-top">
        <CueIcon type={cue.type} className="rd-thing-icon" />
        <strong>{cue.name || 'untitled'}</strong>
        <span className="rd-snd-time">
          {run.state === 'paused' ? 'paused'
            // A cue counting down to its own start is not sounding yet, and says so.
            : run.state === 'pre-wait' && timing.remainingMs !== null ? <><small>starts in </small>{clock(timing.remainingMs)}</>
            : loops || timing.remainingMs === null ? clock(timing.elapsedMs)
              : `−${clock(timing.remainingMs)}`}
          {loops && <Ico name="loop" />}
        </span>
      </div>
      {note !== '' && <p className="rd-snd-note">{note}</p>}
      {audio !== null && audio.filePath !== ''
        ? <MiniWave filePath={audio.filePath} bars={90} played={loops ? 0 : timing.fraction ?? 0} className="rd-snd-wave" />
        : <div className="rd-snd-bar"><i style={{ transform: `scaleX(${timing.fraction ?? 0})` }} /></div>}
      <div className="rd-snd-acts">
        {audio !== null && <button className="rd-btn" disabled={fading} onClick={fadeOut}><CueIcon type="fade" />{fading ? 'Fading' : 'Fade out'}</button>}
        {/* One sound held where it is while the rest of the show goes on. Holding the whole show is the transport's. */}
        {audio !== null && (run.state === 'playing' || run.state === 'paused') && (
          <button className="rd-btn" disabled={cueEngine.isHeld()} title={run.state === 'paused' ? 'Let this one go on' : 'Hold this one where it is'}
            onClick={() => cueEngine.togglePauseCue(cue.id)}>{run.state === 'paused' ? 'Resume' : 'Pause'}</button>
        )}
        <button className="rd-btn" onClick={() => cueEngine.stop(cue.id)}><StopGlyph />Stop</button>
      </div>
    </div>
  )
}

interface Props {
  order: Order
  /** Rehearsal: the same view, with every cue a click away and the cue panel beside it. */
  rehearse: boolean
}

/**
 * The show, for running it. Three questions and nothing else: what does GO do next, what is
 * sounding now, and is anything asking for attention.
 */
export function ShowView({ order, rehearse }: Props) {
  const cues = useStore(s => s.cues)
  const selectedId = useStore(s => s.selectedId)
  const running = useStore(s => s.running)
  const devices = useStore(s => s.showDevices)
  const lastRuns = useStore(s => s.lastRuns)
  const select = useStore(s => s.select)
  const script = useScriptLines()
  const listRef = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState<'now' | 'cue'>('now')

  const byId = new Map(cues.map(cue => [cue.id, cue]))
  const next = standbyPress(order, selectedId)
  const nextRow = next === null ? -1 : order.rows.findIndex(row => row.kind === 'press' && row.press === next)
  const runs = outermostRuns(cues, running)
  // A sound a running fade cue is moving reads as fading, as one faded from its own card does.
  const faded = fadedBy(cues, running)
  const packs = devices.filter(device => device.battery !== undefined)

  // The press GO fires is kept a third of the way down: what was just done above it, what is
  // coming below.
  useEffect(() => {
    const list = listRef.current
    const target = list?.querySelector<HTMLElement>('[data-next="true"]')
    if (!list || !target) return
    list.scrollTo({ top: Math.max(0, target.offsetTop - list.clientHeight * 0.18), behavior: 'smooth' })
  }, [next?.id, order.rows.length])

  const scriptLead = (press: Press): { before: string[]; line: string } | null => {
    const at = press.head.scriptLine
    if (script === null || at == null || at < 1 || at > script.length) return null
    const before: string[] = []
    for (let i = at - 2; i >= 0 && before.length < 2; i--) {
      if (script[i].trim() !== '') before.unshift(script[i])
    }
    return { before, line: script[at - 1] }
  }

  return (
    <div className="rd-show" data-rehearse={rehearse} style={{ ['--rd-lanes' as string]: Math.max(1, order.laneCount) }}>
      <div className="rd-run" ref={listRef}>
        {order.rows.map(row => {
          const marks = order.lanes[row.index]
          if (row.kind === 'section') {
            const said = firstLine(row.cue.notes)
            return (
              <div className="rd-section" key={row.cue.id}>
                <Lanes marks={marks} />
                <h3>{row.cue.name || 'Heading'}{said !== '' && <span className="rd-section-note">{said}</span>}</h3>
              </div>
            )
          }
          const press = row.press
          const head = press.head
          const note = firstLine(head.notes)
          const jump = rehearse ? () => select(press.id) : undefined
          if (press === next) {
            const lead = scriptLead(press)
            return (
              <div className="rd-next" key={press.id} data-press={press.id} data-number={head.number} data-next="true" data-live={runningIn(press, running)} data-disarmed={!head.isArmed}>
                <Lanes marks={marks} />
                <div className="rd-next-n">{head.number}</div>
                <div className="rd-next-body">
                  <h2>{head.name || 'untitled'}</h2>
                  {lead !== null ? (
                    <div className="rd-said">
                      {lead.before.map((line, index) => <p key={index}>{line}</p>)}
                      <p className="rd-said-cue">{lead.line}</p>
                    </div>
                  ) : note !== '' ? <p className="rd-next-note">{note}</p> : null}
                  {press.things.length > 0 && (
                    <div className="rd-willdo">
                      {press.things.map(thing => (
                        <ThingLine key={thing.cue.id} thing={thing} order={order} byId={byId}
                          solo={press.things.length === 1 && thing.cue.id === head.id} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          }
          const done = nextRow < 0 ? lastRuns[head.id] !== undefined : row.index < nextRow
          const live = press.chain.some(cue => running.has(cue.id)) || press.things.some(thing => running.has(thing.cue.id))
          // GO has moved on by the time a cue fails, so the press it left behind says so here.
          const failure = live ? null : failureOf(press, lastRuns)
          return (
            <div className="rd-then" key={press.id} data-press={press.id} data-number={head.number} data-done={done} data-live={live} data-failed={failure !== null} data-disarmed={!head.isArmed} data-near={!done && row.index - nextRow <= 2} onClick={jump}>
              <Lanes marks={marks} />
              <b>{head.number}</b>
              <div>
                <strong>{head.name || 'untitled'}</strong>
                {failure !== null && <span className="rd-then-failed" title={`Last run failed: ${failure}`}>Failed: {failure}</span>}
              </div>
              <span className="rd-then-time">{press.openEnded ? <Ico name="loop" /> : shortTime(press.lengthMs)}</span>
            </div>
          )
        })}
        {next === null && order.presses.length > 0 && (
          <div className="rd-end" data-next="true">End of the show</div>
        )}
      </div>

      <div className="rd-now">
        {rehearse && (
          <div className="rd-tabs">
            <button data-on={side === 'now'} onClick={() => setSide('now')}>Playing{runs.length > 0 ? ` ${runs.length}` : ''}</button>
            <button data-on={side === 'cue'} onClick={() => setSide('cue')}>Cue</button>
          </div>
        )}
        {rehearse && side === 'cue' ? <CuePanel order={order} /> : (
          <>
            {runs.length === 0 && <div className="rd-quiet">Nothing playing</div>}
            {runs.map(({ cue, run }) => (
              <Sounding key={cue.id} cue={cue} run={run} cues={cues} colour={order.threadOf.get(cue.id)?.colour} faded={faded.has(cue.id)} />
            ))}
            <ShowMics />
            {packs.length > 0 && (
              <div className="rd-packs">
                {packs.map(device => {
                  const level = device.battery?.percent ?? 0
                  return (
                    <div className="rd-pack" key={device.id} data-low={level <= 25} data-off={!device.online}>
                      <strong>{device.name}</strong>
                      <span><i style={{ ['--v' as string]: `${level}%` }} />{level}%</span>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

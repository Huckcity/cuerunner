import { useEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent } from 'react'
import { useStore, type RunningCue } from '../store'
import type { AudioCue, GroupCue } from '../../../shared/cue'
import { cueEngine } from '../engine/CueEngine'
import { CueIcon } from '../utils/cueIcons'
import { snapOffset } from '../utils/timelineSnap'
import { Ico } from './icons'
import { MiniWave } from './MiniWave'
import { canLand, isMove, pickUpCue, type Spot } from './moves'
import { shortTime, TYPE_LABEL, type Order, type Press, type Thing } from './presses'
import './timeline.css'

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]

/** How near, in pixels, a press on the ruler has to land to the start or end of a bar to be on it. */
const NEAR_PX = 6

/**
 * Where the press's own clock started, on the wall clock (ms), read off what is running in it,
 * and whether it is held by a pause. Null while nothing in the press is running.
 *
 * The press's cue is asked first: in its wait it counts from GO, and once it plays it started
 * its own wait after GO (a group started part-way in says so by starting that much earlier).
 * When it is done and the press runs on, any thing still playing says where GO was.
 */
export function pressClock(press: Press, running: ReadonlyMap<string, RunningCue>): { at: number; held: boolean } | null {
  const head = running.get(press.head.id)
  if (head !== undefined && head.state === 'pre-wait') return { at: head.startedAt, held: false }
  if (head !== undefined && (head.state === 'playing' || head.state === 'paused')) {
    return { at: head.startedAt - press.head.preWait, held: head.state === 'paused' }
  }
  for (const thing of press.things) {
    const run = running.get(thing.cue.id)
    if (run === undefined || thing.startMs === null) continue
    if (run.state === 'pre-wait') return { at: run.startedAt - (thing.startMs - thing.cue.preWait), held: false }
    if (run.state === 'playing' || run.state === 'paused') return { at: run.startedAt - thing.startMs, held: run.state === 'paused' }
  }
  return null
}

/**
 * The line across the bars at the moment the press has reached while it runs. It moves by
 * itself, a frame at a time, without drawing anything else again; it stops where a pause
 * holds it and goes when the press is done.
 */
function NowLine({ press, totalMs }: { press: Press; totalMs: number }) {
  const running = useStore(s => s.running)
  const clock = pressClock(press, running)
  const ref = useRef<HTMLElement>(null)
  const at = clock?.at
  const held = clock?.held ?? false
  useEffect(() => {
    if (at === undefined) return
    let frame = 0
    const draw = (): void => {
      const line = ref.current
      if (line !== null) {
        const reached = Math.max(0, Date.now() - at)
        line.style.left = `${Math.min(100, (reached / totalMs) * 100)}%`
        line.dataset.ms = String(Math.round(reached))
      }
      if (!held) frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [at, held, totalMs])
  if (clock === null) return null
  return <i className="rd-tl-now" ref={ref} data-held={held} />
}

interface Props {
  press: Press
  order: Order
  selectedId: string | null
  /** Where a drag over the running order would land, for a line in front of a thing. */
  spot: Spot | null
  onSpot: (spot: Spot | null) => void
}

/**
 * An open press: its things on its own clock, each one a bar that can be slid in time and a
 * name that can be picked up and moved. A group run together, each at its own time, can be
 * started part-way in: a press on the ruler is where the next GO starts it from.
 */
export function PressTimeline({ press, order, selectedId, spot, onSpot }: Props) {
  const select = useStore(s => s.select)
  const updateCue = useStore(s => s.updateCue)
  const running = useStore(s => s.running)
  const tracksRef = useRef<HTMLDivElement>(null)
  /** The bar being held: how far it has been slid, and the moment it is lying flush against, if any. */
  const [drag, setDrag] = useState<{ id: string; startX: number; ms: number; flush: number | null } | null>(null)

  const head = press.head
  // Only a group that runs its cues each at its own time can be started part-way in.
  const group = head.type === 'group' && (head as GroupCue).mode === 'timeline' ? head : null
  const groupLive = group !== null && running.has(group.id)
  /** Where the next GO starts the group from, on the group's own clock, or null for the top. */
  const [from, setFrom] = useState<number | null>(() => {
    const at = group === null ? 0 : cueEngine.getGroupStartOffset(group.id)
    return at > 0 ? at : null
  })
  // GO takes the place it was started from: once the group runs, the next GO is from the top.
  useEffect(() => {
    if (group === null) return
    const at = cueEngine.getGroupStartOffset(group.id)
    setFrom(at > 0 ? at : null)
  }, [group?.id, groupLive])
  // Leaving the group lets go of the place. GO leaves it too, and the group already took it.
  useEffect(() => {
    if (group === null) return
    const id = group.id
    return () => { if (!useStore.getState().running.has(id)) cueEngine.clearGroupStartOffset(id) }
  }, [group?.id])

  const totalMs = Math.max(4000, press.lengthMs) * (press.openEnded ? 1.3 : 1.06)
  const step = STEPS.find(seconds => totalMs / 1000 / seconds <= 6) ?? 3600
  const ticks = Array.from({ length: Math.floor(totalMs / 1000 / step) + 1 }, (_, i) => i * step)

  let lastEnd = 0
  const placed = press.things.map(thing => {
    const start = thing.startMs ?? lastEnd
    if (thing.lengthMs !== null) lastEnd = Math.max(lastEnd, start + thing.lengthMs)
    return { thing, start, floating: thing.startMs === null }
  })

  const msPerPx = (): number => {
    const width = tracksRef.current?.querySelector('.rd-tl-track')?.getBoundingClientRect().width ?? 0
    return width > 0 ? totalMs / width : 0
  }
  const grab = (e: PointerEvent<HTMLDivElement>, thing: Thing): void => {
    select(thing.cue.id)
    if (thing.startMs === null) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: thing.cue.id, startX: e.clientX, ms: 0, flush: null })
  }
  const slide = (e: PointerEvent<HTMLDivElement>): void => {
    if (drag === null) return
    const held = placed.find(entry => entry.thing.cue.id === drag.id)
    const perPx = msPerPx()
    const travel = e.clientX - drag.startX
    // A press that barely travels is a press, and moves nothing.
    if (held === undefined || perPx === 0 || Math.abs(travel) < 3) { setDrag({ ...drag, ms: 0, flush: null }); return }
    // GO, and where each of the other bars starts and ends: a bar let go close to one of those
    // lands flush against it, by either of its own ends. Anywhere else it moves in tenths.
    const edges = [0]
    for (const other of placed) {
      if (other.thing.cue.id === drag.id || other.floating) continue
      edges.push(other.start)
      if (other.thing.lengthMs !== null) edges.push(other.start + other.thing.lengthMs)
    }
    const moved = travel * perPx
    const { offset, guideMs } = snapOffset(held.start + moved, held.thing.lengthMs ?? 0, edges, 1 / perPx)
    setDrag({ ...drag, ms: guideMs === null ? Math.round(moved / 100) * 100 : offset - held.start, flush: guideMs })
  }
  const drop = (thing: Thing): void => {
    if (drag === null) return
    const moved = drag.ms
    setDrag(null)
    if (moved === 0) return
    const cue = thing.cue
    if (thing.group?.mode === 'timeline') updateCue(cue.id, { timelineOffset: Math.max(0, cue.timelineOffset + moved) })
    else updateCue(cue.id, { preWait: Math.max(0, cue.preWait + moved) })
  }

  /** A press on the ruler: the next GO starts the group from that moment (the start or end of a bar, when it is that near). */
  const startFrom = (e: ReactMouseEvent<HTMLDivElement>): void => {
    if (group === null) return
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width <= 0) return
    const perPx = totalMs / box.width
    const pressed = Math.max(0, (e.clientX - box.left) * perPx)
    let at = Math.round(pressed / 100) * 100
    let nearest = NEAR_PX * perPx
    for (const { start, thing } of placed) {
      for (const edge of thing.lengthMs === null ? [start] : [start, start + thing.lengthMs]) {
        if (Math.abs(edge - pressed) < nearest) { nearest = Math.abs(edge - pressed); at = edge }
      }
    }
    // The ruler counts from GO; the group's own clock starts after its wait.
    const groupMs = Math.max(0, at - group.preWait)
    if (groupMs === 0) { cueEngine.clearGroupStartOffset(group.id); setFrom(null); return }
    // A group that is running is started again from there at once; one that is not, at the next GO.
    cueEngine.seekTimeline(group.id, groupMs)
    setFrom(groupLive ? null : groupMs)
  }
  const fromAt = from === null || group === null ? null : ((group.preWait + from) / totalMs) * 100

  const over = (e: DragEvent<HTMLDivElement>, thing: Thing): void => {
    // A cue the press runs on into is not inside a group: the row as a whole takes that drop.
    if (!isMove(e.dataTransfer.types) || thing.group === null) return
    e.stopPropagation()
    const here: Spot = { kind: 'child', id: thing.cue.id }
    if (!canLand(here)) { onSpot(null); return }
    e.preventDefault()
    onSpot(here)
  }

  return (
    <div className="rd-tl" ref={tracksRef} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
      <div className="rd-tl-body">
        <div className="rd-tl-ruler" data-from={group !== null}>
          <span />
          <div onClick={startFrom}>
            {ticks.map(seconds => (
              <i key={seconds} style={{ left: `${(seconds * 1000 / totalMs) * 100}%` }}>{shortTime(seconds * 1000) || '0'}</i>
            ))}
            {fromAt !== null && group !== null && (
              <button
                className="rd-tl-from" style={{ left: `${fromAt}%` }} title="GO starts here. Press to start from the top"
                onClick={e => { e.stopPropagation(); cueEngine.clearGroupStartOffset(group.id); setFrom(null) }}
              >{shortTime(group.preWait + (from ?? 0))}</button>
            )}
          </div>
        </div>
        {placed.map(({ thing, start, floating }) => {
          const cue = thing.cue
          const shift = drag?.id === cue.id ? drag.ms : 0
          const left = Math.max(0, ((start + shift) / totalMs) * 100)
          const width = thing.lengthMs === null ? 100 - left : Math.max(1.2, (thing.lengthMs / totalMs) * 100)
          const thread = order.threadOf.get(cue.id)
          return (
            <div
              className="rd-tl-row" key={cue.id} data-sel={cue.id === selectedId} data-live={running.has(cue.id)}
              data-drop={spot?.kind === 'child' && spot.id === cue.id}
              onDragOver={e => over(e, thing)}
            >
              <button
                className="rd-tl-name" onClick={() => select(cue.id)}
                // A cue inside a group is picked up by its name: out of the group, or to another place in it.
                draggable={thing.group !== null}
                onDragStart={e => pickUpCue(e, cue.id)}
                onDragEnd={() => onSpot(null)}
              >
                <CueIcon type={cue.type} className="rd-thing-icon" />
                <span>{cue.name || TYPE_LABEL[cue.type]}</span>
              </button>
              <div className="rd-tl-track">
                <div
                  className="rd-tl-clip"
                  data-type={cue.type}
                  data-open={thing.lengthMs === null}
                  data-floating={floating}
                  data-c={thread?.colour}
                  data-dragging={drag?.id === cue.id}
                  style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
                  onPointerDown={e => grab(e, thing)}
                  onPointerMove={slide}
                  onPointerUp={() => drop(thing)}
                  onPointerCancel={() => setDrag(null)}
                  title={floating ? 'Starts when the one before it ends' : 'Drag sideways to change when it starts'}
                >
                  {cue.type === 'audio' && (cue as AudioCue).filePath !== ''
                    ? <MiniWave filePath={(cue as AudioCue).filePath} bars={Math.max(12, Math.round(width * 1.2))} />
                    : null}
                  {thing.lengthMs === null && <Ico name="loop" />}
                </div>
                {drag?.id === cue.id && drag.ms !== 0 && (
                  <span className="rd-tl-readout" style={{ left: `${left}%` }}>{shortTime(Math.max(0, start + shift)) || '0s'}</span>
                )}
                {drag?.id === cue.id && drag.flush !== null && <i className="rd-tl-flush" style={{ left: `${(drag.flush / totalMs) * 100}%` }} />}
              </div>
            </div>
          )
        })}
        <div className="rd-tl-over" aria-hidden="true">
          {fromAt !== null && <i className="rd-tl-fromline" style={{ left: `${fromAt}%` }} />}
          <NowLine press={press} totalMs={totalMs} />
        </div>
      </div>
    </div>
  )
}

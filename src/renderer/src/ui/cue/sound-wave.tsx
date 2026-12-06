import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent
} from 'react'
import { useStore } from '../../store'
import type { AudioCue, DevampCue } from '../../../../shared/cue'
import { AUDIO_MAX_SLICES } from '../../../../shared/audio'
import { audioRoutingOf } from '../../../../shared/audioRouting'
import { addMarker, slicesInUse, type CueSlices } from '../../../../shared/slices'
import { audition, type AuditionState } from '../../engine/audition'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import { useAudioEngineInfo } from '../../hooks/useAudioEngineInfo'
import { formatSampleRate } from '../../utils/sampleRate'
import { regionEndMs } from '../../utils/cueSplit'
import { playRegion } from '../../utils/silenceTrim'
import { DPR, FULL_VIEW, type WaveformView } from '../../utils/waveform'
import {
  canAddMarkerAt, formatMarkerTime, inSliceView, isJump, mergeOnDelete, msToX, pieceFromEngine, placeFromPosition, placeMarker,
  roundMarkerMs, snapToOnset, xToMs, ZERO_CROSSING_REACH_MS, type SlicePlace, type SliceView
} from '../../utils/sliceMarkers'
import { PlayGlyph, StopGlyph } from '../icons'
import { plainly } from '../page'
import { Instrument } from './parts'
import { clock, type FileFacts } from './sound-parts'
import { drawWave, readInk } from './sound-wave-draw'
import { useWaveFile } from './sound-wave-file'
import { CHIP_ROW_PX, countSaid, NUDGE_ALT_MS, NUDGE_MS, NUDGE_SHIFT_MS, Slices, slicesOf, type SliceJump, type SliceLive } from './sound-wave-slices'
import './sound-wave.css'

// A sound cue's instrument: the file drawn, and worked on where it is drawn. Its two ends are
// held and moved to play only part of it; a press says where to listen from or to cut; a cut
// makes slices, each wearing how it plays. Under the drawing is the time under the hand and
// what can be done there: hearing the cue without running the show, cutting, making two cues.

/** How long a jump of the playhead stays drawn, and a sentence about an edit stays said, ms. */
const JUMP_SHOWN_MS = 900
const SAID_SHOWN_MS = 5000
/** A wheel is taken in steps: this much of it is one step, and no two come closer than this. */
const WHEEL_STEP = 40
const WHEEL_REST_MS = 120
/** A scroll of the page that carries the pointer over the drawing is still a scroll, for this long. */
const SCROLL_PASSING_MS = 350
/** How near a cut the cursor is, CSS px, for "Cut here" to have nothing left to do. */
const CUT_NEAR_PX = 6

/** The last reveal of the waveform a drawing has acted on, so one mounted by a reveal acts on it once. */
let revealHandled = 0

function useAudition(): AuditionState {
  const [state, setState] = useState(audition.current())
  useEffect(() => { const off = audition.subscribe(setState); return () => { off() } }, [])
  return state
}

/**
 * Hears the cue, or its whole file, on the show's listening output, without touching the show.
 * A show with one output has nowhere apart to listen, and there the cue is heard with GO.
 */
function Listen({ cue }: { cue: AudioCue }) {
  const settings = useStore(s => s.audioSettings)
  const updateAudioSettings = useStore(s => s.updateAudioSettings)
  const state = useAudition()
  const [asking, setAsking] = useState<'cue' | 'file' | null>(null)
  const routing = audioRoutingOf(settings)
  if (routing.patches.length === 0) return null

  const play = (what: 'cue' | 'file'): void => {
    const now = useStore.getState().audioSettings
    if (what === 'cue') audition.playCues([cue], now)
    else audition.playFile(cue.filePath, now)
  }
  // The first time, the show has not said where it listens: it is asked here, once.
  const hear = (what: 'cue' | 'file'): void => {
    if (routing.auditionPatchId === null) setAsking(what)
    else play(what)
  }
  const listenOn = (patchId: string): void => {
    updateAudioSettings({ auditionPatchId: patchId })
    if (asking !== null) play(asking)
    setAsking(null)
  }

  if (state.playing !== null) {
    return <button className="rd-sw-btn" data-on="true" onClick={() => audition.stop()}><StopGlyph />Stop listening</button>
  }
  if (asking !== null) {
    return (
      <span className="rd-sw-ask">
        Listen on
        {routing.patches.map(patch => <button key={patch.id} className="rd-sw-btn" onClick={() => listenOn(patch.id)}>{patch.name}</button>)}
      </span>
    )
  }
  const partOnly = cue.startTime > 0 || cue.endTime !== null || cue.trimSilence === true
  return (
    <>
      <button className="rd-sw-btn" title="Hear this cue on the listening output, without running the show" onClick={() => hear('cue')}><PlayGlyph />Hear it</button>
      {partOnly && <button className="rd-sw-btn" title="Hear the file from its start to its end" onClick={() => hear('file')}>Hear the whole file</button>}
      {state.refusal !== null && <span className="rd-sw-warn" role="status">{plainly(state.refusal)}</span>}
    </>
  )
}

/** A looking glass with a plus or a minus in it. */
function ZoomGlyph({ out = false }: { out?: boolean }) {
  return (
    <svg className="rd-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={`M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3l3.2 3.2M5.2 7h3.6${out ? '' : 'M7 5.2v3.6'}`} />
    </svg>
  )
}

/**
 * The whole file as one thin line, with the window in view marked on it. It is there only
 * while the drawing is looking closer: holding the window moves along the file, and a press
 * anywhere else brings the window there.
 */
function Strip({ total, fromMs, spanMs, partFromMs, partToMs, onPan }: {
  total: number; fromMs: number; spanMs: number; partFromMs: number; partToMs: number; onPan: (startMs: number) => void
}) {
  const line = useRef<HTMLDivElement>(null)
  const held = useRef<{ pointerId: number; grabMs: number } | null>(null)
  const [holding, setHolding] = useState(false)
  const at = (clientX: number): number => {
    const rect = line.current?.getBoundingClientRect()
    if (rect === undefined || rect.width <= 0) return 0
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * total
  }
  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const ms = at(e.clientX)
    const inside = ms >= fromMs && ms <= fromMs + spanMs
    // A press on the window takes hold of it where it was pressed; a press elsewhere brings
    // its middle there, and the hold goes on from that.
    held.current = { pointerId: e.pointerId, grabMs: inside ? ms - fromMs : spanMs / 2 }
    setHolding(true)
    if (!inside) onPan(ms - spanMs / 2)
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (held.current === null || held.current.pointerId !== e.pointerId) return
    onPan(at(e.clientX) - held.current.grabMs)
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    held.current = null
    setHolding(false)
  }
  const share = (ms: number): string => `${(Math.max(0, Math.min(total, ms)) / total) * 100}%`
  return (
    <div
      className="rd-sw-strip" data-held={holding} title="The whole file. Hold the window to move along it"
      role="scrollbar" aria-label="The part of the file in view" aria-orientation="horizontal"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((fromMs / Math.max(1, total - spanMs)) * 100)}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    >
      <div ref={line}>
        <i className="rd-sw-strip-part" style={{ left: share(partFromMs), width: share(partToMs - partFromMs) }} />
        <b className="rd-sw-strip-window" style={{ left: share(fromMs), width: share(spanMs) }} />
      </div>
    </div>
  )
}

/** What became of two slices when the cut between them was taken out. */
function joinedSaid(kept: number, dropped: number): string {
  const how = kept < 0 ? 'is held in a loop' : kept === 0 ? 'is skipped' : `plays ${countSaid(kept)}`
  return kept === dropped ? `The two slices are one again, and it ${how}.` : `The two slices are one again. Like the first of them, it ${how}.`
}

type Held = 'start' | 'end' | 'cursor'

function WaveBody({ cue, file }: { cue: AudioCue; file: FileFacts }) {
  const setRegionBoundary = useStore(s => s.setRegionBoundary)
  const endRegionDrag = useStore(s => s.endRegionDrag)
  const setWaveformCursor = useStore(s => s.setWaveformCursor)
  const setCueSlices = useStore(s => s.setCueSlices)
  const endSliceDrag = useStore(s => s.endSliceDrag)
  const selectSliceMarker = useStore(s => s.selectSliceMarker)
  const splitAudioCueAt = useStore(s => s.splitAudioCueAt)
  const cursor = useStore(s => s.waveformCursor)
  const waveformReveal = useStore(s => s.waveformReveal)
  const isPlaying = useStore(s => s.running.get(cue.id)?.state === 'playing')
  const hasPatches = useStore(s => (s.audioSettings.outputPatches?.length ?? 0) > 0)
  // What lets a held slice go: the first release cue aimed at this sound, by its name.
  const release = useStore(s => {
    const found = s.cues.find(entry => entry.type === 'devamp' && (entry as DevampCue).targetCueId === cue.id)
    return found === undefined ? null : found.name !== '' ? found.name : `Cue ${found.number}`
  })
  const { info } = useAudioEngineInfo()
  const wave = useWaveFile(cue.id, cue.filePath, cue.duration)
  const { total, spanMs, viewFromMs, onsets } = wave

  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [playFraction, setPlayFraction] = useState(0)
  const [hoverMs, setHoverMs] = useState<number | null>(null)
  const [holding, setHolding] = useState<Held | null>(null)
  /** The hold in progress: which thing, and how far from its line the hand took it, px. */
  const hold = useRef<{ mode: Held; pointerId: number; offsetPx: number; fromX: number; moved: boolean } | null>(null)
  // Where the music is in the slices while the cue plays, and the jumps it has just made.
  const [live, setLive] = useState<SliceLive | null>(null)
  const liveRef = useRef<{ place: SlicePlace; positionMs: number; at: number } | null>(null)
  const [jumps, setJumps] = useState<SliceJump[]>([])
  const jumpId = useRef(0)
  const [jumpCount, setJumpCount] = useState(0)
  // What the last edit of the slices did, said under the drawing for a moment.
  const [said, setSaid] = useState('')
  const saidTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** The slices a sentence about a removal is about; undefined when it is about nothing in particular. */
  const saidSlices = useRef<CueSlices | null | undefined>(undefined)
  /** A cut's grip a reveal asked to have focused, waiting for the grip to be drawn. */
  const pendingGrip = useRef<number | null>(null)
  const wheelSum = useRef(0)
  const wheelAt = useRef(0)
  const passingAt = useRef(0)

  const cursorMs = cursor !== null && cursor.cueId === cue.id ? cursor.ms : null
  const trim = cue.trimSilence === true
  const cut = (cue.slices?.markers.length ?? 0) > 0
  // The two ends as they are drawn: inside the file, whatever an older show wrote down.
  const fileEnd = total > 0 ? total : cue.duration
  const startMs = Math.min(cue.startTime, Math.max(0, fileEnd - 1))
  const endMs = Math.min(cue.endTime ?? fileEnd, fileEnd)

  const view: WaveformView = total > 0 ? { start: viewFromMs / total, end: (viewFromMs + spanMs) / total } : FULL_VIEW
  const sliceView = useMemo<SliceView>(() => ({ startMs: viewFromMs, spanMs, width: size.width }), [viewFromMs, spanMs, size.width])
  // What the loops and listeners that outlive a draw read: the cue, the window and the file as they stand.
  const now = useRef({ cue, wave, sliceView, total, isPlaying, cursorMs })
  now.current = { cue, wave, sliceView, total, isPlaying, cursorMs }

  /** The cue as the store holds it now. */
  const currentCue = (): AudioCue | null => {
    const found = useStore.getState().cues.find(entry => entry.id === cue.id)
    return found?.type === 'audio' ? found as AudioCue : null
  }

  // ── The drawing ──

  useEffect(() => {
    const el = stage.current
    if (el === null) return
    const measure = (): void => {
      const { width, height } = el.getBoundingClientRect()
      setSize(before => before.width === width && before.height === height ? before : { width, height })
    }
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    measure()
    return () => watch.disconnect()
  }, [])

  // Drawn after every change, in the dark room's colours as they are at that moment.
  useLayoutEffect(() => {
    const el = canvas.current
    if (el === null || size.width <= 0) return
    const played = playRegion(cue, trim)
    drawWave(el, {
      peaks: wave.peaks,
      whole: wave.whole,
      played: total > 0 ? { start: Math.max(0, played.startMs / total), end: Math.min((played.endMs ?? total) / total, 1) } : { start: 0, end: 1 },
      view,
      play: isPlaying ? playFraction : null,
      cursor: cursorMs === null || total <= 0 ? null : Math.max(0, Math.min(1, cursorMs / total)),
      onsets: total > 0 ? onsets.map(ms => ms / total) : [],
      top: cut ? CHIP_ROW_PX : 8,
      bottom: 8
    }, readInk(el))
  })

  // ── Where the hand is ──

  /** The file time under a client x, read through the window in view. */
  const msAt = (clientX: number): number => {
    const rect = stage.current?.getBoundingClientRect()
    if (rect === undefined || total <= 0) return 0
    return Math.max(0, Math.min(total, xToMs(clientX - rect.left, sliceView)))
  }
  /** The same place, moved onto a note or a hit when one is near enough to be what was meant. Shift is the free hand. */
  const landing = (clientX: number, free: boolean): number => free ? msAt(clientX) : snapToOnset(msAt(clientX), onsets, sliceView)

  const placeCursor = (ms: number): void => {
    setWaveformCursor(cue.id, ms)
    if (total > 0) setPlayFraction(ms / total)
    if (isPlaying) cueEngine.seekCue(cue.id, ms)
  }

  // A press on the drawing says where: the cursor goes there, and a playing cue with it.
  // Nothing is trimmed by it; the ends and the cuts are held by their own lines.
  const surfaceDown = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0 || total <= 0) return
    stage.current?.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    hold.current = { mode: 'cursor', pointerId: e.pointerId, offsetPx: 0, fromX: e.clientX, moved: false }
    setHolding('cursor')
    if (useStore.getState().selectedSliceMarker?.cueId === cue.id) selectSliceMarker(null)
    placeCursor(landing(e.clientX, e.shiftKey))
  }
  const surfaceMove = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    const ms = landing(e.clientX, e.shiftKey)
    setHoverMs(ms)
    if (hold.current?.mode === 'cursor' && hold.current.pointerId === e.pointerId) placeCursor(ms)
  }
  const letGo = (e: ReactPointerEvent<HTMLElement>): void => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    // A hold of an end is over: the next one is a new edit, not the rest of this one.
    if (hold.current !== null && hold.current.mode !== 'cursor') endRegionDrag()
    hold.current = null
    setHolding(null)
  }

  // A hold that never gets its "up" (the window lost the pointer to another desk) is let go.
  useEffect(() => {
    const cancel = (): void => {
      if (hold.current !== null && hold.current.mode !== 'cursor') endRegionDrag()
      hold.current = null
      setHolding(null)
    }
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [endRegionDrag])

  // ── The two ends ──

  const edgeDown = (edge: 'start' | 'end') => (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || total <= 0) return
    e.stopPropagation()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus({ preventScroll: true })
    const rect = stage.current?.getBoundingClientRect()
    const lineX = (rect?.left ?? 0) + msToX(edge === 'start' ? startMs : endMs, sliceView)
    hold.current = { mode: edge, pointerId: e.pointerId, offsetPx: e.clientX - lineX, fromX: e.clientX, moved: false }
    setHolding(edge)
  }
  const edgeMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const current = hold.current
    if (current === null || current.mode === 'cursor' || current.pointerId !== e.pointerId) return
    // A press that does not travel moves nothing: an end that was only touched stays where it is.
    if (!current.moved && Math.abs(e.clientX - current.fromX) < 2) return
    current.moved = true
    // Every move of the hold is told to the store, which folds them into the one edit it opened.
    setRegionBoundary(cue.id, current.mode, Math.round(landing(e.clientX - current.offsetPx, e.shiftKey)), true)
  }
  const edgeKey = (edge: 'start' | 'end') => (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    const held = currentCue()
    if (held === null) return
    const step = (e.altKey ? NUDGE_ALT_MS : e.shiftKey ? NUDGE_SHIFT_MS : NUDGE_MS) * (e.key === 'ArrowLeft' ? -1 : 1)
    // The end of the file is already where it ends: nudged further, it would only be written down.
    if (edge === 'end' && held.endTime === null && step > 0) return
    setRegionBoundary(cue.id, edge, (edge === 'start' ? held.startTime : regionEndMs(held)) + step, true)
  }

  // ── Looking closer ──

  /** Where the eye already is: the cursor, or the playing cue, or the middle of the window. */
  const anchorMs = (): number => {
    if (cursorMs !== null) return cursorMs
    if (isPlaying) return playFraction * total
    return viewFromMs + spanMs / 2
  }

  // The wheel looks closer and further about the pointer; sideways, or with Shift, it moves
  // along the file. It is a listener of its own because React's are passive, and a wheel that
  // cannot be kept is the whole window zooming, or the page scrolling away, instead.
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e: WheelEvent): void => {
    const rect = stage.current?.getBoundingClientRect()
    if (rect === undefined || total <= 0 || spanMs <= 0) return
    const pinch = e.ctrlKey || e.metaKey
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY)
    if (!pinch && (sideways || e.shiftKey)) {
      // With the whole file in view there is nowhere to move to, and the wheel is the page's.
      if (!wave.canZoomOut) return
      e.preventDefault()
      wave.panBy(((sideways ? e.deltaX : e.deltaY) / rect.width) * spanMs)
      return
    }
    // A scroll of the page that carries the pointer over the drawing goes on being a scroll.
    const at = performance.now()
    if (!pinch && at - passingAt.current < SCROLL_PASSING_MS) { passingAt.current = at; return }
    // At an end of the ladder there is no closer or further, and a plain wheel is the page's again.
    if (e.deltaY < 0 ? !wave.canZoomIn : !wave.canZoomOut) {
      if (pinch) e.preventDefault()
      else passingAt.current = at
      return
    }
    e.preventDefault()
    if (at - wheelAt.current > 400) wheelSum.current = 0
    wheelSum.current += e.deltaY
    if (Math.abs(wheelSum.current) < WHEEL_STEP || at - wheelAt.current < WHEEL_REST_MS) return
    wave.zoomBy(wheelSum.current < 0 ? 1 : -1, msAt(e.clientX))
    wheelSum.current = 0
    wheelAt.current = at
  }
  useEffect(() => {
    const el = stage.current
    if (el === null) return
    const turn = (e: WheelEvent): void => wheel.current(e)
    el.addEventListener('wheel', turn, { passive: false })
    // Whatever scrolls the panel this sits in: while it is moving, the wheel is its own.
    let scroller: HTMLElement | null = el.parentElement
    while (scroller !== null && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const passing = (): void => { passingAt.current = performance.now() }
    scroller?.addEventListener('scroll', passing, { passive: true })
    return () => {
      el.removeEventListener('wheel', turn)
      scroller?.removeEventListener('scroll', passing)
    }
  }, [])

  // ── Slices ──

  /** Says what an edit of the slices did, under the drawing and to a screen reader, for a moment. */
  const announce = (text: string): void => {
    setSaid(text)
    saidSlices.current = undefined
    if (saidTimer.current !== null) clearTimeout(saidTimer.current)
    saidTimer.current = setTimeout(() => setSaid(''), SAID_SHOWN_MS)
  }
  useEffect(() => () => { if (saidTimer.current !== null) clearTimeout(saidTimer.current) }, [])
  // A sentence about a removal stands only while the slices are the ones the removal left.
  useEffect(() => {
    if (saidSlices.current !== undefined && cue.slices !== saidSlices.current) {
      saidSlices.current = undefined
      setSaid('')
    }
  }, [cue.slices])

  const focusGrip = (index: number): void => {
    requestAnimationFrame(() => host?.querySelector<HTMLElement>(`.rd-sw-grip[data-cut="${index}"]`)?.focus({ preventScroll: true }))
  }

  /**
   * Cuts at a file time, as one edit, and moves the cut onto the zero crossing beside it as
   * part of the same edit. The slice it lands in becomes two, and both play as it did.
   */
  const addCut = (ms: number): void => {
    const held = currentCue()
    if (held === null) return
    const fileMs = now.current.total
    const at = roundMarkerMs(ms)
    if (!canAddMarkerAt(held.slices, at, fileMs, AUDIO_MAX_SLICES - 1)) {
      announce((held.slices?.markers.length ?? 0) >= AUDIO_MAX_SLICES - 1
        ? `A sound can be cut in at most ${AUDIO_MAX_SLICES - 1} places.`
        : 'No cut there: it is too close to another one, or to an end of the file.')
      return
    }
    const next = addMarker(held.slices, at)
    const gesture = `add:${at}`
    setCueSlices(held.id, next, gesture)
    const index = next.markers.indexOf(at)
    selectSliceMarker({ cueId: held.id, index })
    focusGrip(index)
    void now.current.wave.refine(at).then(moved => {
      const later = currentCue()
      if (!later?.slices || moved === at || later.slices.markers[index] !== at) return
      setCueSlices(later.id, placeMarker(later.slices, index, moved, fileMs), gesture)
    }).finally(() => endSliceDrag())
  }

  /** Takes cut `index` out: the slices either side become one, and it is said which way that one plays. */
  const removeCut = (index: number, byHand = false): void => {
    const held = currentCue()
    if (held === null) return
    const removal = mergeOnDelete(slicesOf(held), index)
    if (removal === null) return
    setCueSlices(held.id, removal.slices)
    announce(joinedSaid(removal.kept, removal.dropped))
    // The sentence is about these slices: an undo, or the next edit, makes it yesterday's news.
    saidSlices.current = currentCue()?.slices ?? null
    const left = removal.slices.markers.length
    const next = Math.max(0, Math.min(index, left) - 1)
    // The keyboard goes on to the cut beside it; a hand that pressed the cross is holding nothing.
    selectSliceMarker(left === 0 || byHand ? null : { cueId: held.id, index: next })
    if (left > 0 && !byHand) focusGrip(next)
    else stage.current?.focus({ preventScroll: true })
  }

  /**
   * Where the music is in the slices, from a reading of its position: the engine's own report
   * of the slice and its pass when it gives one, and otherwise the slice the position is in,
   * with a pass counted at each move back inside it. A move back, or forward further than the
   * time since the last reading could carry it, is a jump, and is drawn.
   */
  const followSlices = (positionMs: number, reported: { index: number; pass: number } | null | undefined): void => {
    const playing = now.current.cue
    if (!slicesInUse(playing.slices)) {
      if (liveRef.current !== null) { liveRef.current = null; setLive(null) }
      return
    }
    const previous = liveRef.current
    if (previous !== null && previous.positionMs === positionMs) return
    // The engine's pieces are cut from the part it was sent, the silence it skips left out,
    // so its index is read against the same part.
    const sent = playRegion(playing, playing.trimSilence === true)
    const fromEngine = reported
      ? pieceFromEngine(playing.slices, sent.startMs, sent.endMs ?? (now.current.total || playing.duration), reported.index)
      : null
    const place: SlicePlace = reported && fromEngine !== null
      ? { piece: fromEngine, pass: Math.max(1, reported.pass) }
      : placeFromPosition(playing.slices, positionMs, previous)
    const at = performance.now()
    if (previous !== null && isJump(previous.positionMs, positionMs, at - previous.at, playing.playbackRate)) {
      const id = ++jumpId.current
      setJumps(current => [...current.slice(-3), { id, fromMs: previous.positionMs, toMs: positionMs }])
      setJumpCount(count => count + 1)
      setTimeout(() => setJumps(current => current.filter(jump => jump.id !== id)), JUMP_SHOWN_MS)
    }
    liveRef.current = { place, positionMs, at }
    setLive(current => current !== null && current.place.piece === place.piece && current.place.pass === place.pass ? current : { place, positionMs })
  }
  const follow = useRef(followSlices)
  follow.current = followSlices

  // The playhead, while the cue plays: the engine's last reported position, read every frame.
  useEffect(() => {
    if (!isPlaying) {
      const { cue: resting, total: length } = now.current
      setPlayFraction(length > 0 ? resting.startTime / length : 0)
      liveRef.current = null
      setLive(null)
      setJumps([])
      return
    }
    let frame = 0
    const tick = (): void => {
      const progress = audioEngine.getProgress(cue.id)
      if (progress) {
        setPlayFraction(progress.fraction)
        follow.current(progress.elapsedMs, progress.slice)
        // A window the music has walked out of is a window on nothing: it follows the playhead.
        const { wave: file, total: length } = now.current
        const atMs = progress.fraction * length
        if (file.spanMs < length && (atMs < file.viewFromMs || atMs > file.viewFromMs + file.spanMs)) file.panTo(atMs - file.spanMs / 2)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isPlaying, cue.id])

  // ── Keys, with the drawing focused ──

  const zoomStep = (step: number): void => { wave.zoomBy(step, anchorMs()) }

  const keyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    const el = e.target as HTMLElement
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.closest('.rd-tok-pop') !== null) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const mine = (): void => { e.preventDefault(); e.stopPropagation() }
    if (e.key === 'm' || e.key === 'M') {
      // The drawing's own key: kept from the window, where a cue's own key could be M.
      mine()
      // On the music while it plays, on the cursor while it does not.
      const at = isPlaying ? audioEngine.getProgress(cue.id)?.elapsedMs ?? cursorMs : cursorMs
      if (at === null) announce('Press on the waveform first, then M cuts there.')
      else addCut(at)
    } else if (e.key === '+' || e.key === '=') {
      mine()
      zoomStep(1)
    } else if (e.key === '-' || e.key === '_') {
      mine()
      zoomStep(-1)
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && el === stage.current) {
      const marker = useStore.getState().selectedSliceMarker
      if (marker !== null && marker.cueId === cue.id) { mine(); removeCut(marker.index) }
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && el === stage.current && wave.canZoomOut) {
      mine()
      wave.panBy((e.key === 'ArrowLeft' ? -1 : 1) * spanMs * (e.shiftKey ? 0.5 : 0.125))
    }
  }

  const doubleClick = (e: ReactMouseEvent<HTMLCanvasElement>): void => {
    if (total <= 0) return
    // The first press of the pair put the cursor on the note; the cut goes where it is.
    addCut(cursorMs ?? landing(e.clientX, e.shiftKey))
  }

  // The slices are redrawn when they or the window change, not on every frame of the playhead,
  // so what they are handed is stable: the handlers through a ref that always holds the latest.
  const handlers = useRef({ refine: wave.refine, remove: removeCut })
  handlers.current = { refine: wave.refine, remove: removeCut }
  const refine = useCallback((ms: number) => handlers.current.refine(ms), [])
  const remove = useCallback((index: number, byHand?: boolean) => handlers.current.remove(index, byHand), [])

  // A reveal from the sentence (its first cut, or a slice found in its list) brings the
  // drawing into view, the keyboard to it, and the cut that was chosen into the window.
  useEffect(() => {
    if (waveformReveal <= revealHandled) return
    revealHandled = waveformReveal
    host?.scrollIntoView({ block: 'nearest' })
    const marker = useStore.getState().selectedSliceMarker
    const markers = cue.slices?.markers ?? []
    if (marker !== null && marker.cueId === cue.id && marker.index < markers.length) {
      const at = markers[marker.index]
      if (at < viewFromMs || at > viewFromMs + spanMs) wave.panTo(at - spanMs / 2)
      pendingGrip.current = marker.index
    } else {
      pendingGrip.current = null
      requestAnimationFrame(() => stage.current?.focus({ preventScroll: true }))
    }
  }, [waveformReveal, host])
  // The grip a reveal asked for, focused once it is drawn.
  useEffect(() => {
    const index = pendingGrip.current
    if (index === null) return
    const grip = host?.querySelector<HTMLElement>(`.rd-sw-grip[data-cut="${index}"]`)
    if (!grip) return
    pendingGrip.current = null
    grip.focus({ preventScroll: true })
  })

  // ── What is said and offered under the drawing ──

  const atMs = isPlaying ? playFraction * total : hoverMs ?? cursorMs
  const time = (ms: number): string => wave.zoom > 1 ? formatMarkerTime(ms) : clock(ms)
  // A file at another rate than the output plays as it should; it is said so two rigs can be compared.
  const engineRate = info?.sampleRate ?? 0
  const notes = [
    wave.peaks?.sampled === true ? 'Drawn from samples of the file, as a long one is: its shape, without reading all of it.' : null,
    file.rate > 0 && engineRate > 0 && file.rate !== engineRate ? `${formatSampleRate(file.rate)} file, played at ${formatSampleRate(engineRate)}.` : null
  ].filter(note => note !== null).join(' ')

  const inPart = cursorMs !== null && cursorMs > startMs && cursorMs < regionEndMs(cue)
  const nearMs = Math.max(ZERO_CROSSING_REACH_MS, size.width > 0 ? (CUT_NEAR_PX / size.width) * spanMs : 0)
  const canCut = inPart && cursorMs !== null && canAddMarkerAt(cue.slices, roundMarkerMs(cursorMs), total, AUDIO_MAX_SLICES - 1) &&
    (cue.slices?.markers ?? []).every(marker => Math.abs(marker - cursorMs) > nearMs)
  const acts = hasPatches || inPart

  const edge = (which: 'start' | 'end') => {
    const ms = which === 'start' ? startMs : endMs
    if (!inSliceView(ms, sliceView)) return null
    const x = msToX(ms, sliceView)
    const moved = which === 'start' ? cue.startTime > 0 : cue.endTime !== null && cue.endTime < total - 1
    return (
      <div
        className="rd-sw-edge" data-edge={which} data-held={holding === which} data-moved={moved}
        data-flip={which === 'start' ? x > size.width - 84 : x < 84}
        style={{ left: x }} role="slider" tabIndex={0}
        aria-label={which === 'start' ? 'Where it starts' : 'Where it ends'} aria-orientation="horizontal"
        aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(ms)} aria-valuetext={clock(ms)}
        title={which === 'start' ? 'Hold and move to start further in' : 'Hold and move to end sooner'}
        onPointerDown={edgeDown(which)} onPointerMove={edgeMove} onPointerUp={letGo} onPointerCancel={letGo}
        onKeyDown={edgeKey(which)} onKeyUp={() => endRegionDrag()} onDoubleClick={e => e.stopPropagation()}
      >
        <i />
        <span className="rd-sw-edge-time">{clock(ms)}</span>
      </div>
    )
  }

  const drawn = wave.peaks !== null || wave.whole !== null
  // A file that cannot be played says so in its own line under this, and there is nothing of
  // it to work on: the drawing folds down to a line. One that plays but cannot be drawn has
  // only this place to say so, and its ends can still be moved.
  const gone = !drawn && !wave.loading && file.fault !== null
  const blank = drawn || gone ? null : wave.loading ? 'Reading the file…' : 'This file could not be read to draw it.'

  return (
    <div className="rd-sw" ref={setHost} onKeyDown={keyDown} onDragStart={e => e.preventDefault()}>
      <div
        ref={stage} className="rd-sw-stage" tabIndex={0}
        data-zoom={wave.zoom} data-from={Math.round(viewFromMs)} data-cuts={cue.slices?.markers.length ?? 0} data-onsets={onsets.length}
        data-holding={holding ?? undefined} data-jumps={jumpCount} data-drawn={drawn} data-gone={gone}
        aria-label={`The waveform of ${cue.name || 'this sound'}. Plus and minus look closer and further, M cuts at the cursor`}
        aria-keyshortcuts="M + -"
      >
        <canvas
          ref={canvas} className="rd-sw-canvas"
          width={Math.max(1, Math.floor(size.width * DPR))} height={Math.max(1, Math.floor(size.height * DPR))}
          onPointerDown={surfaceDown} onPointerMove={surfaceMove} onPointerUp={letGo} onPointerCancel={letGo}
          onPointerLeave={() => { if (hold.current === null) setHoverMs(null) }}
          onDoubleClick={doubleClick}
        />
        {total > 0 && size.width > 0 && !gone && (
          <>
            {edge('start')}
            {edge('end')}
            <Slices cue={cue} fileMs={total} view={sliceView} onsets={onsets} live={live} jumps={jumps} release={release} host={host} refine={refine} remove={remove} />
          </>
        )}
        {blank !== null && <span className="rd-sw-blank">{blank}</span>}
      </div>
      {wave.canZoomOut && total > 0 && (
        <Strip total={total} fromMs={viewFromMs} spanMs={spanMs} partFromMs={startMs} partToMs={endMs} onPan={wave.panTo} />
      )}
      <div className="rd-sw-bar">
        <span className="rd-sw-time" title={notes === '' ? undefined : notes}>
          {total > 0 && <>{atMs !== null && <><b>{time(atMs)}</b> of </>}{clock(total)}</>}
        </span>
        <span className="rd-sw-zoom" hidden={gone}>
          <button className="rd-sw-zoom-btn" data-zoom="out" disabled={!wave.canZoomOut} title="Look at more of the file" aria-label="Look at more of the file" onClick={() => zoomStep(-1)}><ZoomGlyph out /></button>
          <button className="rd-sw-zoom-btn" data-zoom="in" disabled={!wave.canZoomIn} title="Look closer" aria-label="Look closer" onClick={() => zoomStep(1)}><ZoomGlyph /></button>
        </span>
        {acts && (
          <div className="rd-sw-acts">
            <Listen cue={cue} />
            {canCut && cursorMs !== null && (
              <button className="rd-sw-btn" data-act="cut" title="Cut the sound here into slices, which can each play their own way" onClick={() => addCut(cursorMs)}>Cut here</button>
            )}
            {inPart && cursorMs !== null && (
              <button className="rd-sw-btn" data-act="split" title="Make this cue two: one up to here, one from here on" onClick={() => splitAudioCueAt(cue.id, cursorMs)}>Make two cues here</button>
            )}
          </div>
        )}
        <p className="rd-sw-said" role="status" aria-live="polite">{said}</p>
      </div>
    </div>
  )
}

export function Wave({ cue, file }: { cue: AudioCue; file: FileFacts }) {
  // A different cue is a different drawing: its window, its cursor and its hold start again.
  return <Instrument label="The sound file"><WaveBody key={cue.id} cue={cue} file={file} /></Instrument>
}

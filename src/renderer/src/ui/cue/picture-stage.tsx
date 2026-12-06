import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useStore } from '../../store'
import { useOutputState } from '../../hooks/useOutputs'
import {
  DEFAULT_OUTPUT_SIZE, GEOMETRY_LIMITS, mediaUrl, outputFor,
  type FitMode, type TextCue, type VisualCrop, type VisualCue
} from '../../../../shared/visual'
import { applyAffine, gridCentre, placeLayer, safeCrop, textGeometry, type Size } from '../../../../shared/visualGeometry'
import { drawText } from '../../output/sources'
import { Instrument } from './parts'
import { fileTime } from './picture-bits'
import './picture.css'

// A small picture of the screen, with the cue's picture on it where it will sit. The picture
// is dragged to move it, by a corner to size it, by the knob above it to turn it; with the
// crop on, its edges are dragged in over the whole of the file. A picture that moves has a
// frame for each place it stops, and the one that is being changed carries the picture.

/** Where a picture is: what a cue's own geometry, a stop of its move, or a fade's move says. */
export interface Spot {
  x: number
  y: number
  scale: number
  rotation: number
  crop: VisualCrop
}

export interface StageFrame {
  /** What the frame is called on its tab and its outline: "Start", "3s". */
  label: string
  spot: Spot
}

/** The output keeps text this share of its height in from the edges (output/stage.ts). */
const TEXT_MARGIN = 0.05
/** Room round the screen, so a picture that hangs off it can still be held. */
const ROOM = 20

const clamp = (value: number, [min, max]: readonly [number, number]): number => Math.min(max, Math.max(min, value))
const round = (value: number, places: number): number => { const k = 10 ** places; return Math.round(value * k) / k }

interface Box { cx: number; cy: number; w: number; h: number; turn: number }

/** The screen a cue's picture goes to, at the size it is drawn at. */
function useScreen(cue: VisualCue): Size {
  const outputs = useStore(s => s.videoOutputs)
  const output = outputFor(outputs, cue.outputId)
  const status = useOutputState(s => output === null ? undefined : s.statuses[output.id])
  if (status?.open === true && status.width > 0 && status.height > 0) return { width: status.width, height: status.height }
  return output === null ? DEFAULT_OUTPUT_SIZE : { width: output.width, height: output.height }
}

export function Stage({ cue, fit, frames, active, onActive, onSpot, cropping, foot }: {
  cue: VisualCue
  fit: FitMode
  /** The places the picture stops, the first being where it starts. */
  frames: StageFrame[]
  active: number
  onActive: (index: number) => void
  onSpot: (index: number, patch: Partial<Spot>) => void
  /** Whether the edges are being dragged in over the whole file. */
  cropping: boolean
  /** What stands under the picture, given what the file turned out to be once it is read. */
  foot?: (said: string | null) => ReactNode
}) {
  const screen = useScreen(cue)
  const syncDuration = useStore(s => s.syncCueDuration)
  const view = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [wide, setWide] = useState(0)
  const [seen, setSeen] = useState<Size | null>(null)
  const [fault, setFault] = useState(false)

  useLayoutEffect(() => {
    const el = view.current
    if (el === null) return
    const measure = (): void => setWide(el.getBoundingClientRect().width)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [cropping])

  const filePath = cue.type === 'video' || cue.type === 'image' ? cue.filePath : ''
  useEffect(() => { setSeen(null); setFault(false) }, [cue.id, filePath])

  // CSS pixels to one pixel of the screen.
  const k = wide > 0 ? wide / screen.width : 0
  const text = cue.type === 'text' ? cue as TextCue : null

  // Text is drawn by the function the screen itself draws it with, at the stage's own scale,
  // so what is seen here is what goes up.
  useLayoutEffect(() => {
    if (text === null || canvas.current === null || k <= 0) return
    const s = k * (window.devicePixelRatio || 1)
    drawText(canvas.current, { text: text.text, fontFamily: text.fontFamily, fontSize: text.fontSize * s, color: text.color, bold: text.bold, italic: text.italic, position: text.position })
    const size = { width: canvas.current.width / s, height: canvas.current.height / s }
    setSeen(was => was !== null && Math.abs(was.width - size.width) < 0.5 && Math.abs(was.height - size.height) < 0.5 ? was : size)
  }, [text?.text, text?.fontFamily, text?.fontSize, text?.color, text?.bold, text?.italic, text?.position, k, cropping])

  // What is placed: the file's own size once it is known, else the screen's shape.
  const media: Size = seen ?? screen
  const boxOf = (spot: Spot): Box => {
    const geometry = { fit, ...spot }
    const placed = text === null
      ? placeLayer(geometry, media, screen)
      : placeLayer(textGeometry(geometry), media, screen, gridCentre(text.position, media, screen, screen.height * TEXT_MARGIN))
    const centre = applyAffine(placed.transform, 0.5, 0.5)
    return { cx: centre.x, cy: centre.y, w: placed.size.width, h: placed.size.height, turn: clamp(spot.rotation, GEOMETRY_LIMITS.rotation) }
  }
  const at = Math.min(active, frames.length - 1)
  const spot = frames[at].spot
  const box = boxOf(spot)
  const crop = text === null ? safeCrop(spot.crop) : { top: 0, right: 0, bottom: 0, left: 0 }

  // ── Dragging ──
  const hold = (event: ReactPointerEvent<HTMLElement>, move: (dx: number, dy: number, now: PointerEvent) => void): void => {
    if (event.button !== 0) return
    event.preventDefault(); event.stopPropagation()
    const startX = event.clientX, startY = event.clientY
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    const moved = (now: PointerEvent): void => move(now.clientX - startX, now.clientY - startY, now)
    const up = (): void => { target.removeEventListener('pointermove', moved); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up) }
    target.addEventListener('pointermove', moved)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }
  /** The middle of the picture, in the window. */
  const centre = (): { x: number; y: number } => {
    const rect = view.current!.getBoundingClientRect()
    return { x: rect.left + box.cx * k, y: rect.top + box.cy * k }
  }
  const snap = (value: number, to: number, within: number): number => Math.abs(value - to) < within ? to : value

  const move = (event: ReactPointerEvent<HTMLElement>): void => {
    const from = spot
    hold(event, (dx, dy) => onSpot(at, {
      x: round(snap(clamp(from.x + dx / (k * screen.width), GEOMETRY_LIMITS.offset), 0, 0.012), 3),
      y: round(snap(clamp(from.y + dy / (k * screen.height), GEOMETRY_LIMITS.offset), 0, 0.012), 3)
    }))
  }
  const size = (event: ReactPointerEvent<HTMLElement>): void => {
    const from = spot.scale, mid = centre()
    const reach = Math.max(4, Math.hypot(event.clientX - mid.x, event.clientY - mid.y))
    hold(event, (_dx, _dy, now) => onSpot(at, {
      scale: round(snap(clamp(from * Math.hypot(now.clientX - mid.x, now.clientY - mid.y) / reach, GEOMETRY_LIMITS.scale), 1, 0.025), 3)
    }))
  }
  const turn = (event: ReactPointerEvent<HTMLElement>): void => {
    const mid = centre()
    hold(event, (_dx, _dy, now) => {
      let degrees = Math.atan2(now.clientY - mid.y, now.clientX - mid.x) * 180 / Math.PI + 90
      if (degrees > 180) degrees -= 360
      const nearest = Math.round(degrees / 45) * 45
      onSpot(at, { rotation: round(Math.abs(degrees - nearest) < 4 ? nearest : degrees, 1) })
    })
  }
  const nudge = (event: KeyboardEvent<HTMLElement>): void => {
    const step = event.shiftKey ? 0.05 : 0.005
    const by = event.key === 'ArrowLeft' ? [-step, 0] : event.key === 'ArrowRight' ? [step, 0] : event.key === 'ArrowUp' ? [0, -step] : event.key === 'ArrowDown' ? [0, step] : null
    if (by === null) return
    event.preventDefault(); event.stopPropagation()
    onSpot(at, { x: round(clamp(spot.x + by[0], GEOMETRY_LIMITS.offset), 3), y: round(clamp(spot.y + by[1], GEOMETRY_LIMITS.offset), 3) })
  }

  // ── The picture itself ──
  const src = filePath === '' ? null : mediaUrl(filePath)
  const picture: ReactNode = text !== null
    ? <canvas ref={canvas} className="rd-pc-media" />
    : cue.type === 'video' && src !== null ? (
      <video
        key={src} src={src} muted preload="metadata" className="rd-pc-media"
        onLoadedMetadata={event => {
          const video = event.currentTarget
          if (video.videoWidth > 0) setSeen({ width: video.videoWidth, height: video.videoHeight })
          // The file's length is measured as it is read, as a sound's is.
          if (Number.isFinite(video.duration) && video.duration > 0) syncDuration(cue.id, Math.round(video.duration * 1000))
          // The first frame, not a black one: a hair past the start.
          video.currentTime = Math.min(0.05, video.duration / 2)
        }}
        onError={() => setFault(true)}
      />
    ) : cue.type === 'image' && src !== null ? (
      <img
        key={src} src={src} alt="" draggable={false} className="rd-pc-media"
        onLoad={event => setSeen({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        onError={() => setFault(true)}
      />
    ) : <span className="rd-pc-none">{cue.type === 'camera' ? 'Live camera' : cue.type === 'video' ? 'No video yet' : 'No picture yet'}</span>

  const stageStyle: CSSProperties = { aspectRatio: `${screen.width} / ${screen.height}`, width: `min(100%, ${Math.round(236 * screen.width / screen.height)}px)` }
  const said = fault ? 'This file cannot be shown. It is missing, or it is not a kind this app plays.' : null
  // What the file turned out to be, once it has been read.
  const facts = seen === null || text !== null || fault ? null
    : `${seen.width} × ${seen.height}${cue.type === 'video' && cue.duration > 0 ? `, ${fileTime(cue.duration)} long` : ''}`

  if (cropping && text === null) {
    return (
      <Instrument label="The picture, to crop">
        <div className="rd-pc-stage" data-crop="true">
          <CropView media={media} crop={crop} onCrop={next => onSpot(at, { crop: next })} hold={hold}>{picture}</CropView>
        </div>
        {foot?.(facts)}
      </Instrument>
    )
  }

  const place = (b: Box): CSSProperties => ({ left: b.cx * k, top: b.cy * k, width: b.w * k, height: b.h * k, transform: `translate(-50%, -50%) rotate(${b.turn}deg)` })
  const inner: CSSProperties = {
    width: `${100 / (1 - crop.left - crop.right)}%`, height: `${100 / (1 - crop.top - crop.bottom)}%`,
    left: `${-100 * crop.left / (1 - crop.left - crop.right)}%`, top: `${-100 * crop.top / (1 - crop.top - crop.bottom)}%`
  }
  // A handle is kept where it can be reached, however far off the screen its corner is.
  const reach = (value: number, limit: number): number => Math.min(limit + ROOM - 7, Math.max(7 - ROOM, value))
  const corner = (u: number, v: number): CSSProperties => {
    const radians = box.turn * Math.PI / 180
    const dx = (u - 0.5) * box.w * k, dy = (v - 0.5) * box.h * k
    return {
      left: reach(box.cx * k + dx * Math.cos(radians) - dy * Math.sin(radians), wide),
      top: reach(box.cy * k + dx * Math.sin(radians) + dy * Math.cos(radians), wide * screen.height / screen.width)
    }
  }
  const knob = ((): CSSProperties => {
    const radians = box.turn * Math.PI / 180
    const out = box.h * k / 2 + 16
    return { left: reach(box.cx * k + out * Math.sin(radians), wide), top: reach(box.cy * k - out * Math.cos(radians), wide * screen.height / screen.width) }
  })()

  return (
    <Instrument label="Where it sits on the screen">
      <div className="rd-pc-stage">
        <div className="rd-pc-screen" ref={view} style={stageStyle}>
          {k > 0 && (
            <>
              <div className="rd-pc-clip">
                <div className="rd-pc-pic" style={{ ...place(box), opacity: 0.25 + 0.75 * cue.opacity }}>
                  <div className="rd-pc-pic-in" style={inner}>{picture}</div>
                </div>
              </div>
              {frames.map((frame, index) => index === at ? null : (
                <button key={index} className="rd-pc-ghost" style={place(boxOf(frame.spot))} title={`Change where it is at ${frame.label.toLowerCase()}`} onClick={() => onActive(index)}>
                  <span>{frame.label}</span>
                </button>
              ))}
              <div
                className="rd-pc-frame" style={place(box)} tabIndex={0} role="group"
                aria-label="The picture. Drag it to move it, or use the arrow keys."
                onPointerDown={move} onKeyDown={nudge}
              />
              {[[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => (
                <i key={`${u}${v}`} className="rd-pc-handle" style={corner(u, v)} title="Drag to change its size" onPointerDown={size} />
              ))}
              <i className="rd-pc-handle rd-pc-knob" style={knob} title="Drag to turn it" onPointerDown={turn} />
            </>
          )}
        </div>
        {said !== null && <p className="rd-pc-said">{said}</p>}
      </div>
      {foot?.(facts)}
    </Instrument>
  )
}

/** The whole of the file, with the part that is kept: its edges are dragged in. */
function CropView({ media, crop, onCrop, hold, children }: {
  media: Size
  crop: VisualCrop
  onCrop: (crop: VisualCrop) => void
  hold: (event: ReactPointerEvent<HTMLElement>, move: (dx: number, dy: number, now: PointerEvent) => void) => void
  children: ReactNode
}) {
  const whole = useRef<HTMLDivElement>(null)
  const [, max] = GEOMETRY_LIMITS.crop
  const drag = (edges: Array<keyof VisualCrop>) => (event: ReactPointerEvent<HTMLElement>): void => {
    const rect = whole.current!.getBoundingClientRect()
    const from = crop
    hold(event, (dx, dy) => {
      const across = dx / rect.width, down = dy / rect.height
      const next = { ...from }
      if (edges.length === 4) {
        // The kept part is moved whole: what one edge gives, the other takes.
        const x = Math.min(from.right, Math.max(-from.left, across)), y = Math.min(from.bottom, Math.max(-from.top, down))
        next.left = from.left + x; next.right = from.right - x; next.top = from.top + y; next.bottom = from.bottom - y
      } else {
        for (const edge of edges) {
          const other = edge === 'left' ? from.right : edge === 'right' ? from.left : edge === 'top' ? from.bottom : from.top
          const by = edge === 'left' ? across : edge === 'right' ? -across : edge === 'top' ? down : -down
          next[edge] = Math.min(max - other, Math.max(0, from[edge] + by))
        }
      }
      onCrop({ top: round(next.top, 3), right: round(next.right, 3), bottom: round(next.bottom, 3), left: round(next.left, 3) })
    })
  }
  const kept: CSSProperties = { left: `${crop.left * 100}%`, top: `${crop.top * 100}%`, right: `${crop.right * 100}%`, bottom: `${crop.bottom * 100}%` }
  return (
    <div className="rd-pc-whole" ref={whole} style={{ aspectRatio: `${media.width} / ${media.height}`, width: `min(100%, ${Math.round(236 * media.width / media.height)}px)` }}>
      {children}
      <div className="rd-pc-shade"><i style={kept} /></div>
      <div className="rd-pc-kept" style={kept} onPointerDown={drag(['top', 'right', 'bottom', 'left'])} title="Drag to move the part that is kept">
        <i data-edge="top" onPointerDown={drag(['top'])} />
        <i data-edge="right" onPointerDown={drag(['right'])} />
        <i data-edge="bottom" onPointerDown={drag(['bottom'])} />
        <i data-edge="left" onPointerDown={drag(['left'])} />
        <i data-edge="top-left" onPointerDown={drag(['top', 'left'])} />
        <i data-edge="top-right" onPointerDown={drag(['top', 'right'])} />
        <i data-edge="bottom-right" onPointerDown={drag(['bottom', 'right'])} />
        <i data-edge="bottom-left" onPointerDown={drag(['bottom', 'left'])} />
      </div>
    </div>
  )
}

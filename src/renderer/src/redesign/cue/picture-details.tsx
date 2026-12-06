import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useStore } from '../../store'
import { useOutputState } from '../../hooks/useOutputs'
import type { Cue } from '../../../../shared/cue'
import {
  FIT_MODES, GEOMETRY_LIMITS, GRID_POSITIONS, defaultGeometry,
  type CameraCue, type FitMode, type GridPosition, type TextCue, type VideoCue, type VisualCrop, type VisualCue, type VisualGeometry
} from '../../../../shared/visual'
import { BLEND_MODES, blendOf, type BlendMode } from '../../../../shared/visualBlend'
import {
  KEYFRAME_EASINGS, MAX_KEYFRAMES, keyframeAt, keyframesEndMs, normalizeKeyframes,
  type GeometryKeyframe, type KeyframeEasing
} from '../../../../shared/visualKeyframes'
import { cameraSourceProblem, isRtsp } from '../../../../shared/camera'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import { visualCues } from '../../engine/visualCues'
import { Ico } from '../icons'
import { Num, percent, Pick, seconds, useWords } from '../words'
import { Adder, Line, Lines, type Offer } from './parts'
import { asPercent, Drop, fileTime, Slide, tenth, useKept } from './picture-bits'
import { Stage, type Spot, type StageFrame } from './picture-stage'
import { Hear, soundParts, useSoundFacts } from './picture-sound'

// What a cue that is seen on a screen has beyond its main sentence: a picture of the screen
// with the cue's picture on it, to be dragged into place, then a sentence for each thing the
// cue also does, and a quiet row of the ones it could.

type Tok = (id: string, label: ReactNode, editor: ReactNode, add?: boolean) => ReactNode

const FIT_SAID: Record<FitMode, string> = {
  fit: 'fits inside',
  fill: 'fills',
  stretch: 'is stretched over',
  native: 'keeps its own size on'
}
const FIT_OFFER: Record<FitMode, string> = {
  fit: 'fits inside: all of it, with bars',
  fill: 'fills: no bars, the overspill cut off',
  stretch: 'is stretched to the screen’s shape',
  native: 'keeps its own size, dot for dot'
}

const BLEND_SAID: Record<BlendMode, string> = {
  normal: 'laid straight over it',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color-dodge': 'colour dodge',
  'color-burn': 'colour burn',
  'hard-light': 'hard light',
  'soft-light': 'soft light',
  difference: 'difference',
  exclusion: 'exclusion',
  add: 'add',
  subtract: 'subtract'
}

const EASING_SAID: Record<KeyframeEasing, string> = {
  linear: 'steadily',
  'ease-in': 'starting slowly',
  'ease-out': 'slowing to a stop',
  'ease-in-out': 'gently',
  hold: 'in one jump'
}

const PLACE_SAID: Record<GridPosition, string> = {
  'top-left': 'top left', top: 'at the top', 'top-right': 'top right',
  left: 'on the left', center: 'in the middle', right: 'on the right',
  'bottom-left': 'bottom left', bottom: 'at the bottom', 'bottom-right': 'bottom right'
}

const FONTS = ['IBM Plex Sans', 'IBM Plex Mono', 'Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Impact']

const INKS: Array<{ name: string; hex: string }> = [
  { name: 'white', hex: '#ffffff' }, { name: 'cream', hex: '#ffe9c4' }, { name: 'yellow', hex: '#ffd60a' },
  { name: 'orange', hex: '#ff8a1f' }, { name: 'red', hex: '#ff3b30' }, { name: 'pink', hex: '#ff5fa2' },
  { name: 'green', hex: '#34c759' }, { name: 'cyan', hex: '#32d5ff' }, { name: 'blue', hex: '#3b6cff' },
  { name: 'grey', hex: '#8e8e93' }, { name: 'black', hex: '#000000' }
]

const EDGES = ['top', 'right', 'bottom', 'left'] as const
const noCrop = (crop: VisualCrop): boolean => EDGES.every(edge => crop[edge] === 0)
const sameCrop = (a: VisualCrop, b: VisualCrop): boolean => EDGES.every(edge => a[edge] === b[edge])
const across = (x: number): string => x === 0 ? 'centred' : `${asPercent(Math.abs(x))}% ${x > 0 ? 'right' : 'left'}`
const down = (y: number): string => y === 0 ? 'level' : `${asPercent(Math.abs(y))}% ${y > 0 ? 'down' : 'up'}`
const cropSaid = (crop: VisualCrop): string => {
  const cut = EDGES.filter(edge => crop[edge] > 0).map(edge => `${asPercent(crop[edge])}% off the ${edge}`)
  return cut.length === 0 ? 'nothing cut off' : cut.length === 1 ? cut[0] : `${cut.slice(0, -1).join(', ')} and ${cut[cut.length - 1]}`
}

/**
 * The words for where a picture is: its size, how far from the middle, its turn and what is
 * cut off it. `shown` says which of them are in the sentence; the rest wait behind the plus.
 */
function placeWords(id: string, spot: Spot, write: (patch: Partial<Spot>) => void, tok: Tok, shown: { size: boolean; where: boolean; turn: boolean; crop: boolean }, from: string): ReactNode[] {
  const [scaleMin, scaleMax] = GEOMETRY_LIMITS.scale
  const [offsetMin, offsetMax] = GEOMETRY_LIMITS.offset
  const words: ReactNode[] = []
  if (shown.size) words.push(<>at {tok(`${id}scale`, `${asPercent(spot.scale)}%`,
    <Num value={asPercent(spot.scale)} unit="% of that size" min={scaleMin * 100} max={scaleMax * 100} step={1} onChange={value => write({ scale: value / 100 })} />)} size</>)
  if (shown.where) words.push(<>
    {tok(`${id}x`, across(spot.x), <Num value={asPercent(spot.x)} unit="% to the right" min={offsetMin * 100} max={offsetMax * 100} step={1} onChange={value => write({ x: value / 100 })} />)}
    {' '}and {tok(`${id}y`, down(spot.y), <Num value={asPercent(spot.y)} unit="% down" min={offsetMin * 100} max={offsetMax * 100} step={1} onChange={value => write({ y: value / 100 })} />)}
    {' '}{from}
  </>)
  if (shown.turn) words.push(<>turned {tok(`${id}turn`, `${tenth(spot.rotation)}°`,
    <Num value={tenth(spot.rotation)} unit="° clockwise" min={GEOMETRY_LIMITS.rotation[0]} max={GEOMETRY_LIMITS.rotation[1]} step={1} onChange={value => write({ rotation: value })} />)}</>)
  if (shown.crop) words.push(<>with {tok(`${id}crop`, cropSaid(spot.crop), (
    <span className="rd-pc-crop">
      {EDGES.map(edge => (
        <label key={edge}>
          <span>off the {edge}</span>
          <span className="rd-num-edit">
            <input
              type="number" min={0} max={GEOMETRY_LIMITS.crop[1] * 100} step={1} value={asPercent(spot.crop[edge])}
              onChange={e => { const value = Number(e.currentTarget.value); if (Number.isFinite(value)) write({ crop: { ...spot.crop, [edge]: Math.min(GEOMETRY_LIMITS.crop[1], Math.max(0, value / 100)) } }) }}
            />%
          </span>
        </label>
      ))}
    </span>
  ))}</>)
  return words
}

/** A list said as a sentence says one: commas between. */
const listed = (parts: ReactNode[]): ReactNode => parts.map((part, index) => <span key={index}>{index > 0 && ', '}{part}</span>)

/** Whether the runner has the cue's picture up, and whether it is paused. */
function usePictureState(cueId: string): { showing: boolean; paused: boolean } {
  const showing = useSyncExternalStore(listener => visualCues.subscribe(listener), () => visualCues.isShowing(cueId))
  const paused = useSyncExternalStore(listener => visualCues.subscribe(listener), () => visualCues.isPaused(cueId))
  return { showing, paused }
}

/** A running video's own controls: hold it, and move about in it. */
function Transport({ cue }: { cue: VideoCue }) {
  const { showing, paused } = usePictureState(cue.id)
  const [position, setPosition] = useState<number | null>(null)
  useEffect(() => {
    if (!showing) { setPosition(null); return }
    const timer = setInterval(() => setPosition(visualCues.position(cue.id, audioEngine.nowMs())?.positionMs ?? null), 200)
    return () => clearInterval(timer)
  }, [showing, cue.id])
  const end = cue.endTime ?? (cue.duration > 0 ? cue.duration : null)
  return (
    <div className="rd-pc-foot rd-pc-live">
      <button className="rd-pc-chip" data-on={paused} disabled={!showing} onClick={() => { if (paused) cueEngine.resumeCue(cue.id); else cueEngine.pauseCue(cue.id) }}>
        {paused ? 'Carry on' : 'Hold'}
      </button>
      {end !== null && (
        <input
          type="range" className="rd-pc-seek" aria-label="Where the video is" min={cue.startTime} max={end} step={100} disabled={!showing}
          value={position ?? cue.startTime} onChange={e => cueEngine.seekCue(cue.id, Number(e.currentTarget.value))}
        />
      )}
      <span className="rd-pc-facts">{position === null ? '' : fileTime(position)}</span>
    </div>
  )
}

export function PictureDetails({ cue }: { cue: VisualCue }) {
  const update = useStore(s => s.updateCue)
  const showDefault = useStore(s => s.pictures.stopOnNextGo)
  const running = useStore(s => s.running.has(cue.id))
  const { open, setOpen, tok } = useWords(cue.id)
  const [active, setActive] = useState(0)
  const [cropping, setCropping] = useState(false)
  const kept = useKept()
  const facts = useSoundFacts(cue.type === 'video' ? cue : null)

  const set = (patch: Partial<VisualCue> & Record<string, unknown>): void => update(cue.id, patch as Partial<Cue>)
  const geometry = cue.geometry
  const setGeometry = (patch: Partial<VisualGeometry>): void => set({ geometry: { ...geometry, ...patch } })
  const isText = cue.type === 'text'

  // ── Where it sits, and where it moves to ──
  const keyframes = normalizeKeyframes(cue.keyframes, geometry)
  const writeKeyframes = (next: GeometryKeyframe[]): void => {
    const normalized = normalizeKeyframes(next, geometry)
    set({ keyframes: normalized.length === 0 ? undefined : normalized })
  }
  const changeKeyframe = (index: number, patch: Partial<GeometryKeyframe>): void =>
    writeKeyframes(keyframes.map((keyframe, i) => i === index ? { ...keyframe, ...patch } : keyframe))
  const addKeyframe = (): void => {
    // A second after the last one, where the picture would be then: a move starts from rest.
    const at = keyframes.length === 0 ? 1000 : keyframesEndMs(keyframes) + 1000
    const next = normalizeKeyframes([...keyframes, keyframeAt(geometry, keyframes, at)], geometry)
    set({ keyframes: next })
    setActive(next.findIndex(keyframe => keyframe.atMs === at) + 1)
    setCropping(false)
  }
  const frames: StageFrame[] = [{ label: 'Start', spot: geometry }, ...keyframes.map(keyframe => ({ label: seconds(keyframe.atMs), spot: keyframe as Spot }))]
  const at = Math.min(active, frames.length - 1)
  const onSpot = (index: number, patch: Partial<Spot>): void => { if (index === 0) setGeometry(patch); else changeKeyframe(index - 1, patch) }

  // A word of a stop's sentence is opened: the stop is the one on the stage.
  useEffect(() => {
    const found = open === null ? null : /^k(\d+):/.exec(open)
    if (found !== null) setActive(Number(found[1]) + 1)
    else if (open !== null && open.startsWith('g:')) setActive(0)
  }, [open])

  const moved = { size: geometry.scale !== 1, where: geometry.x !== 0 || geometry.y !== 0, turn: geometry.rotation !== 0, crop: !isText && !noCrop(geometry.crop) }
  const shown = {
    size: moved.size || open === 'g:scale',
    where: moved.where || open === 'g:x' || open === 'g:y',
    turn: moved.turn || open === 'g:turn',
    crop: !isText && (moved.crop || open === 'g:crop')
  }
  const placed = placeWords('g:', geometry, setGeometry, tok, shown, isText ? 'of their place' : 'of the middle')
  const missing = [
    { id: 'g:scale', label: 'A size', present: shown.size },
    { id: 'g:x', label: 'A place', present: shown.where },
    { id: 'g:turn', label: 'A turn', present: shown.turn },
    ...(isText ? [] : [{ id: 'g:crop', label: 'A crop', present: shown.crop }])
  ].filter(clause => !clause.present)
  const more = missing.length === 0 ? null : <> {tok('g:more', <Ico name="plus" />, (
    <span className="rd-pick">{missing.map(clause => <button key={clause.id} onClick={() => setOpen(clause.id)}>{clause.label}</button>)}</span>
  ), true)}</>
  // Where a new cue of this kind starts: a camera fills the screen, anything else fits inside it.
  const started: VisualGeometry = { ...defaultGeometry(), fit: cue.type === 'camera' ? 'fill' : 'fit' }
  const anywhere = moved.size || moved.where || moved.turn || moved.crop || (!isText && geometry.fit !== started.fit)
  const back = anywhere ? <Drop title="Put it back where it started" onPress={() => { set({ geometry: started }); setOpen(null) }} /> : null

  const lines: ReactNode[] = []

  // ── A camera's troubles ──
  if (cue.type === 'camera') lines.push(<CameraNote key="camera" cue={cue} />)

  // ── The words' look ──
  if (cue.type === 'text') lines.push(<TypeLine key="type" cue={cue} tok={tok} setOpen={setOpen} set={set} />)

  if (!isText) lines.push(
    <Line key="place">
      It {tok('fit', FIT_SAID[geometry.fit], (
        <span className="rd-pick">
          {FIT_MODES.map(fit => <button key={fit} data-on={fit === geometry.fit} onClick={() => { setGeometry({ fit }); setOpen(null) }}>{FIT_OFFER[fit]}</button>)}
        </span>
      ))} the screen{placed.length > 0 && <>, {listed(placed)}</>}.{more}{back}
    </Line>
  )
  else if (placed.length > 0) lines.push(<Line key="place">The words are {listed(placed)}.{more}{back}</Line>)

  keyframes.forEach((keyframe, index) => {
    const id = `k${index}:`
    const words = placeWords(id, keyframe, patch => changeKeyframe(index, patch), tok, {
      size: true, where: true, turn: keyframe.rotation !== 0 || geometry.rotation !== 0 || open === `${id}turn`,
      crop: !isText && (!sameCrop(keyframe.crop, geometry.crop) || open === `${id}crop`)
    }, isText ? 'of their place' : 'of the middle')
    const quiet = [
      { id: `${id}turn`, label: 'A turn', present: keyframe.rotation !== 0 || geometry.rotation !== 0 || open === `${id}turn` },
      ...(isText ? [] : [{ id: `${id}crop`, label: 'A crop', present: !sameCrop(keyframe.crop, geometry.crop) || open === `${id}crop` }])
    ].filter(clause => !clause.present)
    lines.push(
      <Line key={`move${index}`}>
        <button className="rd-pc-stop" data-on={at === index + 1} title="Show this on the screen above" onClick={() => { setActive(index + 1); setCropping(false) }}>{index + 1}</button>
        By {tok(`${id}at`, seconds(keyframe.atMs), <Num value={keyframe.atMs / 1000} unit="s after it starts" onChange={value => changeKeyframe(index, { atMs: Math.round(value * 1000) })} />)} it
        has moved {tok(`${id}ease`, EASING_SAID[keyframe.easing], (
          <Pick value={keyframe.easing} options={KEYFRAME_EASINGS.map(value => ({ value, label: EASING_SAID[value] }))} onChange={easing => { changeKeyframe(index, { easing }); setOpen(null) }} />
        ))} to be {listed(words)}.
        {quiet.length > 0 && <> {tok(`${id}more`, <Ico name="plus" />, (
          <span className="rd-pick">{quiet.map(clause => <button key={clause.id} onClick={() => setOpen(clause.id)}>{clause.label}</button>)}</span>
        ), true)}</>}
        <Drop title="Take this move out" onPress={() => { writeKeyframes(keyframes.filter((_, i) => i !== index)); setActive(0); setOpen(null) }} />
      </Line>
    )
  })

  // ── A video's own ──
  const video = cue.type === 'video' ? cue : null
  const trimmed = video !== null && (video.startTime > 0 || video.endTime !== null || kept.has('part'))
  if (video !== null && trimmed) lines.push(
    <Line key="part">
      It plays from {tok('from', fileTime(video.startTime), <Num value={video.startTime / 1000} unit="s in" onChange={value => set({ startTime: Math.round(value * 1000) })} />)} to
      {' '}{tok('to', video.endTime === null ? 'its end' : fileTime(video.endTime), (
        <span className="rd-pick">
          <button data-on={video.endTime === null} onClick={() => { set({ endTime: null }); setOpen(null) }}>its end</button>
          <Num value={(video.endTime ?? video.duration) / 1000} unit="s in" onChange={value => set({ endTime: Math.round(value * 1000) })} />
        </span>
      ))}.
      <Drop title="Play all of it" onPress={() => { set({ startTime: 0, endTime: null }); kept.drop('part'); setOpen(null) }} />
    </Line>
  )
  if (video !== null && video.holdLastFrame) lines.push(
    <Line key="hold">Its last frame stays up until it is stopped.<Drop onPress={() => set({ holdLastFrame: false })} /></Line>
  )

  // ── How it sits with the rest of the show ──
  const layered = cue.layer !== 1 || kept.has('layer')
  if (layered) lines.push(
    <Line key="layer">
      It is on layer {tok('layer', String(cue.layer), <Num value={cue.layer} unit="" min={-1000} max={1000} step={1} onChange={value => set({ layer: Math.round(value) })} />)}:
      {' '}{cue.layer > 1 ? 'in front of the pictures on lower ones' : cue.layer < 1 ? 'behind the pictures on higher ones' : 'higher layers are in front'}.
      <Drop onPress={() => { set({ layer: 1 }); kept.drop('layer'); setOpen(null) }} />
    </Line>
  )
  const faint = cue.opacity !== 1 || kept.has('solid')
  if (faint) lines.push(
    <Line key="solid">
      It is {tok('solid', percent(cue.opacity), <Slide value={cue.opacity} onChange={opacity => set({ opacity })} reads={percent(cue.opacity)} />)} solid, so what is behind it shows through.
      <Drop onPress={() => { set({ opacity: 1 }); kept.drop('solid'); setOpen(null) }} />
    </Line>
  )
  const blend = blendOf(cue.blendMode)
  const blended = blend !== 'normal' || kept.has('blend')
  if (blended) lines.push(
    <Line key="blend">
      It is mixed with what is behind it by {tok('blend', blend === 'normal' ? 'nothing' : BLEND_SAID[blend], (
        <span className="rd-pick rd-pick-list">
          {BLEND_MODES.map(mode => <button key={mode} data-on={mode === blend} onClick={() => { set({ blendMode: mode }); setOpen(null) }}>{BLEND_SAID[mode]}</button>)}
        </span>
      ))}.
      <Drop onPress={() => { set({ blendMode: 'normal' }); kept.drop('blend'); setOpen(null) }} />
    </Line>
  )
  const own = typeof cue.stopOnNextGo === 'boolean'
  if (own) lines.push(
    <Line key="next">
      The next GO {tok('next', cue.stopOnNextGo === true ? 'takes it down' : 'leaves it up', (
        <Pick
          value={cue.stopOnNextGo === true ? 'down' : 'up'}
          options={[{ value: 'down', label: 'takes it down' }, { value: 'up', label: 'leaves it up' }]}
          onChange={value => { set({ stopOnNextGo: value === 'down' }); setOpen(null) }}
        />
      ))}, whatever the show’s other pictures do.
      <Drop title="Do what the show’s other pictures do" onPress={() => { set({ stopOnNextGo: null }); setOpen(null) }} />
    </Line>
  )

  // ── A video's sound ──
  const sound = video === null ? null : soundParts(video, facts, set, tok, setOpen, kept)
  if (sound !== null) lines.push(...sound.lines)

  const offers: Offer[] = [
    { id: 'move', label: keyframes.length === 0 ? 'A move' : 'Another move', present: keyframes.length >= MAX_KEYFRAMES, add: addKeyframe },
    ...(video === null ? [] : [
      { id: 'part', label: 'Only part of it', present: trimmed, add: () => { kept.keep('part'); setOpen('from') } },
      { id: 'hold', label: 'Hold its last frame', present: video.holdLastFrame, add: () => set({ holdLastFrame: true }) }
    ]),
    { id: 'layer', label: 'A layer', present: layered, add: () => { kept.keep('layer'); setOpen('layer') } },
    { id: 'solid', label: 'See-through', present: faint, add: () => { kept.keep('solid'); setOpen('solid') } },
    { id: 'blend', label: 'A blend', present: blended, add: () => { kept.keep('blend'); setOpen('blend') } },
    { id: 'next', label: showDefault ? 'Stay up past the next GO' : 'Come down on the next GO', present: own, add: () => set({ stopOnNextGo: !showDefault }) },
    ...(sound?.offers ?? [])
  ]

  const tabs = frames.length > 1 && !cropping
  const foot = (said: string | null): ReactNode => (
    <>
      {(tabs || said !== null || !isText) && (
        <div className="rd-pc-foot">
          {tabs && frames.map((frame, index) => (
            <button key={index} className="rd-pc-chip" data-on={index === at} title={index === 0 ? 'Where it starts' : `Where it is by ${frame.label}`} onClick={() => setActive(index)}>{frame.label}</button>
          ))}
          {!tabs && said !== null && <span className="rd-pc-facts">{said}</span>}
          <span className="rd-pc-gap" />
          {video !== null && !cropping && <Hear cue={video} />}
          {!isText && <button className="rd-pc-chip" data-on={cropping} aria-pressed={cropping} onClick={() => setCropping(value => !value)}>{cropping ? 'Done' : 'Crop'}</button>}
        </div>
      )}
      {video !== null && running && <Transport cue={video} />}
    </>
  )

  return (
    <>
      <Stage cue={cue} fit={geometry.fit} frames={frames} active={at} onActive={setActive} onSpot={onSpot} cropping={cropping} foot={foot} />
      {lines.length > 0 && <Lines>{lines}</Lines>}
      {sound?.grid}
      <Adder offers={offers} />
    </>
  )
}

/** What a camera cannot do yet, said where the cue is. */
function CameraNote({ cue }: { cue: CameraCue }) {
  const live = useOutputState(s => s.cameraStates[cue.id])
  if (cue.source === 'url' && isRtsp(cue.url)) return <Line dim>RTSP addresses do not play here. Use the camera’s HTTP, MJPEG or HLS address.</Line>
  if (cameraSourceProblem(cue) === null && live !== undefined && live.message !== '') return <Line dim>{live.message}</Line>
  return null
}

/** How the words of a text cue look: "Set in IBM Plex Sans at size 96, white, regular, in the middle." */
function TypeLine({ cue, tok, setOpen, set }: { cue: TextCue; tok: Tok; setOpen: (id: string | null) => void; set: (patch: Partial<TextCue>) => void }) {
  const ink = INKS.find(entry => entry.hex === cue.color.toLowerCase())
  const weight = cue.bold ? (cue.italic ? 'bold italic' : 'bold') : cue.italic ? 'italic' : 'regular'
  return (
    <Line>
      Set in {tok('font', cue.fontFamily || 'a plain font', (
        <span className="rd-pick rd-pick-list rd-pc-fonts">
          {FONTS.map(font => <button key={font} data-on={font === cue.fontFamily} style={{ fontFamily: `"${font}", sans-serif` }} onClick={() => { set({ fontFamily: font }); setOpen(null) }}>{font}</button>)}
          <span className="rd-num-edit rd-text-edit">
            <input
              type="text" defaultValue={FONTS.includes(cue.fontFamily) ? '' : cue.fontFamily} placeholder="Another font, by name" spellCheck={false}
              onBlur={e => { const value = e.currentTarget.value.trim(); if (value !== '' && value !== cue.fontFamily) set({ fontFamily: value }) }}
            />
          </span>
        </span>
      ))} at size {tok('size', String(cue.fontSize), <Num value={cue.fontSize} unit="px" min={1} max={2000} step={1} onChange={value => set({ fontSize: Math.round(value) })} />)},
      {' '}{tok('ink', <><i className="rd-pc-ink" style={{ background: cue.color }} />{ink?.name ?? cue.color}</>, (
        <span className="rd-pc-inks">
          {INKS.map(entry => <button key={entry.hex} data-on={entry.hex === cue.color.toLowerCase()} title={entry.name} aria-label={entry.name} style={{ background: entry.hex }} onClick={() => set({ color: entry.hex })} />)}
          <input type="color" aria-label="Any colour" title="Any colour" value={/^#[0-9a-fA-F]{6}$/.test(cue.color) ? cue.color : '#ffffff'} onChange={e => set({ color: e.currentTarget.value })} />
        </span>
      ))},
      {' '}{tok('weight', weight, (
        <Pick
          value={weight}
          options={[{ value: 'regular', label: 'regular' }, { value: 'bold', label: 'bold' }, { value: 'italic', label: 'italic' }, { value: 'bold italic', label: 'bold italic' }]}
          onChange={value => { set({ bold: value.includes('bold'), italic: value.includes('italic') }); setOpen(null) }}
        />
      ))},
      {' '}{tok('where', PLACE_SAID[cue.position], (
        <span className="rd-pc-nine" role="radiogroup" aria-label="Where on the screen">
          {GRID_POSITIONS.map(position => (
            <button key={position} role="radio" aria-checked={position === cue.position} data-on={position === cue.position} title={PLACE_SAID[position]} aria-label={PLACE_SAID[position]}
              onClick={() => { set({ position }); setOpen(null) }} />
          ))}
        </span>
      ))}.
    </Line>
  )
}

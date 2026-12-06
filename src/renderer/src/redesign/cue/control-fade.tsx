import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { Cue, FadeCue } from '../../../../shared/cue'
import { fadeTargetIds, fadeTargetsPatch } from '../../../../shared/cueTargets'
import { DEFAULT_BEZIER, nearestCurve, type FadeShape } from '../../../../shared/fadeShape'
import { GEOMETRY_LIMITS, isVisualCue, type VisualCue } from '../../../../shared/visual'
import type { GeometryTarget } from '../../../../shared/visualKeyframes'
import { fadeRoutes } from '../../engine/targets'
import { Num, percent, Pick, seconds, useWords } from '../words'
import { Adder, Instrument, Line, Lines, type Offer } from './parts'
import type { SentenceProps } from './kit'
import { Drop, said, TargetPick, Warn } from './control-bits'
import { ShapePick, ShapePlot, SHAPE_SAID, type ShapeChoice } from './shape'

// A fade. Its sentence says what it fades, to what and over how long. What else it does as
// it goes (moves a sound to one side, slides or resizes a picture, follows a curve) is a
// sentence each underneath, there only when the fade does it.

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

/** What the fade's targets have between them, and which of it this fade moves. */
function read(fade: FadeCue, cues: readonly Cue[]) {
  const ids = fadeTargetIds(fade)
  const routes = fadeRoutes(cues, ids)
  const sound = routes.audio.length > 0
  const picture = routes.pictures.length > 0
  const light = routes.light.length > 0
  /** The fade moves a picture (how visible it is, where it sits) and not a sound. */
  const onPicture = fade.fadeProperty === 'opacity' || fade.fadeProperty === 'geometry'
  /** The fade moves something without changing its level. */
  const moveOnly = fade.fadeProperty === 'pan' || fade.fadeProperty === 'geometry'
  /** A level fade that takes the sound to one side as well. */
  const pans = fade.fadeProperty === 'volume' && typeof fade.panTargetValue === 'number'
  const many = ids.length > 1 || routes.groups.length > 0
  return { ids, routes, sound, picture, light, onPicture, moveOnly, pans, many }
}

const panWord = (pan: number): string =>
  pan === 0 ? 'the middle' : Math.abs(pan) >= 1 ? (pan < 0 ? 'the left' : 'the right') : `${percent(Math.abs(pan))} ${pan < 0 ? 'left' : 'right'}`

function PanEdit({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <span className="rd-slide">
      left
      <input type="range" min={-1} max={1} step={0.01} value={value} aria-label="Left to right" onChange={e => onChange(Number(e.currentTarget.value))} />
      right
    </span>
  )
}

export function FadeSentence({ cue, cues, kit }: SentenceProps<FadeCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const fade = cue as FadeCue
  const { ids, sound, picture, light, onPicture, moveOnly, pans, many } = read(fade, cues)

  // The fade follows what it is aimed at: aimed only at pictures it fades the picture, and
  // aimed only at sounds it fades the sound.
  const aim = (next: string[]): void => {
    const to = fadeRoutes(cues, next)
    const silent = to.pictures.length > 0 && to.audio.length === 0
    const unseen = to.audio.length > 0 && to.pictures.length === 0
    if (silent && !onPicture) set({ ...fadeTargetsPatch(next), fadeProperty: 'opacity', targetValue: clamp01(fade.targetValue), panTargetValue: null })
    else if (unseen && onPicture) set({ ...fadeTargetsPatch(next), fadeProperty: 'volume', targetValue: clamp01(fade.targetValue) })
    else set(fadeTargetsPatch(next))
  }
  const target = tok('target', said(cues, ids), (
    <TargetPick
      self={fade.id} cues={cues} chosen={ids} onChange={aim}
      can={entry => entry.type === 'audio' || entry.type === 'input' || entry.type === 'light' || entry.type === 'group' || isVisualCue(entry)}
    />
  ))

  // Something with both a sound and a picture (a video, a group of both) is faded one way
  // at a time. The word is there when there is a choice, or when the fade is on the side
  // its targets do not have.
  const sided = (sound && picture) || (onPicture && sound && !picture) || (!onPicture && picture && !sound)
  const side = sided ? <>the {tok('side', onPicture ? 'picture' : 'sound', (
    <Pick
      value={onPicture ? 'picture' : 'sound'}
      options={[{ value: 'sound', label: 'sound' }, { value: 'picture', label: 'picture' }]}
      onChange={value => {
        if ((value === 'picture') !== onPicture) set({ fadeProperty: value === 'picture' ? 'opacity' : 'volume', panTargetValue: null, targetValue: clamp01(fade.targetValue) })
        setOpen(null)
      }}
    />
  ))} of </> : null

  const lightsOnly = light && !sound && !picture
  const level = fade.targetValue
  const levelWord = onPicture
    ? level <= 0 ? 'invisible' : level >= 1 ? 'fully visible' : `${percent(level)} visible`
    : lightsOnly ? level <= 0 ? 'dark' : `${percent(level)} of ${many ? 'their' : 'its'} brightness`
    : level <= 0 ? (light ? 'nothing' : 'silence') : percent(level)
  // The level can be let go of once the fade moves something as well: what is left is a move.
  const moves = onPicture ? fade.geometryTarget !== null && fade.geometryTarget !== undefined : pans
  const to = tok('to', levelWord, (
    <span className="rd-cc-level">
      <span className="rd-slide">
        <input type="range" min={0} max={1} step={0.01} value={clamp01(level)} onChange={e => set({ targetValue: Number(e.currentTarget.value) })} />
        {percent(clamp01(level))}
      </span>
      {moves && (
        <button onClick={() => {
          set(onPicture ? { fadeProperty: 'geometry' } : { fadeProperty: 'pan', targetValue: fade.panTargetValue ?? 0, panTargetValue: null })
          setOpen(null)
        }}>{onPicture ? 'Leave how visible it is alone' : 'Leave the level alone'}</button>
      )}
    </span>
  ))

  const them = many ? 'them' : 'it'
  const after = onPicture && !sound
    ? { stop: `take ${them} away`, leave: `leave ${them} showing` }
    : lightsOnly ? { stop: `switch ${them} off`, leave: `leave ${them} on` }
    : { stop: `stop ${them}`, leave: `leave ${them} playing` }
  const done = tok('stop', fade.stopTargetWhenDone ? after.stop : after.leave, (
    <Pick
      value={fade.stopTargetWhenDone ? 'stop' : 'leave'}
      options={[{ value: 'stop', label: after.stop }, { value: 'leave', label: after.leave }]}
      onChange={value => { set({ stopTargetWhenDone: value === 'stop' }); setOpen(null) }}
    />
  ))
  const time = tok('time', seconds(fade.duration), <Num value={fade.duration / 1000} unit="s" onChange={value => set({ duration: Math.round(value * 1000) })} />)

  return (
    <p className={className}>
      {wait}
      {!moveOnly && <>{lead('Fade')} {side}{target} to {to}</>}
      {fade.fadeProperty === 'pan' && <>{lead('Move')} {side}{target} to {tok('to', panWord(level), <PanEdit value={Math.min(1, Math.max(-1, level))} onChange={targetValue => set({ targetValue })} />)}</>}
      {fade.fadeProperty === 'geometry' && <>{lead('Move')} {side}{target}</>}
      {' '}over {time}, then {done}.{then}{more([delayClause])}
    </p>
  )
}

// ── The curve ────────────────────────────────────────────────────────────────

type CurveId = ShapeChoice

/** The shape a choice stands for: a curve of the user's own keeps what was drawn. */
const shapeOf = (id: CurveId, drawn: FadeShape | null | undefined): FadeShape =>
  id === 'bezier' ? (drawn?.kind === 'bezier' ? drawn : DEFAULT_BEZIER) : { kind: 'preset', preset: id }

// ── Where a picture ends up ──────────────────────────────────────────────────

const tenth = (fraction: number): number => Math.round(fraction * 1000) / 10
const across = (x: number): string => `${tenth(Math.abs(x))}% ${x < 0 ? 'left' : 'right'}`
const down = (y: number): string => `${tenth(Math.abs(y))}% ${y < 0 ? 'up' : 'down'}`

/** What the fade's targets, and the fade itself, could have that it does not say yet. */
export function FadeDetails({ cue }: { cue: FadeCue }) {
  const cues = useStore(s => s.cues)
  const update = useStore(s => s.updateCue)
  const { tok, open, setOpen } = useWords(cue.id)
  const set = (patch: Partial<FadeCue>): void => update(cue.id, patch)
  const { ids, routes, sound, picture, light, onPicture, moveOnly, pans } = read(cue, cues)

  // ── Pictures: where it ends up, property by property. One left unsaid stays where the
  // picture has it; one being added starts from there, so adding it moves nothing yet.
  const first = cues.find(entry => entry.id === routes.pictures[0])
  const shown: VisualCue | null = onPicture && first !== undefined && isVisualCue(first) ? first : null
  const to: GeometryTarget = cue.geometryTarget ?? {}
  const from = shown?.geometry
  const setTo = (next: GeometryTarget): void => {
    const any = next.x !== undefined || next.y !== undefined || next.scale !== undefined || next.rotation !== undefined || next.crop !== undefined
    set({ geometryTarget: any ? next : null })
  }
  const without = (...keys: Array<keyof GeometryTarget>): GeometryTarget => {
    const next = { ...to }
    for (const key of keys) delete next[key]
    return next
  }
  const slides = to.x !== undefined || to.y !== undefined
  const [offMin, offMax] = GEOMETRY_LIMITS.offset
  const [scaleMin, scaleMax] = GEOMETRY_LIMITS.scale
  const [turnMin, turnMax] = GEOMETRY_LIMITS.rotation
  const crop = to.crop ?? from?.crop ?? { top: 0, right: 0, bottom: 0, left: 0 }

  // ── The curve. The three named ones are the fade's own curve; the others are a shape
  // drawn over it, with the nearest named one kept underneath.
  const curveId: CurveId = cue.shape?.kind === 'bezier' ? 'bezier' : cue.shape?.kind === 'preset' ? cue.shape.preset : cue.curve
  const curved = curveId !== 'linear' || open === 'curve'
  const chooseCurve = (id: CurveId): void => {
    if (id === 'linear' || id === 'sCurve' || id === 'logarithmic') set({ curve: id, shape: null })
    else { const shape = shapeOf(id, cue.shape); set({ shape, curve: nearestCurve(shape) }) }
    setOpen(null)
  }
  const draw = (shape: FadeShape): void => set({ shape, curve: nearestCurve(shape) })

  const nothingToFade = ids.length > routes.missing.length && !sound && !light && !picture
  const lines: ReactNode[] = []
  if (routes.missing.length > 0) lines.push(<Line key="gone"><Warn>{routes.missing.length === 1 ? 'A cue this fades is gone from the show.' : `${routes.missing.length} cues this fades are gone from the show.`}</Warn></Line>)
  if (nothingToFade) lines.push(<Line key="inert"><Warn>Nothing chosen has a level to fade.</Warn></Line>)
  if (pans && !onPicture) lines.push(
    <Line key="pan">
      As it fades it moves to {tok('pan', panWord(cue.panTargetValue ?? 0), <PanEdit value={cue.panTargetValue ?? 0} onChange={panTargetValue => set({ panTargetValue })} />)}.
      <Drop what="the move to one side" onPress={() => set({ panTargetValue: null })} />
    </Line>
  )
  if (shown !== null && from !== undefined) {
    if (slides) lines.push(
      <Line key="slide">
        It slides to {tok('x', across(to.x ?? from.x), (
          <Num value={tenth(to.x ?? from.x)} unit="% right (minus is left)" min={offMin * 100} max={offMax * 100} step={1} onChange={x => setTo({ ...to, x: x / 100, y: to.y ?? from.y })} />
        ))} and {tok('y', down(to.y ?? from.y), (
          <Num value={tenth(to.y ?? from.y)} unit="% down (minus is up)" min={offMin * 100} max={offMax * 100} step={1} onChange={y => setTo({ ...to, y: y / 100, x: to.x ?? from.x })} />
        ))} from the middle of the screen.
        <Drop what="the slide" onPress={() => setTo(without('x', 'y'))} />
      </Line>
    )
    if (to.scale !== undefined) lines.push(
      <Line key="size">
        It ends at {tok('scale', `${tenth(to.scale)}%`, (
          <Num value={tenth(to.scale)} unit="% of its size" min={scaleMin * 100} max={scaleMax * 100} step={5} onChange={scale => setTo({ ...to, scale: scale / 100 })} />
        ))} of its size.
        <Drop what="the change of size" onPress={() => setTo(without('scale'))} />
      </Line>
    )
    if (to.rotation !== undefined) lines.push(
      <Line key="turn">
        It turns to {tok('turn', `${Math.round(to.rotation * 10) / 10}°`, (
          <Num value={to.rotation} unit="° clockwise" min={turnMin} max={turnMax} step={5} onChange={rotation => setTo({ ...to, rotation })} />
        ))}.
        <Drop what="the turn" onPress={() => setTo(without('rotation'))} />
      </Line>
    )
    if (to.crop !== undefined && shown.type !== 'text') lines.push(
      <Line key="crop">
        It is cropped by{' '}
        {(['top', 'right', 'bottom', 'left'] as const).map((edge, index) => (
          <span key={edge}>
            {index > 0 && ', '}
            {tok(`crop-${edge}`, `${tenth(crop[edge])}%`, (
              <Num value={tenth(crop[edge])} unit={`% off the ${edge}`} min={0} max={GEOMETRY_LIMITS.crop[1] * 100} step={1} onChange={value => setTo({ ...to, crop: { ...crop, [edge]: value / 100 } })} />
            ))} {edge}
          </span>
        ))}.
        <Drop what="the crop" onPress={() => setTo(without('crop'))} />
      </Line>
    )
  }
  if (curved) lines.push(
    <Line key="curve">
      The {moveOnly ? 'move' : 'fade'} is {tok('curve', SHAPE_SAID[curveId], <ShapePick value={curveId} drawn={cue.shape?.kind === 'bezier' ? cue.shape : null} onChange={chooseCurve} />)}.
      {curveId !== 'linear' && <Drop what="the curve" onPress={() => set({ curve: 'linear', shape: null })} />}
    </Line>
  )

  const offers: Offer[] = []
  if (!onPicture && sound) {
    if (cue.fadeProperty === 'pan') offers.push({ id: 'level', label: 'A change of level', present: false, add: () => set({ fadeProperty: 'volume', panTargetValue: cue.targetValue, targetValue: 0 }) })
    else offers.push({ id: 'pan', label: 'A move left or right', present: pans, add: () => { set({ panTargetValue: 0 }); setOpen('pan') } })
  }
  if (shown !== null && from !== undefined) {
    if (cue.fadeProperty === 'geometry') offers.push({ id: 'fade', label: 'A fade as it moves', present: false, add: () => set({ fadeProperty: 'opacity', targetValue: clamp01(cue.targetValue) }) })
    offers.push(
      { id: 'slide', label: 'A slide', present: slides, add: () => { setTo({ ...to, x: from.x, y: from.y }); setOpen('x') } },
      { id: 'size', label: 'A change of size', present: to.scale !== undefined, add: () => { setTo({ ...to, scale: from.scale }); setOpen('scale') } },
      { id: 'turn', label: 'A turn', present: to.rotation !== undefined, add: () => { setTo({ ...to, rotation: from.rotation }); setOpen('turn') } }
    )
    if (shown.type !== 'text') offers.push({ id: 'crop', label: 'A crop', present: to.crop !== undefined, add: () => setTo({ ...to, crop: { ...from.crop } }) })
  }
  offers.push({ id: 'curve', label: 'A curve', present: curved, add: () => setOpen('curve') })

  return (
    <>
      {lines.length > 0 && <Lines>{lines}</Lines>}
      {cue.shape?.kind === 'bezier' && <Instrument label="The curve this fade follows"><div className="rd-cc-plot"><ShapePlot wide shape={cue.shape} onChange={draw} /></div></Instrument>}
      <Adder offers={offers} />
    </>
  )
}

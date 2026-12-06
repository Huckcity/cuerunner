import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { FadeCurve, LightCue } from '../../../../shared/cue'
import { DMX_LIMITS, EFFECT_RATE_RANGE, EFFECT_SHAPES, effectWave, type EffectShape, type LightEffect, type LightingSettings } from '../../../../shared/dmx'
import type { FadeShape, FadeShapePreset } from '../../../../shared/fadeShape'
import { paramsOf, targetName, targetParams, trackingSheet, type TrackingRow } from '../../utils/lighting'
import { Num, percent, Pick, useWords } from '../words'
import { Adder, Line, Lines, type Offer } from './parts'
import { Drop, ShapeEditor, SHAPE_SAID, Slide, useKept } from './picture-bits'

// What a light cue has beyond its look, which is set on the Lights page: the lights it keeps
// moving, how its fade runs, what happens where another cue wants the same light, and what
// is on stage once it has run.

const WAVE_SAID: Record<EffectShape, string> = {
  sine: 'swells and dips',
  triangle: 'ramps up and down',
  square: 'flashes',
  saw: 'builds and drops'
}

const CURVES: readonly string[] = ['linear', 'sCurve', 'logarithmic']

/** A wave, drawn small: what the word beside it does to the light. */
function Wave({ shape }: { shape: EffectShape }) {
  const points = Array.from({ length: 49 }, (_, i) => `${i === 0 ? 'M' : 'L'}${(i / 48 * 30 + 1).toFixed(1)},${(11 - effectWave(shape, i / 24 % 1) * 9).toFixed(1)}`)
  return <svg className="rd-pc-wave" viewBox="0 0 32 13" aria-hidden="true"><path d={points.join(' ')} /></svg>
}

const rateSaid = (rate: number): string => rate >= 1
  ? `${Math.round(rate * 100) / 100} times a second`
  : `once every ${Math.round(100 / rate) / 100}s`

/** The first thing an effect could move: a group if there is one, and its brightness if it has one. */
function firstTarget(lighting: LightingSettings): { target: 'fixture' | 'group'; id: string; param: string } | null {
  const candidates: Array<{ target: 'fixture' | 'group'; id: string }> = [
    ...lighting.groups.map(group => ({ target: 'group' as const, id: group.id })),
    ...lighting.fixtures.map(fixture => ({ target: 'fixture' as const, id: fixture.id }))
  ]
  for (const candidate of candidates) {
    const params = targetParams(lighting, candidate.target, candidate.id)
    if (params.length > 0) return { ...candidate, param: (params.find(entry => entry.kind === 'intensity') ?? params[0]).key }
  }
  return null
}

export function LightDetails({ cue }: { cue: LightCue }) {
  const update = useStore(s => s.updateCue)
  const lighting = useStore(s => s.lighting)
  const cues = useStore(s => s.cues)
  const { setOpen, tok } = useWords(cue.id)
  const kept = useKept()
  const set = (patch: Partial<LightCue>): void => update(cue.id, patch)
  const setEffect = (index: number, patch: Partial<LightEffect>): void =>
    set({ effects: cue.effects.map((effect, at) => at === index ? { ...effect, ...patch } : effect) })

  const lines: ReactNode[] = []

  // ── Lights that keep moving ──
  cue.effects.forEach((effect, index) => {
    const id = `e${index}:`
    const name = targetName(lighting, effect.target, effect.id)
    const params = targetParams(lighting, effect.target, effect.id)
    const param = params.find(entry => entry.key === effect.param)
    const aim = (target: 'fixture' | 'group', targetId: string): void => {
      // The new target keeps the same kind of movement where it can: its own brightness, say.
      const offered = targetParams(lighting, target, targetId)
      const kept = offered.find(entry => entry.key === effect.param) ?? offered.find(entry => entry.kind === param?.kind) ?? offered[0]
      setEffect(index, { target, id: targetId, param: kept?.key ?? effect.param, spread: target === 'group' ? (effect.target === 'group' ? effect.spread : 1) : 0 })
      setOpen(null)
    }
    lines.push(
      <Line key={`effect${index}`}>
        {tok(`${id}param`, param?.label ?? effect.param, (
          <span className="rd-pick rd-pick-list">
            {params.length === 0 && <em>Nothing here to move</em>}
            {params.map(entry => <button key={entry.key} data-on={entry.key === effect.param} onClick={() => { setEffect(index, { param: entry.key }); setOpen(null) }}>{entry.label}</button>)}
          </span>
        ))} on {tok(`${id}target`, name ?? 'a light that is gone', (
          <span className="rd-pick rd-pick-list">
            {lighting.groups.map(group => <button key={group.id} data-on={effect.target === 'group' && effect.id === group.id} onClick={() => aim('group', group.id)}>{group.name}, all of them</button>)}
            {lighting.fixtures.map(fixture => <button key={fixture.id} data-on={effect.target === 'fixture' && effect.id === fixture.id} onClick={() => aim('fixture', fixture.id)}>{fixture.name}</button>)}
          </span>
        ))} {tok(`${id}wave`, <><Wave shape={effect.shape} />{WAVE_SAID[effect.shape]}</>, (
          <span className="rd-pick">
            {EFFECT_SHAPES.map(shape => (
              <button key={shape} data-on={shape === effect.shape} onClick={() => { setEffect(index, { shape }); setOpen(null) }}><Wave shape={shape} />{WAVE_SAID[shape]}</button>
            ))}
          </span>
        ))} {tok(`${id}rate`, rateSaid(effect.rate),
          <Num value={effect.rate} unit="times a second" min={EFFECT_RATE_RANGE[0]} max={EFFECT_RATE_RANGE[1]} step={0.05} onChange={rate => setEffect(index, { rate })} />)}
        , between {tok(`${id}low`, percent(effect.low), <Slide value={effect.low} onChange={low => setEffect(index, { low })} reads={percent(effect.low)} />)}
        {' '}and {tok(`${id}high`, percent(effect.high), <Slide value={effect.high} onChange={high => setEffect(index, { high })} reads={percent(effect.high)} />)}
        {effect.target === 'group' && <>, {tok(`${id}spread`, effect.spread <= 0 ? 'all together' : effect.spread >= 1 ? 'one after another' : `${percent(effect.spread)} out of step`, (
          <span className="rd-pick">
            <button data-on={effect.spread <= 0} onClick={() => setEffect(index, { spread: 0 })}>all together</button>
            <button data-on={effect.spread >= 1} onClick={() => setEffect(index, { spread: 1 })}>one after another, as a chase</button>
            <Slide value={effect.spread} onChange={spread => setEffect(index, { spread })} reads={percent(effect.spread)} />
          </span>
        ))}</>}
        .
        <Drop title="Take this effect out" onPress={() => { set({ effects: cue.effects.filter((_, at) => at !== index) }); setOpen(null) }} />
      </Line>
    )
  })
  const first = firstTarget(lighting)
  const addEffect = (): void => {
    if (first === null || cue.effects.length >= DMX_LIMITS.effects) return
    set({ effects: [...cue.effects, { ...first, shape: 'sine', rate: 0.5, low: 0, high: 1, spread: first.target === 'group' ? 1 : 0 }] })
  }

  // ── How the fade runs ──
  // The named curve and a drawn shape are one choice here. A curve every build knows is kept
  // as the cue's curve; the others are a shape laid over it.
  const drawn: FadeShape = cue.shape ?? { kind: 'preset', preset: cue.curve as FadeShapePreset }
  const run = drawn.kind === 'bezier' ? 'bezier' : drawn.preset
  const runs = run !== 'linear' || kept.has('run')
  const chooseRun = (shape: FadeShape): void => {
    if (shape.kind === 'preset' && CURVES.includes(shape.preset)) set({ curve: shape.preset as FadeCurve, shape: null })
    else set({ shape })
  }
  if (runs) lines.push(
    <Line key="run">
      The fade is {tok('run', SHAPE_SAID[run], <ShapeEditor shape={drawn} onChange={chooseRun} />)}.
      <Drop title="Back to a steady fade" onPress={() => { set({ curve: 'linear', shape: null }); kept.drop('run'); setOpen(null) }} />
    </Line>
  )

  // ── Two cues, one light ──
  const brightest = cue.intensity === 'htp'
  if (brightest) lines.push(
    <Line key="rule">
      Where another cue has a light brighter than this one does, {tok('rule', 'the brighter level stays', (
        <Pick
          value={cue.intensity}
          options={[{ value: 'htp', label: 'the brighter level stays' }, { value: 'ltp', label: 'this cue’s level takes over' }]}
          onChange={intensity => { set({ intensity }); setOpen(null) }}
        />
      ))}.
      <Drop onPress={() => { set({ intensity: 'ltp' }); setOpen(null) }} />
    </Line>
  )

  // ── What is on stage once it has run ──
  const rows = trackingSheet(cues, lighting, cue)
  if (rows.length > 0) {
    const changed = rows.filter(row => row.role === 'changed')
    const repeated = rows.filter(row => row.role === 'repeated')
    const tracked = rows.filter(row => row.role === 'tracked')
    const list = (shown: TrackingRow[], from: boolean): ReactNode => (
      <span className="rd-pc-sheet">
        {shown.map(row => {
          const fixture = lighting.fixtures.find(entry => entry.id === row.fixtureId)
          const label = fixture === undefined ? row.param : (paramsOf(lighting, fixture).find(entry => entry.key === row.param)?.label ?? row.param)
          return (
            <span key={`${row.fixtureId}:${row.param}`}>
              <b>{fixture?.name ?? 'A light that is gone'}</b>
              <span>{label}</span>
              <span>{percent(row.value)}</span>
              {from && <em>cue {cues.find(entry => entry.id === row.cueId)?.number ?? '?'}</em>}
            </span>
          )
        })}
      </span>
    )
    const count = (n: number): string => n === 1 ? '1 level' : `${n} levels`
    lines.push(
      <Line key="sheet" dim>
        This cue changes {tok('changed', count(changed.length), changed.length === 0 ? <span className="rd-pick"><em>Nothing</em></span> : list(changed, false))}
        {repeated.length > 0 && <>, sets {tok('repeated', String(repeated.length), list(repeated, false))} again that {repeated.length === 1 ? 'was' : 'were'} already there</>}
        {tracked.length > 0 && <>{repeated.length > 0 ? ', and' : ' and'} {tok('tracked', String(tracked.length), list(tracked, true))} {tracked.length === 1 ? 'carries' : 'carry'} on from earlier cues</>}.
      </Line>
    )
  }

  const offers: Offer[] = [
    { id: 'effect', label: cue.effects.length === 0 ? 'A light that keeps moving' : 'Another moving light', present: first === null || cue.effects.length >= DMX_LIMITS.effects, add: addEffect },
    { id: 'run', label: 'A shape for the fade', present: runs, add: () => { kept.keep('run'); setOpen('run') } },
    { id: 'rule', label: 'Keep brighter levels', present: brightest, add: () => set({ intensity: 'htp' }) }
  ]

  return (
    <>
      {lines.length > 0 && <Lines>{lines}</Lines>}
      <Adder offers={offers} />
    </>
  )
}

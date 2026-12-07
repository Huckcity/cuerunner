import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useStore } from '../store'
import type { Cue, LightCue } from '../../../shared/cue'
import {
  addressSpan, DMX_LIMITS, functionAt, identifyLook, modeOf, nextFreeAddress, patchWarnings, resolveParam, targetFixtures,
  type FixtureParam, type LightingSettings, type LightLevel, type ParamKind, type PatchedFixture
} from '../../../shared/dmx'
import { DMX_SERVICE_ID, MONITOR_UNIVERSES_PER_REQUEST, type DmxMonitorUniverse, type DmxProgrammerValue } from '../../../shared/dmxWire'
import { rgbToHs } from '../../../shared/eos'
import { lightingCommand, releaseLight } from '../engine/lighting'
import { eosSetChannels, eosSetColor } from '../engine/eos'
import { addGroup, addOutput, paramsOf, recordLook, removeFixtures, removeGroup, updateGroup } from '../utils/lighting'
import { useDmxMonitor } from '../hooks/useDmxMonitor'
import { useEosState } from '../hooks/useEosState'
import { Blank, Lead, Page, type Level } from './page'
import { percent, Word } from './words'
import { showCueInOrder, useNav } from './nav'
import { numberAfter } from './RunningOrder'
import { Ico } from './icons'
import { edit, Pop, roomFor, Typed } from './LightsKit'
import { AddLights } from './LightsAdd'
import { LightsAbout } from './LightsAbout'
import { LightsReach, reachWords } from './LightsReach'
import { LightsEosBar, LightsEosCmdLine } from './LightsEosBar'
import { LightsSheet, type FixtureVisual } from './LightsSheet'
import './lights.css'

// The lights, as somebody who is not a lighting designer meets them: the rig drawn as the
// lights it is, each one showing what it is really putting out. Press some, drag one slider,
// pick a colour, and save what is on stage as a cue. What a light is and where it is addressed
// is said under the stage when its name is pressed; groups are the chips above it; and how the
// lights are reached is a word of the page's first sentence.

// ── A light, read for what a person can see of it ────────────────────────────

const MIX_KINDS = ['red', 'green', 'blue', 'white', 'amber', 'uv'] as const
type MixKind = typeof MIX_KINDS[number]
type Mix = Record<MixKind, number>

/** The parameters that decide whether a light is seen at all, and in what colour. */
const SEEN: ReadonlySet<ParamKind> = new Set<ParamKind>(['intensity', ...MIX_KINDS])

interface Shape {
  dimmer: FixtureParam | null
  mix: Partial<Record<MixKind, FixtureParam>>
  /** Whether it mixes its own colour: red, green and blue to mix with. */
  colour: boolean
}

function shapeOf(lighting: LightingSettings, fixture: PatchedFixture): Shape {
  const params = paramsOf(lighting, fixture)
  const mix: Partial<Record<MixKind, FixtureParam>> = {}
  for (const kind of MIX_KINDS) {
    const found = params.find(entry => entry.kind === kind)
    if (found !== undefined) mix[kind] = found
  }
  return {
    dimmer: params.find(entry => entry.kind === 'intensity') ?? null,
    mix,
    colour: mix.red !== undefined && mix.green !== undefined && mix.blue !== undefined
  }
}

type Read = (param: FixtureParam) => number

const NO_MIX: Mix = { red: 0, green: 0, blue: 0, white: 0, amber: 0, uv: 0 }
const WHITE: Mix = { red: 1, green: 1, blue: 1, white: 1, amber: 0, uv: 0 }

function mixOf(rgb: readonly [number, number, number]): Mix {
  return { red: rgb[0], green: rgb[1], blue: rgb[2], white: Math.min(rgb[0], rgb[1], rgb[2]), amber: 0, uv: 0 }
}

/** How bright a light is and what it is mixed to, whichever way its channels say it. */
interface Intent {
  b: number
  mix: Mix
}

/** Null for a light with nothing a brightness can be set on: no dimmer and no colour of its own. */
function intentOf(shape: Shape, read: Read): Intent | null {
  const raw: Mix = { ...NO_MIX }
  for (const kind of MIX_KINDS) { const param = shape.mix[kind]; if (param !== undefined) raw[kind] = read(param) }
  if (shape.dimmer !== null) return { b: read(shape.dimmer), mix: raw }
  if (!shape.colour) return null
  // No dimmer: the colour channels carry the brightness too.
  const peak = Math.max(...MIX_KINDS.map(kind => raw[kind]))
  if (peak <= 0) return { b: 0, mix: NO_MIX }
  const mix = { ...NO_MIX }
  for (const kind of MIX_KINDS) mix[kind] = raw[kind] / peak
  return { b: peak, mix }
}

const dark = (mix: Mix): boolean => MIX_KINDS.every(kind => mix[kind] <= 0)

/** What a light looks like from the house: a colour, and how much of it. */
interface Glow {
  rgb: [number, number, number]
  level: number
}

const WARM: [number, number, number] = [1, 0.86, 0.64]

function glowOf(shape: Shape, read: Read): Glow {
  const dim = shape.dimmer === null ? 1 : read(shape.dimmer)
  const value = (kind: MixKind): number => { const param = shape.mix[kind]; return param === undefined ? 0 : read(param) }
  const has = MIX_KINDS.some(kind => shape.mix[kind] !== undefined)
  if (!has) return { rgb: WARM, level: shape.dimmer === null ? 0 : dim }
  const w = value('white'), a = value('amber'), uv = value('uv')
  const r = Math.min(1, value('red') + w + a + uv * 0.35)
  const g = Math.min(1, value('green') + w * 0.95 + a * 0.6)
  const b = Math.min(1, value('blue') + w * 0.86 + uv * 0.7)
  const peak = Math.max(r, g, b)
  if (peak <= 0) return { rgb: WARM, level: 0 }
  return { rgb: [r / peak, g / peak, b / peak], level: dim * peak }
}

const byte = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 255)
const LENS_OFF: [number, number, number] = [0.1, 0.125, 0.21]

/** The lens as it is drawn: dark glass when off, its colour as it comes up. */
function lensStyle(glow: Glow): CSSProperties {
  const shown = glow.level <= 0 ? 0 : Math.pow(glow.level, 0.6)
  const at = (index: number): number => byte(LENS_OFF[index] + (glow.rgb[index] - LENS_OFF[index]) * shown)
  const full = glow.rgb.map(byte).join(', ')
  return {
    background: `rgb(${at(0)}, ${at(1)}, ${at(2)})`,
    boxShadow: `inset 0 0 0 2px rgba(255, 255, 255, ${0.08 + shown * 0.25}), 0 0 ${Math.round(shown * 30)}px ${Math.round(shown * 5)}px rgba(${full}, ${0.6 * shown})`,
    '--pool': `rgb(${full})`,
    '--lit': String(Math.round(shown * 100) / 100)
  } as CSSProperties
}

const key = (fixtureId: string, param: string): string => `${fixtureId}\u0000${param}`

/** A look as the levels each light would be held at: a group's level reaches each member. */
function heldFrom(lighting: LightingSettings, look: readonly LightLevel[]): DmxProgrammerValue[] {
  const bySlot = new Map<string, DmxProgrammerValue>()
  for (const level of look) {
    for (const fixture of targetFixtures(lighting, level.target, level.id)) {
      const address = resolveParam(lighting, fixture, level.param)
      if (address === null) continue
      bySlot.set(key(fixture.id, level.param), { ...address, v: Math.max(0, Math.min(1, level.value)), fixtureId: fixture.id, param: level.param })
    }
  }
  return [...bySlot.values()]
}

/** How many lights a look touches. */
export function lookLights(lighting: LightingSettings, look: readonly LightLevel[]): number {
  return new Set(heldFrom(lighting, look).map(value => value.fixtureId)).size
}

/** A look as a few dots of its colours, for the cue's sentence. */
export function LookDots({ lighting, look }: { lighting: LightingSettings; look: readonly LightLevel[] }) {
  const values = heldFrom(lighting, look)
  if (values.length === 0) return null
  const held = new Map(values.map(value => [key(value.fixtureId, value.param), value.v]))
  const touched = new Set(values.map(value => value.fixtureId))
  const dots = lighting.fixtures.filter(fixture => touched.has(fixture.id)).slice(0, 6).map(fixture => {
    const glow = glowOf(shapeOf(lighting, fixture), param => held.get(key(fixture.id, param.key)) ?? param.home)
    return <i key={fixture.id} style={{ background: lensStyle(glow).background }} />
  })
  return <span className="rd-lx-dots" aria-hidden="true">{dots}</span>
}

// ── Colours to pick ──────────────────────────────────────────────────────────

const SWATCHES: Array<{ name: string; rgb: [number, number, number] }> = [
  { name: 'White', rgb: [1, 1, 1] },
  { name: 'Warm', rgb: [1, 0.72, 0.4] },
  { name: 'Red', rgb: [1, 0, 0] },
  { name: 'Orange', rgb: [1, 0.4, 0] },
  { name: 'Yellow', rgb: [1, 0.85, 0] },
  { name: 'Green', rgb: [0, 1, 0.15] },
  { name: 'Cyan', rgb: [0, 0.9, 1] },
  { name: 'Blue', rgb: [0, 0.15, 1] },
  { name: 'Purple', rgb: [0.55, 0, 1] },
  { name: 'Pink', rgb: [1, 0.1, 0.55] }
]

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.02
const sameRgb = (mix: Mix, rgb: readonly [number, number, number]): boolean => near(mix.red, rgb[0]) && near(mix.green, rgb[1]) && near(mix.blue, rgb[2])
const hex = (rgb: readonly [number, number, number]): string => `#${rgb.map(value => byte(value).toString(16).padStart(2, '0')).join('')}`
const fromHex = (value: string): [number, number, number] => [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16) / 255) as [number, number, number]


// ── Addresses that clash ─────────────────────────────────────────────────────

interface Move { fixture: PatchedFixture; universe: number; address: number }

/**
 * The rig with every light that shares an address, or runs off the end of its line, moved to
 * the next free place: the first to hold an address keeps it. Null when nothing needs to
 * move, or there is nowhere left to move it to.
 */
function settle(lighting: LightingSettings): { lighting: LightingSettings; moved: Move[] } | null {
  const kept: PatchedFixture[] = []
  const displaced: PatchedFixture[] = []
  const taken: Array<{ universe: number; first: number; last: number }> = []
  for (const fixture of lighting.fixtures) {
    const span = addressSpan(lighting, fixture)
    if (span === null) { kept.push(fixture); continue }
    const clashes = span.last > DMX_LIMITS.slots || taken.some(other => other.universe === fixture.universe && other.first <= span.last && span.first <= other.last)
    if (clashes) displaced.push(fixture)
    else { kept.push(fixture); taken.push({ universe: fixture.universe, ...span }) }
  }
  if (displaced.length === 0) return null
  let next: LightingSettings = { ...lighting, fixtures: kept }
  const moved: Move[] = []
  for (const fixture of displaced) {
    const channels = modeOf(lighting, fixture)?.channels ?? 1
    const here = nextFreeAddress(next, fixture.universe, channels)
    const place = here !== null ? { universe: fixture.universe, address: here } : roomFor(next, channels)
    if (place === null) return null
    moved.push({ fixture, ...place })
    next = { ...next, fixtures: [...next.fixtures, { ...fixture, ...place }] }
  }
  const placed = new Map(next.fixtures.map(fixture => [fixture.id, fixture]))
  return { lighting: { ...lighting, fixtures: lighting.fixtures.map(fixture => placed.get(fixture.id) ?? fixture) }, moved }
}

// ── The page ─────────────────────────────────────────────────────────────────

const FADE_OUT_MS = 2000
const FLASH_MS = 3000
/** With this many channels or fewer beyond brightness and colour, a light's are all shown. */
const CHANNELS_SHOWN = 4

/** The cue whose look has been put on the stage to be changed, so coming back to the page does not put it there again. */
let loadedLook: string | null = null
// A look is often closed as the page goes away (the cue is updated and shown, another page is
// pressed): the next time that cue's look is opened, it is put on the stage afresh.
useNav.subscribe(state => { if (state.lookCueId === null) loadedLook = null })

const cueLabel = (cue: Cue): string => `cue ${cue.number}`.trim()

/** A channel some of the selected lights have, beyond their brightness and colour. */
interface Channel {
  param: FixtureParam
  lights: PatchedFixture[]
  sum: number
  held: boolean
}

export function Lights() {
  const lighting = useStore(s => s.lighting)
  const setLighting = useStore(s => s.setLighting)
  const cues = useStore(s => s.cues)
  const selectedId = useStore(s => s.selectedId)
  const status = useStore(s => s.showServices.find(service => service.id === DMX_SERVICE_ID))
  const lookCueId = useNav(s => s.lookCueId)
  const editLook = useNav(s => s.editLook)

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [held, setHeld] = useState<Map<string, DmxProgrammerValue>>(new Map())
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState<{ text: string; cueId?: string } | null>(null)
  /** Whether what the selected lights are is said under the stage. */
  const [about, setAbout] = useState(false)
  /** The group whose lights are being chosen on the stage. */
  const [grouping, setGrouping] = useState<string | null>(null)
  const [reach, setReach] = useState(false)
  // One function for as long as the page is up: the sheet listens for Escape with it, and has
  // to have been listening since before any word in it was opened.
  const closeReach = useCallback(() => setReach(false), [])
  /** Channels brought to hand with the plus. */
  const [asked, setAsked] = useState<Set<string>>(new Set())
  /** Whether a light has been taken out of the look being changed: a look left with none can then be kept. */
  const [tookOut, setTookOut] = useState(false)
  const touchedAt = useRef(0)
  const lastMix = useRef(new Map<string, Mix>())

  const fixtures = lighting.fixtures
  const byId = useMemo(() => new Map(fixtures.map(fixture => [fixture.id, fixture])), [fixtures])
  const shapes = useMemo(() => new Map(fixtures.map(fixture => [fixture.id, shapeOf(lighting, fixture)])), [lighting, fixtures])
  const warnings = useMemo(() => patchWarnings(lighting), [lighting])
  const flagged = useMemo(() => new Set(warnings.flatMap(warning => warning.fixtureIds)), [warnings])
  const settled = useMemo(() => (warnings.some(warning => warning.kind !== 'unknown-type') ? settle(lighting) : null), [lighting, warnings])

  // What is really going out, read back ten times a second while the page is open. The lines
  // of the lights being looked at are read first, where there are more lines than one reading takes.
  const watched = useMemo(() => {
    const looked = about ? fixtures.filter(fixture => selected.has(fixture.id)).map(fixture => fixture.universe) : []
    const rest = fixtures.map(fixture => fixture.universe).sort((a, b) => a - b)
    return [...new Set([...looked, ...rest])].slice(0, MONITOR_UNIVERSES_PER_REQUEST)
  }, [fixtures, selected, about])
  const monitor = useDmxMonitor(watched)
  const { eos, refresh: refreshEos } = useEosState(true)
  const eosOn = lighting.eos?.enabled === true
  const eosSyncLevels = eosOn && lighting.eos?.syncLevels === true
  const blackout = monitor?.blackout ?? false
  const frames = useMemo(() => new Map<number, DmxMonitorUniverse>((monitor?.frames ?? []).map(frame => [frame.universe, frame])), [monitor])

  // The engine holds the levels, so what it says is what is held; the page's own copy only
  // runs ahead of it for the half second after a slider moves.
  useEffect(() => {
    if (monitor === null || Date.now() - touchedAt.current < 500) return
    setHeld(previous => {
      const theirs = monitor.programmer
      if (theirs.length === previous.size && theirs.every(value => previous.get(key(value.fixtureId, value.param))?.v === value.v)) return previous
      return new Map(theirs.map(value => [key(value.fixtureId, value.param), value]))
    })
  }, [monitor])

  // A light that has left the rig cannot stay selected.
  useEffect(() => {
    setSelected(previous => [...previous].every(id => byId.has(id)) ? previous : new Set([...previous].filter(id => byId.has(id))))
  }, [byId])

  const editing = lookCueId === null ? undefined : cues.find((cue): cue is LightCue => cue.id === lookCueId && cue.type === 'light')
  const lightCues = cues.filter((cue): cue is LightCue => cue.type === 'light')
  const group = grouping === null ? undefined : lighting.groups.find(entry => entry.id === grouping)

  const hold = (values: DmxProgrammerValue[], replace = false): void => {
    touchedAt.current = Date.now()
    setHeld(previous => {
      const next = replace ? new Map<string, DmxProgrammerValue>() : new Map(previous)
      for (const value of values) next.set(key(value.fixtureId, value.param), value)
      return next
    })
  }

  // Opened from a cue's sentence: its look is put on the stage, to be seen and changed.
  useEffect(() => {
    if (lookCueId === null) { loadedLook = null; return }
    if (loadedLook === lookCueId) return
    const state = useStore.getState()
    const cue = state.cues.find((entry): entry is LightCue => entry.id === lookCueId && entry.type === 'light')
    if (cue === undefined) { editLook(null); return }
    loadedLook = lookCueId
    const values = heldFrom(state.lighting, cue.look)
    hold(values, true)
    setSelected(new Set(values.map(value => value.fixtureId)))
    setNote(null)
    setTookOut(false)
    void lightingCommand('clearProgrammer').then(() => { if (values.length > 0) void lightingCommand('program', { values }) })
  }, [lookCueId, editLook])

  /** What a channel is at on stage now: the frame going out, or where that cannot be seen, what is held. */
  const output = (fixture: PatchedFixture, param: FixtureParam): number => {
    const frame = frames.get(fixture.universe)?.output
    const address = frame === undefined ? null : resolveParam(lighting, fixture, param.key)
    if (frame === undefined || address === null) return held.get(key(fixture.id, param.key))?.v ?? param.home
    return (frame[address.s] ?? 0) / 255
  }
  /** What a channel is set to: what is held, and under that what the cues are doing. */
  const wanted = (fixture: PatchedFixture, param: FixtureParam): number => held.get(key(fixture.id, param.key))?.v ?? output(fixture, param)

  const chosen = fixtures.filter(fixture => selected.has(fixture.id))
  const intents = chosen.map(fixture => ({ fixture, shape: shapes.get(fixture.id) as Shape, intent: intentOf(shapes.get(fixture.id) as Shape, param => wanted(fixture, param)) }))
  const dimmable = intents.filter((entry): entry is typeof entry & { intent: Intent } => entry.intent !== null)
  const colourable = dimmable.filter(entry => entry.shape.colour)
  const brightness = dimmable.length === 0 ? 0 : dimmable.reduce((sum, entry) => sum + entry.intent.b, 0) / dimmable.length
  const shared = colourable.length > 0 && colourable.every(entry => entry.intent.b > 0) ? colourable[0].intent.mix : null
  const sharedByAll = shared !== null && colourable.every(entry => sameRgb(entry.intent.mix, [shared.red, shared.green, shared.blue]))

  // Every channel the selected lights have that the brightness slider and the colours do not
  // drive: pan and tilt, a colour wheel, white, amber and UV on their own, a strobe.
  const channels: Channel[] = []
  for (const { fixture, shape, intent } of intents) {
    for (const param of paramsOf(lighting, fixture)) {
      const driven = intent !== null && (param.key === shape.dimmer?.key || (shape.colour && (param.kind === 'red' || param.kind === 'green' || param.kind === 'blue')))
      if (driven) continue
      let channel = channels.find(entry => entry.param.key === param.key)
      if (channel === undefined) { channel = { param, lights: [], sum: 0, held: false }; channels.push(channel) }
      channel.lights.push(fixture)
      channel.sum += wanted(fixture, param)
      channel.held = channel.held || held.has(key(fixture.id, param.key))
    }
  }
  const atHand = channels.length <= CHANNELS_SHOWN ? channels : channels.filter(channel => channel.held || asked.has(channel.param.key))
  const offered = channels.filter(channel => !atHand.includes(channel))

  /** The channels a light is driven to for a brightness and a colour. */
  const valuesFor = (fixture: PatchedFixture, shape: Shape, intent: Intent): DmxProgrammerValue[] => {
    const values: DmxProgrammerValue[] = []
    const push = (param: FixtureParam | null | undefined, v: number): void => {
      if (param === null || param === undefined) return
      const address = resolveParam(lighting, fixture, param.key)
      if (address !== null) values.push({ ...address, v: Math.max(0, Math.min(1, v)), fixtureId: fixture.id, param: param.key })
    }
    push(shape.dimmer, intent.b)
    if (shape.colour) {
      const scale = shape.dimmer === null ? intent.b : 1
      for (const kind of MIX_KINDS) push(shape.mix[kind], intent.mix[kind] * scale)
    }
    return values
  }

  const send = (values: DmxProgrammerValue[]): void => {
    if (values.length === 0) return
    hold(values)
    setNote(null)
    void lightingCommand('program', { values })
  }

  const setBrightness = (b: number): void => {
    const clamped = Math.max(0, Math.min(1, b))
    send(dimmable.flatMap(({ fixture, shape, intent }) => {
      // A colour light with no colour in it would stay dark however far it is raised: it
      // comes up in the colour it last had, or white.
      const mix = shape.colour && dark(intent.mix) ? lastMix.current.get(fixture.id) ?? WHITE : intent.mix
      if (shape.colour && !dark(mix)) lastMix.current.set(fixture.id, mix)
      return valuesFor(fixture, shape, { b: clamped, mix })
    }))
    if (eosSyncLevels) {
      const chans = chosen.map(f => f.eosChannel).filter((c): c is number => c !== undefined)
      if (chans.length > 0) void eosSetChannels(chans, Math.round(clamped * 100))
    }
  }

  const setFixtureBrightness = (fixtureId: string, b: number): void => {
    const fixture = byId.get(fixtureId)
    if (fixture === undefined) return
    const shape = shapes.get(fixtureId)
    if (shape === undefined) return
    const intent = intentOf(shape, param => wanted(fixture, param))
    if (intent === null) return
    const clamped = Math.max(0, Math.min(1, b))
    const mix = shape.colour && dark(intent.mix) ? lastMix.current.get(fixture.id) ?? WHITE : intent.mix
    if (shape.colour && !dark(mix)) lastMix.current.set(fixture.id, mix)
    send(valuesFor(fixture, shape, { b: clamped, mix }))
    if (eosSyncLevels && fixture.eosChannel !== undefined) {
      void eosSetChannels([fixture.eosChannel], Math.round(clamped * 100))
    }
  }

  const setColour = (rgb: [number, number, number]): void => {
    const mix = mixOf(rgb)
    send(colourable.flatMap(({ fixture, shape, intent }) => {
      lastMix.current.set(fixture.id, mix)
      // Picking a colour for a light that is out brings it up to show it.
      return valuesFor(fixture, shape, { b: intent.b > 0 ? intent.b : 1, mix })
    }))
    if (eosSyncLevels) {
      const chans = chosen.map(f => f.eosChannel).filter((c): c is number => c !== undefined)
      if (chans.length > 0) {
        const [h, s] = rgbToHs(rgb[0], rgb[1], rgb[2])
        void eosSetColor(chans, h, s)
      }
    }
  }

  const setChannel = (channel: Channel, v: number): void => {
    send(channel.lights.flatMap(fixture => {
      const address = resolveParam(lighting, fixture, channel.param.key)
      return address === null ? [] : [{ ...address, v, fixtureId: fixture.id, param: channel.param.key }]
    }))
  }

  const letGo = (): void => {
    touchedAt.current = Date.now()
    setHeld(new Map())
    void lightingCommand('clearProgrammer')
  }

  /**
   * The lights in the hand, taken out of the look being changed: they are let go, so the stage
   * shows them as the show has them without this cue, and the cue is kept without them.
   */
  const takeOut = (): void => {
    const out = new Set(chosen.map(fixture => fixture.id))
    const rest = [...held.values()].filter(value => !out.has(value.fixtureId))
    hold(rest, true)
    setSelected(new Set())
    setTookOut(true)
    void lightingCommand('clearProgrammer').then(() => { if (rest.length > 0) void lightingCommand('program', { values: rest }) })
  }

  /**
   * What is held, made whole: every light that was touched is recorded with its brightness
   * and all of its colour, as they stand on stage, and not only the channels that were
   * moved — a cue that set a colour and left the dimmer at nothing would light nothing.
   */
  const whole = (): DmxProgrammerValue[] => {
    const values = [...held.values()].filter(value => byId.has(value.fixtureId))
    const have = new Set(values.map(value => key(value.fixtureId, value.param)))
    for (const id of new Set(values.map(value => value.fixtureId))) {
      const fixture = byId.get(id) as PatchedFixture
      for (const param of paramsOf(lighting, fixture)) {
        if (!SEEN.has(param.kind) || have.has(key(id, param.key))) continue
        const address = resolveParam(lighting, fixture, param.key)
        if (address === null) continue
        values.push({ ...address, v: blackout ? param.home : output(fixture, param), fixtureId: id, param: param.key })
      }
    }
    return values
  }

  /** A name for a look, from what it looks like. */
  const lookName = (values: DmxProgrammerValue[]): string => {
    const at = new Map(values.map(value => [key(value.fixtureId, value.param), value.v]))
    const lights = [...new Set(values.map(value => value.fixtureId))].map(id => byId.get(id)).filter((fixture): fixture is PatchedFixture => fixture !== undefined)
    const read = lights.map(fixture => ({ fixture, shape: shapes.get(fixture.id) as Shape, intent: intentOf(shapes.get(fixture.id) as Shape, param => at.get(key(fixture.id, param.key)) ?? param.home) }))
    const lit = read.filter(entry => entry.intent !== null && entry.intent.b > 0)
    if (read.length > 0 && lit.length === 0) return 'Lights out'
    const colours = lit.filter(entry => entry.shape.colour)
    const swatch = colours.length === lit.length && colours.length > 0
      ? SWATCHES.find(entry => colours.every(light => sameRgb((light.intent as Intent).mix, entry.rgb)))
      : undefined
    if (swatch === undefined) return 'Lights'
    return lit.length === 1 ? `${lit[0].fixture.name} ${swatch.name.toLowerCase()}` : `${swatch.name} wash`
  }

  const saveNew = (): void => {
    const values = whole()
    if (values.length === 0) return
    const state = useStore.getState()
    const number = numberAfter(state.cues, state.selectedId)
    state.addCue('light', state.selectedId ?? undefined, {
      look: recordLook([], values, 'replace'), name: lookName(values), ...(number === undefined ? {} : { number })
    } as Partial<LightCue>)
    const after = useStore.getState()
    const made = after.cues.find(cue => cue.id === after.selectedId)
    letGo()
    if (editing !== undefined) editLook(null)
    setNote(made === undefined ? { text: 'Saved as a new cue.' } : { text: `Saved as ${cueLabel(made)}, ${made.name}.`, cueId: made.id })
  }

  const update = (cue: LightCue, mode: 'merge' | 'replace'): void => {
    const values = whole()
    useStore.getState().updateCue(cue.id, { look: recordLook(cue.look, values, mode) } as Partial<LightCue>)
    letGo()
    if (editing !== undefined) {
      // It came from the cue, and goes back to it.
      editLook(null)
      showCueInOrder(cue.id)
      return
    }
    setNote({ text: `${cueLabel(cue)[0].toUpperCase()}${cueLabel(cue).slice(1)} now has this look too.`, cueId: cue.id })
  }

  const fadeAllOut = (): void => {
    void releaseLight(null, FADE_OUT_MS)
    letGo()
  }

  /** A press on a light: into or out of the selection, or of the group being changed. */
  const press = (id: string): void => {
    if (group !== undefined) {
      edit(now => {
        const members = now.groups.find(entry => entry.id === group.id)?.fixtureIds ?? []
        return updateGroup(now, group.id, { fixtureIds: members.includes(id) ? members.filter(member => member !== id) : [...members, id] })
      })
      return
    }
    setSelected(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const flash = (): void => {
    void lightingCommand('identify', { values: chosen.flatMap(fixture => identifyLook(lighting, fixture)), ms: FLASH_MS })
  }

  /** A group of the lights selected, or an empty one whose lights are then pressed. */
  const makeGroup = (name: string): void => {
    const ids = chosen.map(fixture => fixture.id)
    const next = addGroup(useStore.getState().lighting, name, ids)
    setLighting(next)
    if (ids.length === 0) setGrouping(next.groups[next.groups.length - 1].id)
  }

  // ── How things stand ──
  const sending = lighting.outputs.filter(entry => entry.enabled)
  const hasReach = sending.length > 0 || eosOn
  const loose = eosOn && sending.length === 0
    ? []
    : [...new Set(fixtures.map(fixture => fixture.universe))].filter(line => !sending.some(entry => entry.universe === line))
  const looseLights = fixtures.filter(fixture => loose.includes(fixture.universe)).length
  const failing = status !== undefined && (status.state === 'failed' || status.state === 'degraded')
  const trouble = failing ? status.error ?? status.detail : monitor?.error ?? null
  const level: Level = failing ? 'broken' : looseLights > 0 || trouble !== null || warnings.length > 0 ? 'look' : 'ok'

  const connect = (): void => {
    let next = lighting
    const protocol = lighting.outputs[0]?.protocol ?? 'sacn'
    for (const line of loose) {
      if (next.outputs.some(entry => entry.universe === line)) {
        next = { ...next, outputs: next.outputs.map(entry => entry.universe === line ? { ...entry, enabled: true } : entry) }
      } else if (next.outputs.length < DMX_LIMITS.outputs) {
        next = addOutput(next, line, protocol)
      }
    }
    setLighting(next)
  }

  const way = (
    <Word className="rd-tok" empty={!hasReach} open={reach} title="How the lights are reached" onPress={() => setReach(true)}>
      {!hasReach ? 'not sent anywhere' : reachWords(lighting)}
    </Word>
  )
  const reachSheet = reach && <LightsReach onClose={closeReach} />

  if (fixtures.length === 0) {
    return (
      <Page name="lights">
        {eos !== null && (
          <div className="rd-lx-stage rd-lx-stage-empty">
            <LightsEosBar
              eos={eos}
              onRefresh={refreshEos}
              onImported={(ids, summary) => { setSelected(new Set(ids)); setNote({ text: summary }) }}
              onOpenReach={() => setReach(true)}
            />
          </div>
        )}
        <Blank title="No lights in this show yet" icon={<Ico name="light" />}>
          <AddLights onAdded={ids => setSelected(new Set(ids))} />
          <p>
            They are sent over the network to the box your lights plug into,{' '}
            <Word className="rd-tok" open={reach} onPress={() => setReach(true)}>{!hasReach ? 'as sACN to begin with' : `as ${reachWords(lighting)}`}</Word>.
          </p>
        </Blank>
        {reachSheet}
      </Page>
    )
  }

  const count = fixtures.length === 1 ? '1 light' : `${fixtures.length} lights`
  let lead: ReactNode
  let fix: ReactNode = null
  if (!hasReach) {
    lead = <>{count}, {way} yet.</>
    fix = <button className="rd-btn rd-btn-main" onClick={connect}>Connect {fixtures.length === 1 ? 'it' : 'them'}</button>
  } else {
    lead = (
      <>
        {count}, sent over {way}
        {looseLights > 0 ? <>, {looseLights === fixtures.length ? 'none' : `${looseLights}`} of them {looseLights === fixtures.length ? 'connected' : 'not connected'}.</> : '.'}
      </>
    )
    if (looseLights > 0) fix = <button className="rd-btn rd-btn-main" onClick={connect}>Connect {looseLights === 1 ? 'it' : 'them'}</button>
  }

  // Addresses that clash, said with the one press that sorts them out; the lights are marked on the stage.
  const named = (id: string): string => byId.get(id)?.name ?? 'A light'
  const clashing = warnings.filter(warning => warning.kind !== 'unknown-type')
  const clashed = new Set(clashing.flatMap(warning => warning.fixtureIds))
  const lost = warnings.filter(warning => warning.kind === 'unknown-type').map(warning => warning.fixtureIds[0])
  const clashSaid = clashing.length === 0 ? null
    : clashing.length === 1 && clashing[0].kind === 'clash' ? `${named(clashing[0].fixtureIds[0])} and ${named(clashing[0].fixtureIds[1])} share an address.`
      : clashing.length === 1 ? `${named(clashing[0].fixtureIds[0])} runs past address ${DMX_LIMITS.slots}, the end of its line.`
        : `${clashed.size} lights are on addresses that clash.`
  const move = settled?.moved.length === 1 ? settled.moved[0] : null
  const settleSaid = settled === null ? null
    : move !== null ? `Move ${move.fixture.name} to address ${move.address}${move.universe === move.fixture.universe ? '' : ` on line ${move.universe}`}`
      : 'Give each its own address'

  const inLook = new Set([...held.values()].filter(value => byId.has(value.fixtureId)).map(value => value.fixtureId))
  const heldLights = inLook.size
  const groupOn = (ids: readonly string[]): boolean => ids.length > 0 && ids.length === selected.size && ids.every(id => selected.has(id))
  const lit = (id: string): boolean => (group !== undefined ? group.fixtureIds.includes(id) : selected.has(id))
  const selectedEosChannels = chosen.map(f => f.eosChannel).filter((c): c is number => c !== undefined)

  const visuals = new Map<string, FixtureVisual>()
  for (const fixture of fixtures) {
    const shape = shapes.get(fixture.id) as Shape
    const dmxGlow = glowOf(shape, param => output(fixture, param))
    const isHeld = paramsOf(lighting, fixture).some(param => held.has(key(fixture.id, param.key)))
    // When linked to ETC Eos and DMX output is dark, show live Eos console channel level.
    const eosPct = eos !== null && fixture.eosChannel !== undefined ? eos.channelLevels[fixture.eosChannel] : undefined
    const glow: Glow = !blackout && dmxGlow.level <= 0.004 && eosPct !== undefined && eosPct > 0
      ? { rgb: dmxGlow.rgb, level: eosPct / 100 }
      : dmxGlow
    const addrPart = `Address ${fixture.address}${fixture.universe === 1 ? '' : `, line ${fixture.universe}`}`
    visuals.set(fixture.id, {
      lens: lensStyle(glow),
      level: glow.level,
      isHeld,
      isWarn: flagged.has(fixture.id),
      isSelected: lit(fixture.id),
      title: fixture.eosChannel !== undefined ? `Ch ${fixture.eosChannel} · ${addrPart}` : addrPart
    })
  }

  return (
    <Page name="lights">
      <Lead level={level} aside={<>{fix}<button className="rd-btn" data-on={adding} onClick={() => setAdding(value => !value)}><Ico name="plus" />Add lights</button></>}>
        {lead}
      </Lead>

      {(trouble !== null || warnings.length > 0) && (
        <div className="rd-lx-trouble">
          {trouble !== null && <p><Ico name="warn" />{trouble}</p>}
          {clashSaid !== null && (
            <p>
              <Ico name="warn" />{clashSaid}
              {settled !== null && <button className="rd-btn" onClick={() => setLighting(settled.lighting)}>{settleSaid}</button>}
            </p>
          )}
          {lost.length > 0 && (
            <p>
              <Ico name="warn" />{lost.length === 1 ? `${named(lost[0])} is a kind of light this show has lost.` : `${lost.length} lights are a kind this show has lost.`}
              <button className="rd-btn" onClick={() => { setGrouping(null); setSelected(new Set(lost)); setAbout(true) }}>Choose {lost.length === 1 ? 'its' : 'their'} kind</button>
            </p>
          )}
        </div>
      )}

      {adding && <AddLights onAdded={ids => { setSelected(new Set(ids)); setAdding(false) }} />}

      <div className="rd-lx-stage" data-blackout={blackout}>
        {eos !== null && (
          <LightsEosBar
            eos={eos}
            onRefresh={refreshEos}
            onImported={(ids, summary) => { setSelected(new Set(ids)); setNote({ text: summary }) }}
            onOpenReach={() => setReach(true)}
          />
        )}

        <div className="rd-lx-top">
          <button className="rd-lx-chip" data-on={selected.size === fixtures.length} onClick={() => setSelected(new Set(fixtures.map(fixture => fixture.id)))}>All</button>
          {lighting.groups.map(entry => {
            const ids = entry.fixtureIds.filter(id => byId.has(id))
            return (
              <span key={entry.id} className="rd-lx-group" data-on={groupOn(ids)} data-changing={entry.id === grouping}>
                <button className="rd-lx-chip" title={ids.length === 1 ? '1 light' : `${ids.length} lights`} onClick={() => { setGrouping(null); setSelected(groupOn(ids) ? new Set() : new Set(ids)) }}>{entry.name}</button>
                <Pop className="rd-lx-chip rd-lx-chip-more" title={`Change ${entry.name}`} label={<Ico name="down" />}>
                  {close => (
                    <span className="rd-lx-groupedit">
                      <Typed value={entry.name} placeholder="Group name" onDone={name => { if (name !== '') edit(now => updateGroup(now, entry.id, { name })) }} />
                      <span className="rd-pick">
                        <button onClick={() => { setGrouping(entry.id); close() }}>Change its lights</button>
                        <button className="rd-btn-danger" onClick={() => { close(); edit(now => removeGroup(now, entry.id)) }}>Delete the group</button>
                      </span>
                    </span>
                  )}
                </Pop>
              </span>
            )
          })}
          <Pop className="rd-lx-chip rd-lx-chip-new" title={chosen.length === 0 ? 'Make a group' : 'Make a group of the selected lights'} label={<><Ico name="plus" />Group</>}>
            {() => <Typed make value="" placeholder={`Group ${lighting.groups.length + 1}`} onDone={makeGroup} />}
          </Pop>
          {chosen.length > 0 && <button className="rd-lx-chip" onClick={() => setSelected(new Set())}>None</button>}
          <span className="rd-lx-gap" />
          <button className="rd-btn" onClick={fadeAllOut} disabled={heldLights === 0 && (monitor?.holding.length ?? 0) === 0} title="Every light fades out over two seconds">Fade all out</button>
          <span className="rd-lx-blackout">
            Blackout
            <button className="rd-switch" role="switch" aria-checked={blackout} aria-label="Blackout" onClick={() => void lightingCommand('blackout', { on: !blackout })} />
          </span>
        </div>

        {blackout && <p className="rd-lx-dark">Blackout is on, so nothing reaches the stage.</p>}

        <LightsSheet
          lighting={lighting}
          eos={eos}
          visuals={visuals}
          selected={selected}
          grouping={grouping}
          onPressFixture={press}
          onSelectMany={ids => { setGrouping(null); setSelected(new Set(ids)) }}
          onDoubleClickFixture={id => { if (group === undefined) { setSelected(new Set([id])); setAbout(true) } }}
          onDragDimFixture={setFixtureBrightness}
          onSelectGroup={ids => { setGrouping(null); setSelected(new Set(ids)) }}
          onApplyColourRgb={setColour}
        />

        <div className="rd-lx-hand">
          {group !== undefined ? (
            <>
              <span className="rd-lx-hint">Press the lights that belong in <b>{group.name}</b>.</span>
              <span className="rd-lx-acts"><button className="rd-btn rd-btn-main" onClick={() => setGrouping(null)}>Done</button></span>
            </>
          ) : chosen.length === 0 ? (
            <span className="rd-lx-hint">Press the lights you want to change.</span>
          ) : (
            <>
              <Word className="rd-tok rd-lx-who" open={about} title={about ? undefined : chosen.length === 1 ? 'What it is and where it is addressed' : 'What they are and where they are addressed'} onPress={() => setAbout(value => !value)}>
                {chosen.length === 1 ? chosen[0].name : `${chosen.length} lights`}<Ico name="down" />
              </Word>
              <div className="rd-lx-set">
                {dimmable.length > 0 && (
                  <label className="rd-lx-bright">
                    <Ico name="sun" />
                    <input type="range" className="rd-range" min={0} max={1} step={0.01} value={brightness} aria-label="Brightness" onChange={e => setBrightness(Number(e.currentTarget.value))} />
                    <output>{percent(brightness)}</output>
                  </label>
                )}
                {colourable.length > 0 && (
                  <span className="rd-lx-swatches" role="group" aria-label="Colour">
                    {SWATCHES.map(swatch => (
                      <button key={swatch.name} className="rd-lx-swatch" title={swatch.name} aria-label={swatch.name} style={{ background: hex(swatch.rgb) }}
                        data-on={sharedByAll && shared !== null && sameRgb(shared, swatch.rgb)} onClick={() => setColour(swatch.rgb)} />
                    ))}
                    <label className="rd-lx-custom" title="Another colour">
                      <input type="color" aria-label="Another colour" value={shared !== null ? hex([shared.red, shared.green, shared.blue]) : '#ffffff'} onChange={e => setColour(fromHex(e.currentTarget.value))} />
                    </label>
                  </span>
                )}
              </div>
              <span className="rd-lx-acts">
                {editing !== undefined && chosen.some(fixture => inLook.has(fixture.id)) && (
                  <button className="rd-btn" onClick={takeOut} title={`${cueLabel(editing)[0].toUpperCase()}${cueLabel(editing).slice(1)} then leaves ${chosen.length === 1 ? 'this light as it is' : 'these lights as they are'}`}>
                    Take out of {cueLabel(editing)}
                  </button>
                )}
                <button className="rd-btn" onClick={flash} title="Flash, to see which this is">Flash</button>
                <button className="rd-icon-btn" title={chosen.length === 1 ? 'Take this light out of the show' : 'Take these lights out of the show'}
                  onClick={() => { setSelected(new Set()); setLighting(removeFixtures(lighting, chosen.map(fixture => fixture.id))) }}><Ico name="trash" /></button>
              </span>
              {(atHand.length > 0 || offered.length > 0) && (
                <div className="rd-lx-channels">
                  {atHand.map(channel => {
                    const value = channel.sum / channel.lights.length
                    return (
                      <label key={channel.param.key} className="rd-lx-channel" data-held={channel.held}>
                        <span>{channel.param.label}</span>
                        <input type="range" className="rd-range" min={0} max={1} step={channel.param.fineOffset === null ? 1 / 255 : 1 / 1000} value={value}
                          aria-label={channel.param.label} onChange={e => setChannel(channel, Number(e.currentTarget.value))} />
                        <output>{functionAt(channel.param, value) ?? percent(value)}</output>
                      </label>
                    )
                  })}
                  {offered.length > 0 && (
                    <Pop className="rd-lx-chip rd-lx-chip-new" title="Another of its channels" label={<><Ico name="plus" />Channel</>}>
                      {close => (
                        <span className="rd-pick rd-pick-list">
                          {offered.map(channel => (
                            <button key={channel.param.key} onClick={() => { setAsked(previous => new Set(previous).add(channel.param.key)); close() }}>{channel.param.label}</button>
                          ))}
                        </span>
                      )}
                    </Pop>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {about && group === undefined && chosen.length > 0 && <LightsAbout fixtures={chosen} frames={frames} blackout={blackout} flagged={flagged} />}

        {eos !== null && (
          <LightsEosCmdLine
            eos={eos}
            selectedChannels={selectedEosChannels}
            onAdjustSelectedLevel={req => {
              const target = req.mode === 'abs' ? req.value : Math.max(0, Math.min(1, brightness + req.value))
              setBrightness(target)
            }}
          />
        )}
      </div>

      {note !== null && heldLights === 0 && editing === undefined && (
        <p className="rd-lx-note" role="status">
          <Ico name="check" />{note.text}
          {note.cueId !== undefined && <button className="rd-link" onClick={() => showCueInOrder(note.cueId as string)}>Show it</button>}
        </p>
      )}

      {(heldLights > 0 || editing !== undefined) && (
        <div className="rd-lx-held" role="status">
          <i aria-hidden="true" />
          <p>
            {editing !== undefined
              ? <>Changing {cueLabel(editing)}, {editing.name || 'untitled'}.</>
              : <>{heldLights === 1 ? '1 light is' : `${heldLights} lights are`} held like this until you let go.</>}
          </p>
          {editing !== undefined ? (
            <button className="rd-btn rd-btn-main" disabled={heldLights === 0 && !tookOut} onClick={() => update(editing, 'replace')}>Update {cueLabel(editing)}</button>
          ) : (
            <button className="rd-btn rd-btn-main" onClick={saveNew}>Save as a cue</button>
          )}
          {editing !== undefined && <button className="rd-btn" disabled={heldLights === 0} onClick={saveNew}>Save as a new cue</button>}
          {editing === undefined && lightCues.length > 0 && (
            <Pop className="rd-btn" title="Add this to a cue that is already in the show" label={<>Add to a cue<Ico name="down" /></>}>
              {close => (
                <span className="rd-pick rd-pick-list">
                  {lightCues.map(cue => (
                    <button key={cue.id} data-on={cue.id === selectedId} onClick={() => { close(); update(cue, 'merge') }}>{cue.number} {cue.name || 'untitled'}</button>
                  ))}
                </span>
              )}
            </Pop>
          )}
          <button className="rd-btn" onClick={() => { letGo(); if (editing !== undefined) editLook(null) }}>Let go</button>
        </div>
      )}

      {reachSheet}
    </Page>
  )
}

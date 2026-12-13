import { Fragment, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { AudioCue, Cue, DevampCue, InputCue } from '../../../../shared/cue'
import type { VideoCue } from '../../../../shared/visual'
import { audioRoutingOf } from '../../../../shared/audioRouting'
import { formatDbtp, formatLufs } from '../../../../shared/loudness'
import { addMarker, slicePieces, slicesInUse, type CueSlices } from '../../../../shared/slices'
import { stopTargetsPatch } from '../../../../shared/cueTargets'
import { cueNameFromFile, DEFAULT_AUDIO_CUE_NAME, INPUT_DEFAULTS } from '../../utils/cueDefaults'
import { planNormalize } from '../../utils/normalize'
import { trimAmounts } from '../../utils/silenceTrim'
import { canAddMarkerAt, countInWords, formatMarkerTime, roundMarkerMs } from '../../utils/sliceMarkers'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import { AUDIO_MAX_SLICES } from '../../../../shared/audio'
import { CueIcon } from '../../utils/cueIcons'
import { Ico } from '../icons'
import { Num, percent, Pick, seconds, useWords, Word } from '../words'
import { addCueAfterSelection } from '../RunningOrder'
import type { DetailsMap, SentenceMap, SentenceProps } from './kit'
import { Adder, Drop, Line, Lines, type Offer } from './parts'
import { clock, Clock, listed, panWord, routed, Shape, shaped, ShapeGlyph, Slide, span, useFile, useOut } from './sound-parts'
import { Wave } from './sound-wave'
import { InputLevel, useInputs, useInputLevel } from './sound-input'
import { TargetPick } from './control-bits'
import './sound.css'

// Sound cues: a sound file, a live input, and releasing a sound from its loop.

// ── A sound file ────────────────────────────────────────────────────────────

/** The pieces a cut-up cue plays, or null while the file's length is not known. */
function piecesOf(cue: AudioCue) {
  const end = cue.endTime ?? (cue.duration > 0 ? cue.duration : null)
  return end === null || !cue.slices ? null : slicePieces(cue.slices, cue.startTime, end)
}

/** Whether the cue holds in a loop until something lets it go. */
function holds(cue: AudioCue): boolean {
  return slicesInUse(cue.slices) ? cue.slices.playCounts.some(count => count < 0) : cue.loopCount < 0
}

/**
 * A cut-up cue's slices, listed: where each begins and what it does. Pressing one finds its cut
 * on the waveform, which is where a slice is moved, counted and taken out.
 */
function SliceList({ cue, slices, close }: { cue: AudioCue; slices: CueSlices; close: () => void }) {
  const selected = useStore(s => s.selectedSliceMarker)
  const end = cue.endTime ?? (cue.duration > 0 ? cue.duration : null)
  const find = (index: number | null): void => {
    const state = useStore.getState()
    state.selectSliceMarker(index === null ? null : { cueId: cue.id, index })
    state.revealWaveform()
  }
  return (
    <span className="rd-pick rd-pick-list rd-csd-pick">
      <button onClick={() => find(null)}><b>1</b> from the start <small>{said(slices.playCounts[0] ?? 1)}</small></button>
      {slices.markers.map((marker, index) => {
        const outside = marker <= cue.startTime || (end !== null && marker >= end)
        return (
          <button key={index} data-on={selected?.cueId === cue.id && selected.index === index} title="Find this cut on the waveform" onClick={() => find(index)}>
            <b>{index + 2}</b> from {formatMarkerTime(marker)} <small>{outside ? 'outside the part that plays' : said(slices.playCounts[index + 1] ?? 1)}</small>
          </button>
        )
      })}
      <button onClick={() => { useStore.getState().setCueSlices(cue.id, null); close() }}>Make it one piece again</button>
      <em>Double-click the waveform to cut again.</em>
    </span>
  )
}

function AudioSentence({ cue, kit }: SentenceProps<AudioCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  const audio = cue as AudioCue
  const file = audio.filePath.split(/[\\/]/).pop() || 'choose a file'
  const pickFile = async (): Promise<void> => {
    const path = await audioEngine.pickFile()
    if (!path) return
    set(audio.name === DEFAULT_AUDIO_CUE_NAME || audio.name === 'Audio Cue' || audio.name === '' ? { filePath: path, name: cueNameFromFile(path) } : { filePath: path })
    try {
      const metadata = await audioEngine.prepare(audio.id, path)
      set({ duration: Math.round(metadata.durationMs) })
    } catch { /* the length arrives with the waveform */ }
  }
  const volume = (value: number): void => { set({ volume: value }); cueEngine.setLiveParameter(audio.id, 'volume', value) }

  // How many times it plays: −1 is until it is stopped. A cue cut into slices keeps a count
  // for each slice, on the waveform; one that is a single piece keeps it here.
  const slices = slicesInUse(audio.slices) ? audio.slices : null
  const cuts = slices === null ? 0 : slices.markers.length
  const plays = slices !== null ? slices.playCounts[0] ?? 1 : audio.loopCount < 0 ? -1 : audio.loopCount + 1
  const setPlays = (count: number): void => set({ loopCount: count < 0 ? -1 : count - 1, ...(slices !== null ? { slices: null } : {}) })
  const forever = cuts === 0 && plays < 0

  const fadeOut = audio.fadeOutDuration ?? 0
  const fadesIn = audio.fadeInDuration > 0 || open === 'in'
  const fadesOut = fadeOut > 0 || open === 'out'
  return (
    <p className={className}>
      {wait}{lead('Play')} <Word className="rd-tok" empty={audio.filePath === ''} title={audio.filePath || 'Choose the sound file'} onPress={() => { void pickFile() }}>{file}</Word>
      {' '}at {tok('vol', percent(audio.volume), <Slide value={audio.volume} min={0} max={1} step={0.01} say={percent} rest={1} restLabel="Full" onChange={volume} />)},
      {' '}{slices !== null && cuts > 0 ? <>in {tok('slices', tally(piecesOf(audio)?.length ?? cuts + 1, 'slice', 'slices'), <SliceList cue={audio} slices={slices} close={() => setOpen(null)} />)}</> : tok('loop', plays < 0 ? 'looping' : plays === 1 ? 'once' : plays === 0 ? 'no times' : tally(plays, 'time', 'times'), (
        <span className="rd-pick">
          <button data-on={plays === 1} onClick={() => { setPlays(1); setOpen(null) }}>once</button>
          <button data-on={plays > 1} onClick={() => { if (plays < 2) setPlays(2) }}>a number of times</button>
          {plays > 1 && <Num value={plays} unit="times" min={2} max={999} step={1} onChange={count => setPlays(Math.round(count))} />}
          <button data-on={plays < 0} onClick={() => { setPlays(-1); setOpen(null) }}>looping until stopped</button>
        </span>
      ))}
      {fadesIn && <>, fading in over {tok('in', <>{seconds(audio.fadeInDuration)}{shaped(audio.fadeInShape, 'linear') && <ShapeGlyph shape={audio.fadeInShape} usual="linear" />}</>, (
        <span className="rd-csd-fade">
          <Num value={audio.fadeInDuration / 1000} unit="s" onChange={value => set({ fadeInDuration: Math.round(value * 1000) })} />
          <Shape shape={audio.fadeInShape} usual="linear" onChange={fadeInShape => set({ fadeInShape })} />
        </span>
      ))}</>}
      {fadesOut && <>{fadesIn ? ' and out over ' : ', fading out over '}{tok('out', <>{seconds(fadeOut)}{shaped(audio.fadeOutShape, 'sCurve') && <ShapeGlyph shape={audio.fadeOutShape} usual="sCurve" down />}</>, (
        <span className="rd-csd-fade">
          <Num value={fadeOut / 1000} unit="s" onChange={value => set({ fadeOutDuration: Math.round(value * 1000) })} />
          <Shape shape={audio.fadeOutShape} usual="sCurve" down onChange={fadeOutShape => set({ fadeOutShape })} />
        </span>
      ))}</>}
      .{then}{more([
        delayClause,
        { id: 'in', label: 'A fade in', present: fadesIn },
        // A sound that loops until it is stopped has no end of its own to fade into.
        { id: 'out', label: 'A fade out at its end', present: fadesOut || forever }
      ])}
    </p>
  )
}

/** A length of silence: under a tenth of a second it is said in ms, or it would read as none. */
const cut = (ms: number): string => ms < 100 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`

/** What skipping the silence at a cue's ends comes to, for the end of its sentence. */
function silenceSaid(cue: AudioCue, refused: boolean): string {
  const sound = cue.soundRegion
  if (sound?.silent === true) return ', but this file is silent all through, so all of it plays'
  const amounts = trimAmounts({ ...cue, trimSilence: true })
  if (amounts === null || sound == null) return refused ? ', but the file could not be read to measure it' : ', once it has been measured'
  const sides = [amounts.headMs > 0 ? `${cut(amounts.headMs)} at the start` : null, amounts.tailMs > 0 ? `${cut(amounts.tailMs)} at the end` : null].filter(side => side !== null)
  if (sides.length > 0) return `: ${sides.join(' and ')}`
  const end = cue.endTime ?? sound.durationMs
  return sound.startMs < end && sound.endMs > cue.startTime ? ', and finds none' : ', but the part it plays is all silence'
}

/** What a slice does, in the sentence's own words. */
const said = (count: number): string => count < 0 ? 'loops until released' : countInWords(count).replace('skipped', 'is skipped')

/** A count and its noun, kept on one line of the sentence. */
const tally = (count: number, one: string, many: string): string => `${count}\u00a0${count === 1 ? one : many}`

/** What an audio cue has beyond its sentence. `loose` is true when nothing later in the show stops this sound. */
function AudioDetails({ cue, loose = false }: { cue: AudioCue; loose?: boolean }) {
  const updateCue = useStore(s => s.updateCue)
  const patchCues = useStore(s => s.patchCues)
  const refusedPath = useStore(s => s.silenceFailures[cue.id])
  const released = useStore(s => s.cues.some(entry => entry.type === 'devamp' && (entry as DevampCue).targetCueId === cue.id))
  const target = useStore(s => audioRoutingOf(s.audioSettings).loudnessTargetLufs)
  const ceiling = useStore(s => audioRoutingOf(s.audioSettings).truePeakCeilingDb)
  const { open, setOpen, tok } = useWords(cue.id)
  const file = useFile(cue.id, cue.filePath)
  const [measuring, setMeasuring] = useState(false)
  const [matched, setMatched] = useState<{ cueId: string; text: string } | null>(null)
  const set = (patch: Partial<AudioCue>): void => updateCue(cue.id, patch)
  // Speed, level and place are heard as they are moved on a cue that is playing.
  const live = (param: 'rate' | 'trim' | 'pan', field: 'playbackRate' | 'trim' | 'pan') => (value: number): void => {
    set({ [field]: value })
    cueEngine.setLiveParameter(cue.id, param, value)
  }

  const rows = file.channels === 1 ? ['Mono'] : file.channels > 2 ? Array.from({ length: file.channels }, (_, channel) => String(channel + 1)) : ['Left', 'Right']
  const out = useOut(cue, rows, tok, setOpen, set)
  if (cue.filePath === '') return null

  const length = cue.duration > 0 ? cue.duration : null
  const end = cue.endTime ?? length
  const lines: ReactNode[] = []
  const offers: Offer[] = []

  // Where in the file it starts and ends. The waveform's two handles are the same thing by hand.
  const partial = cue.startTime > 0 || cue.endTime !== null || open === 'start' || open === 'end'
  const startAt = (ms: number): void => set({ startTime: Math.max(0, Math.min(ms, (end ?? Infinity) - 1)) })
  const endAt = (ms: number): void => set({ endTime: Math.max(cue.startTime + 1, Math.min(ms, length ?? Infinity)) })
  offers.push({ id: 'part', label: 'Play only part of it', present: partial, add: () => setOpen('start') })
  if (partial) lines.push(
    <Line key="part">
      Starts {tok('start', cue.startTime > 0 ? `${clock(cue.startTime)} in` : 'at the beginning', <Clock value={cue.startTime} onChange={startAt} />)}
      {' '}and ends {tok('end', cue.endTime === null ? 'at the end' : `at ${clock(cue.endTime)}`, (
        <span className="rd-pick">
          <button data-on={cue.endTime === null} onClick={() => { set({ endTime: null }); setOpen(null) }}>at the end of the file</button>
          <button data-on={cue.endTime !== null} onClick={() => { if (cue.endTime === null) endAt(length ?? cue.startTime + 10_000) }}>at a time</button>
          {cue.endTime !== null && <Clock value={cue.endTime} onChange={endAt} />}
        </span>
      ))}.
      <Drop title="Play all of it" onPress={() => { set({ startTime: 0, endTime: null }); setOpen(null) }} />
    </Line>
  )

  // The silence a file carries at its ends. A file that has been measured says how much before it is asked.
  const quiet = cue.trimSilence === true ? null : trimAmounts({ ...cue, trimSilence: true })
  const quietMs = quiet === null ? 0 : quiet.headMs + quiet.tailMs
  offers.push({ id: 'silence', label: quietMs > 0 ? `Skip ${cut(quietMs)} of silence` : 'Skip silence at its ends', present: cue.trimSilence === true, add: () => set({ trimSilence: true }) })
  if (cue.trimSilence === true) lines.push(
    <Line key="silence">
      {tok('silence', 'Skips', (
        <Pick value="skip" options={[{ value: 'skip', label: 'skips the silence' }, { value: 'keep', label: 'plays the silence too' }]}
          onChange={value => { if (value === 'keep') set({ trimSilence: false }); setOpen(null) }} />
      ))} the silence at its ends{silenceSaid(cue, refusedPath !== undefined && refusedPath === cue.filePath)}.
      <Drop title="Play the silence too" onPress={() => { set({ trimSilence: false }); setOpen(null) }} />
    </Line>
  )

  // Slices: the file cut where the waveform is marked, each piece played a number of times,
  // held in a loop, or passed over. They are made and changed on the waveform, and the
  // sentence counts them; the first cut is made here, where the cursor is or halfway.
  const cutUp = slicesInUse(cue.slices) && cue.slices.markers.length > 0
  const firstCut = (): void => {
    const state = useStore.getState()
    const cursor = state.waveformCursor
    const from = cue.startTime
    const to = end ?? from
    const at = roundMarkerMs(cursor !== null && cursor.cueId === cue.id && cursor.ms > from && cursor.ms < to ? cursor.ms : (from + to) / 2)
    if (!canAddMarkerAt(cue.slices, at, length ?? 0, AUDIO_MAX_SLICES - 1)) return
    state.setCueSlices(cue.id, addMarker(cue.slices, at))
    state.selectSliceMarker({ cueId: cue.id, index: 0 })
    state.revealWaveform()
  }
  if (length !== null) offers.push({ id: 'slices', label: 'Cut it into slices', present: cutUp, add: firstCut })
  const speed = cue.playbackRate !== 1 || open === 'speed'
  offers.push({ id: 'speed', label: 'Speed', present: speed, add: () => setOpen('speed') })
  if (speed) lines.push(
    <Line key="speed">
      Plays at {tok('speed', `${Number(cue.playbackRate.toFixed(2))}×`, (
        <Slide value={cue.playbackRate} min={0.25} max={4} step={0.05} say={value => `${value.toFixed(2)}×`} rest={1} restLabel="Normal" onChange={live('rate', 'playbackRate')} />
      ))} speed{cue.playbackRate > 1 ? ', which makes it higher too' : cue.playbackRate < 1 ? ', which makes it lower too' : ''}.
      <Drop title="Back to normal speed" onPress={() => { live('rate', 'playbackRate')(1); setOpen(null) }} />
    </Line>
  )

  // The file's own loudness, before the cue's level: set by hand, or matched to the show's.
  const measured = cue.loudness != null && cue.loudness.filePath === cue.filePath ? cue.loudness : null
  const gain = cue.trim !== 1 || open === 'gain'
  const match = async (): Promise<void> => {
    setMeasuring(true)
    setMatched(null)
    try {
      const { patches, outcomes } = await planNormalize([cue], useStore.getState().audioSettings)
      if (Object.keys(patches).length > 0) patchCues(patches)
      const outcome = outcomes[0]
      if (outcome?.plan) {
        cueEngine.setLiveParameter(cue.id, 'trim', outcome.plan.trim)
        if (outcome.plan.limitedBy === 'ceiling') setMatched({ cueId: cue.id, text: `Held at ${formatLufs(outcome.plan.resultLufs)} to keep its peaks under ${ceiling.toFixed(1)} dBTP.` })
        else if (outcome.plan.limitedBy === 'range') setMatched({ cueId: cue.id, text: `Held at ${formatLufs(outcome.plan.resultLufs)}: it cannot be turned up further.` })
      } else if (outcome) setMatched({ cueId: cue.id, text: `Not matched: ${outcome.problem ?? 'there is nothing to measure'}.` })
    } finally { setMeasuring(false) }
  }
  const trimDb = cue.trim > 0 ? 20 * Math.log10(cue.trim) : -Infinity
  const pct = Math.round(cue.trim * 100)
  offers.push({ id: 'gain', label: 'Loudness', present: gain, add: () => setOpen('gain') })
  if (gain) lines.push(
    <Line key="gain">
      The file is {tok('gain', pct === 100 ? 'left as loud as it is' : pct === 0 ? 'turned right down' : `turned ${pct > 100 ? 'up' : 'down'} to ${pct}%`, (
        <span className="rd-csd-gain">
          <Slide value={cue.trim} min={0} max={2} step={0.01} say={percent} rest={1} restLabel="As it is" onChange={live('trim', 'trim')} />
          <button className="rd-btn" disabled={measuring} title={`Measure the file and set this so the cue plays at ${formatLufs(target)}, its peaks under ${ceiling.toFixed(1)} dBTP`} onClick={() => { void match() }}>
            {measuring ? 'Measuring…' : `Match the show at ${formatLufs(target)}`}
          </button>
          {measured !== null && !measured.silent && <small>The file measures {formatLufs(measured.integratedLufs)}, peaking at {formatDbtp(measured.truePeakDb)}.</small>}
          {matched !== null && matched.cueId === cue.id && <small role="status">{matched.text}</small>}
        </span>
      ))}
      {measured === null ? '' : measured.silent ? ', and is silent' : Number.isFinite(trimDb) ? `, which plays it at ${formatLufs(measured.integratedLufs + trimDb)}` : ''}.
      <Drop title="Leave the file as loud as it is" onPress={() => { live('trim', 'trim')(1); setMatched(null); setOpen(null) }} />
    </Line>
  )

  const panned = cue.pan !== 0 || open === 'pan'
  offers.push({ id: 'pan', label: 'Left or right', present: panned, add: () => setOpen('pan') })
  if (panned) lines.push(
    <Line key="pan">
      Sits {tok('pan', panWord(cue.pan), <Slide value={cue.pan} min={-1} max={1} step={0.01} say={panWord} wide rest={0} restLabel="Middle" onChange={live('pan', 'pan')} />)}.
      <Drop title="Back to the middle" onPress={() => { live('pan', 'pan')(0); setOpen(null) }} />
    </Line>
  )

  const goes = routed(cue) || open === 'way' || open === 'patch' || out.begun
  offers.push({ id: 'out', label: 'Where it comes out', present: goes, add: out.begin })
  if (goes) lines.push(<Fragment key="out">{out.line}</Fragment>)

  if (file.fault !== null) lines.push(<p key="fault" className="rd-line rd-csd-trouble" role="status"><Ico name="warn" />This file cannot be played: {file.fault}</p>)
  if (fadeOutUnreached(cue)) lines.push(<Line key="nofade" dim>It loops until it is stopped, so it never reaches its fade out.</Line>)

  const held = holds(cue)
  const release = (): void => useStore.getState().addCue('devamp', cue.id, { name: `Release ${cue.name}`, targetCueId: cue.id } as Partial<Cue>)
  return (
    <>
      <Wave cue={cue} file={file} />
      {lines.length > 0 && <Lines>{lines}</Lines>}
      {out.grid}
      <Adder offers={offers} />
      <div className="rd-csd-later">
        {loose && <span><Ico name="warn" />Nothing stops this</span>}
        <button className="rd-btn" onClick={() => addCueAfterSelection('fade')}><CueIcon type="fade" />Fade it out later</button>
        <button className="rd-btn" onClick={() => addCueAfterSelection('stop')}><CueIcon type="stop" />Stop it later</button>
        {held && !released && <button className="rd-btn" onClick={release}><CueIcon type="devamp" />Release it later</button>}
      </div>
    </>
  )
}

const fadeOutUnreached = (cue: AudioCue): boolean => (cue.fadeOutDuration ?? 0) > 0 && !slicesInUse(cue.slices) && cue.loopCount < 0

// ── A live input ────────────────────────────────────────────────────────────

/** Channels offered for an input that does not say how many it has before it is opened. */
const UNKNOWN_CHANNELS = 8

function InputSentence({ cue, kit }: SentenceProps<InputCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  const input = cue as InputCue
  const { devices, refused } = useInputs()
  const device = devices.find(entry => entry.id === input.device)
  const known = input.device === '' ? devices.find(entry => entry.isDefault) : device
  const count = Math.max(known !== undefined && known.channels > 0 ? known.channels : UNKNOWN_CHANNELS, ...input.inputChannels.map(channel => channel + 1))
  const toggle = (channel: number): void => set({
    inputChannels: input.inputChannels.includes(channel) ? input.inputChannels.filter(entry => entry !== channel) : [...input.inputChannels, channel].sort((a, b) => a - b)
  })
  const volume = (value: number): void => { set({ volume: value }); cueEngine.setLiveParameter(input.id, 'volume', value) }
  const fadesIn = input.fadeInDuration !== INPUT_DEFAULTS.fadeInDuration || open === 'in'
  const fadesOut = input.fadeOutDuration !== INPUT_DEFAULTS.fadeOutDuration || open === 'out'
  // An input stays open until something stops it, unless it is given a length: then it closes
  // itself when that is up, over its fade out. Emptied back to nothing, it runs on again.
  const lasts = input.duration > 0 || open === 'len'
  return (
    <p className={className}>
      {wait}{lead('Open')} {tok('device', input.device === '' ? 'the usual input' : device ? device.name : `${input.device}, which is not plugged in`, (
        <span className="rd-pick rd-pick-list rd-csd-pick">
          <button data-on={input.device === ''} onClick={() => { set({ device: '' }); setOpen(null) }}>the usual input</button>
          {input.device !== '' && device === undefined && <button data-on="true" onClick={() => setOpen(null)}>{input.device} <small>not plugged in</small></button>}
          {devices.map(entry => (
            <button key={entry.id} data-on={entry.id === input.device} onClick={() => { set({ device: entry.id }); setOpen(null) }}>
              {entry.name}{entry.channels > 0 && <> <small>{entry.channels} {entry.channels === 1 ? 'channel' : 'channels'}</small></>}
            </button>
          ))}
          {refused !== null && <em className="rd-csd-refused" role="status"><Ico name="warn" />{refused}</em>}
        </span>
      ))}
      {' '}{input.inputChannels.length === 1 ? 'channel' : 'channels'} {tok('channels', input.inputChannels.length === 0 ? 'to choose' : listed(input.inputChannels.map(channel => channel + 1)), (
        <span className="rd-csd-chans" role="group" aria-label="Channels">
          {Array.from({ length: count }, (_, channel) => (
            <button key={channel} data-on={input.inputChannels.includes(channel)} aria-pressed={input.inputChannels.includes(channel)} onClick={() => toggle(channel)}>{channel + 1}</button>
          ))}
        </span>
      ))}
      {' '}at {tok('vol', percent(input.volume), <Slide value={input.volume} min={0} max={1} step={0.01} say={percent} rest={1} restLabel="Full" onChange={volume} />)}
      {lasts && <> for {tok('len', span(input.duration), (
        <Num value={input.duration / 1000} unit="s" min={0} step={0.5} onChange={value => set({ duration: Math.max(0, Math.round(value * 1000)) })} />
      ))}</>}
      {fadesIn && <>, fading in over {tok('in', <>{span(input.fadeInDuration)}{shaped(input.fadeInShape, 'linear') && <ShapeGlyph shape={input.fadeInShape} usual="linear" />}</>, (
        <span className="rd-csd-fade">
          <Num value={input.fadeInDuration / 1000} unit="s" step={0.05} onChange={value => set({ fadeInDuration: Math.round(value * 1000) })} />
          <Shape shape={input.fadeInShape} usual="linear" onChange={fadeInShape => set({ fadeInShape })} />
        </span>
      ))}</>}
      {fadesOut && <>{fadesIn ? ' and out over ' : ', fading out over '}{tok('out', span(input.fadeOutDuration),
        <Num value={input.fadeOutDuration / 1000} unit="s" step={0.05} onChange={value => set({ fadeOutDuration: Math.round(value * 1000) })} />)} {input.duration > 0 ? 'as it ends' : 'when it is stopped'}</>}
      .{then}{more([
        delayClause,
        { id: 'len', label: 'A length', present: lasts },
        { id: 'in', label: 'A fade in', present: fadesIn },
        { id: 'out', label: 'A fade out when it is stopped', present: fadesOut }
      ])}
    </p>
  )
}

/** What a live input has beyond its sentence: its level seen before the show, its place and where it goes. */
function InputDetails({ cue, loose = false }: { cue: InputCue; loose?: boolean }) {
  const updateCue = useStore(s => s.updateCue)
  const { open, setOpen, tok } = useWords(cue.id)
  const level = useInputLevel(cue.device)
  const set = (patch: Partial<InputCue>): void => updateCue(cue.id, patch)
  const pan = (value: number): void => { set({ pan: value }); cueEngine.setLiveParameter(cue.id, 'pan', value) }
  const rows = cue.inputChannels.length === 0 ? ['Input'] : cue.inputChannels.map(channel => `Input ${channel + 1}`)
  const out = useOut(cue, rows, tok, setOpen, set)

  const panned = cue.pan !== 0 || open === 'pan'
  const goes = routed(cue) || open === 'way' || open === 'patch' || out.begun
  const later = (type: 'fade' | 'stop'): void => useStore.getState().addCue(type, cue.id, (type === 'stop'
    ? { name: `Stop ${cue.name}`, ...stopTargetsPatch([cue.id]) }
    : { name: `Fade ${cue.name}`, targetCueIds: [cue.id] }) as Partial<Cue>)
  return (
    <>
      <InputLevel cue={cue} level={level} />
      {(panned || goes) && (
        <Lines>
          {panned && (
            <Line>
              Sits {tok('pan', panWord(cue.pan), <Slide value={cue.pan} min={-1} max={1} step={0.01} say={panWord} wide rest={0} restLabel="Middle" onChange={pan} />)}.
              <Drop title="Back to the middle" onPress={() => { pan(0); setOpen(null) }} />
            </Line>
          )}
          {goes && out.line}
        </Lines>
      )}
      {out.grid}
      <Adder offers={[
        { id: 'pan', label: 'Left or right', present: panned, add: () => setOpen('pan') },
        { id: 'out', label: 'Where it comes out', present: goes, add: out.begin }
      ]} />
      <div className="rd-csd-later">
        {loose && <span><Ico name="warn" />Nothing stops this</span>}
        {!level.live && <button className="rd-btn" title="Open the input now, to see its level before the show" onClick={() => { void level.check() }}><Ico name="pulse" />Check its level</button>}
        <button className="rd-btn" onClick={() => later('fade')}><CueIcon type="fade" />Fade it out later</button>
        <button className="rd-btn" onClick={() => later('stop')}><CueIcon type="stop" />Stop it later</button>
      </div>
    </>
  )
}

// ── Releasing a loop ────────────────────────────────────────────────────────

const RELEASES: Array<{ value: 'next' | 'stop'; label: string }> = [
  { value: 'next', label: 'let it play on' },
  { value: 'stop', label: 'stop it as that loop ends' }
]

function DevampSentence({ cue, cues, kit }: SentenceProps<DevampCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, targetName, className } = kit
  const devamp = cue as DevampCue
  const ids = devamp.targetCueId === '' ? [] : [devamp.targetCueId]
  const mode = devamp.devampMode ?? 'next'
  // A looping video is let go of as a sound is, picture and sound together. It always plays
  // on: the engine can stop a sound as its loop ends, but the picture would play on without
  // it, so a video is not offered the choice.
  const video = cues.find(entry => entry.id === devamp.targetCueId)?.type === 'video'
  const aim = (next: string[]): void => {
    const chosen = cues.find(entry => entry.id === next[0])
    set({ targetCueId: next[0] ?? '', ...(chosen?.type === 'video' ? { devampMode: undefined } : {}) })
    setOpen(null)
  }
  return (
    <p className={className}>
      {wait}{lead('Release')} {tok('target', targetName(ids), <TargetPick self={cue.id} cues={cues} chosen={ids} can={entry => entry.type === 'audio' || entry.type === 'video'} one onChange={aim} />)} from its loop
      {' '}and {video ? 'let it play on' : tok('mode', RELEASES.find(entry => entry.value === mode)?.label,
        <Pick value={mode} options={RELEASES} onChange={value => { set({ devampMode: value === 'stop' ? 'stop' : undefined }); setOpen(null) }} />)}.{then}{more([delayClause])}
    </p>
  )
}

/** A release aimed at a sound or video that never holds in a loop does nothing: said here, with the way to it. */
function DevampDetails({ cue }: { cue: DevampCue }) {
  const target = useStore(s => s.cues.find(entry => entry.id === cue.targetCueId))
  const select = useStore(s => s.select)
  if (target === undefined) return null
  if (target.type === 'audio' ? holds(target as AudioCue) : target.type !== 'video' || (target as VideoCue).loopCount !== 0) return null
  return (
    <Lines>
      <Line dim>
        {target.name || (target.type === 'video' ? 'That video' : 'That sound')} does not loop, so there is nothing to release yet.{' '}
        <Word className="rd-link" onPress={() => select(target.id)}>Open it</Word>
      </Line>
    </Lines>
  )
}

export const SENTENCES: SentenceMap = { audio: AudioSentence, input: InputSentence, devamp: DevampSentence }
export const DETAILS: DetailsMap = { audio: AudioDetails, input: InputDetails, devamp: DevampDetails }

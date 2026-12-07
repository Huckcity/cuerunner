import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { MidiFileCue } from '../../../../shared/cue'
import type { SmfSummary } from '../../../../shared/smf'
import {
  MIDI_FILE_DRUM_CHANNEL, MIDI_FILE_RATE_MAX, MIDI_FILE_RATE_MIN, MIDI_FILE_TRANSPOSE_MAX,
  midiFileOptionsOf, midiFilePassMs, midiFileTotalMs
} from '../../../../shared/midiFile'
import { cueNameFromFile, formatDuration, MIDI_FILE_DEFAULTS } from '../../utils/cueDefaults'
import { cueEngine } from '../../engine/CueEngine'
import { Num, Pick, useWords, Word } from '../words'
import { Adder, Line, Lines } from './parts'
import type { SentenceProps } from './kit'
import { Drop, listed, PortGone, PortPick, Sixteen, Unset, usePortGone, usePortWord, useShown, Warn } from './sends-kit'

// A MIDI file played to a port: which file, where to, how often, and then what is changed
// on the way out (its speed, the part of it that plays, its key, its channels).

/** What a new cue is called until somebody, or a file, names it. */
const DEFAULT_NAMES = new Set(['MIDI file', 'MIDI File'])

/** The cue's length as the running order shows it: the whole run, or one pass of a loop that has no end. */
function runLength(summary: SmfSummary, cue: MidiFileCue): number {
  const options = midiFileOptionsOf(cue)
  return Math.round(midiFileTotalMs(summary.durationMs, options) ?? midiFilePassMs(summary.durationMs, options))
}

/** What main read from the cue's file: its facts, or why it cannot be played. */
function useFile(filePath: string): { summary: SmfSummary | null; fault: string | null } {
  const [read, setRead] = useState<{ summary: SmfSummary | null; fault: string | null }>({ summary: null, fault: null })
  useEffect(() => {
    let live = true
    setRead({ summary: null, fault: null })
    if (filePath === '') return
    window.cuerunner.midi.fileInspect({ filePath }).then(result => {
      if (live) setRead(result.ok ? { summary: result.summary, fault: null } : { summary: null, fault: result.error })
    }).catch(() => {})
    return () => { live = false }
  }, [filePath])
  return read
}

/** A change that alters how long the cue runs carries the new length with it. */
function useTimed(cue: MidiFileCue, summary: SmfSummary | null): (patch: Partial<MidiFileCue>) => void {
  const update = useStore(s => s.updateCue)
  return patch => update(cue.id, summary === null ? patch : { ...patch, duration: runLength(summary, { ...cue, ...patch }) })
}

const secondsOf = (ms: number): string => `${Math.round(ms / 100) / 10}s`

export function MidiFileSentence({ cue, kit }: SentenceProps<MidiFileCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const { summary } = useFile(cue.filePath)
  const timed = useTimed(cue, summary)
  const port = usePortWord(cue.portName)
  const fileName = cue.filePath.split(/[\\/]/).pop() ?? ''
  const pickFile = async (): Promise<void> => {
    const path = await window.cuerunner.midi.pickFile()
    if (!path) return
    const result = await window.cuerunner.midi.fileInspect({ filePath: path })
    // A cue nobody has named takes its file's name, as a sound does. A file that cannot be
    // read is chosen all the same: its details say why it will not play.
    const named = DEFAULT_NAMES.has(cue.name) || cue.name === '' ? { name: cueNameFromFile(path) } : {}
    set({ ...named, filePath: path, duration: result.ok ? runLength(result.summary, cue) : 0 })
  }
  return (
    <p className={className}>
      {wait}{lead('Play')}{' '}
      <Word className="rd-tok" empty={cue.filePath === ''} title={cue.filePath === '' ? 'Choose the file' : cue.filePath} onPress={() => { void pickFile() }}>
        {fileName === '' ? 'a MIDI file to choose' : fileName}
      </Word>
      {' '}on {tok('port', port, <PortPick value={cue.portName} onChange={portName => { set({ portName }); setOpen(null) }} />)},
      {' '}{tok('loop', cue.loopCount < 0 ? 'looping until stopped' : cue.loopCount === 0 ? 'once' : `${cue.loopCount + 1} times`, (
        <span className="rd-pick">
          <button data-on={cue.loopCount === 0} onClick={() => { timed({ loopCount: 0 }); setOpen(null) }}>once</button>
          <button data-on={cue.loopCount < 0} onClick={() => { timed({ loopCount: -1 }); setOpen(null) }}>looping until stopped</button>
          <button data-on={cue.loopCount > 0} onClick={() => timed({ loopCount: Math.max(1, cue.loopCount) })}>a number of times</button>
          {cue.loopCount > 0 && <Num value={cue.loopCount + 1} unit="times" min={2} step={1} onChange={times => timed({ loopCount: Math.round(times) - 1 })} />}
        </span>
      ))}.{then}{more([delayClause])}
    </p>
  )
}

/** The file's own tracks, to be sure it is the right file. */
function Tracks({ summary }: { summary: SmfSummary }) {
  return (
    <span className="rd-sends-tracks">
      {summary.tracks.map((track, index) => (
        <span key={index}>
          <b>{track.name || `Track ${index + 1}`}</b>
          {track.notes === 1 ? '1 note' : `${track.notes} notes`}
          {track.channelEvents > 0 && `, ${track.channelEvents} message${track.channelEvents === 1 ? '' : 's'} in all`}
          {track.sysex > 0 && `, ${track.sysex} SysEx`}
          {track.channels.length === 0 ? ', no channel' : `, channel${track.channels.length === 1 ? '' : 's'} ${listed(track.channels)}`}
        </span>
      ))}
    </span>
  )
}

/** What a file is, in a sentence: format, tracks, tempo, length, channels. */
function Facts({ cue, summary, tracks }: { cue: MidiFileCue; summary: SmfSummary; tracks: ReactNode }) {
  const tempo = summary.initialBpm !== null
    ? ` at ${Math.round(summary.initialBpm * 10) / 10} BPM${summary.tempoChanges > 1 ? ` with ${summary.tempoChanges} tempo changes` : ''}`
    : summary.timing.kind === 'smpte' ? ` on a ${Math.round(summary.timing.framesPerSecond * 100) / 100} fps clock` : ''
  const run = runLength(summary, cue)
  const asWritten = cue.loopCount === 0 && run === Math.round(summary.durationMs)
  return (
    <Line dim>
      A format {summary.format} file of {tracks}{tempo}, {formatDuration(Math.round(summary.durationMs))} long
      {summary.channels.length > 0 && <>, on channel{summary.channels.length === 1 ? '' : 's'} {listed(summary.channels)}</>}.
      {!asWritten && (cue.loopCount < 0 ? ` Each pass here takes ${formatDuration(run)}.` : ` This cue runs ${formatDuration(run)}.`)}
    </Line>
  )
}

export function MidiFileDetails({ cue }: { cue: MidiFileCue }) {
  const update = useStore(s => s.updateCue)
  const running = useStore(s => s.running.get(cue.id))
  const set = (patch: Partial<MidiFileCue>): void => update(cue.id, patch)
  const { summary, fault } = useFile(cue.filePath)
  const timed = useTimed(cue, summary)
  const { tok, setOpen } = useWords(cue.id)
  const shown = useShown(cue.id)
  const close = (): void => setOpen(null)

  const hasSpeed = cue.playbackRate !== MIDI_FILE_DEFAULTS.playbackRate || shown.has('speed')
  const hasPart = cue.startTime > 0 || cue.endTime !== null || shown.has('part')
  const hasKey = cue.transpose !== 0 || shown.has('key')
  // A channel has a sentence when it goes out as another, or not at all, or was just asked about.
  const moved = cue.channelMap.map((out, index) => ({ channel: index + 1, out })).filter(entry => entry.out !== entry.channel || shown.has(`ch${entry.channel}`))
  const used = new Set(summary?.channels ?? [])
  const setOut = (channel: number, out: number): void => {
    const channelMap = [...cue.channelMap]
    channelMap[channel - 1] = out
    set({ channelMap })
  }

  const isRunning = running?.state === 'playing' || running?.state === 'paused'
  const held = running?.state === 'paused'
  // Held with the whole show: only the show's own resume lets it go.
  const heldWithShow = held && cueEngine.isHeld()
  const endSeconds = (cue.endTime ?? summary?.durationMs ?? cue.startTime + 1000) / 1000

  const gone = usePortGone(cue.portName)
  const any = gone !== null || summary !== null || fault !== null || hasSpeed || hasPart || hasKey || moved.length > 0 || shown.has('channel') || isRunning
  return (
    <>
      {any && (
        <Lines>
          {fault !== null && <Line><Warn>This file cannot be played: {fault}</Warn></Line>}
          {gone !== null && <PortGone port={gone} />}
          {summary !== null && (
            <Facts cue={cue} summary={summary} tracks={tok('tracks', summary.tracks.length === 1 ? '1 track' : `${summary.tracks.length} tracks`, <Tracks summary={summary} />)} />
          )}
          {isRunning && (
            <Line>
              It is {held ? 'held' : 'playing'}.{' '}
              <button className="rd-sends-act" disabled={heldWithShow} title={heldWithShow ? 'Held with the show: resuming the show lets it go' : undefined}
                onClick={() => cueEngine.togglePauseCue(cue.id)}>{held ? 'Resume it' : 'Pause it'}</button>
            </Line>
          )}
          {hasSpeed && (
            <Line>
              <Drop what="the speed" onPress={() => { shown.hide('speed'); timed({ playbackRate: MIDI_FILE_DEFAULTS.playbackRate }) }} />
              It plays at {tok('speed', `${cue.playbackRate.toFixed(2)}×`,
                <Num value={cue.playbackRate} unit="× the file’s speed" min={MIDI_FILE_RATE_MIN} max={MIDI_FILE_RATE_MAX} step={0.05} onChange={playbackRate => timed({ playbackRate })} />)} the file’s own speed.
            </Line>
          )}
          {hasPart && (
            <Line>
              <Drop what="this" onPress={() => { shown.hide('part'); timed({ startTime: MIDI_FILE_DEFAULTS.startTime, endTime: MIDI_FILE_DEFAULTS.endTime }) }} />
              It plays from {tok('from', cue.startTime === 0 ? 'the start' : secondsOf(cue.startTime),
                <Num value={cue.startTime / 1000} unit="s into the file" onChange={value => timed({ startTime: Math.round(value * 1000) })} />)}
              {' '}to {tok('to', cue.endTime === null ? 'the end' : secondsOf(cue.endTime), (
                <span className="rd-pick">
                  <Num value={Math.round(endSeconds * 10) / 10} unit="s into the file" onChange={value => timed({ endTime: Math.round(value * 1000) })} />
                  <button data-on={cue.endTime === null} onClick={() => { timed({ endTime: null }); close() }}>the end of the file</button>
                </span>
              ))}.
              {cue.endTime !== null && cue.endTime <= cue.startTime && <> <Warn>The end has to come after the start.</Warn></>}
            </Line>
          )}
          {hasKey && (
            <Line>
              <Drop what="the transposition" onPress={() => { shown.hide('key'); set({ transpose: MIDI_FILE_DEFAULTS.transpose }) }} />
              Every note moves {tok('key', cue.transpose === 0 ? '0 semitones' : `${cue.transpose > 0 ? 'up' : 'down'} ${Math.abs(cue.transpose)} semitone${Math.abs(cue.transpose) === 1 ? '' : 's'}`,
                <Num value={cue.transpose} unit="semitones" min={-MIDI_FILE_TRANSPOSE_MAX} max={MIDI_FILE_TRANSPOSE_MAX} step={1} onChange={transpose => set({ transpose: Math.round(transpose) })} />)},
              and the drums on channel {MIDI_FILE_DRUM_CHANNEL} {tok('drums', cue.transposeDrums ? 'move too' : 'stay where they are', (
                <Pick
                  value={cue.transposeDrums ? 'move' : 'stay'}
                  options={[{ value: 'stay', label: 'stay where they are' }, { value: 'move', label: 'move too' }]}
                  onChange={value => { set({ transposeDrums: value === 'move' }); close() }}
                />
              ))}.
            </Line>
          )}
          {moved.map(({ channel, out }) => (
            <Line key={channel}>
              <Drop what="this" onPress={() => { shown.hide(`ch${channel}`); if (out !== channel) setOut(channel, channel) }} />
              The file’s channel {channel} {tok(`ch${channel}`, out === 0 ? 'is not sent' : out === channel ? 'goes out as written' : `goes out on channel ${out}`, (
                <span className="rd-sends-chan">
                  <Sixteen value={out === 0 ? null : out} onPick={next => { shown.show(`ch${channel}`); setOut(channel, next); close() }} />
                  <span className="rd-pick">
                    <button data-on={out === 0} onClick={() => { setOut(channel, 0); close() }}>Not sent at all</button>
                  </span>
                </span>
              ))}.
            </Line>
          ))}
          {shown.has('channel') && (
            <Line>
              <Drop what="this" onPress={() => shown.hide('channel')} />
              {tok('channel', <Unset>A channel to choose</Unset>, (
                <Sixteen value={null} marks={summary === null ? undefined : used} onPick={channel => { shown.hide('channel'); shown.show(`ch${channel}`); setOpen(`ch${channel}`) }} />
              ))} of the file goes out differently.
            </Line>
          )}
        </Lines>
      )}
      <Adder offers={[
        { id: 'speed', label: 'A different speed', present: hasSpeed, add: () => { shown.show('speed'); setOpen('speed') } },
        { id: 'part', label: 'Only part of the file', present: hasPart, add: () => { shown.show('part'); setOpen('from') } },
        { id: 'key', label: 'Another key', present: hasKey, add: () => { shown.show('key'); setOpen('key') } },
        { id: 'channel', label: 'Move or mute a channel', present: shown.has('channel'), add: () => { shown.show('channel'); setOpen('channel') } }
      ]} />
    </>
  )
}

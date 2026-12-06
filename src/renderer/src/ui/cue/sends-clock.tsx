import { useState } from 'react'
import { useStore } from '../../store'
import type { TimecodeCue } from '../../../../shared/cue'
import {
  TIMECODE_RATES, formatFrames, formatTimecode, parseTimecode, parseTimecodeFrames, rateInfo, type TimecodeRate
} from '../../../../shared/timecode'
import { controlTimecode, timecodeLengthMs } from '../../engine/timecodeCue'
import { useTimecodeStatus } from '../../engine/timecodeStatus'
import { TIMECODE_DEFAULTS } from '../../utils/cueDefaults'
import { shortTime } from '../presses'
import { Num, Pick, Text, useWords } from '../words'
import { Adder, Instrument, Line, Lines } from './parts'
import type { SentenceProps } from './kit'
import { Drop, inParagraph, listed, PortPick, Unset, useFocus, usePortWord, Warn } from './sends-kit'

// Timecode: a clock this cue runs, and the wires it goes out on (MTC, LTC, Art-Net).

const RATE_OPTIONS = TIMECODE_RATES.map(rate => ({ value: rate, label: rateInfo(rate).label }))

/**
 * A clock time, typed: hours, minutes, seconds, frames. It is kept only when it names a
 * frame the rate has, and says so while it does not. Empty is allowed where `optional`.
 */
function ClockText({ value, rate, optional = false, placeholder, onChange }: { value: string; rate: TimecodeRate; optional?: boolean; placeholder: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value)
  const field = useFocus()
  const empty = text.trim() === ''
  const read = empty ? null : parseTimecode(text, rate)
  const wrong = empty ? !optional && text !== value : read === null
  const keep = (): void => {
    if (empty) { if (optional && value !== '') onChange(''); return }
    if (read === null) return
    const label = formatTimecode(read, rate)
    if (label !== value) onChange(label)
  }
  return (
    <span className="rd-num-edit rd-sends-tc">
      <input
        type="text" ref={field} value={text} placeholder={placeholder} spellCheck={false} aria-invalid={wrong}
        onChange={e => setText(e.currentTarget.value)}
        onBlur={keep}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
      {wrong && <em>Not a frame at {rateInfo(rate).label}</em>}
    </span>
  )
}

export function TimecodeSentence({ cue, kit }: SentenceProps<TimecodeCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  // A change of rate keeps the times that were typed where they still name a frame, and moves
  // them to the nearest earlier frame where they do not (drop-frame skips some labels).
  const changeRate = (rate: TimecodeRate): void => {
    const carry = (text: string): string => {
      if (text.trim() === '') return text
      const frames = parseTimecodeFrames(text, cue.rate)
      if (frames === null) return text
      const kept = parseTimecode(text, rate)
      return kept !== null ? formatTimecode(kept, rate) : formatFrames(frames, rate)
    }
    set({ rate, startTimecode: carry(cue.startTimecode), endTimecode: carry(cue.endTimecode) })
  }
  const hasEnd = cue.endTimecode.trim() !== '' || open === 'end'
  const length = timecodeLengthMs(cue)
  const startOk = cue.jamSync || parseTimecode(cue.startTimecode, cue.rate) !== null
  const endFrames = parseTimecodeFrames(cue.endTimecode, cue.rate)
  const startFrames = parseTimecodeFrames(cue.startTimecode, cue.rate)
  const endOk = cue.endTimecode.trim() === '' || (endFrames !== null && (cue.jamSync || startFrames === null || endFrames > startFrames))
  const wires = [cue.mtc && 'MTC', cue.ltc && 'LTC', cue.artnet && 'Art-Net'].filter((wire): wire is string => wire !== false)
  return (
    <p className={className}>
      {wait}{lead('Send')} {tok('rate', rateInfo(cue.rate).label, <Pick value={cue.rate} options={RATE_OPTIONS} onChange={rate => { changeRate(rate); setOpen(null) }} />)}
      {' '}timecode from {tok('start', cue.jamSync ? 'the timecode coming in' : startOk ? cue.startTimecode : <Unset>{cue.startTimecode || 'a time to type'}</Unset>, (
        <span className="rd-pick">
          <ClockText key={cue.rate} value={cue.jamSync ? '' : cue.startTimecode} rate={cue.rate} placeholder="01:00:00:00"
            onChange={startTimecode => set({ startTimecode, jamSync: false })} />
          <button data-on={!cue.jamSync} onClick={() => { set({ jamSync: false }); setOpen(null) }}>this time</button>
          <button data-on={cue.jamSync} onClick={() => { set({ jamSync: true }); setOpen(null) }}>the timecode coming in</button>
        </span>
      ))}
      {hasEnd && <> to {tok('end', cue.endTimecode.trim() === '' ? 'a time to type' : endOk ? cue.endTimecode : <Unset>{cue.endTimecode}</Unset>, (
        <span className="rd-pick">
          <ClockText key={cue.rate} value={cue.endTimecode} rate={cue.rate} optional placeholder="Runs until stopped" onChange={endTimecode => set({ endTimecode })} />
          <button data-on={cue.endTimecode.trim() === ''} onClick={() => { set({ endTimecode: '' }); setOpen(null) }}>until it is stopped</button>
        </span>
      ))}</>}
      {length !== null && <>, which is {shortTime(length)}</>}
      {inParagraph(kit) && wires.length > 0 && <> as {listed(wires)}</>}
      .{then}{more([delayClause, { id: 'end', label: 'A time to stop at', present: hasEnd }])}
    </p>
  )
}

/** The cue's clock while it runs: what it reads, and the two things done to it in rehearsal. */
function Transport({ cueId }: { cueId: string }) {
  const { generators } = useTimecodeStatus()
  const [to, setTo] = useState('')
  const clock = generators.find(generator => generator.cueId === cueId)
  if (clock === undefined) return null
  const frames = parseTimecodeFrames(to, clock.rate)
  const jump = (): void => { if (frames !== null) void controlTimecode(cueId, { action: 'locate', frames }) }
  return (
    <Instrument label="The running clock">
      <div className="rd-sends-clock" data-held={!clock.running}>
        <b>{formatFrames(Math.floor(clock.frames), clock.rate)}</b>
        <button className="rd-btn" onClick={() => { void controlTimecode(cueId, { action: clock.running ? 'pause' : 'resume' }) }}>{clock.running ? 'Pause' : 'Resume'}</button>
        <span>
          <input
            type="text" value={to} placeholder="Jump to a time" aria-label="Jump to a time" spellCheck={false} aria-invalid={to.trim() !== '' && frames === null}
            onChange={e => setTo(e.currentTarget.value)}
            onKeyDown={e => { if (e.key === 'Enter') jump() }}
          />
          <button className="rd-btn" disabled={frames === null} onClick={jump}>Jump</button>
        </span>
      </div>
    </Instrument>
  )
}

export function TimecodeDetails({ cue }: { cue: TimecodeCue }) {
  const update = useStore(s => s.updateCue)
  const set = (patch: Partial<TimecodeCue>): void => update(cue.id, patch)
  const { tok, setOpen } = useWords(cue.id)
  const port = usePortWord(cue.mtcPortName)
  const nowhere = !cue.mtc && !cue.ltc && !cue.artnet
  return (
    <>
      <Transport cueId={cue.id} />
      <Lines>
        {nowhere && <Line><Warn>It is not sent anywhere yet.</Warn></Line>}
        {cue.mtc && (
          <Line>
            <Drop what="MTC" onPress={() => set({ mtc: false })} />
            MTC goes to {tok('mtc', port, <PortPick value={cue.mtcPortName} onChange={mtcPortName => { set({ mtcPortName }); setOpen(null) }} />)}.
          </Line>
        )}
        {cue.ltc && (
          <Line>
            <Drop what="LTC" onPress={() => set({ ltc: false })} />
            LTC goes out of {tok('ltc', `output ${cue.ltcChannel + 1}`, (
              <span className="rd-pick">
                <Num value={cue.ltcChannel + 1} unit="output" min={1} max={32} step={1} onChange={channel => set({ ltcChannel: Math.round(channel) - 1 })} />
                <em>Nothing else should play on it</em>
              </span>
            ))} at {tok('level', `${cue.ltcLevelDb === 0 ? '0' : `−${Math.abs(cue.ltcLevelDb)}`} dB`,
              <Num value={cue.ltcLevelDb} unit="dB" min={-40} max={0} step={1} onChange={ltcLevelDb => set({ ltcLevelDb })} />)}.
          </Line>
        )}
        {cue.artnet && (
          <Line>
            <Drop what="Art-Net" onPress={() => set({ artnet: false })} />
            Art-Net timecode goes to {tok('artnet', cue.artnetHost.trim() === '' ? <Unset>an address to type</Unset> : cue.artnetHost,
              <Text value={cue.artnetHost} placeholder={TIMECODE_DEFAULTS.artnetHost} onChange={artnetHost => set({ artnetHost })} />)}.
          </Line>
        )}
        {cue.jamSync && <Line dim>It keeps to the clock coming in, and carries on alone if that drops out.</Line>}
      </Lines>
      <Adder offers={[
        { id: 'mtc', label: 'MTC', present: cue.mtc, add: () => set({ mtc: true }) },
        { id: 'ltc', label: 'LTC', present: cue.ltc, add: () => { set({ ltc: true }); setOpen('ltc') } },
        { id: 'artnet', label: 'Art-Net', present: cue.artnet, add: () => { set({ artnet: true }); setOpen('artnet') } }
      ]} />
    </>
  )
}

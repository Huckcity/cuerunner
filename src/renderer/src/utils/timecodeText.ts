import { framesPerDay, framesToTimecode, msToFrames, parseTimecode, type Timecode, type TimecodeRate } from '../../../shared/timecode'

/**
 * A frame as the operator typed it: a label (`01:00:10:00`), or a real time from midnight in
 * seconds (`3610s`, `3610.5 s`) for a show whose times were written against a stopwatch
 * rather than a clock.
 */
export function parseTriggerText(text: string, rate: TimecodeRate): Timecode | null {
  const seconds = /^\s*(\d+(?:\.\d+)?)\s*s\s*$/i.exec(text)
  if (seconds !== null) {
    const frames = msToFrames(Number(seconds[1]) * 1000, rate)
    return frames < framesPerDay(rate) ? framesToTimecode(frames, rate) : null
  }
  return parseTimecode(text, rate)
}

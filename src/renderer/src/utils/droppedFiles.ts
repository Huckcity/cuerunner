import { AUDIO_FORMATS_SENTENCE } from '../../../shared/media'

/** How many refused files a notice names before it counts the rest. */
const NAMED_REFUSALS = 4

/**
 * What the notice bar says about dropped files that did not become cues. Said rather than
 * dropped in silence: a drop that does nothing reads as a drop that failed, and the file
 * the operator is looking for in the list is the one that is not there.
 */
export function refusedDropNotice(names: string[]): string {
  const named = names.slice(0, NAMED_REFUSALS).join(', ')
  const rest = names.length - NAMED_REFUSALS
  const others = rest > 0 ? ` and ${rest} more` : ''
  return `Not added — Cuerunner plays ${AUDIO_FORMATS_SENTENCE} audio, and MIDI files: ${named}${others}`
}

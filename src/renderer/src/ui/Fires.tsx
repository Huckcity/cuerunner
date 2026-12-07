import type { Cue, CueTrigger } from '../../../shared/cue'
import { formatShortcut } from '../utils/shortcuts'
import { triggerName } from './cue/common-triggers'
import { Ico } from './icons'

/** How many ways are written out on a row before the rest are counted. */
const SHOWN = 2

/** A way of firing said in as little as tells it from the others: the key itself, the time, or the wire it comes in on. */
function short(trigger: CueTrigger): string {
  switch (trigger.kind) {
    case 'hotkey': return formatShortcut(trigger.key)
    case 'clock': return trigger.time
    case 'timecode': return trigger.timecode
    case 'osc': return 'OSC'
    case 'eos': return `Eos ${trigger.cueList || '1'}/${trigger.cueNumber}`
    case 'midi': return 'MIDI'
    case 'msc': return 'show control'
  }
}

const listed = (words: string[]): string =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`

/** What fires these cues besides GO, in full: the first is the press's own cue and needs no name. */
export function firesSaid(cues: readonly Cue[]): string {
  return cues
    .filter(cue => (cue.triggers ?? []).length > 0)
    .map(cue => `${cue === cues[0] ? 'Also' : `${cue.name || 'One of its cues'} also`} fires on ${listed((cue.triggers ?? []).map(triggerName))}`)
    .join('. ')
}

/**
 * The mark on a press that something besides GO fires it: a key under a finger, a time of
 * day, a clock or a message from other gear. Somebody reading down the running order should
 * not have to open each cue to learn which ones go by themselves.
 */
export function Fires({ cues }: { cues: readonly Cue[] }) {
  const triggers = cues.flatMap(cue => cue.triggers ?? [])
  if (triggers.length === 0) return null
  // The same wire twice is said once.
  const words = [...new Map(triggers.map(trigger => [short(trigger), trigger])).entries()]
  return (
    <span className="rd-fires" title={firesSaid(cues)}>
      {words.slice(0, SHOWN).map(([word, trigger]) => trigger.kind === 'hotkey'
        ? <kbd key={word}>{word}</kbd>
        : <span key={word}>{(trigger.kind === 'clock' || trigger.kind === 'timecode') && <Ico name="clock" />}{word}</span>)}
      {words.length > SHOWN && <span>+{words.length - SHOWN}</span>}
    </span>
  )
}

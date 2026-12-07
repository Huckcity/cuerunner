import type { DetailsMap, SentenceMap } from './kit'
import { MidiDetails, MidiSentence, MscDetails, MscSentence } from './sends-midi'
import { MidiFileDetails, MidiFileSentence } from './sends-file'
import { OscDetails, OscSentence } from './sends-osc'
import { EosDetails, EosSentence } from './sends-eos'
import { TimecodeDetails, TimecodeSentence } from './sends-clock'

// Cues that send something to other gear: MIDI, MIDI files, show control, OSC, timecode.
// Each says what it sends the way the other gear's manual lists it, with the numbers as the
// words to press. A cue's first message is its sentence; more of them, and the rarer facts,
// are sentences of their own under it (sends-*.tsx).

export const SENTENCES: SentenceMap = {
  midi: MidiSentence, midiFile: MidiFileSentence, msc: MscSentence, osc: OscSentence, eos: EosSentence, timecode: TimecodeSentence
}
export const DETAILS: DetailsMap = {
  midi: MidiDetails, midiFile: MidiFileDetails, msc: MscDetails, osc: OscDetails, eos: EosDetails, timecode: TimecodeDetails
}

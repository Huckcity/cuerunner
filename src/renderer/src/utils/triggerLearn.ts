import { parseMsc } from './msc'
import { parseEosCueFireEvent } from '../../../shared/eos'
import type { CueTrigger, MidiMessageKind, TriggerMidiMessage } from '../../../shared/cue'
import type { ShowEvent } from '../../../shared/show'

/** A MIDI message that can answer a trigger; sysex has no identity to match on. */
type TriggerableMidi = Exclude<MidiMessageKind, { kind: 'sysex' }>

function toTriggerMessage(message: TriggerableMidi): TriggerMidiMessage {
  switch (message.kind) {
    case 'noteOn':
      return { kind: 'noteOn', channel: message.channel, note: message.note }
    case 'cc':
      return { kind: 'cc', channel: message.channel, controller: message.controller }
    case 'programChange':
      return { kind: 'programChange', channel: message.channel, program: message.program }
    // A release is not a firing: learning while one arrives leaves the session open.
    default:
      throw new Error('a note-off cannot answer a trigger')
  }
}

/** The trigger a learning session is looking for, or null when the event is not one. */
export function triggerFromEvent(learning: 'osc' | 'eos' | 'midi' | 'msc', event: ShowEvent): CueTrigger | null {
  if (learning === 'eos') {
    if (event.kind !== 'osc' || !event.address.startsWith('/eos/out/event/')) return null
    const parsed = parseEosCueFireEvent(event.address)
    return parsed === null
      ? null
      : { id: crypto.randomUUID(), kind: 'eos', cueList: parsed.cueList, cueNumber: parsed.cueNumber }
  }
  if (learning === 'osc') {
    return event.kind === 'osc'
      ? { id: crypto.randomUUID(), kind: 'osc', address: event.address }
      : null
  }
  if (event.kind !== 'midi') return null
  const message = event.message

  if (learning === 'msc') {
    // A command this app cannot read is not one it can learn either, so anything else on
    // the river leaves the session open for the next message.
    const msc = parseMsc(message)
    if (msc === null) return null
    return {
      id: crypto.randomUUID(),
      kind: 'msc',
      device: event.device,
      deviceId: msc.deviceId,
      format: msc.format,
      command: msc.command,
      cueNumber: msc.cueNumber,
      cueList: msc.cueList
    }
  }
  // Sysex has no channel and no note, and a release is not a firing, so neither can
  // become a plain MIDI trigger; learning stays open and the next real message is the
  // one that counts.
  if (message.kind === 'sysex' || message.kind === 'noteOff') return null
  return {
    id: crypto.randomUUID(),
    kind: 'midi',
    device: event.device,
    message: toTriggerMessage(message)
  }
}

import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Row, Rows, Sheet } from './page'
import { Pick, useWords } from './words'
import { Caution, Choice, listed, Many, Standing, standingWords } from './SettingsParts'

// MIDI: the port the show's MIDI cues go out on, and the controllers that can fire cues.

/** What this computer has for MIDI now, and why it has none when it has none. */
export function useMidiPorts(): { outs: string[]; ins: string[]; fault: string | null } {
  const [outs, setOuts] = useState<string[]>([])
  const [ins, setIns] = useState<string[]>([])
  // Null while it has MIDI, or has not answered.
  const [fault, setFault] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const midi = window.cuerunner.midi
    midi.listPorts().then(ports => { if (live) setOuts(ports) }).catch(() => {})
    midi.listInputPorts().then(ports => { if (live) setIns(ports) }).catch(() => {})
    // Both lists are empty when the build has no MIDI as well as when nothing is plugged in,
    // so the build is asked which it is.
    midi.status()
      .then(status => { if (live) setFault(status.available ? null : status.error ?? 'MIDI is unavailable') })
      .catch(() => { if (live) setFault('MIDI could not be checked') })
    return () => { live = false }
  }, [])
  return { outs, ins, fault }
}

function MidiGlyph() {
  return (
    <svg className="rd-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM4.6 8h.01M5.6 5.6h.01M8 4.6h.01M10.4 5.6h.01M11.4 8h.01M7 12.5v-1.5h2v1.5" />
    </svg>
  )
}

export function MidiSheet({ onClose }: { onClose: () => void }) {
  const out = useStore(s => s.midiSettings.outputPortName)
  const updateMidi = useStore(s => s.updateMidiSettings)
  const midiIn = useStore(s => s.showSettings.midiIn)
  const updateMidiIn = useStore(s => s.updateMidiInSettings)
  const service = useStore(s => s.showServices.find(entry => entry.id === 'midi-in'))
  const { outs, ins, fault } = useMidiPorts()
  const { tok, setOpen } = useWords()

  const standing = standingWords(service, midiIn.enabled)
  const chosen = midiIn.portNames
  // A port the show names that is not plugged in now stays in the list, so it can be let go.
  const inputs = [...ins, ...chosen.filter(port => !ins.includes(port))]
  const toggle = (port: string, on: boolean): void => updateMidiIn({ portNames: on ? [...chosen, port] : chosen.filter(name => name !== port) })
  const hears = chosen.length === 0 ? 'every controller' : listed(chosen)

  return (
    <Sheet title="MIDI" onClose={onClose} icon={<MidiGlyph />} tone={fault !== null ? 'warn' : standing.level === 'ok' ? 'ok' : standing.level === 'off' ? undefined : 'warn'}>
      {fault !== null && (
        <Caution>This copy of CueRunner has no MIDI: {fault}. MIDI cues will not send, and no controller is heard.</Caution>
      )}

      <Standing
        level={fault !== null && midiIn.enabled ? 'look' : standing.level} detail={fault !== null ? '' : standing.detail}
        on={midiIn.enabled} onSwitch={enabled => updateMidiIn({ enabled })} label="Listen to MIDI"
      >
        {!midiIn.enabled ? 'Not listening to controllers.' : fault !== null ? 'On, with nothing to hear.' : standing.level === 'ok' ? 'Listening to controllers.' : standing.words}
      </Standing>

      <Rows>
        <Row dim={!midiIn.enabled}>
          It listens to {tok('ins', hears, inputs.length === 0 ? (
            <Choice note={fault !== null ? 'This copy has no MIDI.' : 'No MIDI controller is plugged in. With none chosen, every one that turns up is heard.'}>{null}</Choice>
          ) : (
            <Many
              options={inputs.map(port => ({ value: port, label: ins.includes(port) ? port : `${port} (not plugged in)` }))}
              on={chosen} onToggle={toggle}
              note="With none chosen, it listens to every one."
            />
          ))}.
          <small>Notes and controllers can fire cues. What arrives is written on the Activity page.</small>
        </Row>
        <Row>
          MIDI cues are sent on {tok('out', out === '' ? 'no port yet' : out, (
            <Choice note={outs.length === 0 ? (fault !== null ? 'This copy has no MIDI.' : 'Nothing to send MIDI to is plugged in.') : undefined}>
              <Pick
                value={out}
                options={[
                  { value: '', label: 'No port' },
                  ...(out !== '' && !outs.includes(out) ? [{ value: out, label: `${out} (not plugged in)` }] : []),
                  ...outs.map(port => ({ value: port, label: port }))
                ]}
                onChange={outputPortName => { updateMidi({ outputPortName }); setOpen(null) }}
              />
            </Choice>
          ))}.
          <small>A cue that names its own port uses that one.</small>
        </Row>
      </Rows>
    </Sheet>
  )
}

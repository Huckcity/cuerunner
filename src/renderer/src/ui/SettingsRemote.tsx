import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { isAllowEntry, remoteEnabled } from '../../../shared/oscRemote'
import { defaultFeedbackSettings, MAX_FEEDBACK_RATE_HZ, type OscFeedbackSettings } from '../../../shared/oscFeedback'
import { MAX_OSC_PATCHES } from '../../../shared/oscPatches'
import type { OscPatch } from '../../../shared/cue'
import type { OscDirection, OscInterfaceChoice, OscInterfaceState } from '../../../shared/ipc/osc'
import { Ico } from './icons'
import { Part, Row, Rows, Sheet } from './page'
import { Pick, useWords } from './words'
import { Add, Caution, Choice, Drop, Standing, standingWords, Typed, TypedNum } from './SettingsParts'

// Remote control: other gear on the network pressing GO. One port hears it all (OSC), so
// this is also where the show's own OSC leaves from and the places it is sent to by name.

/** The allow list as it is typed: entries by comma or space, blanks dropped. */
const splitAllow = (text: string): string[] => text.split(/[,\s]+/).map(entry => entry.trim()).filter(Boolean)

/** This computer's networks, and which one each direction of OSC is held to. */
export function useNetworks(): { state: OscInterfaceState | null; refusal: string | null; choose: (direction: OscDirection, name: string | null) => void } {
  const [state, setState] = useState<OscInterfaceState | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    window.cuerunner.osc.interfaces().then(answer => { if (live) setState(answer) }).catch(() => {})
    return () => { live = false }
  }, [])
  const choose = (direction: OscDirection, name: string | null): void => {
    window.cuerunner.osc.setInterface({ direction, name })
      .then(answer => {
        if (!answer.ok) { setRefusal(answer.error); return }
        setRefusal(null)
        setState(answer)
      })
      .catch(reason => setRefusal(reason instanceof Error ? reason.message : String(reason)))
  }
  return { state, refusal, choose }
}

/** The addresses another machine in the room could reach this one at. */
export function reachable(state: OscInterfaceState | null): string[] {
  return (state?.interfaces ?? []).filter(entry => !entry.internal).map(entry => entry.address)
}

/** Where other gear points itself: the address the port is held to, or any this computer has. */
function hearsAt(state: OscInterfaceState): string {
  const choice = state.input
  if (choice.selected !== null) return choice.missing ? `${choice.selected}, which is not here now` : choice.boundAddress ?? choice.selected
  const out = reachable(state)
  return out.length === 0 ? 'this computer' : out.slice(0, 2).join(' or ')
}

function Networks({ state, choice, onChoose }: { state: OscInterfaceState; choice: OscInterfaceChoice; onChoose: (name: string | null) => void }) {
  const options = [
    { value: '', label: 'Any network' },
    // A chosen network that is not on the machine now is said, not dropped.
    ...(choice.missing && choice.selected !== null ? [{ value: choice.selected, label: `${choice.selected} (not on this computer now)` }] : []),
    ...state.interfaces.map(entry => ({ value: entry.name, label: `${entry.name}, ${entry.address}${entry.internal ? ', this computer only' : ''}` }))
  ]
  return (
    <Choice note="Kept on this computer. It does not travel with the show.">
      <Pick value={choice.selected ?? ''} options={options} onChange={name => onChoose(name === '' ? null : name)} />
    </Choice>
  )
}

export function RemoteSheet({ onClose }: { onClose: () => void }) {
  const oscIn = useStore(s => s.showSettings.oscIn)
  const update = useStore(s => s.updateOscInSettings)
  const service = useStore(s => s.showServices.find(entry => entry.id === 'osc-in'))
  const patches = useStore(s => s.oscPatches)
  const setPatches = useStore(s => s.setOscPatches)
  const cues = useStore(s => s.cues)
  const { state, refusal, choose } = useNetworks()
  const { tok, setOpen } = useWords()
  const [confirming, setConfirming] = useState<string | null>(null)

  const standing = standingWords(service, oscIn.enabled)
  const answers = remoteEnabled(oscIn)
  const allow = oscIn.allowFrom ?? []
  const feedback = oscIn.feedback ?? defaultFeedbackSettings()
  const setFeedback = (patch: Partial<OscFeedbackSettings>): void => update({ feedback: { ...feedback, ...patch } })

  const edit = (id: string, patch: Partial<OscPatch>): void => setPatches(patches.map(entry => (entry.id === id ? { ...entry, ...patch } : entry)))
  const usedBy = (id: string): number => cues.filter(cue => cue.type === 'osc' && (cue.messages ?? []).some(message => message.patchId === id)).length
  const remove = (id: string): void => {
    // A place cues send through is asked about first: their messages would have nowhere to go.
    if (usedBy(id) > 0 && confirming !== id) { setConfirming(id); return }
    setConfirming(null)
    setPatches(patches.filter(entry => entry.id !== id))
  }
  const addPlace = (): void => {
    const id = crypto.randomUUID()
    setPatches([...patches, { id, name: `Place ${patches.length + 1}`, host: '127.0.0.1', port: 8000 }])
    setOpen(`name-${id}`)
  }

  return (
    <Sheet title="Remote control" onClose={onClose} icon={<Ico name="send" />} tone={standing.level === 'ok' ? 'ok' : standing.level === 'off' ? undefined : 'warn'}>
      <Standing level={standing.level} detail={standing.detail} on={oscIn.enabled} onSwitch={enabled => update({ enabled })} label="Remote control">
        {standing.words}
      </Standing>

      <Rows>
        <Row>
          Other gear sends OSC to{' '}
          {state === null ? 'this computer' : tok('hears', hearsAt(state), <Networks state={state} choice={state.input} onChoose={name => { choose('in', name); setOpen(null) }} />)},
          port {tok('port', oscIn.port, <TypedNum value={oscIn.port} min={1} max={65535} onKeep={port => update({ port })} />)}.
        </Row>
        <Row>
          A remote {tok('remote', answers ? 'can' : 'cannot', (
            <Pick
              value={answers ? 'can' : 'cannot'}
              options={[{ value: 'can', label: 'Can run the show' }, { value: 'cannot', label: 'Cannot run the show' }]}
              onChange={next => { update({ remote: next === 'can' }); setOpen(null) }}
            />
          ))} run the show: GO, Stop and cues by number.
          <small>{answers ? 'QLab’s commands are answered as well as CueRunner’s own, so a QLab remote works as it is.' : 'Cues that wait for a message of their own still hear it.'}</small>
        </Row>
        <Row>
          It takes orders from {tok('allow', allow.length === 0 ? 'anyone' : allow.join(', '), (
            <Typed
              value={allow.join(', ')} placeholder="anyone"
              note="Addresses, or ranges like 10.0.0.0/24, with commas between. Empty is anyone."
              check={text => {
                const bad = splitAllow(text).find(entry => !isAllowEntry(entry))
                return bad === undefined ? null : `“${bad}” is not an address or a range like 10.0.0.0/24.`
              }}
              onKeep={text => update({ allowFrom: splitAllow(text) })}
            />
          ))}.
        </Row>
        {feedback.enabled && (
          <Row actions={<Drop label="Stop telling a remote" onDrop={() => setFeedback({ enabled: false })} />}>
            It tells {tok('fb-host', feedback.host, (
              <Typed value={feedback.host} placeholder="10.0.0.9" narrow check={text => (text === '' ? 'An address or a name is needed.' : null)} onKeep={host => setFeedback({ host })} />
            ))}, port {tok('fb-port', feedback.port, <TypedNum value={feedback.port} min={1} max={65535} onKeep={port => setFeedback({ port })} />)},
            where the show is, and how far each cue has got {tok('fb-rate', feedback.rateHz === 0 ? 'never' : feedback.rateHz === 1 ? 'once a second' : `${feedback.rateHz} times a second`, (
              <TypedNum value={feedback.rateHz} min={0} max={MAX_FEEDBACK_RATE_HZ} unit="times a second" note="0 sends no progress." onKeep={rateHz => setFeedback({ rateHz })} />
            ))}.
            <small>A remote can also ask for itself: /cuerunner/feedback/subscribe, or QLab’s /updates 1.</small>
          </Row>
        )}
      </Rows>
      <Add offers={[feedback.enabled ? null : { id: 'feedback', label: 'Tell a remote where the show is', add: () => setFeedback({ enabled: true }) }]} />

      <Part title="What the show sends">
        <Rows>
          {state !== null && (
            <Row>
              OSC cues leave by {tok('leaves', state.output.selected === null ? 'any network' : state.output.missing ? `${state.output.selected}, which is not here now` : state.output.selected, (
                <Networks state={state} choice={state.output} onChoose={name => { choose('out', name); setOpen(null) }} />
              ))}.
            </Row>
          )}
          {patches.map(patch => (
            <Row key={patch.id} actions={<Drop label={`Remove ${patch.name || 'this place'}`} onDrop={() => remove(patch.id)} />}>
              {tok(`name-${patch.id}`, patch.name || 'Unnamed', <Typed value={patch.name} placeholder="Lighting desk" narrow onKeep={name => edit(patch.id, { name })} />)}
              {' '}is {tok(`host-${patch.id}`, patch.host || 'no address yet', (
                <Typed value={patch.host} placeholder="10.0.0.20" narrow check={text => (text === '' ? 'An address or a name is needed.' : null)} onKeep={host => edit(patch.id, { host })} />
              ))}, port {tok(`port-${patch.id}`, patch.port, <TypedNum value={patch.port} min={1} max={65535} onKeep={port => edit(patch.id, { port })} />)}.
              {confirming === patch.id && <small>{usedBy(patch.id) === 1 ? '1 cue sends' : `${usedBy(patch.id)} cues send`} to it. Press the cross again to remove it.</small>}
            </Row>
          ))}
        </Rows>
        {patches.length === 0 && <p className="rd-say-soft">Name a place once, and an OSC cue can send to it by name.</p>}
        <Add offers={[patches.length >= MAX_OSC_PATCHES ? null : { id: 'place', label: 'A place to send to', add: addPlace }]} />
      </Part>

      {refusal !== null && <Caution>{refusal}</Caution>}
    </Sheet>
  )
}

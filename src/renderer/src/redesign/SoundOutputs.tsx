import { useEffect, type ReactNode } from 'react'
import { useStore } from '../store'
import { currentPatchSlots } from '../engine/audioRouting'
import type { OutputDevices } from '../hooks/useOutputDevices'
import { AUDIO_PATCH_SLOTS, type AudioMeters } from '../../../shared/audio'
import {
  audioRoutingOf, FADER_FLOOR_DB, FADER_TOP_DB, newPatchId, patchChannelsLabel,
  type AudioRouting, type OutputPatch
} from '../../../shared/audioRouting'
import { Ico } from './icons'
import { Pick } from './words'
import { Bar, Fader, levelWord, Switch } from './SoundParts'

// The outputs a show gives a name to: "Mains" is outputs 1 and 2, "Foldback" is 5 and 6 of
// another device. A cue is sent to a name, so moving the speakers to other sockets changes
// one thing here and no cue. Each has its own meter, level and switch. A show on one pair of
// speakers has none of them and sees none of this.

/** As many sockets as are offered for a device that does not say how many it has. */
const UNKNOWN_SOCKETS = 8

/**
 * The routing with one more named output: the next pair of the device's outputs nothing has
 * taken yet, or the first pair when there is none. Null when the show has as many as it can.
 */
export function newOutput(routing: AudioRouting, sockets: number): { routing: AudioRouting; id: string } | null {
  if (routing.patches.length >= AUDIO_PATCH_SLOTS) return null
  const id = newPatchId(routing.patches)
  const first = routing.patches.filter(patch => patch.deviceId === '').reduce((most, patch) => Math.max(most, ...patch.channels, -1), -1) + 1
  const channels = first + 1 < Math.max(2, sockets) ? [first, first + 1] : [0, 1]
  let n = routing.patches.length + 1
  while (routing.patches.some(patch => patch.name === `Output ${n}`)) n++
  return { id, routing: { ...routing, patches: [...routing.patches, { id, name: `Output ${n}`, deviceId: '', channels, gainDb: 0, muted: false }] } }
}

/** The numbered outputs of a device, pressed on and off. The order they are pressed in is the order the sound's channels take. */
function Sockets({ channels, count, onChange }: { channels: number[]; count: number; onChange: (channels: number[]) => void }) {
  const toggle = (output: number): void => onChange(channels.includes(output) ? channels.filter(entry => entry !== output) : [...channels, output])
  return (
    <span className="rd-so-socks">
      <span data-many={count > 8}>
        {Array.from({ length: count }, (_, output) => (
          <button key={output} data-on={channels.includes(output)} onClick={() => toggle(output)}>{output + 1}</button>
        ))}
      </span>
      <em>
        {channels.length === 0 ? 'Press the ones it uses.'
          : channels.length === 2 ? `Left on ${channels[0] + 1}, right on ${channels[1] + 1}.`
            : 'They are used in the order they were pressed.'}
      </em>
    </span>
  )
}

/** An output's name, typed. It opens with the whole name taken up, so typing replaces it. Kept on Enter or on leaving it. */
function Name({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <span className="rd-num-edit rd-text-edit">
      <input
        type="text" autoFocus defaultValue={value} placeholder="What it is called" spellCheck={false} maxLength={40}
        onFocus={e => e.currentTarget.select()}
        onBlur={e => { const name = e.currentTarget.value.trim(); if (name !== '' && name !== value) onChange(name) }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      />
    </span>
  )
}

interface Props {
  tok: (id: string, label: ReactNode, editor: ReactNode, add?: boolean) => ReactNode
  open: string | null
  setOpen: (id: string | null) => void
  routing: AudioRouting
  write: (next: AudioRouting) => void
  outs: OutputDevices
  /** The show's device has more than a pair of outputs running. */
  many: boolean
  /** How many outputs the show's device is running, and how many it has. */
  mainRunning: number
  mainTotal: number
  /** Sets the show's device to use every output it has, when it is not. */
  useAll?: () => void
  onAdd: () => void
}

export function SoundOutputs({ tok, open, setOpen, routing, write, outs, many, mainRunning, mainTotal, useAll, onAdd }: Props) {
  // The devices are listed again each time a device word is opened: one plugged in since is in it.
  const picking = open !== null && open.startsWith('dev:')
  const relist = outs.relist
  useEffect(() => { if (picking) relist() }, [picking])  // eslint-disable-line react-hooks/exhaustive-deps

  if (!many && routing.patches.length === 0) return null

  const latest = (): AudioRouting => audioRoutingOf(useStore.getState().audioSettings)
  const setPatch = (id: string, patch: Partial<OutputPatch>): void => {
    const now = latest()
    write({ ...now, patches: now.patches.map(entry => (entry.id === id ? { ...entry, ...patch } : entry)) })
  }
  const remove = (id: string): void => {
    const now = latest()
    write({ ...now, patches: now.patches.filter(patch => patch.id !== id), auditionPatchId: now.auditionPatchId === id ? null : now.auditionPatchId })
  }

  const others = outs.devices.filter(device => device.id !== outs.main.id)
  const nameOf = (deviceId: string): string =>
    outs.devices.find(device => device.id === deviceId)?.name
    ?? outs.statuses.find(status => status.device === deviceId)?.name
    ?? outs.fallbacks.find(fallback => fallback.deviceId === deviceId)?.deviceName
    ?? deviceId
  const socketsOf = (patch: OutputPatch): number => {
    const used = Math.max(-1, ...patch.channels) + 1
    const own = patch.deviceId === '' || patch.deviceId === outs.main.id
    const known = own
      ? Math.max(mainTotal, mainRunning)
      : outs.devices.find(device => device.id === patch.deviceId)?.channels || outs.statuses.find(status => status.device === patch.deviceId)?.channels || 0
    return Math.min(32, Math.max(2, used, known > 0 ? known : UNKNOWN_SOCKETS))
  }
  /** How many outputs a device other than the show's own has, or 0 when it does not say. */
  const countOf = (deviceId: string): number =>
    outs.statuses.find(status => status.device === deviceId && status.running)?.channels
    || outs.devices.find(device => device.id === deviceId)?.channels
    || 0
  // An output moved to a device with fewer sockets starts again from that device's first ones.
  const moveTo = (patch: OutputPatch, deviceId: string): void => {
    const sockets = deviceId === '' ? Math.max(mainTotal, mainRunning) : countOf(deviceId)
    const fits = sockets === 0 || patch.channels.every(channel => channel < sockets)
    setPatch(patch.id, fits ? { deviceId } : { deviceId, channels: patch.channels.map((_, index) => index).filter(channel => channel < sockets) })
  }
  const slots = currentPatchSlots()
  const busPeak = (reading: AudioMeters, patchId: string, channel: number): number =>
    reading.buses?.find(bus => bus.slot === slots.get(patchId))?.peaks[channel] ?? 0
  const audition = routing.patches.find(patch => patch.id === routing.auditionPatchId)

  return (
    <section className="rd-so-part rd-so-outs">
      <h3>Outputs with a name</h3>
      {routing.patches.length === 0 && (
        <p className="rd-say-soft">Give some of this device's outputs a name, such as Foldback, and a cue can be sent to them alone.</p>
      )}
      {routing.patches.map(patch => {
        const own = patch.deviceId === '' || patch.deviceId === outs.main.id
        const fallback = outs.fallbacks.find(entry => entry.patchId === patch.id)
        // Sockets the output names that its device is not running: nothing sent to them is heard.
        const sockets = own ? mainRunning : fallback === undefined ? countOf(patch.deviceId) : 0
        const unused = sockets > 0 ? patch.channels.filter(channel => channel >= sockets) : []
        const devicePick = (
          <span className="rd-so-devices">
            <span className="rd-pick-list">
              <Pick
                value={own ? '' : patch.deviceId}
                options={[
                  { value: '', label: 'The main output' },
                  ...others.map(device => ({ value: device.id, label: device.name })),
                  ...(!own && !others.some(device => device.id === patch.deviceId) ? [{ value: patch.deviceId, label: `${nameOf(patch.deviceId)} (not connected)` }] : [])
                ]}
                onChange={deviceId => { moveTo(patch, deviceId); setOpen(null) }}
              />
            </span>
            <em>Another device plays in step with the main one.</em>
          </span>
        )
        return (
          <div key={patch.id} className="rd-so-out" data-off={patch.muted} data-patch={patch.id}>
            <p>
              {tok(`name:${patch.id}`, patch.name, <Name value={patch.name} onChange={name => setPatch(patch.id, { name })} />)}
              {patch.channels.length === 0 ? ' uses ' : patch.channels.length === 1 ? ' is output ' : ' is outputs '}
              {tok(`on:${patch.id}`, patch.channels.length === 0 ? 'no outputs yet' : patchChannelsLabel(patch.channels), (
                <Sockets channels={patch.channels} count={socketsOf(patch)} onChange={channels => setPatch(patch.id, { channels })} />
              ))}
              {!own && <> of {tok(`dev:${patch.id}`, nameOf(patch.deviceId), devicePick)}</>}
              {patch.muted && <span className="rd-so-quiet">, switched off</span>}
              {own && (others.length > 0 || open === `dev:${patch.id}`) && <>{'\u00a0'}{tok(`dev:${patch.id}`, <Ico name="plus" />, devicePick, true)}</>}
              {fallback !== undefined && <small>On the main output for now.</small>}
              {unused.length > 0 && (
                <small>
                  {own ? `The device is using ${sockets} of its outputs` : `${nameOf(patch.deviceId)} has ${sockets} outputs`}, so {patchChannelsLabel(unused)} cannot be heard.
                  {own && useAll !== undefined && <> <button className="rd-link" onClick={useAll}>Use all {mainTotal}</button></>}
                </small>
              )}
            </p>
            <span className="rd-so-out-acts">
              <Switch on={!patch.muted} onChange={on => setPatch(patch.id, { muted: !on })} label={`${patch.name} on`} />
              <button className="rd-icon-btn" title={`Remove ${patch.name}`} onClick={() => remove(patch.id)}><Ico name="trash" /></button>
            </span>
            <span className="rd-so-out-level">
              <span className="rd-so-bars">
                {(patch.channels.length > 0 ? patch.channels : [0]).slice(0, 8).map((_, channel) => <Bar key={channel} read={reading => busPeak(reading, patch.id, channel)} />)}
              </span>
              <Fader value={patch.gainDb} onChange={gainDb => setPatch(patch.id, { gainDb })} floor={FADER_FLOOR_DB} top={FADER_TOP_DB} label={`${patch.name} level`} />
              <b>{levelWord(patch.gainDb)}</b>
            </span>
          </div>
        )
      })}
      {routing.patches.length > 0 && (
        <p className="rd-say rd-so-try">
          A cue heard on its own, away from the audience, plays through {tok('try', audition?.name ?? 'nothing yet', (
            <span className="rd-so-devices">
              <Pick
                value={audition?.id ?? ''}
                options={[{ value: '', label: 'Nothing, so a cue cannot be heard on its own' }, ...routing.patches.map(patch => ({ value: patch.id, label: patch.name }))]}
                onChange={id => { write({ ...latest(), auditionPatchId: id === '' ? null : id }); setOpen(null) }}
              />
              <em>Headphones at the desk are the usual choice.</em>
            </span>
          ))}.
        </p>
      )}
      {routing.patches.length < AUDIO_PATCH_SLOTS && <button className="rd-so-add" onClick={onAdd}><Ico name="plus" />Another output</button>}
    </section>
  )
}

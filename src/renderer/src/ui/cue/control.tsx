import { useState } from 'react'
import { useStore } from '../../store'
import { recallScene } from '../../engine/scenes'
import { sceneChannelIds } from '../../utils/scenes'
import { CONTROL_ACTIONS } from '../../../../shared/cue'
import type { ControlAction, ControlCue, GroupCue, GroupMode, MicCue, SceneCue, StopCue, WaitCue } from '../../../../shared/cue'
import { STOP_ALL, stopTargetIds, stopTargetsPatch } from '../../../../shared/cueTargets'
import { Ico } from '../icons'
import { useNav } from '../nav'
import { Num, Pick, seconds, Word } from '../words'
import type { DetailsMap, SentenceMap, SentenceProps } from './kit'
import { Line, Lines } from './parts'
import { fine, listed, perCue, said, TargetPick, Unset, Warn } from './control-bits'
import { FadeDetails, FadeSentence } from './control-fade'
import { NetworkDetails, NetworkSentence, ScriptDetails, ScriptSentence } from './control-code'

// Cues that act on other cues or run logic: fades (control-fade.tsx), stops, waits, groups,
// mic scenes, a radio mic's mute, the control cue's nine verbs, and the two that are
// written, a web request and a script (control-code.tsx).

// ── Stop ─────────────────────────────────────────────────────────────────────

function StopSentence({ cue, cues, kit }: SentenceProps<StopCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  const stop = cue as StopCue
  const targetsNow = stopTargetIds(stop)
  const all = targetsNow === STOP_ALL
  const ids = all ? [] : targetsNow
  // The cue can count itself done at once, or only when what it stopped has faded away:
  // which matters to whatever is waiting for this cue to end.
  const holds = stop.fadeOut && (stop.waitForFade || open === 'hold')
  return (
    <p className={className}>
      {wait}{lead('Stop')} {tok('target', all ? 'everything' : said(cues, ids), (
        <TargetPick
          self={stop.id} cues={cues} chosen={ids} can={entry => entry.type !== 'memo'}
          onChange={next => set(stopTargetsPatch(next))}
          everything={{ on: all, choose: () => { set(stopTargetsPatch(STOP_ALL)); setOpen(null) } }}
        />
      ))}
      {stop.fadeOut ? ', ' : ' '}{tok('how', stop.fadeOut ? `fading over ${seconds(stop.fadeOutDuration)}` : 'at once', (
        <span className="rd-pick">
          <button data-on={!stop.fadeOut} onClick={() => { set({ fadeOut: false }); setOpen(null) }}>at once</button>
          <button data-on={stop.fadeOut} onClick={() => set(stop.fadeOutDuration > 0 ? { fadeOut: true } : { fadeOut: true, fadeOutDuration: 3000 })}>fading over</button>
          {stop.fadeOut && <Num value={stop.fadeOutDuration / 1000} unit="s" onChange={value => set({ fadeOutDuration: Math.round(value * 1000) })} />}
        </span>
      ))}
      {holds && <>, and {tok('hold', stop.waitForFade ? 'wait for the fade to finish' : 'do not wait for the fade', (
        <Pick
          value={stop.waitForFade ? 'wait' : 'go'}
          options={[{ value: 'wait', label: 'wait for the fade to finish' }, { value: 'go', label: 'do not wait for the fade' }]}
          onChange={value => { set({ waitForFade: value === 'wait' }); setOpen(null) }}
        />
      ))}</>}
      .{then}{more([delayClause, { id: 'hold', label: 'A wait for the fade to finish', present: holds || !stop.fadeOut }])}
    </p>
  )
}

// ── Wait ─────────────────────────────────────────────────────────────────────

function WaitSentence({ cue, kit }: SentenceProps<WaitCue>) {
  const { set, tok, wait, lead, then, more, delayClause, className } = kit
  // A wait is the one length whose whole job is to be exact, so it is set to the hundredth.
  // Its delay is offered like any cue's: inside a timeline it is where the wait starts.
  return (
    <p className={className}>
      {wait}{lead('Wait')} {tok('time', fine(cue.duration), <Num value={cue.duration / 1000} unit="s" step={0.01} onChange={value => set({ duration: Math.round(value * 1000) })} />)}.{then}{more([delayClause])}
    </p>
  )
}

// ── Group ────────────────────────────────────────────────────────────────────

const GROUP_MODES: Array<{ value: GroupMode; label: string }> = [
  { value: 'sequence', label: 'one after another' },
  { value: 'timeline', label: 'together, each at its own time' },
  { value: 'playlist', label: 'one for each GO' },
  { value: 'random', label: 'one at random each time' }
]

/** What a way of running a group does that its few words cannot say. */
const GROUP_SAYS: Partial<Record<GroupMode, string>> = {
  timeline: 'Each one starts after its own delay, counted from GO.',
  playlist: 'Each GO runs the next one. After the last it starts again from the first.',
  random: 'It runs one that has not had a turn yet, until they all have.'
}

function GroupSentence({ cue, cues, kit }: SentenceProps<GroupCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const group = cue as GroupCue
  const count = cues.filter(entry => entry.parentId === group.id).length
  return (
    <p className={className}>
      {wait}{lead('Run')} {count === 0 ? 'the things' : count === 1 ? 'the 1 thing' : `the ${count} things`} inside {tok('mode', GROUP_MODES.find(entry => entry.value === group.mode)?.label,
        <Pick value={group.mode} options={GROUP_MODES} onChange={mode => { set({ mode }); setOpen(null) }} />)}.{then}{more([delayClause])}
    </p>
  )
}

function GroupDetails({ cue }: { cue: GroupCue }) {
  const empty = useStore(s => !s.cues.some(entry => entry.parentId === cue.id))
  const says = GROUP_SAYS[cue.mode]
  return (
    <>
      {(empty || says !== undefined) && (
        <Lines>
          {empty && <Line><Warn>Nothing is inside it yet. While this group is chosen, what you add goes inside it.</Warn></Line>}
          {says !== undefined && <Line dim>{says}</Line>}
        </Lines>
      )}
    </>
  )
}

// ── Mic scene ────────────────────────────────────────────────────────────────

function SceneSentence({ cue, kit }: SentenceProps<SceneCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const scenes = useStore(s => s.showSettings.scenes.list)
  const scene = cue as SceneCue
  const chosen = scenes.find(entry => entry.id === scene.sceneId)
  // With no scene in the show there is nothing to choose between: the word is the way to
  // the page where one is made.
  const word = scenes.length === 0
    ? <Word className="rd-tok" empty title="Make a scene on the Mics page" onPress={() => useNav.getState().go('mics')}>a mic scene to make</Word>
    : tok('scene', chosen !== undefined ? chosen.name || 'untitled' : <Unset>{scene.sceneId === '' ? 'a mic scene to choose' : 'a mic scene that is gone'}</Unset>, (
      <span className="rd-pick rd-pick-list">
        {scenes.map(entry => (
          <button key={entry.id} data-on={entry.id === scene.sceneId} onClick={() => { set({ sceneId: entry.id }); setOpen(null) }}>{entry.name || 'untitled'}</button>
        ))}
        {scene.sceneId !== '' && <button className="rd-cc-quiet" onClick={() => { set({ sceneId: '' }); setOpen(null) }}>no scene</button>}
      </span>
    ))
  return (
    <p className={className}>
      {wait}{lead('Send')} {chosen !== undefined && 'the mic scene '}{word} to the desk.{then}{more([delayClause])}
    </p>
  )
}

/** What sending the scene does, in the mics' own names, and a way to do it now. */
function SceneDetails({ cue }: { cue: SceneCue }) {
  const scenes = useStore(s => s.showSettings.scenes.list)
  const cast = useStore(s => s.showSettings.cast)
  const [sending, setSending] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const scene = scenes.find(entry => entry.id === cue.sceneId)
  if (scene === undefined) return null
  const names = sceneChannelIds(scene, cast).map(channelId => {
    const index = cast.channels.findIndex(channel => channel.id === channelId)
    const performer = cast.performers.find(entry => entry.channelId === channelId)
    return cast.channels[index]?.name.trim() || performer?.name.trim() || performer?.role.trim() || `Mic ${index + 1}`
  })
  const send = (): void => {
    setSending(true)
    setRefused(null)
    // It is written to Activity under this cue's name, as firing the cue would be.
    void recallScene(cue.sceneId, [cue.number, cue.name].filter(part => part !== '').join(' '))
      .then(result => setRefused(result.failures[0] ?? null))
      .finally(() => setSending(false))
  }
  return (
    <>
      <Lines>
        <Line>
          {names.length === 0
            ? 'It turns every mic off.'
            : <>It turns on {listed(names, 6)}, and every other mic off.</>}
        </Line>
        {refused !== null && <Line><Warn>The desk did not take it. {refused}</Warn></Line>}
      </Lines>
      <div className="rd-cc-acts">
        <button className="rd-btn" disabled={sending} onClick={send}><Ico name="send" />{sending ? 'Sending' : 'Send it now'}</button>
      </div>
    </>
  )
}

// ── A radio mic, muted or unmuted at its receiver ────────────────────────────

/** Only a Sennheiser EW-DX channel can be muted from here, and its id says so. */
const EW_DX = 'ew-dx:'

/**
 * Every mic the cue can be pointed at: the packs the show has linked to a receiver, named
 * as the show names them (the pack, and who wears it), and any other channel a receiver is
 * reporting, named as the receiver names it. It is the pack and never the person: a pack
 * that changes hands keeps its channel.
 */
function useMics(): Array<{ channelId: string; label: string }> {
  const devices = useStore(s => s.showDevices)
  const packs = useStore(s => s.showSettings.rf.plot.packs)
  const performers = useStore(s => s.showSettings.cast.performers)
  const mics = new Map<string, string>()
  for (const device of devices) {
    const channelId = device.id.startsWith('rf:') ? device.id.slice(3) : ''
    if (device.service === 'rf' && channelId.startsWith(EW_DX)) mics.set(channelId, device.name)
  }
  for (const pack of packs) {
    if (!pack.channelId?.startsWith(EW_DX)) continue
    const who = performers.find(performer => performer.id === pack.performerId)?.name
    mics.set(pack.channelId, who ? `${pack.label} (${who})` : pack.label)
  }
  return [...mics].map(([channelId, label]) => ({ channelId, label }))
}

const MIC_DOES: Array<{ value: MicCue['action']; label: string }> = [{ value: 'mute', label: 'Mute' }, { value: 'unmute', label: 'Unmute' }]

function MicSentence({ cue, kit }: SentenceProps<MicCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const mic = cue as MicCue
  const mics = useMics()
  const chosen = mics.find(entry => entry.channelId === mic.channelId)
  const word = mics.length === 0 && mic.channelId === ''
    ? <Word className="rd-tok" empty title="Add a receiver on the Packs page" onPress={() => useNav.getState().go('wireless')}>a mic to add</Word>
    : tok('mic', chosen?.label ?? <Unset>{mic.channelId === '' ? 'a mic to choose' : `${mic.label || mic.channelId}, which is not found`}</Unset>, (
      <span className="rd-pick rd-pick-list">
        {mics.length === 0 && <em>No mic that can be muted from here</em>}
        {mics.map(entry => (
          <button key={entry.channelId} data-on={entry.channelId === mic.channelId} onClick={() => { set({ channelId: entry.channelId, label: entry.label }); setOpen(null) }}>{entry.label}</button>
        ))}
        {mic.channelId !== '' && <button className="rd-cc-quiet" onClick={() => { set({ channelId: '', label: '' }); setOpen(null) }}>no mic</button>}
      </span>
    ))
  return (
    <p className={className}>
      {wait}{tok('do', lead(mic.action === 'mute' ? 'Mute' : 'Unmute'), <Pick value={mic.action} options={MIC_DOES} onChange={action => { set({ action }); setOpen(null) }} />)}
      {' '}{word} at its receiver.{then}{more([delayClause])}
    </p>
  )
}

function MicDetails() {
  const none = useMics().length === 0
  return (
    <>
      {none && <Lines><Line dim>Only a mic on a Sennheiser EW-DX receiver can be muted from a cue.</Line></Lines>}
    </>
  )
}

// ── Control: one verb, and the cues it is done to ────────────────────────────

/** Each verb as the sentence starts with it, and how the sentence ends. */
const VERBS: Record<ControlAction, { word: string; ends: string }> = {
  start: { word: 'Start', ends: '' },
  stop: { word: 'Stop', ends: ' at once' },
  pause: { word: 'Pause', ends: ' where it is' },
  resume: { word: 'Resume', ends: ' from where it was paused' },
  load: { word: 'Cue up', ends: '' },
  reset: { word: 'Reset', ends: ' to how the show opened it' },
  goto: { word: 'Jump to', ends: ' without firing anything' },
  arm: { word: 'Bring back', ends: ', so GO fires it again' },
  disarm: { word: 'Skip', ends: ', so GO passes it by' }
}
const VERB_OPTIONS = CONTROL_ACTIONS.map(action => ({ value: action, label: VERBS[action].word }))

function ControlSentence({ cue, cues, kit }: SentenceProps<ControlCue>) {
  const { set, tok, setOpen, wait, lead, then, more, delayClause, className } = kit
  const control = cue as ControlCue
  const verb = VERBS[control.action]
  // A jump lands on one cue: the first it names.
  const one = control.action === 'goto'
  const ids = one ? control.targetCueIds.slice(0, 1) : control.targetCueIds
  return (
    <p className={className}>
      {wait}{tok('verb', lead(verb.word), <Pick value={control.action} options={VERB_OPTIONS} onChange={action => { set({ action }); setOpen(null) }} />)}
      {' '}{tok('target', said(cues, ids), (
        <TargetPick
          self={control.id} cues={cues} chosen={ids} can={() => true} one={one}
          onChange={targetCueIds => { set({ targetCueIds }); if (one) setOpen(null) }}
        />
      ))}
      {control.action === 'load' && <>, ready to start {tok('at', control.loadToMs > 0 ? `${fine(control.loadToMs)} in` : 'from its beginning', (
        <Num value={control.loadToMs / 1000} unit="s in" onChange={value => set({ loadToMs: Math.round(value * 1000) })} />
      ))}</>}
      {ids.length > 1 ? verb.ends.replace(' it is', ' they are').replace(' it was', ' they were').replace(' it', ' them') : verb.ends}.{then}{more([delayClause])}
    </p>
  )
}

export const SENTENCES: SentenceMap = {
  fade: FadeSentence, stop: StopSentence, wait: WaitSentence, group: GroupSentence, scene: SceneSentence,
  mic: MicSentence, control: ControlSentence, script: ScriptSentence, network: NetworkSentence
}
export const DETAILS: DetailsMap = {
  fade: perCue(FadeDetails), group: GroupDetails, scene: perCue(SceneDetails),
  mic: MicDetails, script: perCue(ScriptDetails), network: perCue(NetworkDetails)
}

import type { ReactNode } from 'react'
import { useParentGroup, useStore } from '../../store'
import type { Cue, CueTrigger } from '../../../../shared/cue'
import { cueTriggers } from '../../engine/triggers'
import { Num, Pick, seconds, useWords } from '../words'
import { Adder, Drop, Line, Lines, type Offer } from './parts'
import { draftId, NewTrigger, Pop, TriggerSaid, triggerName, type Draft, type Says } from './common-triggers'
import './common.css'

const REFIRE: Array<{ value: 'ignore' | 'restart'; label: string }> = [
  { value: 'ignore', label: 'is left running' },
  { value: 'restart', label: 'starts again' }
]

const ALONE: Array<{ value: Cue['advance']; label: string }> = [
  { value: 'none', label: 'does nothing more' },
  { value: 'on-start', label: 'starts the next one too' },
  { value: 'on-end', label: 'starts the next one when it ends' }
]

const DRAFTS: Draft[] = ['key', 'clock', 'heard', 'osc', 'timecode']

/** A sentence that can be taken away again: the cross at its end removes it. */
function Said({ children, remove, onRemove }: { children: ReactNode; remove: string; onRemove: () => void }) {
  return (
    <Line>
      {children}
      <Drop title={remove} onPress={onRemove} />
    </Line>
  )
}

/**
 * What every cue has whatever its type, beyond its number, name, colour and note (which the
 * panel's head and body already hold): how it is fired other than by GO, and how it behaves
 * when fired twice. Most cues use none of it, so most of the time this is one quiet row that
 * offers the sentences; each one added says what it does and can be taken away again.
 */
export function Common({ cue }: { cue: Cue }) {
  const updateCue = useStore(s => s.updateCue)
  const parent = useParentGroup(cue.id)
  const { open, setOpen, tok } = useWords(cue.id)
  const set = (patch: Partial<Cue>): void => updateCue(cue.id, patch)
  const says: Says = { cue, tok, setOpen }

  // A message being listened for arrives whenever it arrives, so a trigger is written
  // against the cue as it is then and not as it was when this was drawn.
  const now = (): CueTrigger[] => cueTriggers(useStore.getState().cues.find(entry => entry.id === cue.id) ?? cue)
  const same = (a: CueTrigger, b: CueTrigger): boolean => JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' })
  const add = (trigger: CueTrigger, leave: string | null = null): void => {
    // The same message heard twice is still one way of firing.
    if (!now().some(entry => same(entry, trigger))) set({ triggers: [...now(), trigger] })
    setOpen(leave)
  }
  const change = (next: CueTrigger): void => set({ triggers: now().map(entry => entry.id === next.id ? next : entry) })
  const remove = (id: string): void => set({ triggers: now().filter(entry => entry.id !== id) })

  const triggers = cueTriggers(cue)
  const draft = DRAFTS.find(entry => open === draftId(entry))
  const inGroup = cue.parentId !== null
  const onTimeline = parent?.mode === 'timeline'

  const refires = cue.refire === 'restart' || open === 'refire'
  const waitsAfter = cue.postWait > 0 || open === 'post'
  // The sentence says what follows a cue that stands on its own. One inside a group is run
  // by its group, so what follows it only counts when it is fired by itself.
  const follows = inGroup && (cue.advance !== 'none' || open === 'alone')
  // On a timeline a cue's delay is its place there, which the sentence holds. An older
  // show can also carry a wait of its own on top; it is shown so it can be seen and taken away.
  const holds = onTimeline && (cue.preWait > 0 || open === 'hold')

  // A wait after the cue only does anything where something is waiting for it to end.
  const postCounts = cue.advance === 'on-end' || (inGroup && !onTimeline)
  // A memo does nothing when it is fired, so nothing is offered for one.
  const offers: Offer[] = cue.type === 'memo' ? [] : [
    { id: 'key', label: 'A key to fire it', present: draft === 'key', add: () => setOpen(draftId('key')) },
    { id: 'clock', label: 'A time of day', present: draft === 'clock', add: () => setOpen(draftId('clock')) },
    { id: 'heard', label: 'A message from other gear', present: draft === 'heard' || draft === 'osc' || draft === 'timecode', add: () => setOpen(draftId('heard')) },
    { id: 'refire', label: 'If it is fired again', present: refires, add: () => setOpen('refire') },
    { id: 'post', label: 'A wait after it', present: waitsAfter || !postCounts, add: () => setOpen('post') },
    { id: 'alone', label: 'Starting the next one', present: follows || !inGroup, add: () => setOpen('alone') }
  ]

  const any = triggers.length > 0 || draft !== undefined || refires || waitsAfter || follows || holds
  return (
    <div className="rd-common">
      {any && (
        <Lines>
          {triggers.map(trigger => (
            <Said key={trigger.id} remove={`Stop ${triggerName(trigger)} firing this cue`} onRemove={() => remove(trigger.id)}>
              <TriggerSaid trigger={trigger} says={says} change={change} />
            </Said>
          ))}
          {draft !== undefined && <Line key={draftId(draft)}><NewTrigger draft={draft} says={says} add={add} /></Line>}
          {refires && (
            <Said remove="Leave it running when it is fired again" onRemove={() => { set({ refire: 'ignore' }); setOpen(null) }}>
              If it is fired again while it is running, it {tok('refire', REFIRE.find(entry => entry.value === (cue.refire ?? 'ignore'))?.label, (
                <Pop><Pick value={cue.refire ?? 'ignore'} options={REFIRE} onChange={refire => { set({ refire }); setOpen(null) }} /></Pop>
              ))}.
            </Said>
          )}
          {waitsAfter && (
            <Said remove="No wait after it" onRemove={() => { set({ postWait: 0 }); setOpen(null) }}>
              After it ends, wait {tok('post', seconds(cue.postWait), (
                <Pop><Num value={cue.postWait / 1000} unit="s" onChange={value => set({ postWait: Math.round(value * 1000) })} /></Pop>
              ))} before the next one.
            </Said>
          )}
          {follows && (
            <Said remove="Do nothing more when it is fired on its own" onRemove={() => { set({ advance: 'none' }); setOpen(null) }}>
              Fired on its own, it {tok('alone', ALONE.find(entry => entry.value === cue.advance)?.label, (
                <Pop><Pick value={cue.advance} options={ALONE} onChange={advance => { set({ advance }); setOpen(null) }} /></Pop>
              ))}.
            </Said>
          )}
          {holds && (
            <Said remove="No wait of its own" onRemove={() => { set({ preWait: 0 }); setOpen(null) }}>
              From its place on the timeline, it waits {tok('hold', seconds(cue.preWait), (
                <Pop><Num value={cue.preWait / 1000} unit="s" onChange={value => set({ preWait: Math.round(value * 1000) })} /></Pop>
              ))} more before it starts.
            </Said>
          )}
        </Lines>
      )}
      {/* Folded again for each cue: laid out for one, it is not left laid out for the next. */}
      <Adder key={cue.id} offers={offers} label="How else it is fired" />
    </div>
  )
}

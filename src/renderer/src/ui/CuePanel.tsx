import { useState, type DragEvent } from 'react'
import { useSelectedCue, useStore } from '../store'
import type { Cue } from '../../../shared/cue'
import { CueIcon } from '../utils/cueIcons'
import { CUE_COLORS, CUE_COLOR_SWATCH } from '../utils/cueColors'
import { Ico } from './icons'
import { pressOfCue, type Order, type Press, type Thing } from './presses'
import { canLand, carry, carried, isMove, moveCues, pickUpCue, placeOf, type Spot } from './moves'
import { Common, Details, Sentence } from './cue'
import { LastRan } from './cue/parts'
import { CueSeveral } from './CueSeveral'

interface Props {
  order: Order
}

/**
 * The selected cue: its sentence, then what the sentence cannot hold (cue/<type>.tsx), then
 * what every cue has (cue/common.tsx).
 */
export function CuePanel({ order }: Props) {
  const cue = useSelectedCue()
  const cues = useStore(s => s.cues)
  const updateCue = useStore(s => s.updateCue)
  const removeCues = useStore(s => s.removeCues)
  const duplicateCues = useStore(s => s.duplicateCues)
  const select = useStore(s => s.select)
  const updateCues = useStore(s => s.updateCues)
  const selectedIds = useStore(s => s.selectedIds)

  // Several held at once are spoken of together.
  if (selectedIds.length > 1) return <CueSeveral ids={selectedIds} />

  if (cue === null) {
    return <aside className="rd-cue rd-cue-empty"><Ico name="list" /></aside>
  }

  // A press that does several things reads as a paragraph: the press's own sentence, then one
  // for each thing it sets going, every one of them editable where it stands.
  const press = pressOfCue(order, cue.id)
  const rest = press !== null && press.head.id === cue.id ? press.things.filter(thing => thing.cue.id !== cue.id) : []
  const thread = order.threadOf.get(cue.id)
  const loose = thread !== undefined && thread.to === null

  return (
    <aside className="rd-cue" data-type={cue.type}>
      <div className="rd-cue-head">
        <CueIcon type={cue.type} className="rd-cue-icon" />
        <input
          className="rd-cue-number" key={`n${cue.id}`} defaultValue={cue.number} aria-label="Cue number"
          onBlur={e => { if (e.currentTarget.value !== cue.number) updateCue(cue.id, { number: e.currentTarget.value }) }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
        <input
          className="rd-cue-name" key={`t${cue.id}:${cue.name}`} defaultValue={cue.name} placeholder="Name" aria-label="Cue name"
          onBlur={e => { if (e.currentTarget.value !== cue.name) updateCue(cue.id, { name: e.currentTarget.value }) }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
        <div className="rd-cue-acts">
          <button title={cue.isArmed ? 'Skip this cue tonight' : 'Put this cue back in the show'} data-on={!cue.isArmed}
            onClick={() => updateCue(cue.id, { isArmed: !cue.isArmed })}><Ico name="eye" /></button>
          <button title="Duplicate" onClick={() => duplicateCues([cue.id])}><Ico name="copy" /></button>
          <button title="Delete" onClick={() => removeCues([cue.id])}><Ico name="trash" /></button>
        </div>
      </div>

      <div className="rd-cue-body rd-bounds">
        <Sentence cue={cue} cues={cues} />

        {rest.length > 0 && (
          <Children press={press!} rest={rest} cues={cues} select={select} />
        )}

        <textarea
          className="rd-gowhen" key={`g${cue.id}`} defaultValue={cue.notes} rows={1}
          placeholder={cue.type === 'memo' ? 'Notes' : 'Go when…'}
          onBlur={e => { if (e.currentTarget.value !== cue.notes) updateCue(cue.id, { notes: e.currentTarget.value }) }}
        />

        <Details cue={cue} loose={loose} />
        <LastRan cue={cue} />

        <Common cue={cue} />

        <div className="rd-colours" role="group" aria-label="Colour">
          {CUE_COLORS.map(colour => (
            <button key={colour} data-on={cue.colorLabel === colour} title={colour} style={{ background: CUE_COLOR_SWATCH[colour] }}
              onClick={() => updateCues([cue.id], { colorLabel: colour })} />
          ))}
        </div>
      </div>
    </aside>
  )
}

/**
 * What a press sets going, under its sentence: a sentence for each. A cue inside a group is
 * picked up by its name and let go in front of another (into that one's group), at the foot
 * of a group's list (the group's end), or on the running order (out of the group).
 */
function Children({ press, rest, cues, select }: { press: Press; rest: Thing[]; cues: Cue[]; select: (id: string | null) => void }) {
  const [spot, setSpot] = useState<Spot | null>(null)
  const group = press.head.type === 'group' ? press.head : null

  const aim = (e: DragEvent, here: Spot | null): void => {
    if (!isMove(e.dataTransfer.types)) return
    e.stopPropagation()
    if (here === null || !canLand(here)) { setSpot(null); return }
    e.preventDefault()
    setSpot(here)
  }
  const letGo = (e: DragEvent): void => {
    const at = spot
    const going = carried()
    setSpot(null)
    carry([])
    if (at === null || going.length === 0 || !isMove(e.dataTransfer.types)) return
    e.preventDefault()
    e.stopPropagation()
    moveCues(going, placeOf(at, useStore.getState().cues))
  }

  return (
    <div
      className="rd-para"
      data-drop={spot?.kind === 'into' ? 'end' : undefined}
      onDragOver={e => aim(e, group === null ? null : { kind: 'into', id: group.id })}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSpot(null) }}
      onDrop={letGo}
    >
      {rest.map(thing => (
        <div
          className="rd-para-item" key={thing.cue.id} data-disarmed={!thing.cue.isArmed}
          data-drop={spot?.kind === 'child' && spot.id === thing.cue.id}
          // A cue the press runs on into is not inside a group, and no cue lands in front of it here.
          onDragOver={e => aim(e, thing.group === null ? null : { kind: 'child', id: thing.cue.id })}
        >
          <button
            className="rd-para-name" title="Open this one" onClick={() => select(thing.cue.id)}
            draggable={thing.group !== null}
            onDragStart={e => pickUpCue(e, thing.cue.id)}
            onDragEnd={() => { setSpot(null); carry([]) }}
          >
            <CueIcon type={thing.cue.type} />{thing.cue.name || 'untitled'}
          </button>
          <Sentence cue={thing.cue} cues={cues} sub />
        </div>
      ))}
    </div>
  )
}

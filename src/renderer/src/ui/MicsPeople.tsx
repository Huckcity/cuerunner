import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { addPerformer, updateEnsemble, updatePerformer } from '../utils/cast'
import type { CastSettings, Performer } from '../../../shared/show'
import { Row, Rows, Sheet } from './page'
import { Pick, useWords } from './words'
import { Ico } from './icons'
import { GroupGlyph, Typed, listed } from './MicsBits'

// The people and the groups behind the grid: who wears each mic, and which mics go on
// together. Each is a sheet opened from where it shows in the grid.

type Clause = 'role' | 'notes'

/** The cast as it stands this instant, for a field kept on its way out of an open word. */
const castNow = (): CastSettings => useStore.getState().showSettings.cast

/**
 * Adds someone to the cast on the mic that is most likely theirs: one already named for them,
 * else the first that nobody is on and nothing is called, else a new one after the last.
 */
function withSomeoneNew(cast: CastSettings, name: string): CastSettings {
  const worn = new Set(cast.performers.map(performer => performer.channelId))
  const free = cast.channels.filter(channel => !worn.has(channel.id))
  const theirs = free.find(channel => channel.name.trim().toLowerCase() === name.toLowerCase()) ?? free.find(channel => channel.name.trim() === '')
  const added = addPerformer(cast, name, '')
  const person = added.performers[added.performers.length - 1]
  if (theirs !== undefined) return { ...cast, performers: [...cast.performers, { ...person, channelId: theirs.id }] }
  // Every mic nobody wears is called something else, so this is a mic the show did not have.
  if (added.channels.length > cast.channels.length) return added
  const channel = { id: crypto.randomUUID(), name: '' }
  return { ...cast, channels: [...cast.channels, channel], performers: [...cast.performers, { ...person, channelId: channel.id }] }
}

/** Who is in the show and which mic each of them wears. */
export function CastSheet({ onClose, standOn }: { onClose: () => void; standOn: string | null }) {
  const cast = useStore(s => s.showSettings.cast)
  const updateCastSettings = useStore(s => s.updateCastSettings)
  const removePerformer = useStore(s => s.removePerformer)
  const { tok, open, setOpen } = useWords()
  /** A part or a note being added to someone who has none yet. */
  const [adding, setAdding] = useState<{ id: string; what: Clause } | null>(null)
  useEffect(() => {
    // Closed with nothing typed, the clause goes again.
    if (adding !== null && open !== `${adding.what}-${adding.id}`) setAdding(null)
  }, [open, adding])
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (standOn !== null) body.current?.querySelector(`[data-person="${standOn}"]`)?.scrollIntoView({ block: 'center' })
  // Once, as the sheet opens.
  }, [])

  const change = (id: string, patch: Partial<Omit<Performer, 'id'>>): void => {
    const next = updatePerformer(castNow(), id, patch)
    updateCastSettings({ performers: next.performers, channels: next.channels })
  }
  const add = (name: string): void => {
    const next = withSomeoneNew(castNow(), name)
    updateCastSettings({ performers: next.performers, channels: next.channels })
  }

  return (
    <Sheet title="The cast" onClose={onClose} icon={<Ico name="user" />}>
      {cast.performers.length === 0 && (
        <p className="rd-say-soft">Say who wears each mic, and the packs and the show report call them by name.</p>
      )}
      <div ref={body}>
        {cast.performers.length > 0 && (
          <Rows>
            {cast.performers.map(person => {
              const at = cast.channels.findIndex(channel => channel.id === person.channelId)
              const mic = at === -1 ? null : cast.channels[at]
              const called = person.name.trim() || 'Someone'
              const micName = mic === null ? '' : mic.name.trim()
              const hasRole = person.role.trim() !== '' || (adding?.id === person.id && adding.what === 'role')
              const hasNote = person.notes.trim() !== '' || (adding?.id === person.id && adding.what === 'notes')
              const missing: Array<{ value: Clause; label: string }> = [
                ...(hasRole ? [] : [{ value: 'role' as const, label: 'The part they play' }]),
                ...(hasNote ? [] : [{ value: 'notes' as const, label: 'A note' }])
              ]
              return (
                <div key={person.id} data-person={person.id} data-stand={standOn === person.id}>
                  <Row
                    actions={<button className="rd-icon-btn" onClick={() => removePerformer(person.id)} title={`Take ${called} out of the cast`}><Ico name="x" /></button>}
                  >
                    {tok(`name-${person.id}`, called, <Typed value={person.name} placeholder="Their name" onCommit={name => change(person.id, { name })} />)}
                    {hasRole && <> plays {tok(`role-${person.id}`, person.role.trim() || 'a part', <Typed value={person.role} placeholder="The part they play" onCommit={role => change(person.id, { role })} />)} and</>}
                    {mic === null ? ' has ' : ' wears '}
                    {tok(`mic-${person.id}`, mic === null ? 'no mic' : micName !== '' && micName !== called ? `mic ${at + 1}, ${micName}` : `mic ${at + 1}`, (
                      <span className="rd-pick rd-pick-list">
                        <button data-on={mic === null} onClick={() => { change(person.id, { channelId: null }); setOpen(null) }}>No mic</button>
                        {cast.channels.map((channel, index) => {
                          const others = cast.performers.filter(other => other.id !== person.id && other.channelId === channel.id).map(other => other.name.trim() || 'someone')
                          return (
                            <button key={channel.id} data-on={channel.id === person.channelId} onClick={() => { change(person.id, { channelId: channel.id }); setOpen(null) }}>
                              Mic {index + 1}{channel.name.trim() !== '' && `, ${channel.name.trim()}`}
                              {others.length > 0 && <small> worn by {listed(others, 2)}</small>}
                            </button>
                          )
                        })}
                      </span>
                    ))}.
                    {missing.length > 0 && <>{' '}{tok(`more-${person.id}`, <Ico name="plus" />, (
                      <Pick value="" options={missing} onChange={what => { if (what === '') return; setAdding({ id: person.id, what }); setOpen(`${what}-${person.id}`) }} />
                    ), true)}</>}
                    {hasNote && (
                      <small>
                        {tok(`notes-${person.id}`, person.notes.trim() || 'A note', <Typed wide value={person.notes} placeholder="A note about them" onCommit={notes => change(person.id, { notes })} />)}
                      </small>
                    )}
                  </Row>
                </div>
              )
            })}
          </Rows>
        )}
      </div>
      <input
        className="rd-mx-field" type="text" placeholder="Someone new, then Enter" aria-label="Someone new" spellCheck={false}
        onKeyDown={e => {
          const name = e.currentTarget.value.trim()
          if (e.key === 'Enter' && name !== '') { e.currentTarget.value = ''; add(name) }
        }}
      />
    </Sheet>
  )
}

/** A group of mics: which ones go on and off together. */
export function GroupSheet({ id, onClose, mics }: {
  id: string
  onClose: () => void
  /** The mics worth offering: every one somebody is on, by the name the grid gives it. */
  mics: Array<{ id: string; number: number; name: string }>
}) {
  const cast = useStore(s => s.showSettings.cast)
  const scenes = useStore(s => s.showSettings.scenes.list)
  const updateCastSettings = useStore(s => s.updateCastSettings)
  const removeEnsemble = useStore(s => s.removeEnsemble)
  const group = cast.ensembles.find(ensemble => ensemble.id === id)
  const gone = group === undefined
  useEffect(() => { if (gone) onClose() }, [gone, onClose])
  if (group === undefined) return null

  const toggle = (channelId: string): void => {
    const now = castNow()
    const held = now.ensembles.find(ensemble => ensemble.id === id)?.channelIds ?? []
    const channelIds = held.includes(channelId) ? held.filter(other => other !== channelId) : [...held, channelId]
    updateCastSettings({ ensembles: updateEnsemble(now, id, { channelIds }).ensembles })
  }
  const inScenes = scenes.filter(scene => scene.dcas.some(row => row.kind === 'ensemble' && row.memberId === id)).map(scene => scene.name)
  const held = group.channelIds.filter(channelId => cast.channels.some(channel => channel.id === channelId)).length

  return (
    <Sheet title={group.name} onClose={onClose} icon={<GroupGlyph />}>
      <p className="rd-say">
        {held === 0 ? 'Press the mics that go on together.' : `${held === 1 ? 'This mic goes' : `These ${held} mics go`} on and off together${inScenes.length > 0 ? ` in ${listed(inScenes, 4)}` : ''}.`}
      </p>
      <div className="rd-mx-members">
        {mics.map(mic => {
          const on = group.channelIds.includes(mic.id)
          return (
            <button key={mic.id} className="rd-btn" role="switch" aria-checked={on} data-on={on} onClick={() => toggle(mic.id)}>
              <i>{mic.number}</i>{mic.name}
            </button>
          )
        })}
      </div>
      <button className="rd-btn rd-btn-danger rd-mx-remove" onClick={() => { removeEnsemble(id); onClose() }}>
        <Ico name="trash" />Remove this group
      </button>
    </Sheet>
  )
}

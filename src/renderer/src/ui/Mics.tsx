import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { recallScene } from '../engine/scenes'
import { placementFor, recallFaders, removeScene, sceneBehind, sceneChannelIds, setRowMember, updateScene } from '../utils/scenes'
import { addChannel, addEnsemble, updateChannel, updateEnsemble } from '../utils/cast'
import { channelLimit } from '../utils/desk'
import { ALL_CLOSED_SCENE_ID, CHANNEL_LIMIT } from '../../../shared/show'
import type { Ensemble, MicScene, Performer, RowMember, ScenesSettings, ShowChannel } from '../../../shared/show'
import type { Cue } from '../../../shared/cue'
import { Blank, Lamp, Page } from './page'
import { useWords } from './words'
import { showCueInOrder } from './nav'
import { numberAfter } from './RunningOrder'
import { Ico } from './icons'
import { GroupGlyph, Inline, Pop, TypedNum, faderOnDesk, listed, sameMember, takesFaders } from './MicsBits'
import { DeskLead, DeskSheet } from './MicsDesk'
import { CastSheet, GroupSheet } from './MicsPeople'
import { FaderPick } from './MicsFaders'
import './mics.css'

// Mics, as a show is thought about: who has one, and in which scenes it is on. A group of
// mics that go on together is a row of its own under them. On a desk that is told which DCA
// a mic is on, the DCA is said beside the dot and changed by pressing it; on any other desk
// there is no such thing and none is shown.

type Open = { kind: 'desk' } | { kind: 'cast'; standOn: string | null } | { kind: 'group'; id: string }

export function Mics() {
  const showSettings = useStore(s => s.showSettings)
  const deskState = useStore(s => s.deskState)
  const deskSceneId = useStore(s => s.deskSceneId)
  const cues = useStore(s => s.cues)
  const selectedId = useStore(s => s.selectedId)
  const addCue = useStore(s => s.addCue)
  const updateScenesSettings = useStore(s => s.updateScenesSettings)
  const updateCastSettings = useStore(s => s.updateCastSettings)
  const removeChannel = useStore(s => s.removeChannel)
  const setChannelCount = useStore(s => s.setChannelCount)
  const { scenes, cast, desk } = showSettings

  const { tok } = useWords()
  const [showAll, setShowAll] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [sending, setSending] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Open | null>(null)
  /** The DCA word that is open: whose, in which scene, and the word itself. */
  const [picking, setPicking] = useState<{ sceneId: string; member: RowMember; word: HTMLElement } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  /** A field to put the cursor in once the list has been drawn again. */
  const [focus, setFocus] = useState<string | null>(null)
  useEffect(() => {
    if (focus === null) return
    const input = root.current?.querySelector<HTMLInputElement>(focus)
    if (input) { input.focus(); input.select() }
    setFocus(null)
  }, [focus])
  // The open DCA word is one mic's or one group's place in one scene. When either goes from
  // under it (an undo, another hand) it closes, and does not open again when they come back.
  const pickGone = picking !== null && !(
    scenes.list.some(scene => scene.id === picking.sceneId) &&
    (picking.member.kind === 'channel' ? cast.channels : cast.ensembles).some(held => held.id === picking.member.memberId)
  )
  useEffect(() => { if (pickGone) setPicking(null) }, [pickGone])
  // The same for a group's sheet: it is not drawn once the group has gone, and must not be
  // waiting to open by itself if the group comes back.
  const sheetGone = sheet?.kind === 'group' && !cast.ensembles.some(held => held.id === sheet.id)
  useEffect(() => { if (sheetGone) setSheet(null) }, [sheetGone])

  const faders = takesFaders(desk)
  const noDesk = desk.kind === 'none'

  // ── Who has a mic ──
  const wearers = new Map<string, Performer[]>()
  for (const performer of cast.performers) {
    if (performer.channelId !== null) wearers.set(performer.channelId, [...(wearers.get(performer.channelId) ?? []), performer])
  }
  const called = (performer: Performer): string => performer.name.trim() || performer.role.trim() || 'Someone'
  const onIn = new Map(scenes.list.map(scene => [scene.id, new Set(sceneChannelIds(scene, cast))] as const))
  const inScenes = new Set([...onIn.values()].flatMap(set => [...set]))
  const grouped = new Set(cast.ensembles.flatMap(ensemble => ensemble.channelIds))
  const isUsed = (channel: ShowChannel): boolean =>
    channel.name.trim() !== '' || wearers.has(channel.id) || inScenes.has(channel.id) || grouped.has(channel.id)
  const castName = (channel: ShowChannel): string => {
    const first = wearers.get(channel.id)?.[0]
    return first === undefined ? '' : first.name.trim() || first.role.trim()
  }
  const nameOf = (channelId: string): string => {
    const index = cast.channels.findIndex(channel => channel.id === channelId)
    if (index === -1) return ''
    return cast.channels[index].name.trim() || castName(cast.channels[index]) || `Mic ${index + 1}`
  }
  const all = cast.channels.map((channel, index) => ({ channel, index }))
  const rows = showAll ? all : all.filter(row => isUsed(row.channel))
  const spare = all.length - all.filter(row => isUsed(row.channel)).length
  const unworn = cast.performers.filter(performer => performer.channelId === null || !cast.channels.some(channel => channel.id === performer.channelId))

  const rename = (channelId: string, name: string): void =>
    updateCastSettings({ channels: updateChannel(cast, channelId, { name }).channels })
  const addMic = (name: string): void => {
    const free = cast.channels.find(channel => !isUsed(channel))
    const next = free === undefined ? addChannel(cast, name) : updateChannel(cast, free.id, { name })
    updateCastSettings({ channels: next.channels })
    setFocus('input[data-next-mic]')
  }
  const addGroup = (): void => {
    const next = addEnsemble(cast, `Group ${cast.ensembles.length + 1}`)
    updateCastSettings({ ensembles: next.ensembles })
    setFocus(`input[data-group="${next.ensembles[next.ensembles.length - 1].id}"]`)
  }

  // ── Scenes ──
  const write = (next: ScenesSettings): void => updateScenesSettings({ list: next.list })
  const addScene = (): void => {
    // A scene is nearly always the one before it with a change or two, so it starts as that.
    const before = scenes.list[scenes.list.length - 1]
    const scene: MicScene = {
      id: crypto.randomUUID(),
      name: `Scene ${scenes.list.length + 1}`,
      dcas: before === undefined ? [] : before.dcas.map(row => ({ ...row })),
      notes: ''
    }
    write({ ...scenes, list: [...scenes.list, scene] })
    setFocus(`input[data-scene="${scene.id}"]`)
  }
  /** The DCAs of the show that hold this mic or this group itself in a scene, in the desk's order. */
  const ownIn = (scene: MicScene, member: RowMember): string[] =>
    cast.dcas.filter(dca => { const held = placementFor(scene, dca.id); return held !== null && sameMember(held, member) }).map(dca => dca.id)
  const groupsOnWith = (scene: MicScene, channelId: string): string[] =>
    cast.ensembles.filter(group => group.channelIds.includes(channelId) && ownIn(scene, { kind: 'ensemble', memberId: group.id }).length > 0).map(group => group.name)

  const toggle = (scene: MicScene, member: RowMember): void => {
    setPicking(null)
    const own = scene.dcas.filter(row => sameMember(row, member))
    if (own.length > 0) {
      let next = scenes
      for (const row of own) next = setRowMember(next, scene.id, row.dcaId, null)
      write(next)
      setNote(null)
      return
    }
    if (member.kind === 'channel' && onIn.get(scene.id)?.has(member.memberId)) {
      const groups = groupsOnWith(scene, member.memberId)
      setNote(`${nameOf(member.memberId)} is on in ${scene.name} with ${listed(groups)}. Take the mic out of the group, or turn the group off for this scene.`)
      return
    }
    const free = cast.dcas.find((dca, index) => placementFor(scene, dca.id) === null && (!faders || faderOnDesk(desk, dca, index)))
    if (free !== undefined) {
      write(setRowMember(scenes, scene.id, free.id, member))
      setNote(null)
      return
    }
    if (faders) {
      const usable = cast.dcas.filter((dca, index) => faderOnDesk(desk, dca, index)).length
      setNote(usable === 0
        ? 'This show uses none of the desk’s DCAs yet. Say how many under The desk.'
        : `${scene.name} already uses all ${usable} DCAs. Mics that go on together can share one as a group.`)
      return
    }
    // A desk that is only told on and off has no DCAs to run out of: a scene holds as many
    // mics as are on in it.
    const place = { id: crypto.randomUUID(), deskNumber: null }
    // The place is not an edit of its own, so it is made without a line in the history: the
    // press is one undo, and what the undo leaves is a place the next press takes.
    useStore.setState(s => ({ showSettings: { ...s.showSettings, cast: { ...s.showSettings.cast, dcas: [...s.showSettings.cast.dcas, place] } } }))
    write(setRowMember(scenes, scene.id, place.id, member))
    setNote(null)
  }
  const moveTo = (scene: MicScene, member: RowMember, dcaId: string): void => {
    const own = ownIn(scene, member)
    const held = placementFor(scene, dcaId)
    let next = scenes
    // Whoever was there takes the place this one leaves.
    if (own.length === 1) next = setRowMember(next, scene.id, own[0], held === null ? null : { kind: held.kind, memberId: held.memberId })
    write(setRowMember(next, scene.id, dcaId, member))
  }

  // ── The desk ──
  /** Whether the desk would be told anything new by this scene: is what it holds out of date. */
  const stale = (scene: MicScene | null): boolean => sceneBehind(showSettings, scene, deskState, faders)
  const send = async (sceneId: string, name: string): Promise<void> => {
    setSending(sceneId)
    try {
      const result = await recallScene(sceneId)
      setNote(result.failures.length > 0 ? `The desk did not take ${name}. ${result.failures[0]}` : null)
    } finally {
      setSending(null)
    }
  }
  const current = scenes.list.find(scene => scene.id === deskSceneId) ?? null
  const allOff = deskSceneId === ALL_CLOSED_SCENE_ID
  const liveNames = cast.channels.filter(channel => deskState.mutes[channel.id] === false).map(channel => nameOf(channel.id))

  // The show moves without a hand on this page: a cue, a key on the desk. The scene the desk
  // has just gone to is brought back into view when it has run off the side.
  useEffect(() => {
    const box = scroller.current
    const head = box?.querySelector<HTMLElement>('.rd-mx-head[data-now="true"]')
    const names = box?.querySelector<HTMLElement>('.rd-mx-corner')
    if (!box || !head || !names) return
    const view = box.getBoundingClientRect()
    const at = head.getBoundingClientRect()
    const left = view.left + names.getBoundingClientRect().width
    if (at.left < left || at.right > view.right) box.scrollLeft += at.left - left
  }, [deskSceneId, deskState])

  const cuesFor = (sceneId: string): Cue[] => cues.filter(cue => cue.type === 'scene' && cue.sceneId === sceneId)
  const standing = cues.find(cue => cue.id === selectedId)
  const addToShow = (scene: MicScene): void => {
    // Numbered between its neighbours, as a cue added in the order is.
    const number = numberAfter(cues, selectedId)
    addCue('scene', selectedId ?? undefined, { sceneId: scene.id, name: scene.name, ...(number === undefined ? {} : { number }) } as Partial<Cue>)
  }

  if (rows.length === 0 && scenes.list.length === 0 && cast.ensembles.length === 0 && !showAll) {
    return (
      <Page name="mics">
        <Blank title="Who has a mic?" icon={<Ico name="mic" />}>
          <p>Name them in the order they are plugged into the desk.</p>
          <input
            className="rd-mx-first" type="text" placeholder="The first mic, then Enter" aria-label="Name of the first mic" spellCheck={false}
            onKeyDown={e => { const name = e.currentTarget.value.trim(); if (e.key === 'Enter' && name !== '') addMic(name) }}
          />
        </Blank>
      </Page>
    )
  }

  // ── A cell: on or off, and on a desk that is told, the DCA ──
  const numbersOf = (dcaIds: string[]): number[] => dcaIds.map(id => cast.dcas.findIndex(dca => dca.id === id) + 1).filter(number => number > 0)
  const cell = (scene: MicScene, member: RowMember, name: string, on: boolean, riding: string[]) => {
    const own = scene.dcas.some(row => sameMember(row, member))
    const offDesk = faders && riding.some(id => { const index = cast.dcas.findIndex(dca => dca.id === id); return index !== -1 && !faderOnDesk(desk, cast.dcas[index], index) })
    const open = picking !== null && picking.sceneId === scene.id && sameMember(picking.member, member)
    const numbers = numbersOf(riding)
    return (
      <div className="rd-mx-cell" key={scene.id} data-now={scene.id === deskSceneId} data-dcas={faders}>
        <button
          className="rd-mx-dot" role="switch" aria-checked={on} data-group={on && !own}
          aria-label={`${name} in ${scene.name}`}
          title={on && !own ? 'On with a group' : undefined}
          onClick={() => toggle(scene, member)}
        />
        {faders && on && numbers.length > 0 && (
          <button
            className="rd-mx-dca" data-open={open} data-warn={offDesk} data-soft={!own}
            aria-label={`${name} is on DCA ${listed(numbers.map(String))} in ${scene.name}`}
            title={offDesk ? 'The desk has no such DCA, so this is not sent' : own ? 'Change the DCA' : 'On this DCA with a group'}
            onClick={e => setPicking(open ? null : { sceneId: scene.id, member, word: e.currentTarget })}
          >DCA {numbers.join(', ')}</button>
        )}
      </div>
    )
  }
  const pickScene = picking === null ? null : scenes.list.find(scene => scene.id === picking.sceneId) ?? null
  const groupOf = (id: string): Ensemble | undefined => cast.ensembles.find(group => group.id === id)
  const memberName = (member: RowMember): string => member.kind === 'channel' ? nameOf(member.memberId) : groupOf(member.memberId)?.name ?? ''

  const inputLimit = desk.kind === 'midi' || desk.kind === 'midi-tcp' ? channelLimit(desk.profile) : null
  const pastInputs = inputLimit === null ? 0 : Math.max(0, cast.channels.length - inputLimit)
  const openGroup = sheet?.kind === 'group' ? groupOf(sheet.id) : undefined
  // A track per scene, written out: a repeat of none is not a track list at all.
  const columns = ['minmax(250px, 330px)', ...scenes.list.map(() => `${faders ? 156 : 138}px`), 'minmax(120px, 1fr)'].join(' ')

  return (
    <Page name="mics" wide>
      <div className="rd-mx" ref={root} aria-busy={sending !== null}>
        <DeskLead onSheet={() => setSheet({ kind: 'desk' })} />

        <div className="rd-mx-now" data-live={current !== null && liveNames.length > 0}>
          <Lamp level={current !== null ? 'ok' : 'off'} />
          <p>
            {current !== null
              ? <><b>{current.name}</b> is on the desk{liveNames.length > 0 ? `: ${listed(liveNames)}.` : '.'}</>
              : allOff ? 'Every mic is off.' : 'Nothing has been sent to the desk yet.'}
          </p>
          <button
            className="rd-btn" disabled={noDesk || sending !== null || (allOff && !stale(null))}
            onClick={() => { void send(ALL_CLOSED_SCENE_ID, 'that') }}
            title="Turn every mic off at the desk, now"
          >All off</button>
        </div>
        {note !== null && (
          <p className="rd-mx-note" role="status">
            <Ico name="warn" /><span>{note}</span>
            <button className="rd-icon-btn" onClick={() => setNote(null)} title="Dismiss"><Ico name="x" /></button>
          </p>
        )}

        <div className="rd-mx-scroll" ref={scroller}>
          <div className="rd-mx-grid" style={{ gridTemplateColumns: columns }}>
            <div className="rd-mx-corner">
              <button className="rd-mx-cast" onClick={() => setSheet({ kind: 'cast', standOn: null })} title="Who wears each mic">
                <Ico name="user" />Cast
              </button>
            </div>
            {scenes.list.map(scene => {
              const now = scene.id === deskSceneId
              const behind = now && stale(scene)
              return (
                <div className="rd-mx-head" key={scene.id} data-now={now}>
                  <div className="rd-mx-head-name">
                    <Inline
                      value={scene.name} placeholder="Scene" label="Scene name" bold mark={{ 'data-scene': scene.id }}
                      onCommit={name => { if (name !== '') write(updateScene(scenes, scene.id, { name })) }}
                    />
                    <button
                      className="rd-mx-drop" onClick={() => write(removeScene(scenes, scene.id))}
                      title={cuesFor(scene.id).length > 0 ? `Remove ${scene.name}. Cues in the show use it.` : `Remove ${scene.name}`}
                    ><Ico name="x" /></button>
                  </div>
                  {now && !behind ? (
                    <span className="rd-mx-onnow"><Lamp level="ok" />On now</span>
                  ) : (
                    <button
                      className="rd-mx-send" data-behind={behind} disabled={noDesk || sending !== null}
                      onClick={() => { void send(scene.id, scene.name) }}
                      title={noDesk ? 'This show has no desk to send to' : `Send ${scene.name} to the desk, now`}
                    ><Ico name="send" />{behind ? 'Send again' : 'Send'}</button>
                  )}
                </div>
              )
            })}
            <div className="rd-mx-head rd-mx-head-add">
              <button className={scenes.list.length === 0 ? 'rd-btn rd-btn-main' : 'rd-btn'} onClick={addScene} title={scenes.list.length === 0 ? 'Add the first scene' : 'Add a scene, starting as a copy of the last'}>
                <Ico name="plus" />Scene
              </button>
            </div>

            {rows.map(({ channel, index }) => {
              const worn = wearers.get(channel.id) ?? []
              const people = worn.map(called)
              const micName = channel.name.trim()
              // The name on the mic is nearly always the person's, and is not said twice.
              const beside = micName === '' ? people.slice(1) : people.filter(person => person !== micName)
              const part = worn.length === 1 && beside.length === 0 && worn[0].name.trim() !== '' ? worn[0].role.trim() : ''
              return (
                <div className="rd-mx-row" key={channel.id}>
                  <div className="rd-mx-who">
                    <span className="rd-mx-n" title={`Input ${index + 1} on the desk`}>{index + 1}</span>
                    <Inline
                      value={micName} placeholder={castName(channel) || `Mic ${index + 1}`}
                      label={`Name of mic ${index + 1}`} mark={{ 'data-mic': channel.id }}
                      onCommit={name => rename(channel.id, name)}
                      onEnter={input => {
                        // Enter goes on to the next name, and to a new one after the last.
                        const fields = [...(root.current?.querySelectorAll<HTMLInputElement>('input[data-mic], input[data-next-mic]') ?? [])]
                        const after = fields[fields.indexOf(input) + 1]
                        if (after?.dataset.mic) setFocus(`input[data-mic="${after.dataset.mic}"]`)
                        else setFocus('input[data-next-mic]')
                      }}
                    />
                    {worn.length > 0 && (
                      <button
                        className="rd-mx-wearer" onClick={() => setSheet({ kind: 'cast', standOn: worn[0].id })}
                        title={`${listed(people)} ${people.length === 1 ? 'wears' : 'wear'} this mic`}
                      ><Ico name="user" />{beside.length > 0 ? listed(beside, 2) : part}</button>
                    )}
                    <button
                      className="rd-mx-drop" onClick={() => removeChannel(channel.id)}
                      title={index < cast.channels.length - 1 ? `Remove mic ${index + 1}. The mics after it move up one input.` : `Remove mic ${index + 1}`}
                    ><Ico name="x" /></button>
                  </div>
                  {scenes.list.map(scene => cell(
                    scene, { kind: 'channel', memberId: channel.id }, nameOf(channel.id),
                    onIn.get(scene.id)?.has(channel.id) === true,
                    faders ? recallFaders(scene, channel.id, cast, scenes.allowDuplicateAssignment) : []
                  ))}
                  <div className="rd-mx-fill" />
                </div>
              )
            })}

            <div className="rd-mx-row rd-mx-row-add">
              <div className="rd-mx-who">
                <span className="rd-mx-n"><Ico name="plus" /></span>
                <input
                  className="rd-mx-inline" data-next-mic="" type="text" placeholder="Name the next mic" aria-label="Name the next mic" spellCheck={false}
                  onKeyDown={e => {
                    const name = e.currentTarget.value.trim()
                    if (e.key === 'Enter' && name !== '') { e.currentTarget.value = ''; addMic(name) }
                    if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() }
                  }}
                />
              </div>
              {scenes.list.map(scene => <div className="rd-mx-cell" key={scene.id} data-now={scene.id === deskSceneId} />)}
              <div className="rd-mx-fill" />
            </div>

            {cast.ensembles.map(group => {
              const member: RowMember = { kind: 'ensemble', memberId: group.id }
              const held = cast.channels.filter(channel => group.channelIds.includes(channel.id)).map(channel => nameOf(channel.id))
              return (
                <div className="rd-mx-row rd-mx-row-group" key={group.id}>
                  <div className="rd-mx-who">
                    <span className="rd-mx-n" title="A group of mics"><GroupGlyph /></span>
                    <Inline
                      value={group.name} placeholder="Group" label="Name of the group" mark={{ 'data-group': group.id }}
                      onCommit={name => { if (name !== '') updateCastSettings({ ensembles: updateEnsemble(cast, group.id, { name }).ensembles }) }}
                    />
                    <button
                      className="rd-mx-members-of" data-empty={held.length === 0} onClick={() => setSheet({ kind: 'group', id: group.id })}
                      title={held.length === 0 ? `Choose the mics in ${group.name}` : `${listed(held, 12)}. Change who is in ${group.name}.`}
                    >{held.length === 0 ? 'No mics yet' : held.length === 1 ? '1 mic' : `${held.length} mics`}</button>
                  </div>
                  {scenes.list.map(scene => {
                    const own = ownIn(scene, member)
                    return cell(scene, member, group.name, own.length > 0, faders ? own : [])
                  })}
                  <div className="rd-mx-fill" />
                </div>
              )
            })}

            {scenes.list.length > 0 && (
              <div className="rd-mx-row rd-mx-row-cues">
                <div className="rd-mx-who rd-mx-who-label">In the show</div>
                {scenes.list.map(scene => (
                  <div className="rd-mx-cell rd-mx-cues" key={scene.id} data-now={scene.id === deskSceneId}>
                    {cuesFor(scene.id).map(cue => (
                      <button key={cue.id} className="rd-mx-cue" onClick={() => showCueInOrder(cue.id)} title={`Cue ${cue.number} sends ${scene.name}. Show it in the order.`}>
                        {cue.number || 'cue'}
                      </button>
                    ))}
                    <button
                      className="rd-mx-cue rd-mx-cue-add" onClick={() => addToShow(scene)}
                      title={standing ? `Add a cue that sends ${scene.name}, after ${`${standing.number} ${standing.name}`.trim()}` : `Add a cue that sends ${scene.name}`}
                    ><Ico name="plus" /></button>
                  </div>
                ))}
                <div className="rd-mx-fill" />
              </div>
            )}
          </div>
        </div>

        <div className="rd-mx-foot">
          <p className="rd-say-soft">
            Mics take the first {tok('inputs', String(cast.channels.length), (
              <span className="rd-mx-edit">
                <TypedNum
                  value={cast.channels.length} min={0} max={Math.max(cast.channels.length, inputLimit ?? CHANNEL_LIMIT)} label="Inputs for mics"
                  onCommit={count => { if (count !== null) setChannelCount(count) }}
                />
                <em>Fewer takes the last ones away, and what the scenes had them doing.</em>
              </span>
            ))} {cast.channels.length === 1 ? 'input' : 'inputs'} on the desk.
            {(spare > 0 || showAll) && (
              <> <button className="rd-link" onClick={() => setShowAll(value => !value)}>{showAll ? 'Hide the ones nobody is on' : `Show the ${spare} nobody is on`}</button></>
            )}
          </p>
          {pastInputs > 0 && (
            <p className="rd-say-soft rd-mx-warn">{desk.profile === 'sq' ? 'An SQ' : 'An Avantis'} has {inputLimit} inputs, so the last {pastInputs === 1 ? 'mic is' : `${pastInputs} mics are`} past its end.</p>
          )}
          <button className="rd-mx-more" onClick={addGroup} title="A chorus, a band: mics that go on and off as one"><Ico name="plus" />A group of mics that go on together</button>
          {unworn.length > 0 && (
            <button className="rd-mx-more rd-mx-warn" onClick={() => setSheet({ kind: 'cast', standOn: unworn[0].id })}>
              <Ico name="user" />{listed(unworn.map(called), 3)} {unworn.length === 1 ? 'has' : 'have'} no mic
            </button>
          )}
        </div>
      </div>

      {picking !== null && pickScene !== null && !pickGone && (
        <Pop anchor={picking.word} label={`${memberName(picking.member)} in ${pickScene.name}`} onClose={() => setPicking(null)}>
          <FaderPick
            scene={pickScene} member={picking.member} heading={`${memberName(picking.member)} in ${pickScene.name}`} micName={nameOf}
            onMove={dcaId => moveTo(pickScene, picking.member, dcaId)}
            onAlso={dcaId => write(setRowMember(scenes, pickScene.id, dcaId, picking.member))}
            onOff={dcaId => write(setRowMember(scenes, pickScene.id, dcaId, null))}
            onClose={() => setPicking(null)}
          />
        </Pop>
      )}
      {sheet?.kind === 'desk' && <DeskSheet onClose={() => setSheet(null)} />}
      {sheet?.kind === 'cast' && <CastSheet standOn={sheet.standOn} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'group' && openGroup !== undefined && (
        <GroupSheet
          id={openGroup.id} onClose={() => setSheet(null)}
          mics={(rows.length === 0 ? all : all.filter(row => isUsed(row.channel) || showAll)).map(row => ({ id: row.channel.id, number: row.index + 1, name: nameOf(row.channel.id) }))}
        />
      )}
    </Page>
  )
}

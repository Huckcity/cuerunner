import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { dcaAddress, dcaLimit, dcaPlace, dcaValue, deskChannelGap } from '../utils/desk'
import { MUTE_GROUP_COUNT } from '../utils/deskInput'
import { updateDca } from '../utils/cast'
import { DCA_LIMIT } from '../../../shared/show'
import type { DeskButtons, DeskSettings, ServiceStatus } from '../../../shared/show'
import { Lead, Part, Row, Rows, Sheet, type Level } from './page'
import { Pick, useWords } from './words'
import { Ico } from './icons'
import { Nums, Typed, TypedNum, takesFaders } from './MicsBits'

// The desk the mics are sent to. Which desk and where it is are said in the page's opening
// sentence; what is set once and left — its port, its channel, how its DCAs are used, the
// keys on it that step the scenes — is the desk's own sheet.

type Model = 'osc' | 'sq' | 'avantis' | 'notes' | 'none'

const MODELS: Array<{ value: Model; label: string; word: string }> = [
  { value: 'osc', label: 'A desk that takes OSC', word: 'a desk that takes OSC' },
  { value: 'sq', label: 'Allen & Heath SQ', word: 'an Allen & Heath SQ' },
  { value: 'avantis', label: 'Allen & Heath Avantis', word: 'an Allen & Heath Avantis' },
  { value: 'notes', label: 'A desk that takes MIDI notes', word: 'a desk that takes MIDI notes' },
  { value: 'none', label: 'No desk', word: 'no desk' }
]

function modelOf(desk: DeskSettings): Model {
  if (desk.kind === 'none' || desk.kind === 'osc') return desk.kind
  return desk.profile === 'note' ? 'notes' : desk.profile
}

/** What the desk is called once it has been said which one it is. */
function deskName(desk: DeskSettings): string {
  const model = modelOf(desk)
  return model === 'sq' ? 'an SQ' : model === 'avantis' ? 'an Avantis' : 'the desk'
}

/** How the link to a network desk stands, in a word. */
function linkWords(service: ServiceStatus | undefined): { level: Level; words: string; detail: string | null } {
  if (service === undefined || service.state === 'stopped') return { level: 'off', words: 'not connected', detail: null }
  if (service.state === 'running') return { level: 'ok', words: 'connected', detail: null }
  if (service.state === 'starting') return { level: 'look', words: 'connecting', detail: null }
  return { level: 'broken', words: 'not answering', detail: service.error ?? service.detail ?? null }
}

/** The page's opening sentence: which desk the mics go to, and how it is reached. */
export function DeskLead({ onSheet }: { onSheet: () => void }) {
  const desk = useStore(s => s.showSettings.desk)
  const services = useStore(s => s.showServices)
  const midiOutPort = useStore(s => s.midiSettings.outputPortName)
  const updateDeskSettings = useStore(s => s.updateDeskSettings)
  const { tok, setOpen } = useWords()
  const [ports, setPorts] = useState<string[]>([])

  const viaPort = desk.kind === 'midi'
  useEffect(() => {
    if (!viaPort) return
    let here = true
    void window.cuerunner.midi.listPorts().then(found => { if (here) setPorts(found) })
    return () => { here = false }
  }, [viaPort])

  const model = modelOf(desk)
  const overNetwork = desk.kind === 'midi-tcp'
  const link = linkWords(services.find(service => service.id === 'midi-tcp'))
  const host = desk.host.trim()
  const local = host === '127.0.0.1' || host === 'localhost'
  // A desk just said to be on a MIDI port is driven on the port this computer already sends
  // its MIDI out of: it is known, so it is not asked a second time.
  const portFor = (kind: DeskSettings['kind']): Partial<DeskSettings> =>
    kind === 'midi' && desk.midiPort === '' ? { midiPort: midiOutPort } : {}
  /** The next thing a desk reached this way needs said, opened ready: where it is. */
  const askWhere = (kind: DeskSettings['kind']): void => {
    if (kind === 'midi-tcp' && (host === '' || local)) setOpen('host')
    else if (kind === 'midi' && desk.midiPort === '' && midiOutPort === '') setOpen('port')
    else setOpen(null)
  }
  const choose = (next: Model): void => {
    if (next === 'osc' || next === 'none') { updateDeskSettings({ kind: next }); setOpen(null); return }
    const kind = desk.kind === 'midi' || desk.kind === 'midi-tcp' ? desk.kind : next === 'notes' ? 'midi' : 'midi-tcp'
    const profile = next === 'notes' ? 'note' : next
    // A desk with fewer DCAs than the show has set aside is given only its own, as long as
    // no scene has put anything on the ones past its last. It is part of choosing the desk,
    // so it is the same step to undo.
    const { cast, scenes } = useStore.getState().showSettings
    const limit = dcaLimit(profile)
    const past = new Set(limit === null ? [] : cast.dcas.slice(limit).map(dca => dca.id))
    const onlyItsOwn = past.size > 0 && !scenes.list.some(scene => scene.dcas.some(row => past.has(row.dcaId)))
    updateDeskSettings({ kind, profile, ...portFor(kind) }, onlyItsOwn && limit !== null ? limit : undefined)
    askWhere(kind)
  }

  const modelWord = tok('desk', MODELS.find(entry => entry.value === model)?.word ?? 'a desk', (
    <Pick value={model} options={MODELS} onChange={choose} />
  ))
  const routeWord = tok('route', overNetwork ? 'over the network' : 'through a MIDI port', (
    <Pick
      value={overNetwork ? 'midi-tcp' : 'midi'}
      options={[{ value: 'midi-tcp', label: 'Over the network' }, { value: 'midi', label: 'Through a MIDI port' }]}
      onChange={kind => { updateDeskSettings({ kind, ...portFor(kind) }); askWhere(kind) }}
    />
  ))
  const hostWord = tok('host', host === '' ? 'an address not typed yet' : local ? 'this computer' : desk.host, (
    <Typed value={desk.host} placeholder="192.168.1.20" onCommit={next => updateDeskSettings({ host: next })} />
  ))
  const listedPorts = desk.midiPort !== '' && !ports.includes(desk.midiPort) ? [desk.midiPort, ...ports] : ports
  const portWord = tok('port', desk.midiPort === '' ? 'no port chosen yet' : desk.midiPort, (
    <span className="rd-pick-list">
      <Pick
        value={desk.midiPort}
        options={[{ value: '', label: 'No port' }, ...listedPorts.map(port => ({ value: port, label: port }))]}
        onChange={midiPort => { updateDeskSettings({ midiPort }); setOpen(null) }}
      />
      {ports.length === 0 && <em className="rd-mx-hint">No MIDI port is plugged in.</em>}
    </span>
  ))

  const level: Level | undefined = desk.kind === 'none' ? 'off'
    : overNetwork ? (host === '' ? 'look' : link.level)
      : viaPort ? (desk.midiPort === '' ? 'look' : undefined)
        : host === '' ? 'look' : undefined

  return (
    <>
      <Lead
        level={level}
        aside={desk.kind === 'none' ? undefined : <button className="rd-btn" onClick={onSheet} title="Its port, its channel and what else is set once"><Ico name="gear" />The desk</button>}
      >
        {desk.kind === 'none' && <>This show sends its mics to {modelWord}.</>}
        {desk.kind === 'osc' && <>Mics are sent to {modelWord} at {hostWord}.</>}
        {overNetwork && <>Mics are sent to {modelWord} {routeWord} at {hostWord}{host === '' ? '.' : `, ${link.words}.`}</>}
        {viaPort && <>Mics are sent to {modelWord} {routeWord}, {portWord}.</>}
      </Lead>
      {overNetwork && link.detail !== null && host !== '' && <p className="rd-say-soft">{link.detail}</p>}
    </>
  )
}

/** A key on the desk, as its word reads. */
function keyWords(group: number | null, note: number | null): string | null {
  const parts = [group === null ? null : `mute group ${group}`, note === null ? null : `note ${note}`].filter(Boolean)
  return parts.length === 0 ? null : parts.join(' or ')
}

/** Which key on the desk does one of the two steps: a mute group, or on an SQ a note. */
function KeyEdit({ group, note, notes, onGroup, onNote }: { group: number | null; note: number | null; notes: boolean; onGroup: (group: number | null) => void; onNote: (note: number | null) => void }) {
  return (
    <span className="rd-mx-edit">
      <span className="rd-pick"><button data-on={group === null} onClick={() => onGroup(null)}>No mute group</button></span>
      <Nums from={1} to={MUTE_GROUP_COUNT} value={group} onPick={onGroup} label={number => `Mute group ${number}`} />
      <em>The mute group the key is given at the desk.</em>
      {notes && (
        <>
          <span className="rd-mx-edit-row">or MIDI note <TypedNum value={note} min={0} max={127} label="MIDI note" canBeEmpty focus={false} onCommit={onNote} /></span>
          <em>For a soft key set to MIDI Note, which does not stay lit. An SQ&rsquo;s soft keys send 48 to 63.</em>
        </>
      )}
    </span>
  )
}

/** What is set once about the desk and left. */
export function DeskSheet({ onClose }: { onClose: () => void }) {
  const desk = useStore(s => s.showSettings.desk)
  const cast = useStore(s => s.showSettings.cast)
  const scenes = useStore(s => s.showSettings.scenes)
  const updateDeskSettings = useStore(s => s.updateDeskSettings)
  const updateScenesSettings = useStore(s => s.updateScenesSettings)
  const updateCastSettings = useStore(s => s.updateCastSettings)
  const setDcaCount = useStore(s => s.setDcaCount)
  const { tok, setOpen } = useWords()
  /** DCAs whose number on the desk is being given, before one has been. */
  const [renumbering, setRenumbering] = useState<string[]>([])

  const model = modelOf(desk)
  const viaMidi = desk.kind === 'midi' || desk.kind === 'midi-tcp'
  const faders = takesFaders(desk)
  const name = deskName(desk)

  const channelWord = tok('channel', String(desk.midiChannel), (
    <span className="rd-mx-edit">
      <Nums from={1} to={16} value={desk.midiChannel} onPick={midiChannel => { updateDeskSettings({ midiChannel }); setOpen(null) }} label={number => `MIDI channel ${number}`} />
      {model !== 'notes' && <em>The channel the desk&rsquo;s own MIDI is set to.</em>}
    </span>
  ))

  // ── DCAs ──
  const count = cast.dcas.length
  const limit = dcaLimit(desk.profile)
  const most = Math.max(count, Math.min(DCA_LIMIT, limit ?? DCA_LIMIT))
  const past = limit === null ? 0 : Math.max(0, count - limit)
  // A DCA past the desk's last is not one the desk has, whatever number it is given.
  const onDesk = limit === null ? count : Math.min(count, limit)
  const renumbered = cast.dcas
    .map((dca, index) => ({ dca, index }))
    .filter(({ dca }) => dca.deskNumber !== null || renumbering.includes(dca.id))
  const plain = cast.dcas.map((dca, index) => ({ dca, index })).filter(({ dca }) => dca.deskNumber === null && !renumbering.includes(dca.id))
  // Two of the show's DCAs given the same one on the desk would be told over each other.
  const places = new Map<number, number[]>()
  cast.dcas.forEach((dca, index) => { const place = dcaPlace(dca, index, desk.profile); places.set(place, [...(places.get(place) ?? []), index + 1]) })
  const doubled = [...places.entries()].filter(([, held]) => held.length > 1 && renumbered.some(({ index }) => held.includes(index + 1)))
  const allow = scenes.allowDuplicateAssignment
  const follows = desk.kind === 'midi-tcp' && desk.profile === 'sq'

  // ── Keys ──
  const hasKeys = viaMidi && desk.profile !== 'note'
  const ready = !(desk.kind === 'midi' && desk.midiPort === '') && !(desk.kind === 'midi-tcp' && desk.host.trim() === '')
  const noRoom = deskChannelGap(desk.profile, desk.midiChannel)
  const noteKeys = desk.profile === 'sq'
  const buttons = desk.buttons
  // Read as it stands at the press: a note typed and a group picked in one visit are two writes.
  const setButtons = (patch: Partial<DeskButtons>): void => updateDeskSettings({ buttons: { ...useStore.getState().showSettings.desk.buttons, ...patch } })
  const go = buttons.go ?? null
  const back = buttons.back ?? null
  const goNote = noteKeys ? buttons.goNote ?? null : null
  const backNote = noteKeys ? buttons.backNote ?? null : null
  const goWords = keyWords(go, goNote)
  const backWords = keyWords(back, backNote)
  const clash = go !== null && go === back ? 'One mute group cannot be both keys.'
    : goNote !== null && goNote === backNote ? 'One note cannot be both keys.' : null

  let sends: ReactNode = null
  if (model === 'osc') sends = <>Mic 1 goes on with {dcaAddress(desk.address, 1)} 1 and off with {dcaAddress(desk.address, 1)} 0.</>
  else if (model === 'notes') sends = <>Mic 1 is note 1, mic 2 is note 2 and so on. Note on turns a mic on and note off turns it off.</>
  else if (model === 'sq' && !faders) sends = <>Through a MIDI port an SQ is only told on and off. Over the network it is told each mic&rsquo;s DCA as well.</>
  else if (faders) sends = <>It is told each mic on or off, and the DCA each mic is on.</>

  return (
    <Sheet title={model === 'sq' || model === 'avantis' ? MODELS.find(entry => entry.value === model)?.label : 'The desk'} onClose={onClose} icon={<Ico name="send" />}>
      <Rows>
        {desk.kind === 'osc' && (
          <>
            <Row>
              It listens for OSC on port {tok('port', String(desk.port), <TypedNum value={desk.port} min={1} max={65535} label="OSC port" onCommit={port => { if (port !== null) updateDeskSettings({ port }) }} />)}.
            </Row>
            <Row>
              A mic is switched at {tok('address', desk.address.trim() || 'an address not typed yet', (
                <span className="rd-mx-edit">
                  <Typed value={desk.address} placeholder="/dca/{n}/on" onCommit={address => updateDeskSettings({ address })} />
                  <em>{'{n}'} stands for the mic&rsquo;s number. Without it the number goes on the end.</em>
                </span>
              ))}.
              <small>{sends}</small>
            </Row>
          </>
        )}
        {desk.kind === 'midi-tcp' && (
          <Row>
            It listens on port {tok('tcp', String(desk.tcpPort), (
              <span className="rd-mx-edit">
                <TypedNum value={desk.tcpPort} min={1} max={65535} label="Network port" onCommit={tcpPort => { if (tcpPort !== null) updateDeskSettings({ tcpPort }) }} />
                <em>An SQ and an Avantis both use 51325.</em>
              </span>
            ))} and MIDI channel {channelWord}.
            {sends !== null && <small>{sends}</small>}
          </Row>
        )}
        {desk.kind === 'midi' && (
          <Row>
            It listens on MIDI channel {channelWord}.
            {sends !== null && <small>{sends}</small>}
          </Row>
        )}
      </Rows>

      {faders && (
        <Part title="DCAs">
          <Rows>
            <Row>
              Mics are put on {tok('dcas', count === 0 ? 'none' : String(count), (
                <span className="rd-mx-edit">
                  <Nums from={0} to={most} value={count} onPick={next => { setDcaCount(next); setOpen(null) }} label={number => `${number} DCAs`} />
                  <em>Fewer takes the mics off the ones that go.</em>
                </span>
              ))} of its DCAs.
              {past > 0 && <small className="rd-mx-warn">{name.charAt(0).toUpperCase() + name.slice(1)} has {limit}, so {past === 1 ? `DCA ${count} is` : `DCAs ${limit! + 1} to ${count} are`} never sent.</small>}
            </Row>
            <Row>
              A mic can be on {tok('dup', allow ? 'more than one DCA' : 'one DCA', (
                <Pick
                  value={allow ? 'many' : 'one'}
                  options={[{ value: 'one', label: 'One DCA' }, { value: 'many', label: 'More than one DCA' }]}
                  onChange={next => { updateScenesSettings({ allowDuplicateAssignment: next === 'many' }); setOpen(null) }}
                />
              ))} in a scene.
              {!allow && <small>A mic a scene still has on two is sent to the lower one.</small>}
            </Row>
            {allow && follows && (
              <Row>
                A mic on several DCAs follows {tok('highest', scenes.highestWins === true ? 'the highest one' : 'all of them', (
                  <Pick
                    value={scenes.highestWins === true ? 'highest' : 'all'}
                    options={[{ value: 'all', label: 'All of them' }, { value: 'highest', label: 'The highest one' }]}
                    onChange={next => { updateScenesSettings({ highestWins: next === 'highest' }); setOpen(null) }}
                  />
                ))}.
                <small>{scenes.highestWins === true ? 'CueRunner moves the mic as the DCAs cross.' : 'Pulling any one of them down takes the mic down with it.'}</small>
              </Row>
            )}
            {renumbered.map(({ dca, index }) => {
              const place = dcaPlace(dca, index, desk.profile)
              return (
                <Row
                  key={dca.id}
                  actions={(
                    <button
                      className="rd-icon-btn" title={`Send DCA ${index + 1} as DCA ${index + 1} again`}
                      onClick={() => { if (dca.deskNumber !== null) updateCastSettings(updateDca(cast, dca.id, { deskNumber: null })); setRenumbering(list => list.filter(id => id !== dca.id)) }}
                    ><Ico name="x" /></button>
                  )}
                >
                  DCA {index + 1} here is {tok(`desk-${dca.id}`, `DCA ${place + 1}`, (
                    <Nums
                      from={1} to={limit ?? DCA_LIMIT} value={place + 1} label={number => `DCA ${number} on the desk`}
                      onPick={number => {
                        const deskNumber = number - 1 === index ? null : dcaValue(number - 1, desk.profile)
                        if (deskNumber !== dca.deskNumber) updateCastSettings(updateDca(cast, dca.id, { deskNumber }))
                        if (deskNumber === null && !renumbering.includes(dca.id)) setRenumbering(list => [...list, dca.id])
                        setOpen(null)
                      }}
                    />
                  ))} on the desk.
                </Row>
              )
            })}
          </Rows>
          {doubled.map(([place, held]) => (
            <p className="rd-say-soft rd-mx-warn" key={place}>DCA {held.slice(0, -1).join(', ')} and {held[held.length - 1]} here are both DCA {place + 1} on the desk.</p>
          ))}
          {plain.some(({ index }) => index < onDesk) && (
            <p className="rd-mx-quiet">
              {tok('renumber', <><Ico name="plus" />A DCA with another number on the desk</>, (
                <span className="rd-mx-edit">
                  <Nums
                    from={1} to={onDesk} value={null} label={number => `DCA ${number}`}
                    onPick={number => {
                      const picked = cast.dcas[number - 1]
                      if (picked === undefined) return
                      if (picked.deskNumber === null && !renumbering.includes(picked.id)) setRenumbering(list => [...list, picked.id])
                      setOpen(`desk-${picked.id}`)
                    }}
                  />
                  <em>For a show whose first DCA is not the desk&rsquo;s first.</em>
                </span>
              ), true)}
            </p>
          )}
        </Part>
      )}

      {hasKeys && ready && (
        <Part title="Keys on the desk">
          {noRoom ? (
            <p className="rd-say-soft">An Avantis reads its keys four MIDI channels above its own, and channel {desk.midiChannel} leaves none. Mics are still sent.</p>
          ) : (
            <Rows>
              <Row>
                {tok('go', goWords === null ? 'No key' : goWords.charAt(0).toUpperCase() + goWords.slice(1), (
                  <KeyEdit group={go} note={goNote} notes={noteKeys} onGroup={next => { setButtons({ go: next }); setOpen(null) }} onNote={next => setButtons({ goNote: next })} />
                ))} sends the next scene and {tok('back', backWords ?? 'no key', (
                  <KeyEdit group={back} note={backNote} notes={noteKeys} onGroup={next => { setButtons({ back: next }); setOpen(null) }} onNote={next => setButtons({ backNote: next })} />
                ))} the one before.
                {clash !== null && <small className="rd-mx-warn">{clash}</small>}
              </Row>
            </Rows>
          )}
        </Part>
      )}
    </Sheet>
  )
}

import { useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { DMX_LIMITS, nextFreeAddress, type FixtureType, type ParamKind } from '../../../shared/dmx'
import { EOS_LIMITS, parseEosCsvPatch } from '../../../shared/eos'
import { addFixtures, addOutput, addType, patchableTypes, removeType, userType } from '../utils/lighting'
import { mergeEosPatchIntoLighting } from '../utils/eosPatch'
import { importOflFixture } from '../utils/oflImport'
import { importGdtfFixture } from '../utils/gdtfImport'
import { Num, Pick, useWords } from './words'
import { Ico } from './icons'
import { edit, KeptNum, manyLines, Pop, roomFor, Typed, typeName } from './LightsKit'

// Adding lights, said as a sentence: "Add 4 colour lights called Par, from address 1." The
// kind of light is one of its words, so a kind the list does not have is made or opened from
// a file right there, where it is about to be used.

// ── A kind of light the list does not have ───────────────────────────────────

interface Channel { label: string; kind: ParamKind }

/** What a channel can be, in the words printed in a light's manual. */
const CHANNELS: Channel[] = [
  { label: 'Dimmer', kind: 'intensity' },
  { label: 'Red', kind: 'red' },
  { label: 'Green', kind: 'green' },
  { label: 'Blue', kind: 'blue' },
  { label: 'White', kind: 'white' },
  { label: 'Amber', kind: 'amber' },
  { label: 'UV', kind: 'uv' },
  { label: 'Pan', kind: 'pan' },
  { label: 'Tilt', kind: 'tilt' },
  { label: 'Colour wheel', kind: 'colour' }
]

/** A channel named by hand: one of the known words is that channel, anything else is itself. */
function channelNamed(name: string): Channel {
  const word = name.trim().toLowerCase()
  if (word === 'dimmer' || word === 'intensity' || word === 'master' || word === 'brightness') return { label: name.trim(), kind: 'intensity' }
  if (word === 'color' || word === 'colour' || word === 'color wheel') return { label: name.trim(), kind: 'colour' }
  const known = CHANNELS.find(entry => entry.label.toLowerCase() === word)
  return known === undefined ? { label: name.trim(), kind: 'other' } : { label: name.trim(), kind: known.kind }
}

/**
 * A kind of light, made from the list of channels in its manual, or opened from a file its
 * maker or the Open Fixture Library gives out.
 */
function NewKind({ onMade, onClose }: { onMade: (type: FixtureType, note: string | null) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [channels, setChannels] = useState<Channel[]>([])
  const [error, setError] = useState<string | null>(null)
  const oflRef = useRef<HTMLInputElement>(null)
  const gdtfRef = useRef<HTMLInputElement>(null)
  const { tok } = useWords()

  const keep = (type: FixtureType, note: string | null = null): void => {
    const state = useStore.getState()
    const next = addType(state.lighting, type)
    if ('error' in next) { setError(`This show already has ${DMX_LIMITS.types} kinds of light, which is as many as it can.`); return }
    state.setLighting(next)
    onMade(type, note)
  }

  const make = (): void => {
    if (channels.length === 0) return
    keep(userType(name.trim() === '' ? 'Custom light' : name, '', channels))
  }

  const openOfl = async (file: File): Promise<void> => {
    if (file.size > DMX_LIMITS.importBytes) { setError(`${file.name} is too big to be a light's file.`); return }
    const imported = importOflFixture(await file.text(), file.name.replace(/\.json$/i, ''))
    if (!imported.ok) { setError(`${file.name}: ${imported.error}`); return }
    keep(imported.type)
  }

  const openGdtf = async (file: File): Promise<void> => {
    const imported = await importGdtfFixture(file)
    if (!imported.ok) { setError(`${file.name}: ${imported.error}`); return }
    keep(imported.type, imported.notes.length > 0 ? imported.notes.join(' ') : null)
  }

  return (
    <div className="rd-lx-newkind">
      <p className="rd-say">
        A new kind of light called {tok('name', name === '' ? 'Custom light' : name, <Typed value={name} placeholder="LED bar" onDone={setName} />)},
        with these channels in the order its manual gives them:
      </p>
      <div className="rd-lx-chans">
        {channels.map((channel, index) => (
          <span key={index} className="rd-lx-chan">
            <i>{index + 1}</i>{channel.label}
            <button title={`Take ${channel.label} out`} aria-label={`Take ${channel.label} out`} onClick={() => setChannels(previous => previous.filter((_, at) => at !== index))}><Ico name="x" /></button>
          </span>
        ))}
        {channels.length < DMX_LIMITS.paramsPerMode && (
          <Pop className="rd-lx-chan rd-lx-chan-add" label={<><Ico name="plus" />Channel {channels.length + 1}</>}>
            {() => (
              <span className="rd-pick rd-lx-chanpick">
                {CHANNELS.map(entry => (
                  <button key={entry.label} onClick={() => setChannels(previous => [...previous, entry])}>{entry.label}</button>
                ))}
                <Typed make value="" placeholder="Something else" onDone={typed => { if (typed !== '') setChannels(previous => [...previous, channelNamed(typed)]) }} />
              </span>
            )}
          </Pop>
        )}
      </div>
      <div className="rd-lx-newkind-acts">
        <button className="rd-btn rd-btn-main" disabled={channels.length === 0} onClick={make}>Make it</button>
        <span>
          Or open its file: <button className="rd-link" onClick={() => oflRef.current?.click()}>Open Fixture Library</button>
          {' '}or <button className="rd-link" onClick={() => gdtfRef.current?.click()}>GDTF</button>.
        </span>
        <button className="rd-icon-btn" title="Close" onClick={onClose}><Ico name="x" /></button>
        <input ref={oflRef} type="file" accept=".json,application/json" hidden aria-label="Open Fixture Library file"
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void openOfl(file) }} />
        <input ref={gdtfRef} type="file" accept=".gdtf" hidden aria-label="GDTF file"
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void openGdtf(file) }} />
      </div>
      {error !== null && <span className="rd-lx-err" role="alert">{error}</span>}
    </div>
  )
}

// ── Adding lights ────────────────────────────────────────────────────────────

/**
 * "Add 4 colour lights called Par, from address 1." The lights take the next free addresses,
 * and the line they are on is given somewhere to go the first time it is used, so nothing has
 * to be set up anywhere else before a light can be lit.
 */
export function AddLights({ onAdded }: { onAdded: (ids: string[]) => void }) {
  const lighting = useStore(s => s.lighting)
  const setLighting = useStore(s => s.setLighting)
  const types = useMemo(() => patchableTypes(lighting), [lighting])
  const [count, setCount] = useState(4)
  const [typeId, setTypeId] = useState('builtin:rgb')
  const [modeName, setModeName] = useState<string | null>(null)
  const [name, setName] = useState('Par')
  const [line, setLine] = useState<number | null>(null)
  const [from, setFrom] = useState<number | null>(null)
  const [eosChan, setEosChan] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [making, setMaking] = useState(false)
  // What a file had to say beyond opening: a channel this app drives more coarsely than it could.
  const [note, setNote] = useState<string | null>(null)
  const csvRef = useRef<HTMLInputElement>(null)
  const { setOpen, tok } = useWords()

  const type = types.find(entry => entry.id === typeId) ?? types[0]
  const mode = type?.modes.find(entry => entry.name === modeName) ?? type?.modes[0]
  const room = mode === undefined ? null
    : line === null ? roomFor(lighting, mode.channels)
      : (address => address === null ? null : { universe: line, address })(nextFreeAddress(lighting, line, mode.channels))
  const address = from ?? room?.address ?? 1
  const onLine = line ?? room?.universe ?? 1
  const lineSaid = line !== null || manyLines(lighting) || onLine !== 1

  const add = (): void => {
    if (type === undefined || mode === undefined) return
    const result = addFixtures(lighting, { typeId: type.id, mode: mode.name, universe: onLine, address: from, count, name, eosChannel: eosChan })
    if ('error' in result) {
      const what = count === 1 ? 'it' : 'them'
      setError(lighting.fixtures.length + count > DMX_LIMITS.fixtures
        ? `A show holds ${DMX_LIMITS.fixtures} lights at most.`
        : from !== null ? `There is no room for ${what} from address ${from}${lineSaid ? ` on line ${onLine}` : ''}.` : `There is no room left for ${what}${lineSaid ? ` on line ${onLine}` : ''}.`)
      return
    }
    let next = result.lighting
    // The hidden step, done here: a line of lights with nowhere to go is given sACN, or
    // whatever the rest of the rig already uses.
    if (!next.outputs.some(output => output.universe === onLine) && next.outputs.length < DMX_LIMITS.outputs) {
      next = addOutput(next, onLine, next.outputs[0]?.protocol ?? 'sacn')
    }
    setLighting(next)
    setError(null)
    setNote(null)
    setFrom(null)
    setEosChan(null)
    onAdded(result.added)
  }

  const importCsv = async (file: File): Promise<void> => {
    if (file.size > EOS_LIMITS.maxCsvBytes) {
      setError(`${file.name} is too big to be an Eos patch CSV.`)
      return
    }
    const parsed = parseEosCsvPatch(await file.text())
    if (!parsed.ok) {
      setError(`${file.name}: ${parsed.error}.`)
      return
    }
    const merged = mergeEosPatchIntoLighting(lighting, parsed.channels)
    let next = merged.lighting
    const universes = [...new Set(parsed.channels.map(ch => ch.universe).filter(u => u >= 1))]
    const protocol = next.outputs[0]?.protocol ?? 'sacn'
    for (const u of universes) {
      if (!next.outputs.some(o => o.universe === u) && next.outputs.length < DMX_LIMITS.outputs) {
        next = addOutput(next, u, protocol)
      }
    }
    setLighting(next)
    setError(null)
    const parts: string[] = []
    if (merged.added > 0) parts.push(`${merged.added} added`)
    if (merged.updated > 0) parts.push(`${merged.updated} updated`)
    const summary = parts.length > 0 ? `Imported Eos patch (${parts.join(', ')}).` : 'Eos patch was already up to date.'
    setNote(parsed.warnings.length > 0 ? `${summary} ${parsed.warnings[0]}` : summary)
    const ids = next.fixtures
      .filter(f => f.eosChannel !== undefined && parsed.channels.some(c => c.channel === f.eosChannel))
      .map(f => f.id)
    onAdded(ids)
  }

  if (type === undefined || mode === undefined) return null
  const lights = count === 1 ? 'light' : 'lights'
  const using = (id: string): number => lighting.fixtures.filter(fixture => fixture.typeId === id).length
  return (
    <div className="rd-lx-add">
      <p className="rd-say">
        Add {tok('count', count, <Num value={count} unit={lights} min={1} max={128} step={1} onChange={value => setCount(Math.max(1, Math.round(value)))} />)}
        {' '}{tok('type', typeName(type), (
          <span className="rd-lx-kinds">
            <span className="rd-pick rd-pick-list">
              {types.map(entry => {
                const used = using(entry.id)
                const own = entry.source !== 'builtin' && lighting.types.some(carried => carried.id === entry.id)
                return (
                  <span key={entry.id} className="rd-lx-kind">
                    <button data-on={entry.id === type.id} onClick={() => { setTypeId(entry.id); setModeName(null); setFrom(null); setOpen(null) }}>{typeName(entry)}</button>
                    {own && (
                      <button className="rd-lx-kind-x" disabled={used > 0} aria-label={`Forget ${typeName(entry)}`}
                        title={used > 0 ? `${used === 1 ? '1 light is' : `${used} lights are`} this kind` : 'Forget this kind'}
                        onClick={() => edit(now => { const next = removeType(now, entry.id); return 'error' in next ? now : next })}><Ico name="x" /></button>
                    )}
                  </span>
                )
              })}
            </span>
            <span className="rd-pick"><button className="rd-lx-kind-new" onClick={() => { setMaking(true); setOpen(null) }}><Ico name="plus" />A kind that is not here</button></span>
          </span>
        ))}
        {' '}{lights}
        {type.modes.length > 1 && <> in {count === 1 ? 'its' : 'their'} {tok('mode', mode.name, (
          <Pick value={mode.name} options={type.modes.map(entry => ({ value: entry.name, label: entry.name }))} onChange={value => { setModeName(value); setFrom(null); setOpen(null) }} />
        ))} mode</>}
        {' '}called {tok('name', name || type.name, <Typed value={name} placeholder="Par" onDone={setName} />)},
        {' '}from address {tok('from', address, <KeptNum value={address} min={1} max={DMX_LIMITS.slots} onDone={setFrom} />)}
        {lineSaid
          ? <> on line {tok('line', onLine, <KeptNum value={onLine} min={1} max={DMX_LIMITS.maxUniverse} onDone={value => { setLine(value); setFrom(null) }} />)}</>
          : <> {tok('line', <Ico name="plus" />, <KeptNum before="on line" value={onLine} min={1} max={DMX_LIMITS.maxUniverse} onDone={value => { setLine(value); setFrom(null) }} />, true)}</>}
        {eosChan !== null
          ? <>, Eos {count === 1 ? 'channel' : 'channels from'} {tok('eos', eosChan, <KeptNum value={eosChan} min={1} max={EOS_LIMITS.maxChannel} onDone={setEosChan} />)}</>
          : lighting.eos?.enabled === true
            ? <> {tok('eos', <Ico name="plus" />, <KeptNum before="Eos ch" value={1} min={1} max={EOS_LIMITS.maxChannel} onDone={setEosChan} />, true)}</>
            : null}.
      </p>
      <button className="rd-btn rd-btn-main" onClick={add}><Ico name="plus" />Add</button>
      <button className="rd-link rd-lx-csv-btn" onClick={() => csvRef.current?.click()}>Import ETC Eos patch CSV</button>
      <input ref={csvRef} type="file" accept=".csv,text/csv" hidden aria-label="ETC Eos patch CSV file"
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void importCsv(file) }} />
      {error !== null && <span className="rd-lx-err" role="alert">{error}</span>}
      {note !== null && !making && <span className="rd-lx-add-note" role="status">{note}</span>}
      {making && <NewKind onMade={(made, said) => { setTypeId(made.id); setModeName(null); setFrom(null); setNote(said); setMaking(false) }} onClose={() => setMaking(false)} />}
    </div>
  )
}

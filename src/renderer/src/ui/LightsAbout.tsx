import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { addressSpan, DMX_LIMITS, type FixtureMode, type FixtureType, type PatchedFixture } from '../../../shared/dmx'
import type { DmxMonitorUniverse } from '../../../shared/dmxWire'
import { EOS_LIMITS, formatEosAddress, type FixtureSymbol } from '../../../shared/eos'
import { patchableTypes, updateFixture, withType } from '../utils/lighting'
import { symbolOfFixture } from '../utils/eosPatch'
import { eosPushPatch } from '../engine/eos'
import { Pick, useWords } from './words'
import { Ico } from './icons'
import { edit, KeptNum, manyLines, protocolName, Typed, typeName } from './LightsKit'

const SYMBOL_OPTIONS: Array<{ value: FixtureSymbol; label: string }> = [
  { value: 'par', label: 'Par' },
  { value: 'spot', label: 'Profile / Spot' },
  { value: 'wash', label: 'Wash' },
  { value: 'fresnel', label: 'Fresnel' },
  { value: 'mover', label: 'Moving head' },
  { value: 'bar', label: 'LED bar' },
  { value: 'strip', label: 'Strip' },
  { value: 'cyc', label: 'Cyc / Flood' },
  { value: 'dimmer', label: 'Dimmer' }
]

// What a light is, said under the stage for the lights that are selected: its name, the kind
// of light it is, where it is addressed, and the numbers it is being sent this moment, which
// is where somebody with a light that will not come on looks first.

interface Cell { slot: number; label: string; value: number | null }

/** Every address a light takes, with what is on it and the number going to it. */
function cellsOf(fixture: PatchedFixture, mode: FixtureMode, frame: DmxMonitorUniverse | undefined): Cell[] {
  const labels = new Map<number, string>()
  for (const param of mode.params) {
    labels.set(param.offset, param.label)
    if (param.fineOffset !== null) labels.set(param.fineOffset, `${param.label}, fine`)
  }
  const cells: Cell[] = []
  for (let offset = 0; offset < mode.channels; offset++) {
    const slot = fixture.address + offset
    if (slot > DMX_LIMITS.slots) break
    cells.push({ slot, label: labels.get(offset) ?? '', value: frame === undefined ? null : frame.output[slot - 1] ?? 0 })
  }
  return cells
}

/** The numbers a light is being sent, 0 to 255, and whether they are reaching anything. */
function Sent({ fixture, mode, frame, blackout }: { fixture: PatchedFixture; mode: FixtureMode; frame: DmxMonitorUniverse | undefined; blackout: boolean }) {
  const outputs = useStore(s => s.lighting.outputs)
  const going = outputs.filter(output => output.universe === fixture.universe && output.enabled)
  const cells = cellsOf(fixture, mode, frame)
  const stopped = blackout ? 'Blackout is on, so it is sent nothing.'
    : going.length === 0 ? `Line ${fixture.universe} is not connected, so these go nowhere.`
      : null
  const over = [...new Set(going.map(output => protocolName(output.protocol)))].join(' and ')
  return (
    <div className="rd-lx-sent" data-stopped={stopped !== null}>
      <span className="rd-lx-sent-say">{stopped ?? `Sent now over ${over}`}</span>
      <span className="rd-lx-cells" role="list" aria-label={`What ${fixture.name} is being sent`}>
        {cells.map(cell => (
          <span key={cell.slot} className="rd-lx-cell" role="listitem" data-zero={cell.value === null || cell.value === 0} data-spare={cell.label === ''}
            title={`Address ${cell.slot}${cell.label === '' ? ', not used' : `, ${cell.label}`}`}>
            <i>{cell.slot}</i>
            <b>{cell.value ?? '–'}</b>
            <em>{cell.label === '' ? 'spare' : cell.label}</em>
            <u style={{ width: `${((cell.value ?? 0) / 255) * 100}%` }} />
          </span>
        ))}
      </span>
    </div>
  )
}

function AboutLight({ fixture, frame, blackout, warn, lineSaid }: {
  fixture: PatchedFixture
  frame: DmxMonitorUniverse | undefined
  blackout: boolean
  warn: boolean
  lineSaid: boolean
}) {
  const lighting = useStore(s => s.lighting)
  const types = useMemo(() => patchableTypes(lighting), [lighting])
  const { setOpen, tok } = useWords(fixture.id)
  const [pushNote, setPushNote] = useState<string | null>(null)
  const type = lighting.types.find(entry => entry.id === fixture.typeId)
  const mode = type?.modes.find(entry => entry.name === fixture.mode)
  const span = addressSpan(lighting, fixture)
  const symbol = symbolOfFixture(lighting, fixture)
  const symbolLabel = SYMBOL_OPTIONS.find(entry => entry.value === symbol)?.label ?? 'Par'
  const eosOn = lighting.eos?.enabled === true

  const sendPatchToEos = (): void => {
    if (fixture.eosChannel === undefined) return
    setPushNote('Sending patch to Eos…')
    void eosPushPatch(fixture.eosChannel, fixture.universe, fixture.address, fixture.name).then(res => {
      setPushNote(res.ok
        ? `Sent Ch ${fixture.eosChannel} (${formatEosAddress(fixture.universe, fixture.address)}) to Eos.`
        : res.error ?? 'Could not send patch to Eos.')
    })
  }

  const become = (next: FixtureType): void => {
    edit(now => updateFixture(withType(now, next), fixture.id, { typeId: next.id, mode: next.modes[0]?.name ?? '' }))
    setOpen(null)
  }
  const kinds = (
    <span className="rd-pick rd-pick-list">
      {types.map(entry => <button key={entry.id} data-on={entry.id === fixture.typeId} onClick={() => become(entry)}>{typeName(entry)}</button>)}
    </span>
  )
  const lineEdit = (before?: string): ReactNode => (
    <KeptNum before={before} value={fixture.universe} min={1} max={DMX_LIMITS.maxUniverse} onDone={universe => edit(now => updateFixture(now, fixture.id, { universe }))} />
  )

  return (
    <div className="rd-lx-fact" data-warn={warn}>
      <p className="rd-say">
        {tok('name', fixture.name, <Typed value={fixture.name} placeholder="Name" onDone={name => { if (name !== '') edit(now => updateFixture(now, fixture.id, { name })) }} />)}
        {' '}is {type === undefined || mode === undefined
          ? <>a kind of light this show has lost, so {tok('kind', 'choose its kind', kinds)}. It is</>
          : <>a {tok('kind', typeName(type), kinds)} light</>}
        {type !== undefined && mode !== undefined && type.modes.length > 1 && <> in its {tok('mode', mode.name, (
          <Pick value={mode.name} options={type.modes.map(entry => ({ value: entry.name, label: entry.name }))}
            onChange={name => { edit(now => updateFixture(now, fixture.id, { mode: name })); setOpen(null) }} />
        ))} mode</>}
        {' '}at {span !== null && span.last > span.first ? 'addresses' : 'address'}
        {' '}{tok('address', fixture.address, <KeptNum value={fixture.address} min={1} max={DMX_LIMITS.slots} onDone={address => edit(now => updateFixture(now, fixture.id, { address }))} />)}
        {span !== null && span.last > span.first && <> to {span.last}</>}
        {lineSaid ? <> on line {tok('line', fixture.universe, lineEdit())}</> : <> {tok('line', <Ico name="plus" />, lineEdit('on line'), true)}</>}.
      </p>
      <p className="rd-lx-meta">
        <span>
          Eos channel:{' '}
          {tok('eosChan', fixture.eosChannel !== undefined ? `Ch ${fixture.eosChannel}` : 'not linked', (
            <span className="rd-pick">
              <KeptNum before="Ch" value={fixture.eosChannel ?? 1} min={1} max={EOS_LIMITS.maxChannel}
                onDone={eosChannel => edit(now => updateFixture(now, fixture.id, { eosChannel }))} />
              {fixture.eosChannel !== undefined && (
                <button className="rd-btn-danger" onClick={() => { edit(now => updateFixture(now, fixture.id, { eosChannel: undefined })); setOpen(null) }}>Unlink channel</button>
              )}
            </span>
          ))}
        </span>
        <span>
          Position:{' '}
          {tok('pos', fixture.position || 'none', (
            <Typed value={fixture.position ?? ''} placeholder="FOH 1, LX 2…"
              onDone={position => edit(now => updateFixture(now, fixture.id, { position: position === '' ? undefined : position }))} />
          ))}
        </span>
        <span>
          Gel:{' '}
          {tok('gel', fixture.gel || 'none', (
            <Typed value={fixture.gel ?? ''} placeholder="L201, R02…"
              onDone={gel => edit(now => updateFixture(now, fixture.id, { gel: gel === '' ? undefined : gel }))} />
          ))}
        </span>
        <span>
          Symbol:{' '}
          {tok('sym', symbolLabel, (
            <Pick value={symbol} options={SYMBOL_OPTIONS} onChange={next => { edit(now => updateFixture(now, fixture.id, { symbol: next })); setOpen(null) }} />
          ))}
        </span>
        {eosOn && fixture.eosChannel !== undefined && (
          <button className="rd-btn rd-lx-push-btn" onClick={sendPatchToEos} title="Send this channel’s DMX address and label to the ETC Eos console">
            Send patch to Eos
          </button>
        )}
        {pushNote !== null && <em className="rd-lx-push-note" role="status">{pushNote}</em>}
      </p>
      {mode !== undefined && <Sent fixture={fixture} mode={mode} frame={frame} blackout={blackout} />}
    </div>
  )
}

export function LightsAbout({ fixtures, frames, blackout, flagged }: {
  fixtures: readonly PatchedFixture[]
  frames: ReadonlyMap<number, DmxMonitorUniverse>
  blackout: boolean
  flagged: ReadonlySet<string>
}) {
  const lineSaid = useStore(s => manyLines(s.lighting))
  return (
    <div className="rd-lx-about">
      {fixtures.map(fixture => (
        <AboutLight key={fixture.id} fixture={fixture} frame={frames.get(fixture.universe)} blackout={blackout} warn={flagged.has(fixture.id)} lineSaid={lineSaid} />
      ))}
    </div>
  )
}

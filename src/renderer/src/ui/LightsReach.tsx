import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useStore } from '../store'
import {
  artnetPortAddress, DMX_LIMITS, wireUniverseRange, defaultWireUniverse,
  type DmxProtocol, type LightingPanic, type LightingSettings, type UniverseInput, type UniverseOutput
} from '../../../shared/dmx'
import type { ArtNetNode, DmxInterfaces, SacnDesk, SacnDesksResult } from '../../../shared/dmxWire'
import {
  defaultEosSettings,
  defaultPortForEosTransport,
  type EosSettings,
  type EosTransport
} from '../../../shared/eos'
import { addInput, addOutput, removeInput, removeOutput, updateInput, updateOutput } from '../utils/lighting'
import { lightingCommand } from '../engine/lighting'
import { eosPing, eosSyncShow } from '../engine/eos'
import { useDmxMonitor } from '../hooks/useDmxMonitor'
import { Adder } from './cue/parts'
import { Row, Rows, Sheet } from './page'
import { Pick, useWords } from './words'
import { Ico } from './icons'
import { edit, KeptNum, PROTOCOLS, protocolName, Switch, Typed } from './LightsKit'

// How the lights are reached: where each line of lights is sent on the network, the lighting
// desk this computer listens to, and what the lights do when the show is cut dead. Opened
// from the words in the page's first sentence that say how they are sent.

/** How the lights are sent, in the few words the page's first sentence has room for. */
export function reachWords(lighting: LightingSettings): string {
  const sending = lighting.outputs.filter(output => output.enabled)
  const protocols = [...new Set(sending.map(output => output.protocol))]
  const eosOn = lighting.eos?.enabled === true
  let dmxWords = ''
  if (protocols.length > 1) {
    dmxWords = 'sACN and Art-Net'
  } else if (protocols.length === 1) {
    const one = sending.length === 1 && sending[0].transport === 'unicast' && sending[0].address !== '' ? ` to ${sending[0].address}` : ''
    dmxWords = `${protocolName(protocols[0])}${one}`
  }
  if (eosOn) {
    const eosHost = lighting.eos?.host?.trim() ?? ''
    const eosText = eosHost !== '' && dmxWords === '' ? `ETC Eos at ${eosHost}` : 'ETC Eos'
    return dmxWords === '' ? eosText : `${dmxWords} and ${eosText}`
  }
  return dmxWords === '' ? 'nothing' : dmxWords
}

const portAddressText = (portAddress: number): string => {
  const { net, subnet, universe } = artnetPortAddress(portAddress)
  return `${net}:${subnet}:${universe}`
}

/** Who a line is sent to, said after "to". */
function toWords(output: UniverseOutput): string {
  if (output.transport === 'unicast') return output.address === '' ? 'an address to fill in' : output.address
  if (output.protocol === 'sacn') return 'everything listening'
  return output.address === '' ? 'everything on the network' : `everything at ${output.address}`
}

/** Art-Net boxes that answer when called, to send a line straight to one of them. */
function Boxes({ onPick }: { onPick: (node: ArtNetNode) => void }) {
  const [looking, setLooking] = useState(false)
  const [nodes, setNodes] = useState<ArtNetNode[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const look = (): void => {
    setLooking(true)
    void lightingCommand('discover').then(answer => {
      setLooking(false)
      if (answer.ok) { setNodes(answer.result as ArtNetNode[]); setError(null) } else setError(answer.error ?? 'Could not look.')
    })
  }
  return (
    <span className="rd-lx-boxes">
      <button className="rd-link" disabled={looking} onClick={look}>{looking ? 'Looking…' : nodes === null ? 'Look for boxes on the network' : 'Look again'}</button>
      {error !== null && <em role="alert">{error}</em>}
      {nodes !== null && nodes.length === 0 && <em>No box answered.</em>}
      {nodes !== null && nodes.length > 0 && (
        <span className="rd-pick">
          {nodes.map(node => (
            <button key={`${node.address}#${node.bindIndex}`} title={node.longName} onClick={() => onPick(node)}>
              {node.shortName || node.longName || 'A box'} at {node.address}
              <small>{node.outputs.length > 0 ? `Sockets set to ${node.outputs.map(portAddressText).join(', ')}. ` : ''}{node.mac}</small>
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

/** The sACN desks saying what they are sending, to listen to one without knowing its universe. */
function Desks({ onPick }: { onPick: (universe: number) => void }) {
  const [looking, setLooking] = useState(false)
  const [desks, setDesks] = useState<SacnDesk[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const look = (): void => {
    setLooking(true)
    setError(null)
    void lightingCommand('desks').then(answer => {
      setLooking(false)
      const found = answer.ok ? (answer.result as SacnDesksResult) : { ok: false as const, error: answer.error ?? 'the lighting did not answer' }
      if (found.ok) setDesks(found.desks)
      else { setDesks(null); setError(`Could not look: ${found.error}.`) }
    })
  }
  return (
    <span className="rd-lx-boxes">
      <button className="rd-link" disabled={looking} onClick={look}>{looking ? 'Listening for ten seconds…' : desks === null ? 'Look for desks on the network' : 'Look again'}</button>
      {error !== null && <em role="alert">{error}</em>}
      {!looking && desks !== null && desks.length === 0 && <em>No desk said what it is sending.</em>}
      {!looking && desks !== null && desks.length > 0 && (
        <span className="rd-lx-desks">
          {desks.map(desk => (
            <span key={desk.cid} role="group" aria-label={desk.name}>
              <span>{desk.name} at {desk.address}, sending {desk.universes.length === 1 ? 'universe' : 'universes'}</span>
              {desk.universes.map(universe => (
                <button key={universe} aria-label={`Universe ${universe}`} onClick={() => onPick(universe)}>{universe}</button>
              ))}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

/** One place a line of lights is sent, as a sentence. */
function Line({ output }: { output: UniverseOutput }) {
  const { setOpen, tok } = useWords(output.id)
  const set = (patch: Partial<UniverseOutput>): void => edit(now => updateOutput(now, output.id, patch))
  const [low, high] = wireUniverseRange(output.protocol)
  const sacn = output.protocol === 'sacn'
  const wide = sacn ? 'Everything listening' : 'Everything on the network'
  const priority = (before?: string): ReactNode => (
    <span className="rd-lx-hinted">
      <KeptNum before={before} value={output.priority} min={0} max={200} onDone={value => set({ priority: value })} />
      <em>Where two things send to the same lights, the higher wins. 100 is usual.</em>
    </span>
  )
  return (
    <Row level={output.enabled ? 'ok' : 'off'} dim={!output.enabled} actions={<>
      <Switch on={output.enabled} onChange={enabled => set({ enabled })} label={`Send line ${output.universe}`} />
      <button className="rd-icon-btn" title="Stop sending it here" onClick={() => edit(now => removeOutput(now, output.id))}><Ico name="trash" /></button>
    </>}>
      Line {tok('line', output.universe, <KeptNum value={output.universe} min={1} max={DMX_LIMITS.maxUniverse} onDone={universe => set({ universe })} />)}
      {' '}goes out as {tok('protocol', protocolName(output.protocol), <Pick value={output.protocol} options={PROTOCOLS} onChange={protocol => { set({ protocol }); setOpen(null) }} />)}
      {' '}universe {tok('wire', output.wireUniverse, (
        <span className="rd-lx-hinted">
          <KeptNum value={output.wireUniverse} min={low} max={high} onDone={wireUniverse => set({ wireUniverse })} />
          <em>{sacn ? 'The universe the box is set to listen for.' : `On the box this is net, subnet and universe ${portAddressText(output.wireUniverse)}.`}</em>
        </span>
      ))}
      {' '}to {tok('to', toWords(output), (
        <span className="rd-lx-to">
          <Pick value={output.transport === 'unicast' ? 'unicast' : 'wide'}
            options={[{ value: 'wide', label: wide }, { value: 'unicast', label: 'One address' }]}
            onChange={next => set({ transport: next === 'unicast' ? 'unicast' : sacn ? 'multicast' : 'broadcast' })} />
          {(output.transport === 'unicast' || !sacn) && (
            <Typed key={`${output.transport}:${output.address}`} value={output.address} onDone={address => set({ address })}
              placeholder={output.transport === 'unicast' ? '10.0.0.40' : 'The usual broadcast address'} />
          )}
          {!sacn && <Boxes onPick={node => { set({ transport: 'unicast', address: node.address }); setOpen(null) }} />}
        </span>
      ))}
      {sacn && (output.priority !== 100 ? <>, priority {tok('priority', output.priority, priority())}</> : <> {tok('priority', <Ico name="plus" />, priority('priority'), true)}</>)}.
    </Row>
  )
}

/** What a desk listened to is sending this moment, address by address. */
function Heard({ universe }: { universe: number }) {
  const monitor = useDmxMonitor([universe])
  const frame = monitor?.frames.find(entry => entry.universe === universe)
  const heard = frame?.input ?? null
  return (
    <div className="rd-lx-heard">
      <p>{frame === undefined ? 'Reading…' : heard === null ? 'Nothing heard yet.' : `Hearing ${frame.inputSource ?? 'a desk'}.`}</p>
      {heard !== null && (
        <div className="rd-lx-heard-grid" role="list" aria-label={`Heard on line ${universe}`}>
          {heard.map((value, index) => (
            <span key={index} role="listitem" data-zero={value === 0} title={`Address ${index + 1}`}><i>{index + 1}</i>{value}</span>
          ))}
        </div>
      )}
    </div>
  )
}

/** A lighting desk this computer listens to, as a sentence. */
function Desk({ input, watching, onWatch }: { input: UniverseInput; watching: boolean; onWatch: (on: boolean) => void }) {
  const { setOpen, tok } = useWords(input.id)
  const set = (patch: Partial<UniverseInput>): void => edit(now => updateInput(now, input.id, patch))
  const [low, high] = wireUniverseRange(input.protocol)
  return (
    <>
      <Row level={input.enabled ? 'ok' : 'off'} dim={!input.enabled} actions={<>
        <button className="rd-icon-btn rd-lx-eye" data-on={watching} aria-pressed={watching} title="See what it is sending" onClick={() => onWatch(!watching)}><Ico name="eye" /></button>
        <Switch on={input.enabled} onChange={enabled => set({ enabled })} label="Listen to it" />
        <button className="rd-icon-btn" title="Stop listening to it" onClick={() => edit(now => removeInput(now, input.id))}><Ico name="trash" /></button>
      </>}>
        A lighting desk on {tok('protocol', protocolName(input.protocol), (
          <Pick value={input.protocol} options={PROTOCOLS}
            onChange={protocol => { set({ protocol, wireUniverse: defaultWireUniverse(protocol, input.universe) }); setOpen(null) }} />
        ))}
        {' '}universe {tok('wire', input.wireUniverse, <>
          <KeptNum value={input.wireUniverse} min={low} max={high} onDone={wireUniverse => set({ wireUniverse })} />
          {input.protocol === 'sacn' && <Desks onPick={wireUniverse => {
            // Closed first, so a number half typed beside the desks is kept before the one pressed and not over it.
            flushSync(() => setOpen(null))
            set({ wireUniverse })
          }} />}
        </>)}
        {' '}is heard as line {tok('line', input.universe, <KeptNum value={input.universe} min={1} max={DMX_LIMITS.maxUniverse} onDone={universe => set({ universe })} />)}
        {' '}and {tok('merge', input.merge ? 'mixed in with this show' : 'only watched', (
          <Pick value={input.merge ? 'mix' : 'watch'}
            options={[{ value: 'watch', label: 'Only watched' }, { value: 'mix', label: 'Mixed in with this show' }]}
            onChange={next => { set({ merge: next === 'mix' }); setOpen(null) }} />
        ))}.
        {input.merge && <small>Whichever is brighter, the desk or this show, is what each light gets.</small>}
      </Row>
      {watching && <Heard universe={input.universe} />}
    </>
  )
}

const EOS_TRANSPORT_OPTIONS: Array<{ value: EosTransport; label: string; said: string }> = [
  { value: 'tcp-slip', label: 'TCP (OSC 1.1 SLIP, port 3032)', said: 'TCP SLIP' },
  { value: 'tcp-len', label: 'TCP (OSC 1.0, port 3032)', said: 'TCP OSC 1.0' },
  { value: 'udp', label: 'UDP (ports 8000 / 8001)', said: 'UDP' }
]

/** First-party ETC Eos lighting console connection row inside How the lights are reached. */
function EosConnectionRow({ eos }: { eos: EosSettings }) {
  const { setOpen, tok } = useWords('eos')
  const [testing, setTesting] = useState(false)
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null)
  const set = (patch: Partial<EosSettings>): void => {
    edit(now => {
      const current = now.eos ?? defaultEosSettings()
      const next: EosSettings = { ...current, ...patch }
      if (patch.transport !== undefined && patch.transport !== current.transport && patch.port === undefined) {
        next.port = defaultPortForEosTransport(patch.transport)
      }
      return { ...now, eos: next }
    })
  }
  const transportInfo = EOS_TRANSPORT_OPTIONS.find(entry => entry.value === eos.transport) ?? EOS_TRANSPORT_OPTIONS[0]

  const testLink = (): void => {
    setTesting(true)
    setAnswer(null)
    void eosPing().then(res => {
      setTesting(false)
      if (res.ok && res.result?.ok) {
        setAnswer({ ok: true, text: res.result.version ? `Answered: Eos ${res.result.version}.` : 'Answered.' })
      } else {
        setAnswer({ ok: false, text: res.result?.error ?? res.error ?? 'No answer from ETC Eos.' })
      }
    })
  }

  return (
    <Row level={eos.enabled ? 'ok' : 'off'} dim={!eos.enabled} actions={<>
      <Switch on={eos.enabled} onChange={enabled => set({ enabled })} label="Connect to ETC Eos" />
      <button className="rd-icon-btn" title="Remove ETC Eos connection" onClick={() => edit(now => ({ ...now, eos: undefined }))}><Ico name="trash" /></button>
    </>}>
      ETC Eos console at{' '}
      {tok('host', eos.host || 'an address to fill in', <Typed value={eos.host} placeholder="10.101.90.101" onDone={host => set({ host })} />)}
      {' '}over{' '}
      {tok('transport', transportInfo.said, (
        <Pick value={eos.transport} options={EOS_TRANSPORT_OPTIONS} onChange={transport => { set({ transport }); setOpen(null) }} />
      ))}
      {' '}port {tok('port', eos.port, <KeptNum value={eos.port} min={1} max={65535} onDone={port => set({ port })} />)}
      {eos.transport === 'udp' && <>, receiving on {tok('rxPort', eos.rxPort, <KeptNum value={eos.rxPort} min={1} max={65535} onDone={rxPort => set({ rxPort })} />)}</>}
      , user {tok('user', eos.user, <KeptNum value={eos.user} min={0} max={999} onDone={user => set({ user })} />)}.
      <small className="rd-lx-eos-opts">
        <label className="rd-lx-eos-check">
          <input type="checkbox" checked={eos.syncLevels} onChange={e => set({ syncLevels: e.currentTarget.checked })} />
          Drive Eos channels live from the Magic Sheet
        </label>
        {eos.enabled && (
          <>
            <button className="rd-link" disabled={testing} onClick={testLink}>{testing ? 'Checking…' : 'Test connection'}</button>
            <button className="rd-link" onClick={() => { void eosSyncShow() }}>Sync patch and cues</button>
          </>
        )}
        {answer !== null && <span className={answer.ok ? 'rd-lx-eos-ok' : 'rd-lx-eos-bad'} role="status">{answer.text}</span>}
      </small>
    </Row>
  )
}

const PANICS: Array<{ value: LightingPanic; label: string; said: string }> = [
  { value: 'hold', label: 'Stay as they are', said: 'stay as they are' },
  { value: 'release', label: 'Fade out', said: 'fade out' },
  { value: 'blackout', label: 'Black out', said: 'black out' }
]

export function LightsReach({ onClose }: { onClose: () => void }) {
  const lighting = useStore(s => s.lighting)
  const [interfaces, setInterfaces] = useState<DmxInterfaces | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [watching, setWatching] = useState<string | null>(null)
  // Sending in step is said once it is on, or once it has been asked for.
  const [stepAsked, setStepAsked] = useState(false)
  const { setOpen, tok } = useWords()

  useEffect(() => {
    void lightingCommand('interfaces').then(answer => {
      if (answer.ok) setInterfaces(answer.result as DmxInterfaces)
      else setError(answer.error ?? null)
    })
  }, [])

  const leaveBy = (name: string): void => {
    setOpen(null)
    void lightingCommand('setInterface', { name: name === '' ? null : name }).then(answer => {
      if (answer.ok) { setInterfaces(answer.result as DmxInterfaces); setError(null) } else setError(answer.error ?? null)
    })
  }

  const protocol: DmxProtocol = lighting.outputs[0]?.protocol ?? 'sacn'
  /** The next line to send: one with lights and nowhere to go, or the one after the last. */
  const nextLine = (): number => {
    const sent = new Set(lighting.outputs.map(output => output.universe))
    const loose = lighting.fixtures.map(fixture => fixture.universe).filter(line => !sent.has(line)).sort((a, b) => a - b)[0]
    return loose ?? (sent.size === 0 ? 1 : Math.min(DMX_LIMITS.maxUniverse, Math.max(...sent) + 1))
  }
  const stepSaid = lighting.sync || stepAsked
  const panic = PANICS.find(entry => entry.value === lighting.panic) ?? PANICS[0]
  const port = interfaces?.selected ?? null
  const ports = [
    { value: '', label: 'Whichever it chooses' },
    ...(interfaces?.missing === true && port !== null ? [{ value: port, label: `${port}, which is not on this computer now` }] : []),
    ...(interfaces?.interfaces ?? []).map(entry => ({ value: entry.name, label: `${entry.name}, ${entry.address}` }))
  ]

  return (
    <Sheet title="How the lights are reached" icon={<Ico name="send" />} onClose={onClose}>
      <p className="rd-say-soft">
        Each line of up to 512 addresses is sent over the network to the box the lights plug into.
      </p>
      <Rows>
        {lighting.outputs.length === 0 && lighting.eos === undefined && <Row dim>Nothing is being sent anywhere yet.</Row>}
        {lighting.eos !== undefined && <EosConnectionRow eos={lighting.eos} />}
        {lighting.outputs.map(output => <Line key={output.id} output={output} />)}
        {lighting.inputs.map(input => (
          <Desk key={input.id} input={input} watching={watching === input.id} onWatch={on => setWatching(on ? input.id : null)} />
        ))}
        {stepSaid && (
          <Row actions={<Switch on={lighting.sync} onChange={sync => { setStepAsked(true); edit(now => ({ ...now, sync })) }} label="Change every line at the same instant" />} dim={!lighting.sync}>
            Every line changes at the same instant
            {lighting.sync && <>, kept in time on sACN universe {tok('sync', lighting.syncUniverse, (
              <KeptNum value={lighting.syncUniverse} min={1} max={63999} onDone={syncUniverse => edit(now => ({ ...now, syncUniverse }))} />
            ))}</>}.
          </Row>
        )}
      </Rows>
      <Adder offers={[
        { id: 'line', label: 'Send a line somewhere', present: lighting.outputs.length >= DMX_LIMITS.outputs, add: () => edit(now => addOutput(now, nextLine(), protocol)) },
        { id: 'desk', label: 'Listen to a lighting desk', present: lighting.inputs.length >= DMX_LIMITS.inputs, add: () => edit(now => addInput(now, 1, protocol)) },
        { id: 'step', label: 'Change every line at the same instant', present: stepSaid, add: () => { setStepAsked(true); edit(now => ({ ...now, sync: true })) } }
      ]} />
      {lighting.eos === undefined && (
        <div className="rd-lx-eos-add">
          <button className="rd-btn" onClick={() => edit(now => ({ ...now, eos: { ...defaultEosSettings(), enabled: true } }))}>
            <Ico name="plus" />Connect to an ETC Eos console
          </button>
        </div>
      )}
      <Rows>
        <Row>
          If the show is cut dead, the lights {tok('panic', panic.said, (
            <Pick value={lighting.panic} options={PANICS} onChange={next => { edit(now => ({ ...now, panic: next })); setOpen(null) }} />
          ))}.
          <small>Shift and Escape cuts the show dead.</small>
        </Row>
        <Row>
          All of this leaves the computer by {tok('port', port === null ? 'whichever network port it chooses' : port, (
            <Pick value={port ?? ''} options={ports} onChange={leaveBy} />
          ))}.
          {interfaces?.missing === true && port !== null && <small>{port} is not on this computer now, so the computer is choosing.</small>}
          {error !== null && <small role="alert">{error}</small>}
        </Row>
      </Rows>
    </Sheet>
  )
}

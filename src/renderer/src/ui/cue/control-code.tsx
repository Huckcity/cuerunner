import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useStore } from '../../store'
import type { NetworkCue, ScriptCue } from '../../../../shared/cue'
import { NETWORK_DEFAULTS } from '../../utils/cueDefaults'
import { Num, Pick, useWords } from '../words'
import { Adder, Instrument, Line, Lines } from './parts'
import type { SentenceProps } from './kit'
import { Drop, fine, Typed, Unset } from './control-bits'

// The two cues that are written rather than chosen: a web request and a script. What is
// typed at length (a body, the code) is typed into an instrument; the rest is said.

/** Tab types two spaces into a code field, and Shift+Tab still leaves it. */
function indent(e: KeyboardEvent<HTMLTextAreaElement>): void {
  if (e.key !== 'Tab' || e.shiftKey) return
  e.preventDefault()
  document.execCommand('insertText', false, '  ')
}

// ── A web request ────────────────────────────────────────────────────────────

const METHODS: Array<{ value: NetworkCue['method']; label: string }> = [
  { value: 'GET', label: 'GET' }, { value: 'POST', label: 'POST' }, { value: 'PUT', label: 'PUT' }
]

export function NetworkSentence({ cue, kit }: SentenceProps<NetworkCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  const network = cue as NetworkCue
  const address = network.url.trim() === '' || network.url === NETWORK_DEFAULTS.url ? <Unset>a web address</Unset> : network.url
  // Every request gives up at some point; the sentence says when once that is not the usual 5s.
  const limited = network.timeout !== NETWORK_DEFAULTS.timeout || open === 'limit'
  return (
    <p className={className}>
      {wait}{lead('Send')} a {tok('method', network.method, <Pick value={network.method} options={METHODS} onChange={method => { set({ method }); setOpen(null) }} />)}
      {' '}to {tok('url', address, <Typed key={network.id} value={network.url} placeholder="http://" onCommit={url => set({ url: url.trim() })} />)}
      {limited && <>, giving up after {tok('limit', fine(network.timeout), (
        <Num value={network.timeout / 1000} unit="s with no answer" min={0.1} onChange={value => set({ timeout: Math.round(value * 1000) })} />
      ))}</>}
      .{then}{more([delayClause, { id: 'limit', label: 'How long to wait for an answer', present: limited }])}
    </p>
  )
}

const HEADER_NAMES = ['Content-Type', 'Authorization', 'Accept']
const CONTENT_TYPES = ['application/json', 'text/plain', 'application/x-www-form-urlencoded']

export function NetworkDetails({ cue }: { cue: NetworkCue }) {
  const update = useStore(s => s.updateCue)
  const { tok, setOpen } = useWords(cue.id)
  const [writing, setWriting] = useState<string | null>(null)
  const set = (patch: Partial<NetworkCue>): void => update(cue.id, patch)

  // Headers are kept as a plain object, in the order they were written. A header renamed
  // onto a name another one has is refused: the two would become one, and a value be lost.
  const headers = Object.entries(cue.headers)
  const setHeader = (at: number, name: string, value: string): void => {
    if (name !== headers[at][0] && headers.some((header, index) => index !== at && header[0] === name)) return
    set({ headers: Object.fromEntries(headers.map((header, index) => index === at ? [name, value] : header)) })
  }
  const addHeader = (): void => {
    let name = 'New-Header'
    for (let n = 2; name in cue.headers; n++) name = `New-Header-${n}`
    set({ headers: { ...cue.headers, [name]: '' } })
    setOpen(`name-${headers.length}`)
  }

  const sendsBody = cue.method !== 'GET'
  const hasBody = cue.body !== '' || writing === cue.id
  const lines: ReactNode[] = headers.map(([name, value], at) => (
    <Line key={at}>
      With the header {tok(`name-${at}`, name, (
        <Typed value={name} placeholder="Content-Type" quick={HEADER_NAMES.filter(entry => entry === name || !(entry in cue.headers))} close={() => setOpen(null)} onCommit={next => { if (next.trim() !== '') setHeader(at, next.trim(), value) }} />
      ))} set to {tok(`value-${at}`, value === '' ? <Unset>a value to type</Unset> : value, (
        <Typed value={value} placeholder="application/json" quick={name.toLowerCase() === 'content-type' ? CONTENT_TYPES : []} close={() => setOpen(null)} onCommit={next => setHeader(at, name, next)} />
      ))}.
      <Drop what={`the header ${name}`} onPress={() => set({ headers: Object.fromEntries(headers.filter((_, index) => index !== at)) })} />
    </Line>
  ))
  if (!sendsBody && cue.body !== '') lines.push(
    <Line key="body" dim>
      A GET carries no body, so the one written for this cue stays unsent.
      <Drop what="the body" onPress={() => set({ body: '' })} />
    </Line>
  )

  return (
    <>
      {lines.length > 0 && <Lines>{lines}</Lines>}
      {sendsBody && hasBody && (
        <Instrument label="The body it sends">
          <div className="rd-cc-code-head">
            <span>The body it sends</span>
            <Drop what="the body" onPress={() => { set({ body: '' }); setWriting(null) }} />
          </div>
          <textarea
            className="rd-cc-code" value={cue.body} spellCheck={false} placeholder={'{"scene": 3}'} aria-label="The body it sends"
            autoFocus={writing === cue.id} onKeyDown={indent} onChange={e => set({ body: e.currentTarget.value })}
          />
        </Instrument>
      )}
      <Adder offers={[
        { id: 'header', label: 'A header', present: false, add: addHeader },
        { id: 'body', label: 'A body', present: !sendsBody || hasBody, add: () => setWriting(cue.id) }
      ]} />
    </>
  )
}

// ── A script ─────────────────────────────────────────────────────────────────

export function ScriptSentence({ cue, kit }: SentenceProps<ScriptCue>) {
  const { set, tok, wait, lead, then, more, delayClause, className } = kit
  const script = cue as ScriptCue
  return (
    <p className={className}>
      {wait}{lead('Run')} this cue's JavaScript {tok('limit', script.timeout > 0 ? `for up to ${fine(script.timeout)}` : 'for as long as it takes', (
        <span className="rd-cc-note">
          <Num value={script.timeout / 1000} unit="s" step={1} onChange={value => set({ timeout: Math.round(value * 1000) })} />
          <em>A script still running after this is stopped, and the cue has failed. 0 lets it run for as long as it takes.</em>
        </span>
      ))}.{then}{more([delayClause])}
    </p>
  )
}

/** What a script can call, said one at a time: the reference stays in the app, since a show machine may have no network. */
const CALLS: Array<{ id: string; name: string; says: ReactNode }> = [
  {
    id: 'shell', name: 'shell()',
    says: <><code>await shell(command, options)</code> runs a command on this computer and gives back <code>{'{ stdout, stderr, code, signal }'}</code>. The options are <code>timeout</code> in milliseconds (10000 unless given), <code>cwd</code> and <code>env</code>. A command starts in the show's folder.</>
  },
  {
    id: 'include', name: 'include()',
    says: <><code>await include('path/to/file.js')</code> runs another JavaScript file and gives back what it returned. A file runs once for each cue however often it is included, and a path inside a file starts from that file.</>
  },
  {
    id: 'log', name: 'console.log()',
    says: <><code>console.log()</code> and <code>console.error()</code> write to Activity. A script cannot reach the window.</>
  },
  {
    id: 'await', name: 'await',
    says: <><code>await</code> works, and the cue is not over until the script is. Stop, and a stop cue aimed at this one, end it early.</>
  }
]

export function ScriptDetails({ cue }: { cue: ScriptCue }) {
  const update = useStore(s => s.updateCue)
  const [about, setAbout] = useState<string | null>(null)
  const call = CALLS.find(entry => entry.id === about)
  return (
    <>
      <Instrument label="The script">
        <textarea
          className="rd-cc-code rd-cc-code-tall" value={cue.script} spellCheck={false} placeholder={"await shell('echo hello')"} aria-label="The script"
          onKeyDown={indent} onChange={e => update(cue.id, { script: e.currentTarget.value })}
        />
        <div className="rd-cc-calls">
          <span>It can use</span>
          {CALLS.map(entry => (
            <button key={entry.id} data-on={entry.id === about} aria-expanded={entry.id === about} onClick={() => setAbout(entry.id === about ? null : entry.id)}>{entry.name}</button>
          ))}
        </div>
        {call !== undefined && <p className="rd-cc-call">{call.says}</p>}
      </Instrument>
    </>
  )
}

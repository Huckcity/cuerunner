import { useState, type ReactNode } from 'react'
import type { Cue, CueType } from '../../../../shared/cue'
import { useStore } from '../../store'
import { formatClock } from '../../utils/cueDefaults'
import { Ico } from '../icons'
import { Lamp } from '../page'
import './parts.css'

// What a cue's details are made of. A cue is a paragraph: its main sentence, then more
// sentences for what it also does (`Lines` of `Line`s), each with its own pressable words.
// A fact the cue does not use is not on screen; it is offered by the quiet plus at the foot
// (`Adder`), the same way a sentence offers a clause. What cannot be said and has to be seen
// or drawn (a waveform, a routing grid, a curve) is an `Instrument`.

/** More sentences about the cue, in one box under its main sentence. */
export function Lines({ children }: { children: ReactNode }) {
  return <div className="rd-lines">{children}</div>
}

/** One sentence. Use the `tok` of `useWords(cue.id)` for its pressable words. */
export function Line({ children, dim = false }: { children: ReactNode; dim?: boolean }) {
  return <p className="rd-line" data-dim={dim}>{children}</p>
}

/**
 * The quiet cross at the end of a `Line`: it takes the sentence out again, which puts whatever
 * the sentence set back to how a plain cue has it. Every sentence that was added has one.
 */
export function Drop({ onPress, what = 'this', title = `Take ${what} out` }: { onPress: () => void; what?: string; title?: string }) {
  return <button className="rd-drop" title={title} aria-label={title} onClick={onPress}><Ico name="x" /></button>
}

/** A word that still has to be chosen, as the label of a `tok`: it reads as something to do. */
export function Unset({ children, title }: { children: ReactNode; title?: string }) {
  return <span className="rd-unset" title={title}>{children}</span>
}

/** A fact that needs looking at, said in a `Line`. */
export function Warn({ children }: { children: ReactNode }) {
  return <span className="rd-warn"><Ico name="warn" />{children}</span>
}

export interface Offer { id: string; label: string; present: boolean; add: () => void }

/**
 * The facts this cue could have and does not. One or two are offered by name; more than that
 * wait behind one quiet line, so a plain cue is not a page of things it does not do. Pressing
 * it lays them out, and choosing one adds its sentence and folds the rest away again.
 */
export function Adder({ offers, label = 'More it can do' }: { offers: Offer[]; label?: string }) {
  const [open, setOpen] = useState(false)
  const missing = offers.filter(offer => !offer.present)
  if (missing.length === 0) return null
  if (missing.length > 2 && !open) {
    return (
      <div className="rd-adder">
        <button className="rd-adder-open" onClick={() => setOpen(true)} aria-expanded={false}><Ico name="plus" />{label}</button>
      </div>
    )
  }
  return (
    <div className="rd-adder">
      <Ico name="plus" />
      {missing.map(offer => <button key={offer.id} onClick={() => { setOpen(false); offer.add() }}>{offer.label}</button>)}
    </div>
  )
}

/**
 * Something seen or drawn rather than said: a waveform, a grid, a curve. It reads light on
 * dark in either room, like a meter set into the desk. Its children are styled by whoever
 * draws them, with the --rd-* tokens of the dark room, which this sets.
 */
export function Instrument({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="rd-instrument rd-dark" role={label === undefined ? undefined : 'group'} aria-label={label}>
      {children}
    </div>
  )
}

const DID: Partial<Record<CueType, string>> = {
  audio: 'played', input: 'opened', midiFile: 'played', video: 'shown', image: 'shown', text: 'shown', camera: 'shown',
  osc: 'sent', eos: 'sent', midi: 'sent', msc: 'sent', network: 'sent', scene: 'sent'
}

/**
 * How the cue's last run went: when, how long it took, and what went wrong or came back. One
 * quiet line under the cue's details, for every kind of cue, and nothing until it has run.
 */
export function LastRan({ cue }: { cue: Cue }) {
  const result = useStore(s => s.lastRuns[cue.id])
  if (result === undefined) return null
  const took = `${(result.durationMs / 1000).toFixed(result.durationMs < 1000 ? 2 : 1)}s`
  const answer = result.status === undefined ? null : `${result.status}${result.statusText ? ` ${result.statusText}` : ''}`
  const failed = result.outcome === 'error'
  return (
    <>
      <p className="rd-ran" data-failed={failed}>
        <Lamp level={failed ? 'broken' : 'ok'} />
        <span>
          Last {DID[cue.type] ?? 'ran'} at {formatClock(result.startedAt)}
          {failed
            ? <>, and it failed: {result.error ?? answer ?? 'no reason was given'}</>
            : <>, and took {took}{answer !== null && <>, with the answer <b>{answer}</b></>}</>}.
        </span>
      </p>
      {result.body !== undefined && result.body !== '' && (
        <Instrument label="What came back"><pre className="rd-ran-back">{result.body}</pre></Instrument>
      )}
    </>
  )
}

import { Fragment, useEffect, useRef, useState, type JSX } from 'react'
import { Ico } from './icons'
import { RANKS, type Note } from './NoticesKit'
import { useCrash, useRecovery } from './NoticesRecovery'
import { useImportRename } from './NoticesImportRename'
import { useFailure, useFallback, useGrouping } from './NoticesShow'
import { useUpdate, useWhatsNew } from './NoticesUpdate'
import './notices.css'

export { PlaybackNote } from './NoticesPlayback'

// Everything the app says without being asked, in one place and one shape: a card at the
// bottom left of the room, above the transport, clear of GO, Stop, the standby press and the
// check lamp. One note at a time, the most pressing first, with a quiet count of the rest.
//
// A note is one of three ranks. A decision (work was kept: bring it back?) dims the room and
// stays until it is answered. Something that failed stands as a card until it is put away.
// Something that can wait (an update, what a repair changed) is a card in the Build and
// Rehearse rooms and only a small pill in the Show room, where nothing should interrupt.
// Any note but a decision can be put down to the pill and picked up again.

/** One note, said: the sentence, a quieter line, and what can be done about it. */
function Card({ note, waiting, onNext, onFold }: { note: Note; waiting: number; onNext: () => void; onFold?: () => void }) {
  const decide = note.rank === 'decide'
  return (
    <aside className="rd-nt-card" data-rank={note.rank} data-note={note.id.split(':')[0]} role={decide ? 'alertdialog' : note.rank === 'wait' ? 'status' : 'alert'} aria-label={decide ? 'A decision is needed' : undefined}>
      <i className="rd-nt-dot" aria-hidden="true" />
      <div className="rd-nt-words">
        <p className="rd-nt-say">{note.say}</p>
        {note.more !== undefined && <p className="rd-nt-more">{note.more}</p>}
      </div>
      {onFold !== undefined
        ? <button className="rd-icon-btn rd-nt-fold" onClick={onFold} title="Put this down for now"><Ico name="down" /></button>
        : <span />}
      {note.progress !== undefined && (
        <div className="rd-nt-bar" role="progressbar" aria-valuenow={note.progress === null ? undefined : Math.round(note.progress * 100)}>
          <i style={{ width: `${Math.round((note.progress ?? 0) * 100)}%` }} />
        </div>
      )}
      {note.choices !== undefined && (
        <div className="rd-nt-choices">
          {note.choices.map((choice, index) => (
            // Keyed by its place, so the button under the pointer stays the same button.
            <div className="rd-nt-choice" key={index} data-sure={choice.confirm !== undefined}>
              <button className={choice.main ? 'rd-btn rd-btn-main' : 'rd-btn'} onClick={choice.run} disabled={choice.disabled}>{choice.label}</button>
              <span>{choice.does}</span>
              {choice.confirm !== undefined && (
                <button className="rd-btn rd-btn-danger" onClick={choice.confirm.run} disabled={choice.confirm.disabled}>{choice.confirm.label}</button>
              )}
            </div>
          ))}
        </div>
      )}
      {(note.acts !== undefined || note.link !== undefined || waiting > 0) && (
        <div className="rd-nt-foot">
          {note.acts?.map(act => (
            <button key={act.label} className={act.main ? 'rd-btn rd-btn-main' : 'rd-btn'} onClick={act.run} disabled={act.disabled}>{act.label}</button>
          ))}
          {note.link !== undefined && <button className="rd-link" onClick={note.link.run}>{note.link.label}</button>}
          {waiting > 0 && (decide
            ? <span className="rd-nt-next">{waiting} more after this</span>
            : <button className="rd-nt-next" onClick={onNext} title="The next note">{waiting} more<Ico name="chev" /></button>)}
        </div>
      )}
    </aside>
  )
}

/** Mounted once by the shell, always, in every room. Everything the app has to say unasked. */
export function Notices({ showMode }: { showMode: boolean }): JSX.Element | null {
  // Each kind of note decides when it is said. The order here is the order within a rank.
  const sources = [useRecovery(), useCrash(), useFailure(), useFallback(), useGrouping(), useImportRename(), useWhatsNew(), useUpdate(showMode)]
  const notes = sources
    .map(source => source.note)
    .filter((note): note is Note => note !== null)
    .sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))
  const ids = notes.map(note => note.id).join('\n')

  /** Whether the card is up, or put down to the pill. */
  const [open, setOpen] = useState(true)
  /** Which note the card is on, counted from the most pressing. */
  const [at, setAt] = useState(0)
  const seen = useRef(new Set<string>())
  /** The Show room put the card down, so leaving it picks the card up again. */
  const heldBack = useRef(false)
  const inShow = useRef(showMode)
  inShow.current = showMode

  useEffect(() => {
    const fresh = notes.filter(note => !seen.current.has(note.id))
    const hadNone = seen.current.size === 0
    seen.current = new Set(notes.map(note => note.id))
    setAt(0)
    if (fresh.length === 0) return
    // Something that failed, or needs deciding, is always said. Something that can wait
    // comes up by itself only when nothing else is standing, and never during a show.
    if (fresh.some(note => note.rank !== 'wait')) { heldBack.current = false; setOpen(true) }
    else if (hadNone) { heldBack.current = inShow.current; setOpen(!inShow.current) }
  }, [ids])  // eslint-disable-line react-hooks/exhaustive-deps

  const topRank = notes[0]?.rank
  useEffect(() => {
    if (showMode) {
      if (topRank === 'wait') { heldBack.current = true; setOpen(false) }
    } else if (heldBack.current) {
      heldBack.current = false
      setOpen(true)
    }
  }, [showMode])  // eslint-disable-line react-hooks/exhaustive-deps

  const sheets = sources.map((source, index) => <Fragment key={index}>{source.sheet}</Fragment>)
  if (notes.length === 0) return <>{sheets}</>

  const decide = topRank === 'decide'
  const note = decide ? notes[0] : notes[at % notes.length]
  return (
    <>
      {decide && <div className="rd-nt-veil" aria-hidden="true" />}
      <div className="rd-nt" data-rank={note.rank}>
        {open || decide ? (
          <Card
            note={note} waiting={notes.length - 1}
            onNext={() => setAt(value => (value + 1) % notes.length)}
            onFold={decide ? undefined : () => { heldBack.current = false; setOpen(false) }}
          />
        ) : (
          <button className="rd-nt-pill" data-rank={topRank} onClick={() => { heldBack.current = false; setOpen(true) }} title="Read it">
            <i className="rd-nt-dot" aria-hidden="true" />{notes.length === 1 ? '1 note' : `${notes.length} notes`}
          </button>
        )}
      </div>
      {sheets}
    </>
  )
}

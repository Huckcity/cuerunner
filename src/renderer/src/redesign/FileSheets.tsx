import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { useStore, type MergeReport } from '../store'
import { mergeAnotherShow, openMergedShow } from '../hooks/useWorkspace'
import { useQLabImport } from '../components/qlab/qlabImport'
import type { ShowHistoryEntry } from '../../../shared/showfile'
import { Ico } from './icons'
import { Sheet } from './page'
import { Pick, useWords } from './words'
import { showCueInOrder } from './nav'
import { Compare } from './FileSheetsCompare'
import { QLabChoose, QLabResult } from './FileSheetsQLab'
import { ago, dayOf, fieldWord, fileName, listed, plural, saveSentence, settingHome, since, timeOf } from './FileSheetsWords'
import './filesheets.css'

// What the File menu asks that is not a page of the show: what happened to this file, how it
// differs from another, what a merge did, a problem to report, a QLab show to bring in. Each
// is asked from its own menu item and answered in its own sheet; none of them is mounted, or
// holds the keyboard, until it is asked for.

/** Who made a save, with the computer when the history has seen more than one. */
function author(entry: ShowHistoryEntry, machines: boolean): string {
  return machines && entry.machine ? `${entry.by} on ${entry.machine}` : entry.by
}

/** What happened to this show: every save that changed it, newest first, a day at a time. */
function History() {
  const history = useStore(s => s.showHistory)
  const name = useStore(s => s.workspaceName)
  const dirty = useStore(s => s.isDirty)
  const cues = useStore(s => s.cues)
  const close = useStore(s => s.closeChanges)
  const openChanges = useStore(s => s.openChanges)
  const [open, setOpen] = useState<number | null>(null)

  const here = useMemo(() => new Set(cues.map(cue => cue.id)), [cues])
  const machines = new Set(history.map(entry => entry.machine ?? '')).size > 1
  const people = [...new Set(history.map(entry => author(entry, machines)))]
  // Newest first, a day at a time. An entry keeps its place in the file as its key.
  const days: Array<{ day: string; entries: Array<{ at: number; entry: ShowHistoryEntry }> }> = []
  for (let at = history.length - 1; at >= 0; at--) {
    const day = dayOf(history[at].at)
    if (days[days.length - 1]?.day !== day) days.push({ day, entries: [] })
    days[days.length - 1].entries.push({ at, entry: history[at] })
  }
  const show = (cueId: string): void => { showCueInOrder(cueId); close() }

  if (history.length === 0) {
    return (
      <Sheet title="History" icon={<Ico name="clock" />} onClose={close}>
        <p className="rd-fs-lead">{name} has no history yet.</p>
        <p className="rd-say-soft">Each save that changes the show adds a line here. The lines are kept in the show’s file, so they travel with it.</p>
      </Sheet>
    )
  }

  const last = history[history.length - 1]
  return (
    <Sheet title="History" icon={<Ico name="clock" />} onClose={close}>
      <p className="rd-fs-lead">
        {history.length === 1
          ? <>One save has changed {name}, {ago(last.at)}</>
          : <>{history.length} saves have changed {name} since {since(history[0].at)}, the last {ago(last.at)}</>}
        {people.length === 1 && <>, {history.length === 1 ? '' : 'all '}by {people[0]}</>}.
        {dirty && <span className="rd-fs-lead-more"> There are changes since then that are not saved.</span>}
      </p>

      {days.map(group => (
        <section className="rd-fs-day" key={group.day}>
          <h3>{group.day}</h3>
          <ul>
            {group.entries.map(({ at, entry }) => {
              const lines = entry.cues.length + entry.settings.length
              const isOpen = open === at
              const dropped = (entry.omitted?.cues ?? 0) + (entry.omitted?.settings ?? 0)
              return (
                <li className="rd-fs-moment" key={at} data-open={isOpen}>
                  <button className="rd-fs-moment-h" disabled={lines === 0} aria-expanded={lines === 0 ? undefined : isOpen} onClick={() => setOpen(isOpen ? null : at)}>
                    <time>{timeOf(entry.at)}</time>
                    <span>
                      {saveSentence(entry)}
                      {people.length > 1 && <small>{author(entry, machines)}</small>}
                    </span>
                    {lines > 0 && <Ico name="chev" />}
                  </button>
                  {isOpen && (
                    <ul className="rd-fs-lines">
                      {entry.cues.map((cue, index) => (
                        <li key={index}>
                          {here.has(cue.id)
                            ? <button className="rd-link" onClick={() => show(cue.id)} title="Show this cue">{cue.label}</button>
                            : <span className="rd-fs-gone" title="No longer in the show">{cue.label}</span>}
                          {cue.kind === 'added' && ' was added'}
                          {cue.kind === 'removed' && ' was removed'}
                          {cue.kind === 'moved' && ' was moved'}
                          {cue.kind === 'edited' && <>: {listed([...new Set((cue.fields ?? []).map(fieldWord))]) || 'changed'}</>}
                        </li>
                      ))}
                      {entry.settings.map(path => {
                        const home = settingHome(path)
                        return (
                          <li key={path}>
                            {home.go
                              ? <button className="rd-link" onClick={() => { home.go?.(); close() }} title="Go to where this is set">{home.where}</button>
                              : <b>{home.where}</b>}
                            {home.what !== home.said && <>: {home.what}</>}
                          </li>
                        )
                      })}
                      {dropped > 0 && <li className="rd-fs-gone">and {dropped} more</li>}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <p className="rd-say-soft rd-fs-foot">
        The file remembers what each save changed and keeps no older copies. If you kept a copy from
        before, <button className="rd-link" data-action="history-compare" onClick={() => openChanges('compare')}>compare this show with it</button> to see everything that is different.
      </p>
    </Sheet>
  )
}

/** What a merge did: where the result is, whose version won where both changed a cue, and the notes worth reading. */
function MergeResult({ report }: { report: MergeReport }) {
  const setMergeReport = useStore(s => s.setMergeReport)
  const { tok, setOpen } = useWords(report)
  const close = (): void => setMergeReport(null)
  const { tally } = report
  const decided = report.notes.filter(note => note.conflict)
  const rest = report.notes.filter(note => !note.conflict)
  const took = [
    ...(tally.oursOnly > 0 ? [`${plural(tally.oursOnly, 'change', 'changes')} from this show`] : []),
    ...(tally.theirsOnly > 0 ? [`${plural(tally.theirsOnly, 'change', 'changes')} from the other show`] : []),
    ...(tally.blended > 0 ? [`${plural(tally.blended, 'cue', 'cues')} put together from both`] : [])
  ]
  // The merge's own words name a field the way the file does; say it the way the cue does.
  const said = (detail: string): string => detail.replace(/^(\w+)(?= was changed on both sides)/, field => fieldWord(field))

  return (
    <Sheet title="Merged" icon={<Ico name="check" />} tone="ok" onClose={close}>
      <p className="rd-fs-lead">
        {fileName(report.path)} {took.length > 0 ? <>has {listed(took)}</> : tally.conflicts > 0 ? 'is this show with the choices below' : 'is the same as this show: there was nothing to merge'}.
        <span className="rd-fs-lead-more"> This show has not been touched.</span>
      </p>

      {tally.conflicts > 0 && (
        <section className="rd-fs-part">
          <p className="rd-say">
            Both of you changed {plural(tally.conflicts, 'thing', 'things')} in different ways. The merged file keeps{' '}
            {tok('policy', report.policy === 'ours' ? 'this show’s' : 'the other show’s', (
              <Pick
                value={report.policy}
                options={[{ value: 'ours', label: 'This show’s version' }, { value: 'theirs', label: 'The other show’s version' }]}
                onChange={policy => { setOpen(null); if (policy !== report.policy) void mergeAnotherShow(policy, true) }}
              />
            ))} version of each.
          </p>
          {decided.length > 0 && (
            <ul className="rd-fs-notes">
              {decided.map((note, index) => <li key={index}><b>{note.subject}</b><span>{said(note.detail)}</span></li>)}
            </ul>
          )}
        </section>
      )}

      {rest.length > 0 && (
        <section className="rd-fs-part">
          <h3>Worth a look</h3>
          <ul className="rd-fs-notes">
            {rest.map((note, index) => <li key={index}><b>{note.subject}</b><span>{note.detail}</span></li>)}
          </ul>
        </section>
      )}

      <div className="rd-fs-acts">
        <button className="rd-btn rd-btn-main" data-action="merge-open" onClick={() => void openMergedShow(report.path)}>Open the merged show</button>
      </div>
    </Sheet>
  )
}

/** How long the words sit still before the report is rebuilt around them. */
const REBUILD_MS = 250

function logLine(entry: { at: number; level: string; message: string; label?: string }): string {
  const who = entry.label ? ` ${entry.label}:` : ''
  return `${new Date(entry.at).toISOString()} [${entry.level}]${who} ${entry.message}`
}

/**
 * A problem to report. The report is built here and shown whole; the three buttons act on
 * exactly the text on screen, and nothing leaves the computer unless one of them is pressed.
 */
function ReportProblem() {
  const close = useStore(s => s.closeReport)
  const log = useStore(s => s.log)
  const [description, setDescription] = useState('')
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  // A rebuild that finishes after a newer one started must not put its text back.
  const latest = useRef(0)
  const first = useRef(true)

  useEffect(() => {
    const ticket = ++latest.current
    const timer = setTimeout(() => {
      first.current = false
      window.cuerunner.app
        .composeReport({ description, log: log.map(logLine) })
        .then(built => { if (ticket === latest.current) setText(built) })
        .catch(() => { if (ticket === latest.current) setStatus('The report could not be built.') })
    }, first.current ? 0 : REBUILD_MS)
    return () => clearTimeout(timer)
  }, [description, log])

  const copy = (): void => {
    navigator.clipboard.writeText(text).then(
      () => setStatus('Copied.'),
      () => setStatus('The clipboard could not be reached. Save it as a file instead.')
    )
  }
  const save = async (): Promise<void> => {
    try {
      const result = await window.cuerunner.app.saveReport(text)
      if (!result.ok) setStatus(result.error)
      else if (result.path !== null) setStatus(`Saved to ${result.path}`)
    } catch { setStatus('The report could not be saved.') }
  }
  const email = async (): Promise<void> => {
    try {
      const result = await window.cuerunner.app.emailReport(text)
      setStatus(result.ok ? 'The report is copied. Paste it into the message that opened, and send it.' : result.error)
    } catch { setStatus('A message could not be opened. Copy the report and write to the support address.') }
  }

  return (
    <Sheet title="Report a problem" icon={<Ico name="send" />} onClose={close}>
      <textarea
        className="rd-fs-what" aria-label="What happened" placeholder="What happened?" autoFocus
        value={description} onChange={e => setDescription(e.target.value)}
      />
      <div className="rd-fs-acts">
        <button className="rd-btn rd-btn-main" data-action="report-email" onClick={() => void email()} disabled={text === ''}>Email it</button>
        <button className="rd-btn" data-action="report-copy" onClick={copy} disabled={text === ''}><Ico name="copy" />Copy</button>
        <button className="rd-btn" data-action="report-save" onClick={() => void save()} disabled={text === ''}>Save as a file</button>
      </div>
      {status !== '' && <p className="rd-fs-status" role="status">{status}</p>}
      <div className="rd-fs-report">
        <p className="rd-say-soft">Nothing is sent until you send it. This is the whole report:</p>
        <pre aria-label="Report text" tabIndex={0}>{text}</pre>
      </div>
    </Sheet>
  )
}

/**
 * Mounted once by the shell, always. Renders whichever of history / compare / merge result /
 * report a problem / QLab import is open (from the same store state the classic dialogs
 * read), or nothing. One at a time: what was asked for last in the show's own flow stands
 * in front, and the one behind it comes back when that is closed.
 */
export function FileSheets(): JSX.Element | null {
  const changesTab = useStore(s => s.changesTab)
  const reportOpen = useStore(s => s.reportOpen)
  const mergeReport = useStore(s => s.mergeReport)
  const stage = useQLabImport(s => s.stage)
  const qlabReport = useQLabImport(s => s.report)

  if (stage === 'choose') return <QLabChoose />
  if (stage === 'report' && qlabReport !== null) return <QLabResult report={qlabReport} />
  if (mergeReport !== null) return <MergeResult report={mergeReport} />
  if (reportOpen) return <ReportProblem />
  if (changesTab === 'history') return <History />
  if (changesTab === 'compare') return <Compare />
  return null
}

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { CueIcon } from '../utils/cueIcons'
import {
  closeQLabImport, findQLabMediaInFolder, findQLabWorkspaces, importQLabFile, importQLabLive, setQLabAddress, useQLabImport
} from '../components/qlab/qlabImport'
import { QLAB_OSC_PORT, type QLabImportNote, type QLabImportReport } from '../../../shared/ipc/qlab'
import { Ico } from './icons'
import { Lamp, Row, Rows, Sheet } from './page'
import { Text, useWords } from './words'
import { showCueInOrder } from './nav'
import { TYPE_LABEL } from './presses'
import { fileName, plural } from './FileSheetsWords'

// A QLab show, brought in. First where it comes from: the file QLab saved, or a QLab that is
// running. Then what came across and what did not, with the things that need hands first.

/** The last import's account, so it can be read again after a cue has been looked at. */
let lastImport: { report: QLabImportReport; showId: string } | null = null

/** The import's own refusals are fragments ("the import failed: …"); said as a sentence here. */
function sentence(text: string): string {
  const said = text.charAt(0).toUpperCase() + text.slice(1)
  return /[.!?…]$/.test(said) ? said : `${said}.`
}

/**
 * A typed word's editor. Its field takes the focus as it opens, and a sheet scrolls sideways
 * to show a field that opened past its edge; the sheet is put back before the word's editor
 * is measured and pulled inside, so it is the editor that moves and not the sheet.
 */
function Typing({ children, short = false }: { children: ReactNode; short?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const body = ref.current?.closest('.rd-sheet-body')
    if (body) body.scrollLeft = 0
  }, [])
  return <span className="rd-fs-host" data-short={short} ref={ref}>{children}</span>
}

const isHere = (host: string): boolean => ['', '127.0.0.1', 'localhost', '::1'].includes(host.trim().toLowerCase())

export function QLabChoose() {
  const busy = useQLabImport(s => s.busy)
  const error = useQLabImport(s => s.error)
  const host = useQLabImport(s => s.host)
  const port = useQLabImport(s => s.port)
  const passcode = useQLabImport(s => s.passcode)
  const workspaces = useQLabImport(s => s.workspaces)
  const workspaceId = useQLabImport(s => s.workspaceId)
  const showId = useStore(s => s.workspaceId)
  const { tok, setOpen } = useWords()
  const [doing, setDoing] = useState<'look' | 'read'>('read')
  const here = isHere(host)
  const before = lastImport !== null && lastImport.showId === showId ? lastImport.report : null

  const hostEdit = (
    <Typing>
      <Text value={here ? '' : host} placeholder="The Mac’s address, like 192.168.1.20" onChange={next => setQLabAddress({ host: next.trim() === '' ? '127.0.0.1' : next.trim() })} />
      {!here && <button className="rd-link" onClick={() => { setQLabAddress({ host: '127.0.0.1' }); setOpen(null) }}>This computer</button>}
    </Typing>
  )
  const portEdit = <Text value={port} placeholder={String(QLAB_OSC_PORT)} onChange={next => setQLabAddress({ port: next.trim() === '' ? String(QLAB_OSC_PORT) : next.trim() })} />

  return (
    <Sheet title="Bring in a QLab show" icon={<Ico name="folder" />} onClose={closeQLabImport}>
      <p className="rd-fs-lead">It opens as a new show, with no file until you save it.<span className="rd-fs-lead-more"> Nothing in QLab is changed.</span></p>

      {before !== null && (
        <p className="rd-say-soft">
          The show that is open came from {before.source === 'file' ? fileName(before.origin) : 'QLab'}.{' '}
          <button className="rd-link" data-action="qlab-again" onClick={() => useQLabImport.setState({ stage: 'report', report: before, error: null })}>See what came across</button>
        </p>
      )}

      <section className="rd-fs-part">
        <div className="rd-fs-acts">
          <button className="rd-btn rd-btn-main" data-action="qlab-file" disabled={busy} onClick={() => { setDoing('read'); void importQLabFile() }}>
            <Ico name="folder" />Choose a QLab file
          </button>
          <span className="rd-fs-hint">.qlab5, .qlab4 or .cues</span>
        </div>
      </section>

      <section className="rd-fs-part">
        <p className="rd-say">
          Or read it from a QLab that is running {here ? 'on' : 'at'} {tok('host', here ? 'this computer' : host, hostEdit)}
          {port.trim() !== String(QLAB_OSC_PORT)
            ? <>, port {tok('port', port, <Typing short>{portEdit}</Typing>)}</>
            : <> {tok('port', <Ico name="plus" />, <Typing short><em>On another port</em>{portEdit}</Typing>, true)}</>}.
        </p>
        <div className="rd-fs-acts">
          <button className="rd-btn" data-action="qlab-find" disabled={busy} onClick={() => { setOpen(null); setDoing('look'); void findQLabWorkspaces() }}>
            <Ico name="search" />Look for it
          </button>
          <span className="rd-fs-hint">QLab has to allow this computer in its OSC access settings.</span>
        </div>
        {workspaces !== null && workspaces.length > 0 && (
          <Rows>
            {workspaces.map(entry => (
              <Row key={entry.id} actions={(
                <>
                  {entry.hasPasscode && (
                    <input
                      className="rd-fs-pass" type="password" placeholder="Passcode" aria-label={`Passcode for ${entry.name}`}
                      value={workspaceId === entry.id ? passcode : ''}
                      onChange={e => setQLabAddress({ workspaceId: entry.id, passcode: e.target.value })}
                    />
                  )}
                  <button
                    className="rd-btn rd-btn-main" data-action="qlab-live" disabled={busy}
                    onClick={() => { setDoing('read'); setQLabAddress({ workspaceId: entry.id, passcode: workspaceId === entry.id ? passcode : '' }); void importQLabLive() }}
                  >Bring it in</button>
                </>
              )}>
                <b>{entry.name}</b>
                {(entry.version !== '' || entry.hasPasscode) && (
                  <small>{[entry.version !== '' ? `Open in QLab ${entry.version}` : '', entry.hasPasscode ? 'Asks for a passcode' : ''].filter(Boolean).join('. ')}.</small>
                )}
              </Row>
            ))}
          </Rows>
        )}
      </section>

      {busy && <p className="rd-fs-status" role="status">{doing === 'look' ? 'Asking QLab what it has open…' : 'Reading the show…'}</p>}
      {error !== null && <p className="rd-fs-error" role="alert">{sentence(error)}</p>}
    </Sheet>
  )
}

function Notes({ notes, show }: { notes: QLabImportNote[]; show: (cueId: string) => void }) {
  return (
    <ul className="rd-fs-notes">
      {notes.map((note, index) => (
        <li key={`${note.cueId}-${index}`}>
          <button className="rd-link" onClick={() => show(note.cueId)} title="Show this cue">
            {[note.number, note.name || note.qlabType].filter(Boolean).join(' ')}
          </button>
          <span>{note.qlabType}: {note.detail}</span>
        </li>
      ))}
    </ul>
  )
}

export function QLabResult({ report }: { report: QLabImportReport }) {
  const busy = useQLabImport(s => s.busy)
  const error = useQLabImport(s => s.error)
  const lastFound = useQLabImport(s => s.lastFound)
  const lastAmbiguous = useQLabImport(s => s.lastAmbiguous)
  const missing = useStore(s => s.missingMedia)
  const cues = useStore(s => s.cues)
  const showId = useStore(s => s.workspaceId)
  const [timesOpen, setTimesOpen] = useState(false)

  useEffect(() => { lastImport = { report, showId } }, [report, showId])

  const show = (cueId: string): void => { showCueInOrder(cueId); closeQLabImport() }
  const label = (cueId: string): string => {
    const cue = cues.find(entry => entry.id === cueId)
    return cue === undefined ? 'A cue' : [cue.number, cue.name].filter(Boolean).join(' ') || 'An untitled cue'
  }
  const of = (kind: QLabImportNote['kind']): QLabImportNote[] => report.notes.filter(note => note.kind === kind)
  const standIns = report.types.filter(row => row.becameType === null).reduce((sum, row) => sum + row.count, 0)
  const placeholders = of('placeholder')
  const approximated = of('approximated')
  const retimed = of('retimed')
  const look = standIns > 0 || missing.length > 0
  const from = report.source === 'file' ? fileName(report.origin) : `QLab at ${report.origin}`

  return (
    <Sheet title={report.workspaceName} icon={<Ico name={look ? 'warn' : 'check'} />} tone={look ? 'warn' : 'ok'} onClose={closeQLabImport}>
      <p className="rd-fs-lead" data-testid="qlab-summary">
        {plural(report.totalCues, 'cue', 'cues')} came across from {from}{report.cueLists > 1 && <>, in {report.cueLists} cue lists</>}.
        {standIns > 0
          ? <> {standIns === 1 ? '1 has no match here and is' : `${standIns} have no match here and are`} standing in, switched off.</>
          : <> Every one has a cue here.</>}
        <span className="rd-fs-lead-more"> It is a new show with no file yet. Save it to keep it.</span>
      </p>

      {report.media.referenced > 0 && missing.length === 0 && (
        <p className="rd-fs-fine" data-testid="qlab-media-ok"><Lamp level="ok" />{report.media.referenced === 1 ? 'The sound file is' : `All ${report.media.referenced} sound files are`} where QLab said.</p>
      )}
      {missing.length > 0 && (
        <section className="rd-fs-part rd-fs-missing" data-notes="media">
          <p className="rd-say" data-testid="qlab-media-missing">
            <Lamp level="look" />{plural(missing.length, 'file is', 'files are')} not where QLab said.
          </p>
          <ul className="rd-fs-notes">
            {missing.map(entry => (
              <li key={entry.cueId}>
                <button className="rd-link" onClick={() => show(entry.cueId)} title="Show this cue">{label(entry.cueId)}</button>
                <span>{entry.originalPath || entry.path}</span>
              </li>
            ))}
          </ul>
          <div className="rd-fs-acts">
            <button className="rd-btn" data-action="qlab-find-media" disabled={busy} onClick={() => void findQLabMediaInFolder()}><Ico name="folder" />Look in a folder</button>
            <span className="rd-fs-hint">Every missing file that folder holds is linked at once.</span>
          </div>
        </section>
      )}
      {lastFound !== null && (
        <p className="rd-fs-status" role="status">
          {lastFound === 0 ? 'None of them were in that folder.' : `Found ${plural(lastFound, 'file', 'files')} in that folder.`}
        </p>
      )}
      {lastAmbiguous.length > 0 && (
        <ul className="rd-fs-notes" data-testid="qlab-media-ambiguous">
          {lastAmbiguous.map(entry => (
            <li key={entry.cueId}>
              <button className="rd-link" onClick={() => show(entry.cueId)} title="Show this cue">{label(entry.cueId)}</button>
              <span>Could be any of {entry.candidates.map(fileName).join(', ')}. Choose the file on the cue.</span>
            </li>
          ))}
        </ul>
      )}
      {error !== null && <p className="rd-fs-error" role="alert">{sentence(error)}</p>}

      {placeholders.length > 0 && (
        <section className="rd-fs-part" data-notes="placeholder">
          <h3>No match here</h3>
          <p className="rd-say-soft">Each is in the list under its QLab number and name, switched off. Its notes say what it was.</p>
          <Notes notes={placeholders} show={show} />
        </section>
      )}
      {approximated.length > 0 && (
        <section className="rd-fs-part" data-notes="approximated">
          <h3>Close, with one thing to check</h3>
          <Notes notes={approximated} show={show} />
        </section>
      )}
      {retimed.length > 0 && (
        <section className="rd-fs-part" data-notes="retimed">
          <p className="rd-say-soft">
            {plural(retimed.length, 'cue fires when it', 'cues fire when they')} did in QLab, with the times written another way.{' '}
            <button className="rd-link" aria-expanded={timesOpen} onClick={() => setTimesOpen(value => !value)}>{timesOpen ? 'Hide them' : retimed.length === 1 ? 'Which one' : 'Which ones'}</button>
          </p>
          {timesOpen && <Notes notes={retimed} show={show} />}
        </section>
      )}

      <section className="rd-fs-part">
        <h3>What became what</h3>
        <ul className="rd-fs-types">
          {report.types.map(row => (
            <li key={`${row.qlabType}-${row.becameType ?? 'placeholder'}`} data-qlab-type={row.qlabType} data-became={row.becameType ?? 'placeholder'}>
              <b>{row.count}</b>
              <span>{row.qlabType}</span>
              {row.becameType === null
                ? <em>stand-in, switched off</em>
                : <span className="rd-fs-became"><CueIcon type={row.becameType} />{TYPE_LABEL[row.becameType]}</span>}
            </li>
          ))}
        </ul>
      </section>
    </Sheet>
  )
}

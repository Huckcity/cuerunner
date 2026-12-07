import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { checkForUpdate, configureUpdates, downloadUpdate, faultReason, installUpdate, useUpdateStatus } from '../engine/updateStatus'
import { canSelfUpdate, type UpdateInstall, type UpdateSettings, type UpdateStatus } from '../../../shared/update'
import { parseReleaseNotes, sectionsBetween } from '../../../shared/releaseNotes'
import { Ico } from './icons'
import { Row, Rows, Sheet, plainly, type Level } from './page'
import { Pick, useWords } from './words'
import { Add, Caution, Choice, Drop, Standing } from './SettingsParts'
import { changesWereAsked, forgetChangesAsked, ReleaseList } from './NoticesUpdate'

// Updates on this computer: which CueRunner this is, whether there is a newer one, getting
// it, and the rules for looking. Nothing is ever fetched or put in without a press.

const INSTALL: Record<UpdateInstall, string> = {
  nsis: 'installed with the Windows installer',
  dmg: 'the macOS app',
  appimage: 'the AppImage',
  deb: 'installed from the .deb package',
  rpm: 'installed as a system package',
  pacman: 'installed as a system package',
  development: 'a development build',
  unknown: 'an unpacked copy'
}

/** When a check last reached the server, or that none has. */
function lastChecked(status: UpdateStatus): string {
  if (status.lastCheckedAt === null) return 'It has not looked for a newer one yet.'
  const at = new Date(status.lastCheckedAt)
  const today = new Date().toDateString() === at.toDateString()
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return `Last checked ${today ? `today at ${time}` : `${at.toLocaleDateString()} at ${time}`}.`
}

/** Where the update stands, in a sentence and a light. */
export function updateStanding(status: UpdateStatus): { level: Level; words: string } {
  const version = status.available?.version ?? ''
  switch (status.phase) {
    case 'checking': return { level: 'off', words: 'Looking for a newer one…' }
    case 'up-to-date': return { level: 'ok', words: `It is up to date. ${lastChecked(status)}` }
    case 'offline':
    case 'failed': return { level: 'look', words: status.message ?? 'The check did not finish.' }
    case 'available': return { level: 'look', words: `CueRunner ${version} is available.` }
    case 'downloading': return { level: 'look', words: `Getting CueRunner ${version}${status.progress === null ? '…' : `, ${Math.round(status.progress * 100)}%`}` }
    case 'downloaded': return { level: 'look', words: `CueRunner ${version} is ready. It goes in when CueRunner quits, or now if you restart.` }
    case 'held':
    case 'refused': return { level: 'look', words: version === '' ? lastChecked(status) : `CueRunner ${version} is waiting.` }
    default: return { level: 'off', words: lastChecked(status) }
  }
}

/** A time of day, typed. Kept as it is set. */
function Clock({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <span className="rd-num-edit rd-st-time">
      <input type="time" autoFocus value={value} onChange={e => { if (e.currentTarget.value !== '') onChange(e.currentTarget.value) }} />
    </span>
  )
}

/** What a newer version changes, as plain words: the notes are a file somebody else wrote. */
function Notes({ status }: { status: UpdateStatus }) {
  const available = status.available
  if (available === null) return null
  return (
    <div className="rd-st-notes">
      <ReleaseList sections={sectionsBetween(parseReleaseNotes(available.notes), status.current, available.version)} fallback={available.notes} />
    </div>
  )
}

export function UpdatesSheet({ onClose, checkFirst = false }: { onClose: () => void; checkFirst?: boolean }) {
  const status = useUpdateStatus()
  const dirty = useStore(s => s.isDirty)
  // What a press was refused with, or why a setting could not be kept.
  const [note, setNote] = useState<string | null>(null)
  // Opened from the note's "What it changes", the notes are already up.
  const [notes, setNotes] = useState(changesWereAsked)
  useEffect(forgetChangesAsked, [])
  const { tok, setOpen } = useWords()

  const check = (): void => {
    setNote(null)
    void checkForUpdate().then(setNote)
  }
  // Opened by "Check": the question was asked, so it is answered.
  useEffect(() => { if (checkFirst) check() }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  if (status === null) {
    return <Sheet title="Updates" onClose={onClose} icon={<Ico name="refresh" />}><p className="rd-say-soft">Reading this computer’s settings…</p></Sheet>
  }

  const settings = status.settings
  const save = (patch: Partial<UpdateSettings>): void => {
    setNote(null)
    configureUpdates(patch).catch(fault => setNote(`That could not be kept: ${faultReason(fault)}`))
  }
  const standing = updateStanding(status)
  const available = status.available
  const own = canSelfUpdate(status.install)
  const busy = status.phase === 'checking' || status.phase === 'downloading'
  const said = status.message !== null && status.phase !== 'offline' && status.phase !== 'failed' ? status.message : null
  const download = (): void => { void downloadUpdate().then(setNote) }
  const restart = (): void => {
    // A restart closes the show, and an installer that is already running does not wait to
    // be answered, so unsaved changes are asked about here.
    if (dirty) { setNote('Save the show first: restarting closes it.'); return }
    void installUpdate().then(setNote)
  }

  return (
    <Sheet title="Updates" onClose={onClose} icon={<Ico name="refresh" />} tone={available !== null ? 'warn' : status.phase === 'up-to-date' ? 'ok' : undefined}>
      <Standing level={standing.level} detail={said ?? undefined}>
        This is CueRunner {status.current}, {INSTALL[status.install]}. {standing.words}
      </Standing>

      <div className="rd-st-acts">
        {available !== null && own && (status.phase === 'available' || status.phase === 'held' || status.phase === 'refused' || status.phase === 'failed') && (
          <button className="rd-btn rd-btn-main" onClick={download}>{status.phase === 'available' ? `Get ${available.version}` : 'Get it again'}</button>
        )}
        {available !== null && own && status.phase === 'downloaded' && <button className="rd-btn rd-btn-main" onClick={restart}>Restart now</button>}
        {available !== null && !own && <button className="rd-btn rd-btn-main" onClick={() => { void window.cuerunner.update.openDownloads() }}>Open the download page</button>}
        <button className="rd-btn" onClick={check} disabled={busy}><Ico name="refresh" />Check now</button>
        {available !== null && <button className="rd-btn" data-on={notes} onClick={() => setNotes(shown => !shown)}>What it changes</button>}
      </div>
      {status.phase === 'downloading' && <div className="rd-st-progress" role="progressbar" aria-valuenow={status.progress === null ? undefined : Math.round(status.progress * 100)}><i style={{ width: `${Math.round((status.progress ?? 0) * 100)}%` }} /></div>}
      {/* A refusal goes through plainly so its punctuation and places match the page. */}
      {note !== null && <Caution>{plainly(note)}</Caution>}
      {notes && available !== null && (
        <>
          <p className="rd-say-soft">What changes from {status.current}{available.releaseDate ? `, released ${available.releaseDate.slice(0, 10)}` : ''}:</p>
          <Notes status={status} />
        </>
      )}

      <Rows>
        <Row>
          It looks for a newer version {tok('auto', settings.check ? 'when it starts and once a day' : 'only when asked', (
            <Choice note="Looking only asks. Nothing is fetched or put in until you press for it, and never while a cue is running.">
              <Pick
                value={settings.check ? 'auto' : 'asked'}
                options={[{ value: 'auto', label: 'When it starts and once a day' }, { value: 'asked', label: 'Only when asked' }]}
                onChange={next => { save({ check: next === 'auto' }); setOpen(null) }}
              />
            </Choice>
          ))}.
        </Row>
        <Row>
          With a show open in the Show room, it {tok('room', settings.lockInShowMode ? 'does not look' : 'still looks', (
            <Pick
              value={settings.lockInShowMode ? 'no' : 'yes'}
              options={[{ value: 'no', label: 'Does not look' }, { value: 'yes', label: 'Still looks' }]}
              onChange={next => { save({ lockInShowMode: next === 'no' }); setOpen(null) }}
            />
          ))}.
        </Row>
        {settings.lockout.enabled && (
          <Row actions={<Drop label="Take these hours away" onDrop={() => save({ lockout: { ...settings.lockout, enabled: false } })} />}>
            It never looks between {tok('from', settings.lockout.from, <Clock value={settings.lockout.from} onChange={from => save({ lockout: { ...settings.lockout, from } })} />)}
            {' '}and {tok('to', settings.lockout.to, <Clock value={settings.lockout.to} onChange={to => save({ lockout: { ...settings.lockout, to } })} />)}.
            <small>By this computer’s clock. An end before the start runs past midnight.</small>
          </Row>
        )}
      </Rows>
      <Add offers={[settings.lockout.enabled ? null : { id: 'hours', label: 'Hours it must never look in', add: () => save({ lockout: { ...settings.lockout, enabled: true } }) }]} />
      {status.lockout !== null && <p className="rd-say-soft">{status.lockout}</p>}
    </Sheet>
  )
}

import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { canSelfUpdate } from '../../../shared/update'
import type { WhatsNew } from '../../../shared/ipc/update'
import type { ReleaseSection } from '../../../shared/releaseNotes'
import { dismissUpdate, downloadUpdate, installUpdate, useDismissedUpdate, useUpdateStatus } from '../engine/updateStatus'
import { Ico } from './icons'
import { Sheet } from './page'
import { useNav } from './nav'
import type { Act, Source } from './NoticesKit'

// Whether the Updates sheet was asked for by "What it changes". Read as the sheet opens and
// forgotten once it has.
let changesAsked = false
export const changesWereAsked = (): boolean => changesAsked
export function forgetChangesAsked(): void { changesAsked = false }
/** Goes to where updates are kept, with what this one changes already up. */
export function readChanges(): void {
  changesAsked = true
  useNav.getState().openSetting('updates')
}

// A newer CueRunner, and what the one just installed changed. Neither is ever urgent, and
// neither is said while a show is being run.

/**
 * Release notes as plain words: a heading for each version, one for each kind of change, a
 * line for each change. The notes arrive already read into data, so nothing a release says
 * can become markup here.
 */
export function ReleaseList({ sections, fallback }: { sections: readonly ReleaseSection[]; fallback?: string }) {
  if (sections.length === 0) {
    return fallback !== undefined && fallback.trim() !== ''
      ? <pre className="rd-nt-rel-raw">{fallback}</pre>
      : <p className="rd-say-soft">This release carries no notes.</p>
  }
  return (
    <div className="rd-nt-rel">
      {sections.map(section => (
        <section key={section.version} data-version={section.version}>
          <h3>{section.version}{section.date !== null && <span>{section.date}</span>}</h3>
          {section.groups.map(group => (
            <div key={group.title}>
              <h4>{group.title}</h4>
              <ul>
                {group.items.map((item, index) => (
                  <li key={index}>{item.scope !== null && <b>{item.scope} </b>}{item.text}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

/**
 * A newer version: that there is one, getting it, and putting it in. Never in the Show room,
 * and put away until the app next starts with Later. Why a press was refused is said on the
 * note, under the sentence.
 */
export function useUpdate(showMode: boolean): Source {
  const status = useUpdateStatus()
  const dismissed = useDismissedUpdate()
  const dirty = useStore(s => s.isDirty)
  // A refused press's sentence belongs to the state it was refused in: once the update moves
  // on, so does the sentence.
  const [refused, setRefused] = useState<{ text: string; phase: string } | null>(null)

  if (status === null || showMode) return { note: null }
  const available = status.available
  const phase = status.phase
  const standing = phase === 'available' || phase === 'downloading' || phase === 'downloaded' || phase === 'held' || phase === 'refused'
  if (!standing || available === null || dismissed === available.version) return { note: null }

  const version = available.version
  const own = canSelfUpdate(status.install)
  const onRefused = (text: string | null): void => setRefused(text === null ? null : { text, phase })
  const sentence = (refused !== null && refused.phase === phase ? refused.text : null) ?? status.message
  const download = (): void => { void downloadUpdate().then(onRefused) }
  const restart = (): void => {
    // A restart closes the show, and an installer that is already running does not wait to be
    // answered, so unsaved changes are asked about here.
    if (dirty) { onRefused('Save the show first: restarting closes it.'); return }
    void installUpdate().then(onRefused)
  }

  const acts: Act[] = []
  if (own && (phase === 'available' || phase === 'held' || phase === 'refused')) {
    acts.push({ label: phase === 'available' ? 'Get it' : 'Get it again', run: download, main: true })
  }
  if (own && phase === 'downloaded') acts.push({ label: 'Restart now', run: restart, main: true })
  if (!own) acts.push({ label: 'Open the download page', run: () => { void window.cuerunner.update.openDownloads() }, main: true })
  // Not while it is coming down: there is nothing to put off.
  if (phase !== 'downloading') acts.push({ label: 'Later', run: () => dismissUpdate(version) })

  const say = phase === 'downloading'
    ? `Getting CueRunner ${version}${status.progress === null ? '…' : `, ${Math.round(status.progress * 100)}%`}`
    : phase === 'downloaded'
      ? `CueRunner ${version} is ready.`
      : phase === 'available'
        ? `CueRunner ${version} is out.`
        : `CueRunner ${version} is waiting.`
  const more = sentence ?? (phase === 'downloaded' ? 'It goes in when CueRunner quits, or now if you restart.' : undefined)

  return {
    note: {
      id: `update:${version}`,
      rank: 'wait',
      say,
      more,
      acts,
      progress: phase === 'downloading' ? status.progress : undefined,
      // What it changes is read where updates are kept, beside getting it and putting it off:
      // the sheet opens with the notes already up, so the press that asked for them is the only one.
      link: { label: 'What it changes', run: readChanges }
    }
  }
}

/**
 * What is new, once, after an update: the notes of every version installed since this
 * computer last ran, newest first. Main hands them over one time only, so they are not said
 * again at the next start.
 */
export function useWhatsNew(): Source {
  const [news, setNews] = useState<WhatsNew | null>(null)
  const [reading, setReading] = useState(false)

  useEffect(() => {
    // No cleanup that drops the answer: main hands the notes over once, so a second mount gets
    // nothing, and the first answer is the only one.
    window.cuerunner.update.whatsNew()
      .then(taken => { if (taken !== null) setNews(taken) })
      .catch(() => { /* nothing to show is the answer a failed read gives, too */ })
  }, [])

  if (news === null) return { note: null }
  const done = (): void => { setReading(false); setNews(null) }
  return {
    note: {
      id: `news:${news.version}`,
      rank: 'wait',
      say: `CueRunner was updated to ${news.version}.`,
      acts: [
        { label: 'See what is new', run: () => setReading(true), main: true },
        { label: 'OK', run: done }
      ]
    },
    // Read is read: closing the notes puts the note away with them.
    sheet: reading ? (
      <Sheet title={`New in CueRunner ${news.version}`} onClose={done} icon={<Ico name="check" />} tone="ok">
        <p className="rd-say-soft">Updated from {news.previous}. Everything since then.</p>
        <ReleaseList sections={news.sections} />
      </Sheet>
    ) : undefined
  }
}

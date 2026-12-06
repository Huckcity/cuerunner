import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { useOutputDevices } from '../hooks/useOutputDevices'
import { describePatchFallback } from '../../../shared/audioRouting'
import { Ico } from './icons'
import { Row, Rows, Sheet } from './page'
import { useNav } from './nav'
import type { Source } from './NoticesKit'

// What the app has to say about the show that is open: something it tried and could not do,
// sound that is not coming out where it was sent, and what it mended as the show opened.

/** The store says "workspace" where this window says "show". */
function inPlainWords(message: string): string {
  return message.replace(/\bworkspace\b/g, 'show').replace(/\bWorkspace\b/g, 'Show')
}

/** A save or an open that failed: the sentence the store was handed, until it is put away. */
export function useFailure(): Source {
  const notice = useStore(s => s.notice)
  const setNotice = useStore(s => s.setNotice)
  if (!notice) return { note: null }
  return {
    note: {
      id: `failure:${notice}`,
      rank: 'failed',
      say: inPlainWords(notice),
      acts: [{ label: 'OK', run: () => setNotice(null) }]
    }
  }
}

/**
 * Sound sent to a device that is not playing comes out of the show's own device instead:
 * heard, but maybe not where it should be. It is said the moment it happens and written to
 * the log once. The note goes when every output is back; put away, it stays away until the
 * list changes. What to do about it is in the Sound sheet, where the devices are.
 */
export function useFallback(): Source {
  const { fallbacks } = useOutputDevices()
  const appendLog = useStore(s => s.appendLog)
  const [dismissed, setDismissed] = useState('')
  const logged = useRef(new Set<string>())

  const lines = fallbacks.map(describePatchFallback)
  const key = lines.join('\n')

  useEffect(() => {
    // Each one is written to the log once, when it begins: the note can be put away and the
    // show goes on, and the log is where the night is read back.
    const fresh = lines.filter(line => !logged.current.has(line))
    for (const line of fresh) logged.current.add(line)
    for (const line of [...logged.current]) if (!lines.includes(line)) logged.current.delete(line)
    if (fresh.length > 0) appendLog(fresh.map(line => ({ level: 'error' as const, message: `Output patch fell back — ${line}` })))
    // `key` is the list itself; `lines` is rebuilt from it on every render.
  }, [key, appendLog])  // eslint-disable-line react-hooks/exhaustive-deps

  if (fallbacks.length === 0 || dismissed === key) return { note: null }
  const to = fallbacks[0].to
  const reasons = [...new Set(fallbacks.map(fallback => fallback.reason))]
  return {
    note: {
      id: `fallback:${key}`,
      rank: 'failed',
      say: fallbacks.length === 1
        ? `${fallbacks[0].patchName} is playing through ${to} instead.`
        : `${fallbacks.length} sound outputs are playing through ${to} instead.`,
      more: `${reasons.join('. ')}.`,
      acts: [
        { label: 'Open Sound', run: () => useNav.getState().openSheet('sound'), main: true },
        { label: 'OK', run: () => setDismissed(key) }
      ]
    }
  }
}

/**
 * The show's grouping was mended as it opened: cues gathered behind their group, a cue whose
 * group was not in the file put back at the top, a loop of groups undone. The mend is in this
 * session only, so the note stands until a save writes it into the file.
 */
export function useGrouping(): Source {
  const notes = useStore(s => s.loadNotes)
  const cues = useStore(s => s.cues)
  const [reading, setReading] = useState(false)

  // A load replaces the list: a second mended show must not leave the first one's rows up.
  useEffect(() => { setReading(false) }, [notes])

  if (notes.length === 0) return { note: null }
  return {
    note: {
      id: 'grouping',
      rank: 'wait',
      say: notes.length === 1 ? 'This show needed 1 repair to open.' : `This show needed ${notes.length} repairs to open.`,
      more: 'The file is unchanged until you save.',
      acts: [{ label: 'See what changed', run: () => setReading(true) }]
    },
    sheet: reading ? (
      <Sheet title="What was repaired" onClose={() => setReading(false)} icon={<Ico name="check" />}>
        <p className="rd-say-soft">
          The grouping was repaired as the show opened. The file on disk is unchanged, and saving writes the repair into it.
        </p>
        <Rows>
          {notes.map((note, index) => {
            const cue = cues.find(candidate => candidate.id === note.cueId)
            return <Row key={index}>{cue ? `${cue.number} ${cue.name}`.trim() : note.cueId}<small>{note.detail.charAt(0).toUpperCase() + note.detail.slice(1)}</small></Row>
          })}
        </Rows>
      </Sheet>
    ) : undefined
  }
}

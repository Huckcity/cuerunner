import { useEffect, useMemo, useState, type JSX } from 'react'
import { useStore } from '../store'
import type { Cue } from '../../../shared/cue'
import { describeImportRename, suggestImportRenames, type ImportRenamePlan } from '../utils/importNames'
import { Ico } from './icons'
import type { Source } from './NoticesKit'
import { Sheet } from './page'

// When several files are pulled in together and carry a repeated prefix, suffix or track
// number ("Dear Evan Hansen - 01 - Waving Through a Window"), offer to strip it in one edit.
// One click on the notice renames them all; "Review…" opens a sheet to tweak individual rows;
// one undo puts every original name back.

interface SheetProps {
  plan: ImportRenamePlan
  onClose: () => void
  onApplied?: () => void
}

/** Review and edit proposed track renames before applying them as one undoable edit. */
export function RenameTracksSheet({ plan, onClose, onApplied }: SheetProps): JSX.Element {
  const patchCues = useStore(s => s.patchCues)
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(plan.changes.map(change => [change.id, change.to]))
  )

  const pending = plan.changes
    .map(change => ({ id: change.id, from: change.from, to: (draft[change.id] ?? change.to).trim() }))
    .filter(entry => entry.to !== '' && entry.to !== entry.from)

  const apply = (): void => {
    if (pending.length === 0) return
    const patches: Record<string, Partial<Cue>> = {}
    for (const entry of pending) patches[entry.id] = { name: entry.to }
    patchCues(patches)
    onApplied?.()
    onClose()
  }

  return (
    <Sheet title="Rename tracks" onClose={onClose} icon={<Ico name="list" />}>
      <p className="rd-say-soft">{describeImportRename(plan)} Edit any name below, or keep it as it was.</p>
      <div className="rd-rn-list">
        {plan.changes.map(change => {
          const current = draft[change.id] ?? change.to
          const kept = current.trim() === change.from
          return (
            <div className="rd-rn-row" key={change.id} data-kept={kept}>
              <span className="rd-rn-from" title={change.from}>{change.from}</span>
              <div className="rd-rn-edit">
                <input
                  className="rd-rn-in"
                  type="text"
                  aria-label={`New name for ${change.from}`}
                  value={current}
                  onChange={e => setDraft(prev => ({ ...prev, [change.id]: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); apply() } }}
                />
                {kept ? (
                  <button className="rd-link rd-rn-act" type="button" onClick={() => setDraft(prev => ({ ...prev, [change.id]: change.to }))}>
                    Use suggestion
                  </button>
                ) : (
                  <button className="rd-link rd-rn-act" type="button" onClick={() => setDraft(prev => ({ ...prev, [change.id]: change.from }))}>
                    Keep
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="rd-rn-foot">
        <button className="rd-btn rd-btn-main" type="button" disabled={pending.length === 0} onClick={apply}>
          Rename {pending.length === 1 ? '1 track' : `${pending.length} tracks`}
        </button>
        <button className="rd-btn" type="button" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  )
}

/**
 * Quiet offer after a multi-file import whose names share a redundant prefix, suffix or track
 * number. Auto-clears if the cues are undone, deleted, renamed manually, or another show opens.
 */
export function useImportRename(): Source {
  const ids = useStore(s => s.importRenameIds)
  const cues = useStore(s => s.cues)
  const patchCues = useStore(s => s.patchCues)
  const clearImportRename = useStore(s => s.clearImportRename)
  const [reviewing, setReviewing] = useState(false)

  useEffect(() => { setReviewing(false) }, [ids])

  const plan = useMemo(() => {
    if (ids.length < 2) return null
    const byId = new Map(cues.map(cue => [cue.id, cue]))
    const present = ids.map(id => byId.get(id)).filter((cue): cue is Cue => cue !== undefined)
    return suggestImportRenames(present)
  }, [ids, cues])

  if (plan === null) return { note: null }

  const first = plan.changes[0]
  const applyAll = (): void => {
    const patches: Record<string, Partial<Cue>> = {}
    for (const change of plan.changes) patches[change.id] = { name: change.to }
    patchCues(patches)
    clearImportRename()
  }

  return {
    note: {
      id: `rename:${plan.changes.map(c => c.id).join(',')}`,
      rank: 'wait',
      say: describeImportRename(plan),
      more: <>“{first.from}” → <b>“{first.to}”</b></>,
      acts: [
        { label: 'Rename them', run: applyAll, main: true },
        { label: 'Keep as they are', run: clearImportRename }
      ],
      link: { label: 'Review…', run: () => setReviewing(true) }
    },
    sheet: reviewing ? (
      <RenameTracksSheet plan={plan} onClose={() => setReviewing(false)} onApplied={clearImportRename} />
    ) : undefined
  }
}

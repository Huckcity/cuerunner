import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { useStore } from '../store'
import { useModal } from '../hooks/useModal'
import { buildWorkspace } from '../utils/workspace'
import { MAIN_CUE_LIST_ID, listMembership } from '../../../shared/cueLists'
import type { Cue } from '../../../shared/cue'
import type { CueListInfo } from '../../../shared/cueLists'
import type { WorkspaceComparison } from '../../../shared/ipc/workspace'
import type { WorkspaceDiff } from '../../../shared/showfile'
import { Ico } from './icons'
import { Word } from './words'
import { showCueInOrder } from './nav'
import { fieldWord, fileName, listed, placeWord, plural, settingHome, sidesOf } from './FileSheetsWords'

// What is different between this show and a file. The file is chosen first, in the system's
// own picker; the answer is a table with the file on one side and this show on the other,
// read down the show in its own order. It is wide because it has two sides.

/** The parts of the store a comparison was made from: while they are these, it still holds. */
function stampOf(): unknown[] {
  const s = useStore.getState()
  return [s.workspaceId, s.workspaceName, s.cues, s.audioSettings, s.midiSettings, s.showSettings, s.triggerGuard, s.lighting, s.timecode, s.cueLists, s.oscPatches, s.videoOutputs, s.pictures]
}

interface CompareState {
  /** The last answer, kept so a cue can be looked at and the answer come back to. */
  kept: { comparison: WorkspaceComparison; stamp: unknown[] } | null
  busy: boolean
  error: string | null
}

const useCompare = create<CompareState>(() => ({ kept: null, busy: false, error: null }))

/** Asks which file, and compares. `first` is the ask made by opening: cancelling that one closes. */
async function choose(first: boolean): Promise<void> {
  if (useCompare.getState().busy) return
  const s = useStore.getState()
  const workspace = buildWorkspace({
    id: s.workspaceId, name: s.workspaceName, createdAt: s.workspaceCreatedAt, history: s.showHistory,
    audioSettings: s.audioSettings, midiSettings: s.midiSettings, showSettings: s.showSettings,
    triggerGuard: s.triggerGuard, lighting: s.lighting, timecode: s.timecode, videoOutputs: s.videoOutputs,
    cueLists: s.cueLists, pictures: s.pictures, oscPatches: s.oscPatches, cues: s.cues
  })
  const stamp = stampOf()
  useCompare.setState({ busy: true, error: null })
  try {
    const answer = await window.cuerunner.workspace.compare(workspace)
    if (!answer.ok) { useCompare.setState({ busy: false, error: answer.error, kept: null }); return }
    if (answer.comparison === null) {
      useCompare.setState({ busy: false })
      if (first && useStore.getState().changesTab === 'compare') useStore.getState().closeChanges()
      return
    }
    useCompare.setState({ busy: false, kept: { comparison: answer.comparison, stamp } })
  } catch (e) {
    useCompare.setState({ busy: false, error: e instanceof Error ? e.message : String(e), kept: null })
  }
}

interface Line {
  what: string
  /** The two sides, or `whole` when the difference is a structure nobody reads. */
  was?: string
  now?: string
  whole?: string
}

interface Item {
  key: string
  label: string
  /** In one of the two and not the other. */
  only?: 'file' | 'show'
  lines: Line[]
  /** A setting: its name is the whole of what it is, so it takes the room a cue's field would. */
  wide?: boolean
  title?: string
  go?: () => void
}

interface Section { title: string; items: Item[] }

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** The differences, grouped by where they are: each cue list in its own order, then each part of the show's set-up. */
function sectionsOf(diff: WorkspaceDiff, cues: readonly Cue[], lists: readonly CueListInfo[], done: () => void): Section[] {
  const index = new Map(cues.map((cue, at) => [cue.id, at]))
  const membership = listMembership(cues)
  const placed: Array<{ at: number; listId: string; item: Item }> = []
  const go = (id: string): Pick<Item, 'go' | 'title'> => index.has(id) ? { go: () => { showCueInOrder(id); done() }, title: 'Show this cue' } : {}

  for (const cue of diff.added) {
    placed.push({ at: index.get(cue.id) ?? cues.length, listId: membership.get(cue.id) ?? MAIN_CUE_LIST_ID, item: { key: cue.id, label: cue.label, only: 'show', lines: [], ...go(cue.id) } })
  }
  for (const cue of diff.removed) {
    // A cue this show does not have is read where it sat: after the cue it followed, or at the head of its group.
    const after = cue.place.after !== null && index.has(cue.place.after.id) ? cue.place.after.id : null
    const parent = cue.place.parent !== null && index.has(cue.place.parent.id) ? cue.place.parent.id : null
    const anchor = after ?? parent
    const at = after !== null ? (index.get(after) ?? 0) + 0.5 : parent !== null ? (index.get(parent) ?? 0) + 0.25 : -1
    placed.push({ at, listId: (anchor !== null ? membership.get(anchor) : undefined) ?? MAIN_CUE_LIST_ID, item: { key: cue.id, label: cue.label, only: 'file', lines: [] } })
  }
  for (const change of diff.changed) {
    const lines: Line[] = (change.fields ?? []).map(field => {
      const sides = sidesOf(field)
      return sides === null ? { what: fieldWord(field.field), whole: 'set differently' } : { what: fieldWord(field.field), ...sides }
    })
    if (change.moved) lines.push({ what: 'place', was: placeWord(change.moved.from), now: placeWord(change.moved.to) })
    placed.push({ at: index.get(change.id) ?? cues.length, listId: membership.get(change.id) ?? MAIN_CUE_LIST_ID, item: { key: change.id, label: change.label, lines, ...go(change.id) } })
  }
  placed.sort((a, b) => a.at - b.at)

  const known = new Set(lists.map(list => list.id))
  const sections: Section[] = []
  for (const list of lists) {
    const items = placed.filter(entry => (known.has(entry.listId) ? entry.listId : MAIN_CUE_LIST_ID) === list.id).map(entry => entry.item)
    if (items.length > 0) sections.push({ title: lists.length > 1 ? list.name : 'Running order', items })
  }
  // A show with no list of that id at all still shows what was found.
  if (sections.length === 0 && placed.length > 0) sections.push({ title: 'Running order', items: placed.map(entry => entry.item) })

  for (const setting of diff.settings) {
    const home = settingHome(setting.path)
    const sides = sidesOf({ field: setting.path.split('.').pop() ?? '', from: setting.from, to: setting.to })
    const item: Item = {
      key: setting.path, label: capital(home.what), wide: true, title: home.go ? 'Go to where this is set' : undefined,
      go: home.go === undefined ? undefined : () => { home.go?.(); done() },
      lines: [sides === null ? { what: '', whole: 'set differently' } : { what: '', ...sides }]
    }
    const section = sections.find(entry => entry.title === home.where)
    if (section) section.items.push(item)
    else sections.push({ title: home.where, items: [item] })
  }
  return sections
}

function Difference({ item }: { item: Item }) {
  const body = (
    <>
      <span className="rd-fs-diff-name">{item.label}</span>
      <span className="rd-fs-diff-lines">
        {item.only !== undefined && (
          <span className="rd-fs-diff-line">
            <i />
            <span>{item.only === 'file' ? <em>Only here</em> : <s>Not here</s>}</span>
            <span>{item.only === 'show' ? <em>Only here</em> : <s>Not here</s>}</span>
          </span>
        )}
        {item.lines.map((line, at) => (
          <span className="rd-fs-diff-line" key={at}>
            {item.wide !== true && <i>{line.what}</i>}
            {line.whole !== undefined
              ? <span className="rd-fs-diff-whole">{line.whole}</span>
              : <><span>{line.was}</span><span>{line.now}</span></>}
          </span>
        ))}
      </span>
      {item.go !== undefined && <Ico name="chev" />}
    </>
  )
  return item.go !== undefined
    ? <button className="rd-fs-diff" data-wide={item.wide} title={item.title} onClick={item.go}>{body}</button>
    : <div className="rd-fs-diff" data-wide={item.wide}>{body}</div>
}

export function Compare() {
  useModal()
  const close = useStore(s => s.closeChanges)
  const cues = useStore(s => s.cues)
  const lists = useStore(s => s.cueLists)
  const kept = useCompare(s => s.kept)
  const busy = useCompare(s => s.busy)
  const error = useCompare(s => s.error)

  // Choosing the file is the first thing: asked as this opens, unless the last answer still holds.
  useEffect(() => {
    const state = useCompare.getState()
    const stamp = stampOf()
    if (state.kept !== null && state.kept.stamp.every((part, at) => part === stamp[at])) return
    useCompare.setState({ kept: null, error: null })
    void choose(true)
  }, [])

  // An answer belongs to the show it was made against. The system's own File menu can open
  // another show with this up; the answer goes then, so it is never read as that show's.
  const showId = useStore(s => s.workspaceId)
  const madeFor = useRef(showId)
  useEffect(() => {
    if (madeFor.current === showId) return
    madeFor.current = showId
    useCompare.setState({ kept: null, error: null })
  }, [showId])

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation(); e.preventDefault(); close()
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [close])

  const sections = useMemo(
    () => kept === null ? [] : sectionsOf(kept.comparison.diff, cues, lists, close),
    [kept, cues, lists, close]
  )

  const diff = kept?.comparison.diff
  const other = kept === null ? '' : fileName(kept.comparison.path).replace(/\.cuerunner$/i, '')
  const cueCount = diff === undefined ? 0 : diff.added.length + diff.removed.length + diff.changed.length
  const counts = diff === undefined ? [] : [
    ...(cueCount > 0 ? [plural(cueCount, 'cue', 'cues')] : []),
    ...(diff.settings.length > 0 ? [plural(diff.settings.length, 'setting', 'settings')] : [])
  ]

  return (
    <div className="rd-veil rd-fs-veil" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
      <div className="rd-fs-compare rd-bounds" role="dialog" aria-label="Compare" data-bare={diff === undefined} aria-busy={busy}>
        <header>
          {diff === undefined ? (
            <h2>{error !== null ? 'That file could not be compared.' : busy ? 'Choose the file to compare this show with.' : 'Compare this show with a file.'}</h2>
          ) : (
            <h2>
              This show and{' '}
              <Word className="rd-tok" title="Compare with another file" onPress={() => void choose(false)}>{other}</Word>
              {diff.empty ? ' say the same thing.' : ` differ in ${listed(counts)}.`}
            </h2>
          )}
          <button className="rd-icon-btn" onClick={close} title="Close"><Ico name="x" /></button>
        </header>

        {diff === undefined && (
          <div className="rd-fs-compare-bare">
            {error !== null && <p className="rd-fs-error" role="alert">{capital(error)}{/[.!?]$/.test(error) ? '' : '.'}</p>}
            {!busy && <button className="rd-btn rd-btn-main" data-action="compare-choose" onClick={() => void choose(false)}><Ico name="folder" />{error !== null ? 'Choose another file' : 'Choose a file'}</button>}
          </div>
        )}

        {diff !== undefined && (
          <>
            <p className="rd-say-soft rd-fs-compare-sub">
              {!diff.empty && diff.unchanged > 0 && <>{plural(diff.unchanged, 'cue is', 'cues are')} the same in both. </>}
              {!diff.sameShow && <>These are two different shows, so every cue is in only one of them.</>}
            </p>
            {sections.length > 0 && (
              <div className="rd-fs-table">
                <div className="rd-fs-cols" aria-hidden="true">
                  <span /><span /><span>{other}</span><span>This show</span>
                </div>
                {sections.map(section => (
                  <section key={section.title}>
                    <h3>{section.title}</h3>
                    {section.items.map(item => <Difference key={item.key} item={item} />)}
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

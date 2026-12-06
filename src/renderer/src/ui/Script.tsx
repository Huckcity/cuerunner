import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { useStore } from '../store'
import type { Cue } from '../../../shared/cue'
import { cuesOfList } from '../../../shared/cueLists'
import { Ico } from './icons'
import { Blank, Lead, Page } from './page'
import { buildOrder, standbyPress, type Press } from './presses'
import { Pick, useWords } from './words'
import './script.css'

// The script beside the show. A press is pinned to the line it goes on by clicking that
// line; the page says which press is being placed and moves on to the next one that has no
// line yet, so pinning a show is one click a press.

const MIN_FONT_SIZE = 11
const MAX_FONT_SIZE = 28
/** How far from the end counts as still following, when there is no line to follow. */
const PIN_THRESHOLD_PX = 24

/** A cue pinned to a line, as its chip in the margin shows it. */
interface Chip {
  id: string
  number: string
  name: string
  running: boolean
}

const label = (cue: Cue): string => `${cue.number} ${cue.name}`.trim() || 'untitled'

/**
 * One line of the script. It is memoised because a script is up to ten thousand of them,
 * and a click changes two.
 */
const Line = memo(function Line({ line, text, chips, current, running, placingId }: {
  line: number
  text: string
  chips: Chip[] | undefined
  current: boolean
  running: boolean
  placingId: string | null
}) {
  return (
    <div className="rd-sc-line" data-line={line} data-current={current || undefined} data-running={running || undefined} data-pinned={chips !== undefined || undefined}>
      <span className="rd-sc-no">{line}</span>
      <span className="rd-sc-text">{text === '' ? ' ' : text}</span>
      {chips !== undefined && (
        <span className="rd-sc-chips">
          {chips.map(chip => (
            <span className="rd-sc-chip" key={chip.id} data-on={chip.id === placingId || undefined} data-running={chip.running || undefined}>
              <button data-chip={chip.id} title="Stand on this press">
                <b>{chip.number}</b>{chip.name}
              </button>
              <button className="rd-sc-unpin" data-unpin={chip.id} title="Take it off this line"><Ico name="x" /></button>
            </span>
          ))}
        </span>
      )}
    </div>
  )
})

export function Script() {
  const script = useStore(s => s.showSettings.script)
  const cues = useStore(s => s.cues)
  const activeListId = useStore(s => s.activeListId)
  const selectedId = useStore(s => s.selectedId)
  const running = useStore(s => s.running)
  const select = useStore(s => s.select)
  const updateCue = useStore(s => s.updateCue)
  const updateCues = useStore(s => s.updateCues)
  const updateScriptSettings = useStore(s => s.updateScriptSettings)

  const [lines, setLines] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const [following, setFollowing] = useState(true)
  /** A different script was chosen while pins were standing: they were made for the last one. */
  const [replaced, setReplaced] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const words = useWords(script.path)

  const path = script.path

  // One read per document, and again when asked. The lines are cleared first so a second
  // script never shows under the first one's name, and an answer that arrives after the
  // path has moved on is dropped.
  useEffect(() => {
    setLines(null)
    setError(null)
    if (path === '') return
    let cancelled = false
    window.cuerunner.script
      .readDocument(path, useStore.getState().workspacePath)
      .then(document => {
        if (cancelled) return
        if (document.ok) setLines(document.lines)
        else setError(document.error)
      })
      .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { cancelled = true }
  }, [path, nonce])

  const order = useMemo(() => buildOrder(cuesOfList(cues, activeListId)), [cues, activeListId])
  const pinned = useMemo(() => cues.filter(cue => cue.scriptLine != null), [cues])
  const placing: Press | null = standbyPress(order, selectedId)
  const placingLine = placing?.head.scriptLine ?? null
  const pinnedPresses = order.presses.filter(press => press.head.scriptLine != null).length

  const chips = useMemo(() => {
    const byLine = new Map<number, Chip[]>()
    for (const cue of pinned) {
      const chip: Chip = { id: cue.id, number: cue.number, name: cue.name, running: running.has(cue.id) }
      const at = byLine.get(cue.scriptLine as number)
      if (at) at.push(chip)
      else byLine.set(cue.scriptLine as number, [chip])
    }
    return byLine
  }, [pinned, running])

  const lost = lines === null ? [] : pinned.filter(cue => (cue.scriptLine as number) > lines.length)

  const choose = async (): Promise<void> => {
    const picked = await window.cuerunner.script.pickFile()
    if (!picked) return
    if (picked === path) { setNonce(value => value + 1); return }
    if (path !== '' && useStore.getState().cues.some(cue => cue.scriptLine != null)) setReplaced(true)
    updateScriptSettings({ path: picked })
  }
  const unpin = (ids: string[]): void => { if (ids.length > 0) updateCues(ids, { scriptLine: null }) }
  const stepFont = (delta: number): void => {
    const next = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, script.fontSize + delta))
    if (next !== script.fontSize) updateScriptSettings({ fontSize: next })
  }

  // Following keeps the line of the press about to go a third of the way down the page,
  // with what leads up to it above and what follows below.
  useEffect(() => {
    const el = scroller.current
    if (!following || placingLine === null || el === null || lines === null) return
    const line = el.querySelector(`[data-line="${placingLine}"]`)
    if (!(line instanceof HTMLElement)) return
    const settle = (): void => {
      const top = line.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
      el.scrollTop = Math.max(0, top - el.clientHeight / 3)
    }
    settle()
    // Lines far off the page are measured only once they come near it, so the first jump
    // can land a little off; the second lands on the line.
    const frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
  }, [following, placingLine, lines])

  const onScroll = (): void => {
    const el = scroller.current
    if (el === null) return
    const line = placingLine === null ? null : el.querySelector(`[data-line="${placingLine}"]`)
    if (line instanceof HTMLElement) {
      const box = el.getBoundingClientRect()
      const rect = line.getBoundingClientRect()
      setFollowing(rect.bottom > box.top && rect.top < box.bottom)
      return
    }
    setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < PIN_THRESHOLD_PX || el.scrollTop === 0)
  }

  // One listener for every line. A click on a chip stands on its press; a click anywhere
  // else on a line puts the press being placed there, and moves on to the next press that
  // has no line. Clicking the line it is already on takes it off again.
  const placingRef = useRef(placing)
  placingRef.current = placing
  const orderRef = useRef(order)
  orderRef.current = order
  const onLines = useCallback((e: MouseEvent<HTMLDivElement>): void => {
    const target = e.target as HTMLElement
    const off = target.closest<HTMLElement>('[data-unpin]')
    if (off) { updateCue(off.dataset.unpin as string, { scriptLine: null }); return }
    const chip = target.closest<HTMLElement>('[data-chip]')
    if (chip) { select(chip.dataset.chip as string); return }
    const row = target.closest<HTMLElement>('[data-line]')
    const press = placingRef.current
    if (!row || press === null) return
    if (window.getSelection()?.toString()) return
    const line = Number(row.dataset.line)
    if (press.head.scriptLine === line) { updateCue(press.id, { scriptLine: null }); return }
    updateCue(press.id, { scriptLine: line })
    const presses = orderRef.current.presses
    const at = presses.indexOf(press)
    const next = presses.slice(at + 1).find(candidate => candidate.head.scriptLine == null)
    if (next) select(next.id)
  }, [select, updateCue])

  if (path === '') {
    return (
      <Page name="script">
        <Blank title="Put the script beside the show" icon={<Ico name="book" />}>
          <p>Each press is pinned to its line, and the page follows along as you run.</p>
          <button className="rd-btn rd-btn-main" onClick={() => { void choose() }}>Choose the script…</button>
        </Blank>
      </Page>
    )
  }

  const name = path.split(/[\\/]/).pop() || path
  const fileWord = words.tok('file', name, (
    <Pick
      value="" options={[
        { value: 'another', label: 'Choose another…' },
        { value: 'again', label: 'Read it again' },
        { value: 'away', label: 'Take it away' }
      ]}
      onChange={action => {
        words.setOpen(null)
        if (action === 'another') void choose()
        else if (action === 'again') setNonce(value => value + 1)
        else { setReplaced(false); updateScriptSettings({ path: '' }) }
      }}
    />
  ))

  if (error !== null) {
    return (
      <Page name="script">
        <Lead level="broken">{fileWord} could not be opened.</Lead>
        <p className="rd-say-soft rd-sc-error">{error}</p>
        <div><button className="rd-btn rd-btn-main" onClick={() => { void choose() }}>Choose another…</button></div>
      </Page>
    )
  }

  const total = order.presses.length
  return (
    <div className="rd-sc rd-bounds" style={{ '--rd-sc-size': `${script.fontSize}px`, '--rd-sc-placing': JSON.stringify(placing ? label(placing.head) : '') } as CSSProperties}>
      <div className="rd-sc-head">
        <Lead aside={(
          <>
            <button className="rd-icon-btn rd-sc-font" onClick={() => stepFont(-1)} disabled={script.fontSize <= MIN_FONT_SIZE} title="Smaller text">A−</button>
            <button className="rd-icon-btn rd-sc-font" onClick={() => stepFont(1)} disabled={script.fontSize >= MAX_FONT_SIZE} title="Larger text">A+</button>
          </>
        )}>
          {fileWord}{total === 0 ? '.' : pinnedPresses === total ? `, with every press pinned.` : `, with ${pinnedPresses} of ${total} presses pinned.`}
        </Lead>
        {replaced && pinned.length > 0 && (
          <div className="rd-sc-note">
            <Ico name="warn" /><span>The pins were made for the last script.</span>
            <button className="rd-btn" onClick={() => setReplaced(false)}>Keep the pins</button>
            <button className="rd-btn" onClick={() => { unpin(pinned.map(cue => cue.id)); setReplaced(false) }}>Unpin everything</button>
          </div>
        )}
        {lost.length > 0 && (
          <div className="rd-sc-note">
            <Ico name="warn" />
            <span>{lost.length === 1 ? `${label(lost[0])} is pinned past the end of the script.` : `${lost.length} pins point past the end of the script.`}</span>
            <button className="rd-btn" onClick={() => unpin(lost.map(cue => cue.id))}>{lost.length === 1 ? 'Unpin it' : 'Unpin them'}</button>
          </div>
        )}
      </div>

      <div className="rd-sc-body">
        <div className="rd-sc-paper">
          <div className="rd-sc-placing" data-idle={placing === null}>
            {placing === null ? (
              <span>Add something to the running order, then pin it here.</span>
            ) : placingLine === null ? (
              <span>Click the line where <b>{label(placing.head)}</b> goes.</span>
            ) : (
              <>
                <span><b>{label(placing.head)}</b> is on line {placingLine}. Click another line to move it.</span>
                <button className="rd-link" onClick={() => updateCue(placing.id, { scriptLine: null })}>Unpin</button>
              </>
            )}
          </div>
          <div className="rd-sc-lines" ref={scroller} onScroll={onScroll} onClick={onLines} data-placing={placing !== null}>
            {lines === null ? (
              <p className="rd-sc-wait">Reading…</p>
            ) : lines.length === 0 ? (
              <p className="rd-sc-wait">This file is empty.</p>
            ) : lines.map((text, index) => (
              <Line
                key={index} line={index + 1} text={text} chips={chips.get(index + 1)}
                current={index + 1 === placingLine} running={chips.get(index + 1)?.some(chip => chip.running) === true}
                placingId={placing?.id ?? null}
              />
            ))}
          </div>
          {!following && placingLine !== null && (
            <button className="rd-sc-follow" onClick={() => setFollowing(true)}><Ico name="dn" />Follow</button>
          )}
        </div>

        <aside className="rd-sc-list" aria-label="Presses">
          {order.rows.map(row => row.kind === 'section' ? (
            <h4 key={row.cue.id}>{row.cue.name}</h4>
          ) : (
            <button
              key={row.press.id} data-on={placing?.id === row.press.id} data-pinned={row.press.head.scriptLine != null}
              onClick={() => { select(row.press.id); setFollowing(true) }}
            >
              <i>{row.press.head.scriptLine != null && <Ico name="pin" />}</i>
              <b>{row.press.head.number}</b>
              <span>{row.press.head.name || 'untitled'}</span>
              {row.press.head.scriptLine != null && <em>{row.press.head.scriptLine}</em>}
            </button>
          ))}
          {total === 0 && <p>Nothing in the running order yet.</p>}
        </aside>
      </div>
    </div>
  )
}

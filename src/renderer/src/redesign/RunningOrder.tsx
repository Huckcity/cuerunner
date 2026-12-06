import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { useStore, type RunningCue } from '../store'
import type { AudioCue, Cue, CueType, FadeCue } from '../../../shared/cue'
import { actedOnIds, STOP_ALL, stopTargetIds, stopTargetsPatch } from '../../../shared/cueTargets'
import { newListName } from '../../../shared/cueLists'
import { isPlayableAudioFile } from '../../../shared/media'
import { isMidiFileName } from '../../../shared/midiFile'
import { isVisualCue } from '../../../shared/visual'
import { CueIcon } from '../utils/cueIcons'
import { CUE_COLOR_VAR } from '../utils/cueColors'
import { cueNameFromFile } from '../utils/cueDefaults'
import { addMidiFileCuesFromFiles } from '../utils/midiFileDrop'
import { audioEngine } from '../engine/audioEngineClient'
import { openDemoWorkspace } from '../hooks/useWorkspace'
import { openQLabImport } from '../components/qlab/qlabImport'
import { refusedDropNotice } from '../components/cue-list/CueList'
import { Ico } from './icons'
import { useMenuKeys } from './keys'
import { MiniWave } from './MiniWave'
import { firstLine, shortTime, TYPE_LABEL, type LaneMark, type Order, type Press, type Thing } from './presses'

const PRESS_DRAG = 'application/x-rd-press'

const ADD_FIRST: CueType[] = ['fade', 'stop', 'wait', 'group', 'memo']
const ADD_MORE: CueType[] = [
  'light', 'mic', 'scene', 'video', 'image', 'text', 'camera', 'input', 'devamp',
  'midi', 'midiFile', 'osc', 'network', 'script', 'msc', 'timecode', 'control'
]

/** Adds a cue after the selection; a fade made on a sound is a fade of that sound. */
/**
 * The number a cue gets when it is put in part-way down the show: one that sits between its
 * neighbours, the way a cue added late is written into a prompt book (14.5 between 14 and
 * 15, 8.3 after 8.2). Undefined at the end of the show, or where the neighbours' numbers are
 * not numbers, and the app's own next number stands.
 */
export function numberAfter(cues: Cue[], afterId: string | null): string | undefined {
  const at = afterId === null ? -1 : cues.findIndex(cue => cue.id === afterId)
  if (at < 0) return undefined
  // Past the cue's whole subtree, which is where the new cue lands.
  let end = at
  const inside = new Set([cues[at].id])
  while (end + 1 < cues.length && cues[end + 1].parentId !== null && inside.has(cues[end + 1].parentId as string)) {
    end++
    inside.add(cues[end].id)
  }
  const value = (cue: Cue): number | null => /^\d+(\.\d+)?$/.test(cue.number.trim()) ? Number(cue.number) : null
  let before: number | null = null
  let places = 0
  for (let index = end; index >= 0 && before === null; index--) {
    before = value(cues[index])
    if (before !== null) places = (cues[index].number.split('.')[1] ?? '').length
  }
  let after: number | null = null
  for (let index = end + 1; index < cues.length && after === null; index++) after = value(cues[index])
  // Before the first numbered cue: half of it, so 1 is still 1.
  if (before === null && after !== null && after > 0) before = 0
  if (before === null || after === null || after <= before) return undefined
  const step = places === 0 ? 0.5 : 10 ** -places
  const wanted = before + step < after - 1e-9 ? before + step : (before + after) / 2
  const number = String(Math.round(wanted * 1000) / 1000)
  return cues.some(cue => cue.number === number) ? undefined : number
}

export function addCueAfterSelection(type: CueType): void {
  const { cues, selectedId, addCue } = useStore.getState()
  // A heading is a place in the list and has no number of its own.
  const between = type === 'memo' ? '' : numberAfter(cues, selectedId)
  const numbered: Partial<Cue> = between === undefined ? {} : { number: between }
  const target = (type === 'fade' || type === 'stop') && selectedId
    ? cues.find(cue => cue.id === selectedId && (cue.type === 'audio' || cue.type === 'light' || isVisualCue(cue)))
    : undefined
  if (target === undefined) { addCue(type, selectedId ?? undefined, numbered); return }
  if (type === 'stop') {
    addCue(type, selectedId ?? undefined, { ...numbered, name: `Stop ${target.name}`, ...stopTargetsPatch([target.id]) } as Partial<Cue>)
    return
  }
  const silentPicture = target.type === 'image' || target.type === 'text'
  addCue(type, selectedId ?? undefined, {
    ...numbered,
    name: `Fade ${target.name}`,
    targetCueIds: [target.id],
    ...(silentPicture ? { fadeProperty: 'opacity' as const } : {})
  } as Partial<Cue>)
}

export async function addSoundFromPicker(): Promise<void> {
  const filePath = await audioEngine.pickFile()
  if (!filePath) return
  const { addAudioCuesFromFiles, selectedId } = useStore.getState()
  addAudioCuesFromFiles([{ filePath, name: cueNameFromFile(filePath) }], selectedId ?? undefined)
}

function addDroppedFiles(files: File[]): void {
  const sounds = files.filter(file => isPlayableAudioFile(file.name)).map(file => {
    const filePath = window.cuerunner.getPathForFile(file)
    return { filePath, name: cueNameFromFile(filePath) }
  })
  const state = useStore.getState()
  if (sounds.length > 0) state.addAudioCuesFromFiles(sounds, state.selectedId ?? undefined)
  const midi = files.filter(file => isMidiFileName(file.name)).map(file => window.cuerunner.getPathForFile(file))
  if (midi.length > 0) addMidiFileCuesFromFiles(midi, useStore.getState().selectedId ?? undefined)
  const refused = files.filter(file => !isPlayableAudioFile(file.name) && !isMidiFileName(file.name)).map(file => file.name)
  if (refused.length > 0) useStore.getState().setNotice(refusedDropNotice(refused))
}

/** Moves a press, whole, to sit in front of another (or to the end). */
function movePress(press: Press, before: Press | null): void {
  for (const cue of press.chain) {
    const { cues, moveCue } = useStore.getState()
    const from = cues.findIndex(entry => entry.id === cue.id)
    const to = before === null ? cues.length : cues.findIndex(entry => entry.id === before.id)
    if (from < 0 || to < 0) return
    moveCue(from, to, null)
  }
}

function Lanes({ marks }: { marks: Array<{ mark: LaneMark; colour: number } | null> }) {
  return (
    <div className="rd-lanes">
      {marks.map((entry, lane) => <i key={lane} data-mark={entry?.mark} data-c={entry?.colour} />)}
    </div>
  )
}

function names(ids: string[], byId: Map<string, Cue>): string {
  const found = ids.map(id => byId.get(id)?.name || 'untitled')
  if (found.length <= 2) return found.join(', ')
  return `${found.slice(0, 2).join(', ')} +${found.length - 2}`
}

/** One thing a press does, in as few marks as say it. */
export function ThingLine({ thing, order, byId, solo }: { thing: Thing; order: Order; byId: Map<string, Cue>; solo: boolean }) {
  const cue = thing.cue
  const own = order.threadOf.get(cue.id)
  const actedIds = cue.type === 'fade' || cue.type === 'stop' || cue.type === 'devamp' ? actedOnIds(cue) : []
  const acted = actedIds.map(id => order.threadOf.get(id)).find(thread => thread !== undefined)
  const everything = cue.type === 'stop' && stopTargetIds(cue) === STOP_ALL
  const dot = own ?? acted

  let words: string
  if (cue.type === 'fade') {
    const fade = cue as FadeCue
    const target = actedIds.length > 0 ? names(actedIds, byId) : 'nothing chosen'
    words = fade.targetValue > 0 && fade.fadeProperty === 'volume' ? `${target} to ${Math.round(fade.targetValue * 100)}%` : target
  } else if (cue.type === 'stop') {
    words = everything ? 'everything' : actedIds.length > 0 ? names(actedIds, byId) : 'nothing chosen'
  } else if (cue.type === 'devamp') {
    words = actedIds.length > 0 ? names(actedIds, byId) : 'nothing chosen'
  } else {
    words = solo ? (cue.type === 'audio' ? '' : TYPE_LABEL[cue.type]) : cue.name || 'untitled'
  }

  const audio = cue.type === 'audio' ? cue as AudioCue : null
  const length = cue.type === 'stop' ? ((cue as { fadeOut: boolean }).fadeOut ? (cue as { fadeOutDuration: number }).fadeOutDuration : 0) : thing.lengthMs
  return (
    <div className="rd-thing" data-type={cue.type} data-disarmed={!cue.isArmed}>
      <CueIcon type={cue.type} className="rd-thing-icon" />
      <span className="rd-thing-words">
        {dot !== undefined && <i className="rd-dot" data-c={dot.colour} />}
        {words}
      </span>
      {audio !== null && audio.filePath !== ''
        ? <MiniWave filePath={audio.filePath} className="rd-thing-wave" />
        : <span />}
      <span className="rd-thing-time">
        {length === null ? <Ico name="loop" /> : shortTime(length)}
      </span>
    </div>
  )
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]

/** An open press: its things on its own clock, each one a bar that can be slid in time. */
function PressTimeline({ press, order, selectedId }: { press: Press; order: Order; selectedId: string | null }) {
  const select = useStore(s => s.select)
  const updateCue = useStore(s => s.updateCue)
  const tracksRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; startX: number; ms: number } | null>(null)

  const totalMs = Math.max(4000, press.lengthMs) * (press.openEnded ? 1.3 : 1.06)
  const step = STEPS.find(seconds => totalMs / 1000 / seconds <= 6) ?? 3600
  const ticks = Array.from({ length: Math.floor(totalMs / 1000 / step) + 1 }, (_, i) => i * step)

  let lastEnd = 0
  const placed = press.things.map(thing => {
    const start = thing.startMs ?? lastEnd
    if (thing.lengthMs !== null) lastEnd = Math.max(lastEnd, start + thing.lengthMs)
    return { thing, start, floating: thing.startMs === null }
  })

  const msPerPx = (): number => {
    const width = tracksRef.current?.querySelector('.rd-tl-track')?.getBoundingClientRect().width ?? 0
    return width > 0 ? totalMs / width : 0
  }
  const grab = (e: PointerEvent<HTMLDivElement>, thing: Thing): void => {
    select(thing.cue.id)
    if (thing.startMs === null) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: thing.cue.id, startX: e.clientX, ms: 0 })
  }
  const slide = (e: PointerEvent<HTMLDivElement>): void => {
    if (drag === null) return
    setDrag({ ...drag, ms: Math.round(((e.clientX - drag.startX) * msPerPx()) / 100) * 100 })
  }
  const drop = (thing: Thing): void => {
    if (drag === null) return
    const moved = drag.ms
    setDrag(null)
    if (moved === 0) return
    const cue = thing.cue
    if (thing.group?.mode === 'timeline') updateCue(cue.id, { timelineOffset: Math.max(0, cue.timelineOffset + moved) })
    else updateCue(cue.id, { preWait: Math.max(0, cue.preWait + moved) })
  }

  return (
    <div className="rd-tl" ref={tracksRef} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
      <div className="rd-tl-ruler">
        <span />
        <div>
          {ticks.map(seconds => (
            <i key={seconds} style={{ left: `${(seconds * 1000 / totalMs) * 100}%` }}>{shortTime(seconds * 1000) || '0'}</i>
          ))}
        </div>
      </div>
      {placed.map(({ thing, start, floating }) => {
        const cue = thing.cue
        const shift = drag?.id === cue.id ? drag.ms : 0
        const left = Math.max(0, ((start + shift) / totalMs) * 100)
        const width = thing.lengthMs === null ? 100 - left : Math.max(1.2, (thing.lengthMs / totalMs) * 100)
        const thread = order.threadOf.get(cue.id)
        return (
          <div className="rd-tl-row" key={cue.id} data-sel={cue.id === selectedId}>
            <button className="rd-tl-name" onClick={() => select(cue.id)}>
              <CueIcon type={cue.type} className="rd-thing-icon" />
              <span>{cue.name || TYPE_LABEL[cue.type]}</span>
            </button>
            <div className="rd-tl-track">
              <div
                className="rd-tl-clip"
                data-type={cue.type}
                data-open={thing.lengthMs === null}
                data-floating={floating}
                data-c={thread?.colour}
                data-dragging={drag?.id === cue.id}
                style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
                onPointerDown={e => grab(e, thing)}
                onPointerMove={slide}
                onPointerUp={() => drop(thing)}
                onPointerCancel={() => setDrag(null)}
                title={floating ? 'Starts when the one before it ends' : 'Drag sideways to change when it starts'}
              >
                {cue.type === 'audio' && (cue as AudioCue).filePath !== ''
                  ? <MiniWave filePath={(cue as AudioCue).filePath} bars={Math.max(12, Math.round(width * 1.2))} />
                  : null}
                {thing.lengthMs === null && <Ico name="loop" />}
              </div>
              {drag?.id === cue.id && drag.ms !== 0 && (
                <span className="rd-tl-readout" style={{ left: `${left}%` }}>{shortTime(Math.max(0, start + shift)) || '0s'}</span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function AddMenu() {
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setMore(false) }
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  useMenuKeys(open, () => { setOpen(false); setMore(false) }, ref)
  const add = (type: CueType): void => { addCueAfterSelection(type); setOpen(false); setMore(false) }
  const item = (type: CueType) => (
    <button key={type} onClick={() => add(type)}>
      <CueIcon type={type} className="rd-thing-icon" />{TYPE_LABEL[type]}
    </button>
  )
  return (
    <div className="rd-add" ref={ref}>
      <button className="rd-btn rd-btn-main" onClick={() => setOpen(value => !value)} aria-expanded={open}>
        <Ico name="plus" />Add
      </button>
      {open && (
        <div className="rd-menu" data-wide={more}>
          <button onClick={() => { setOpen(false); void addSoundFromPicker() }}>
            <CueIcon type="audio" className="rd-thing-icon" />Sound
          </button>
          {ADD_FIRST.map(item)}
          {more ? ADD_MORE.map(item) : (
            <button className="rd-menu-more" onClick={() => setMore(true)}><Ico name="more" />More</button>
          )}
          {more && (
            <button className="rd-menu-list" title="A second list beside this one: a wall of sound effects, a pre-show loop"
              onClick={() => { const state = useStore.getState(); state.addCueList(newListName(state.cueLists, 'List')); setOpen(false); setMore(false) }}>
              <Ico name="list" />Another list
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function FirstRun() {
  return (
    <div className="rd-first">
      <div className="rd-first-well">
        <div className="rd-first-files" aria-hidden="true">
          <span><CueIcon type="audio" />walk-in.mp3</span>
          <span><CueIcon type="audio" />doorbell.wav</span>
          <span><CueIcon type="audio" />thunder.wav</span>
        </div>
        <h2>Drop your sound files here</h2>
        <p>Each one becomes a cue. Space plays the next.</p>
      </div>
      <div className="rd-first-or">
        <button className="rd-btn rd-btn-main" onClick={() => { void addSoundFromPicker() }}>Choose a file</button>
        <button className="rd-btn" onClick={() => { void openDemoWorkspace() }}>Open the demo show</button>
        <button className="rd-btn" onClick={openQLabImport}>Bring in a QLab show</button>
      </div>
    </div>
  )
}

interface Props {
  order: Order
}

/**
 * The running order: one row per press of GO. A sound that plays on past its press is a
 * line down the margin to the press that takes it away.
 */
export function RunningOrder({ order }: Props) {
  const cues = useStore(s => s.cues)
  const selectedId = useStore(s => s.selectedId)
  const selectedIds = useStore(s => s.selectedIds)
  const running = useStore(s => s.running)
  const select = useStore(s => s.select)
  const removeCues = useStore(s => s.removeCues)
  const duplicateCues = useStore(s => s.duplicateCues)
  const updateCue = useStore(s => s.updateCue)

  const [filesOver, setFilesOver] = useState(false)
  const [dropBefore, setDropBefore] = useState<string | 'end' | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const heldInTimeline = useRef(false)
  const overCount = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const byId = new Map(cues.map(cue => [cue.id, cue]))

  const selectedPress = order.presses.find(press =>
    press.id === selectedId || press.chain.some(cue => cue.id === selectedId) || press.things.some(thing => thing.cue.id === selectedId)
  ) ?? null

  // The row the hand is on stays on screen: GO moves it, and so do the arrow keys.
  useEffect(() => {
    if (selectedPress === null) return
    scrollRef.current?.querySelector(`[data-press="${selectedPress.id}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedPress?.id])

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (useStore.getState().modals > 0) return
    const el = e.target as HTMLElement
    if ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return
    // An open menu has the keys while it is up, and Enter on a button presses that button:
    // neither is a key for the running order.
    if (el.closest('.rd-menu') !== null) return
    const onControl = el.closest('button, a, [role="button"]') !== null
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()
    const at = selectedPress === null ? -1 : order.presses.indexOf(selectedPress)
    if (e.key === 'ArrowDown' && at < order.presses.length - 1) { e.preventDefault(); select(order.presses[at + 1].id) }
    else if (e.key === 'ArrowUp' && at > 0) { e.preventDefault(); select(order.presses[at - 1].id) }
    else if (e.key === 'Delete' || (key === 'backspace' && mod)) { if (selectedIds.length > 0) removeCues(selectedIds) }
    else if (key === 'd' && mod) { e.preventDefault(); if (selectedIds.length > 0) duplicateCues(selectedIds) }
    else if (e.key === 'Enter' && selectedId !== null && !onControl) { e.preventDefault(); setRenaming(selectedPress?.id ?? null) }
  }, [order, selectedPress, selectedId, selectedIds, select, removeCues, duplicateCues])

  const hasFiles = (e: DragEvent): boolean => e.dataTransfer.types.includes('Files')
  const onDragEnter = (e: DragEvent): void => {
    if (!hasFiles(e)) return
    e.preventDefault()
    overCount.current++
    setFilesOver(true)
  }
  const onDragLeave = (e: DragEvent): void => {
    if (!hasFiles(e)) return
    overCount.current = Math.max(0, overCount.current - 1)
    if (overCount.current === 0) setFilesOver(false)
  }
  const onDragOver = (e: DragEvent): void => {
    if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; return }
    if (e.dataTransfer.types.includes(PRESS_DRAG)) { e.preventDefault(); setDropBefore('end') }
  }
  const onDrop = (e: DragEvent): void => {
    if (hasFiles(e)) {
      e.preventDefault()
      overCount.current = 0
      setFilesOver(false)
      addDroppedFiles(Array.from(e.dataTransfer.files))
      return
    }
    const id = e.dataTransfer.getData(PRESS_DRAG)
    const moved = order.presses.find(press => press.id === id)
    const before = dropBefore === 'end' || dropBefore === null ? null : order.presses.find(press => press.id === dropBefore) ?? null
    setDropBefore(null)
    if (moved && moved !== before) { e.preventDefault(); movePress(moved, before) }
  }

  if (cues.length === 0) {
    return (
      <div className="rd-order" data-empty="true" data-files-over={filesOver}
        onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop}>
        <FirstRun />
      </div>
    )
  }

  const totalMs = order.presses.reduce((sum, press) => sum + press.lengthMs, 0)

  return (
    <div
      className="rd-order"
      data-files-over={filesOver}
      style={{ ['--rd-lanes' as string]: Math.max(1, order.laneCount) }}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <header className="rd-order-head">
        <AddMenu />
        <span className="rd-order-count" title="Presses of GO, and the sound in them end to end">
          {order.presses.length} × GO{totalMs > 0 ? `  ${shortTime(totalMs)}` : ''}
        </span>
      </header>
      <div className="rd-order-rows" ref={scrollRef}>
        {order.rows.map(row => {
          const marks = order.lanes[row.index]
          if (row.kind === 'section') {
            return (
              <div className="rd-section" key={row.cue.id} data-sel={row.cue.id === selectedId} onClick={() => select(row.cue.id)}>
                <Lanes marks={marks} />
                <h3>{row.cue.name || 'Heading'}</h3>
              </div>
            )
          }
          const press = row.press
          const head = press.head
          const isSel = selectedPress === press
          const open = isSel && press.things.length > 1
          const live = press.chain.some(cue => running.has(cue.id)) || press.things.some(thing => running.has(thing.cue.id))
          const note = firstLine(head.notes)
          const shown = press.things.slice(0, 8)
          return (
            <div
              className="rd-press"
              key={press.id}
              data-press={press.id}
              data-sel={isSel}
              data-open={open}
              data-live={live}
              data-disarmed={!head.isArmed}
              data-drop={dropBefore === press.id}
              draggable={renaming !== press.id}
              // A hold that begins on the press's timeline slides a bar; it never picks the press up.
              onPointerDownCapture={e => { heldInTimeline.current = (e.target as Element).closest('.rd-tl') !== null }}
              onDragStart={e => {
                if (heldInTimeline.current) { e.preventDefault(); return }
                e.dataTransfer.setData(PRESS_DRAG, press.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={e => {
                if (!e.dataTransfer.types.includes(PRESS_DRAG)) return
                e.preventDefault()
                e.stopPropagation()
                setDropBefore(press.id)
              }}
              onDragEnd={() => setDropBefore(null)}
              onClick={() => select(press.id)}
              onDoubleClick={() => setRenaming(press.id)}
            >
              <Lanes marks={marks} />
              <div className="rd-num" data-long={head.number.length > 5 ? 'very' : head.number.length > 3 ? 'yes' : undefined} title={head.number} style={{ ['--rd-tab' as string]: CUE_COLOR_VAR[head.colorLabel] }}>{head.number}</div>
              <div className="rd-what">
                {renaming === press.id ? (
                  <input
                    className="rd-rename"
                    defaultValue={head.name}
                    autoFocus
                    onFocus={e => e.currentTarget.select()}
                    onClick={e => e.stopPropagation()}
                    onBlur={e => { updateCue(head.id, { name: e.currentTarget.value }); setRenaming(null) }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                      if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) }
                    }}
                  />
                ) : (
                  <div className="rd-title">{head.name || 'untitled'}</div>
                )}
                {note !== '' && <div className="rd-note">{note}</div>}
              </div>
              <div className="rd-does">
                {open ? (
                  <div className="rd-thing rd-thing-sum">
                    <span />
                    <span className="rd-thing-words">{press.things.length} things</span>
                    <span />
                    <span className="rd-thing-time">{press.openEnded ? <Ico name="loop" /> : shortTime(press.lengthMs)}</span>
                  </div>
                ) : press.things.length === 1 ? (
                  <ThingLine thing={press.things[0]} order={order} byId={byId} solo={press.things[0].cue.id === head.id} />
                ) : press.things.length === 0 ? (
                  <div className="rd-thing rd-thing-sum"><CueIcon type={head.type} className="rd-thing-icon" /><span className="rd-thing-words">empty</span><span /><span /></div>
                ) : (
                  // Several things in one press: a mark for each. Their names are one click away,
                  // on the press's own timeline.
                  <div className="rd-thing rd-strip">
                    <span className="rd-strip-marks">
                      {shown.map(thing => {
                        const thread = order.threadOf.get(thing.cue.id)
                        return (
                          <span key={thing.cue.id} title={thing.cue.name || TYPE_LABEL[thing.cue.type]} data-c={thread?.colour} data-disarmed={!thing.cue.isArmed}>
                            <CueIcon type={thing.cue.type} className="rd-thing-icon" />
                          </span>
                        )
                      })}
                      {press.things.length > shown.length && <b>+{press.things.length - shown.length}</b>}
                    </span>
                    <span className="rd-thing-time">{press.openEnded ? <Ico name="loop" /> : shortTime(press.lengthMs)}</span>
                  </div>
                )}
              </div>
              {open && <PressTimeline press={press} order={order} selectedId={selectedId} />}
            </div>
          )
        })}
        <div className="rd-order-end" data-drop={dropBefore === 'end'} />
      </div>
      {filesOver && <div className="rd-dropveil">Drop to add</div>}
    </div>
  )
}

export function runningIn(press: Press, running: Map<string, RunningCue>): boolean {
  return press.chain.some(cue => running.has(cue.id)) || press.things.some(thing => running.has(thing.cue.id))
}

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { useStore, type CueRunResult, type RunningCue } from '../store'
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
import { clipboardBeside, clipboardHandlers } from '../hooks/useCueClipboard'
import { Fires } from './Fires'
import { openQLabImport } from '../store/qlabImport'
import { refusedDropNotice } from '../utils/droppedFiles'
import { Ico } from './icons'
import { useMenuKeys } from './keys'
import { MiniWave } from './MiniWave'
import { firstLine, shortTime, standbyPress, TYPE_LABEL, type LaneMark, type Order, type Press, type Thing } from './presses'
import { canLand, carried, carry, isMove, moveCues, pickUpCue, placeOf, PRESS_DRAG, type Spot } from './moves'
import { PressTimeline } from './PressTimeline'

const ADD_FIRST: CueType[] = ['fade', 'stop', 'wait', 'group', 'memo']
const ADD_MORE: CueType[] = [
  'light', 'eos', 'mic', 'scene', 'video', 'image', 'text', 'camera', 'input', 'devamp',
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
  const filePaths = await audioEngine.pickFiles()
  if (filePaths.length === 0) return
  const { addAudioCuesFromFiles, selectedId } = useStore.getState()
  addAudioCuesFromFiles(filePaths.map(filePath => ({ filePath, name: cueNameFromFile(filePath) })), selectedId ?? undefined)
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

/**
 * Moves presses, whole and in the order given, to sit in front of another (or at the end).
 * The store moves one cue at a time; a drag is one thing the hand did, so however many cues
 * went with it (a press that runs on into the next, several rows held) it is one step to undo.
 */
export function movePresses(going: Press[], before: Press | null): void {
  moveCues(going.flatMap(press => press.chain.map(cue => cue.id)), { parentId: null, beforeId: before?.id ?? null })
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
  // A mic scene cue's name is the operator's; which scene it sends to the desk is the fact.
  const sceneName = useStore(s => (cue.type === 'scene' ? s.showSettings.scenes.list.find(scene => scene.id === cue.sceneId)?.name : undefined))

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
    words = solo ? (cue.type === 'audio' ? '' : sceneName || TYPE_LABEL[cue.type]) : cue.name || 'untitled'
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
      {audio === null ? <span />
        : audio.filePath !== '' ? <MiniWave filePath={audio.filePath} className="rd-thing-wave" />
          // A sound that has not been given its file says so where its wave would be drawn.
          : <span className="rd-thing-nofile">no file</span>}
      <span className="rd-thing-time">
        {length === null ? <Ico name="loop" /> : shortTime(length)}
      </span>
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
  const lastRuns = useStore(s => s.lastRuns)
  const select = useStore(s => s.select)
  const removeCues = useStore(s => s.removeCues)
  const duplicateCues = useStore(s => s.duplicateCues)
  const updateCue = useStore(s => s.updateCue)
  const updateCues = useStore(s => s.updateCues)
  const extendSelection = useStore(s => s.extendSelection)
  const toggleSelected = useStore(s => s.toggleSelected)

  const [filesOver, setFilesOver] = useState(false)
  /** Where a press or a cue being moved would land if it were let go now. */
  const [spot, setSpot] = useState<Spot | null>(null)
  const spotRef = useRef<Spot | null>(null)
  const aim = useCallback((next: Spot | null): void => {
    const now = spotRef.current
    if (now === next || (now !== null && next !== null && now.kind === next.kind && ('id' in now ? now.id : '') === ('id' in next ? next.id : ''))) return
    spotRef.current = next
    setSpot(next)
  }, [])
  const [renaming, setRenaming] = useState<string | null>(null)
  const heldInTimeline = useRef(false)
  const overCount = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const byId = new Map(cues.map(cue => [cue.id, cue]))

  const selectedPress = order.presses.find(press =>
    press.id === selectedId || press.chain.some(cue => cue.id === selectedId) || press.things.some(thing => thing.cue.id === selectedId)
  ) ?? null

  // Several rows can be held at once: Shift takes every row from the one stood on to the one
  // pressed, Ctrl (or Cmd) takes or lets go of one. What is held is edited together in the panel.
  const rowIds = useMemo(() => order.rows.map(row => row.kind === 'section' ? row.cue.id : row.press.id), [order])
  const several = selectedIds.length > 1
  const held = (id: string): boolean => several && selectedIds.includes(id)
  const pick = (e: ReactMouseEvent, id: string): void => {
    if (e.shiftKey) extendSelection(rowIds, id)
    else if (e.metaKey || e.ctrlKey) toggleSelected(id)
    else select(id)
  }
  // Edit → Copy, Cut and Paste, and their keys, reach the list as the page's own events.
  const clipboard = useMemo(() => clipboardHandlers(() => useStore.getState().selectedIds), [])
  // And from the cue's panel beside the list, where a cue opened from its group's clock leaves the hand.
  useEffect(() => clipboardBeside(() => scrollRef.current?.closest<HTMLElement>('.rd-order') ?? null, () => useStore.getState().selectedIds), [])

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
    if (e.key === 'ArrowDown' && at < order.presses.length - 1) { e.preventDefault(); if (e.shiftKey) extendSelection(rowIds, order.presses[at + 1].id); else select(order.presses[at + 1].id) }
    else if (e.key === 'ArrowUp' && at > 0) { e.preventDefault(); if (e.shiftKey) extendSelection(rowIds, order.presses[at - 1].id); else select(order.presses[at - 1].id) }
    // Skipping a cue tonight happens mid-run, in the dark: the held cues are skipped or put back together.
    else if (key === 'a' && mod && e.shiftKey) {
      e.preventDefault()
      const picked = cues.filter(cue => selectedIds.includes(cue.id))
      if (picked.length > 0) updateCues(selectedIds, { isArmed: !picked.every(cue => cue.isArmed) })
    }
    else if (e.key === 'Delete' || (key === 'backspace' && mod)) { if (selectedIds.length > 0) removeCues(selectedIds) }
    else if (key === 'd' && mod) { e.preventDefault(); if (selectedIds.length > 0) duplicateCues(selectedIds) }
    else if (e.key === 'Enter' && selectedId !== null && !onControl) { e.preventDefault(); setRenaming(selectedPress?.id ?? null) }
  }, [order, rowIds, cues, selectedPress, selectedId, selectedIds, select, extendSelection, updateCues, removeCues, duplicateCues])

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
    if (isMove(e.dataTransfer.types)) { e.preventDefault(); aim({ kind: 'end' }) }
  }
  const onDrop = (e: DragEvent): void => {
    if (hasFiles(e)) {
      e.preventDefault()
      overCount.current = 0
      setFilesOver(false)
      addDroppedFiles(Array.from(e.dataTransfer.files))
      return
    }
    const at = spotRef.current
    const going = carried()
    aim(null)
    carry([])
    if (at === null || going.length === 0 || !isMove(e.dataTransfer.types)) return
    e.preventDefault()
    moveCues(going, placeOf(at, useStore.getState().cues))
  }
  /** Over a row: in front of it, or, for a group, inside it below the top of its line. */
  const overRow = (e: DragEvent<HTMLDivElement>, id: string, group: boolean): void => {
    if (!isMove(e.dataTransfer.types)) return
    e.stopPropagation()
    const box = e.currentTarget.getBoundingClientRect()
    // The top of the row's own line is the gap in front of it; the rest of a group is its inside.
    const line = Math.min(box.height, 46)
    const into = group && e.clientY - box.top >= line * 0.35
    const here: Spot = into ? { kind: 'into', id } : { kind: 'before', id }
    if (!canLand(here)) { aim(null); return }
    e.preventDefault()
    aim(here)
  }
  const letGo = (): void => { aim(null); carry([]) }

  if (cues.length === 0) {
    return (
      <div className="rd-order" data-empty="true" data-files-over={filesOver}
        onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop}>
        {/* A show can begin with something that is not a sound file: a wait, a light, a message. */}
        <header className="rd-order-head"><AddMenu /></header>
        <FirstRun />
      </div>
    )
  }

  const totalMs = order.presses.reduce((sum, press) => sum + press.lengthMs, 0)
  // The press GO fires from here, which the desk also names: under a heading it is not the selection.
  const standby = standbyPress(order, selectedId)

  return (
    <div
      className="rd-order"
      data-files-over={filesOver}
      style={{ ['--rd-lanes' as string]: Math.max(1, order.laneCount) }}
      tabIndex={0}
      onKeyDown={onKeyDown}
      {...clipboard}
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
      {/* A press on the bare floor under the last row stands at the end of the show: nothing is
          chosen, and what is added next goes last, outside any group. */}
      <div className="rd-order-rows" ref={scrollRef} onClick={e => { if (e.target === e.currentTarget || (e.target as Element).classList.contains('rd-order-end')) select(null) }}>
        {order.rows.map(row => {
          const marks = order.lanes[row.index]
          if (row.kind === 'section') {
            // A heading's note is read on its row: its first line, the whole of it a hover away.
            const said = firstLine(row.cue.notes)
            return (
              <div className="rd-section" key={row.cue.id} data-sel={row.cue.id === selectedId || held(row.cue.id)} onClick={e => pick(e, row.cue.id)}
                data-drop={spot?.kind === 'before' && spot.id === row.cue.id} onDragOver={e => overRow(e, row.cue.id, false)}>
                <Lanes marks={marks} />
                <h3>{row.cue.name || 'Heading'}{said !== '' && <span className="rd-section-note" title={row.cue.notes}>{said}</span>}</h3>
              </div>
            )
          }
          const press = row.press
          const head = press.head
          const isSel = selectedPress === press || held(press.id)
          // A press shows its own timeline only when it is the one thing held.
          const open = !several && isSel && press.things.length > 1
          const live = press.chain.some(cue => running.has(cue.id)) || press.things.some(thing => running.has(thing.cue.id))
          const note = firstLine(head.notes)
          // The mark is about the last run: it stands down while the press is running again.
          const failure = live ? null : failureOf(press, lastRuns)
          const shown = press.things.slice(0, 8)
          // A group with one cue in it reads that cue on its row, and that line is the way to it.
          const lone = press.things.length === 1 && press.things[0].cue.id !== head.id ? press.things[0] : null
          const drop = spot !== null && 'id' in spot && spot.id === press.id ? (spot.kind === 'into' ? 'into' : spot.kind === 'before' ? 'true' : 'false') : 'false'
          return (
            <div
              className="rd-press"
              key={press.id}
              data-press={press.id}
              data-number={head.number}
              data-sel={isSel}
              data-next={press === standby}
              data-open={open}
              data-live={live}
              data-failed={failure !== null}
              data-disarmed={!head.isArmed}
              data-drop={drop}
              draggable={renaming !== press.id}
              // A hold that begins on the press's timeline slides a bar; it never picks the press up.
              onPointerDownCapture={e => { heldInTimeline.current = (e.target as Element).closest('.rd-tl') !== null }}
              onDragStart={e => {
                if (heldInTimeline.current) { e.preventDefault(); return }
                e.dataTransfer.setData(PRESS_DRAG, press.id)
                e.dataTransfer.effectAllowed = 'move'
                // One of several held rows carries the others with it, in the order they stand in.
                const going = held(press.id) ? order.presses.filter(other => selectedIds.includes(other.id)) : [press]
                carry(going.flatMap(other => other.chain.map(cue => cue.id)))
              }}
              onDragOver={e => overRow(e, press.id, head.type === 'group')}
              onDragEnd={letGo}
              onClick={e => pick(e, press.id)}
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
                    // A name opened and left as it was is no edit: the show stays clean.
                    onBlur={e => { if (e.currentTarget.value !== head.name) updateCue(head.id, { name: e.currentTarget.value }); setRenaming(null) }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                      if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) }
                    }}
                  />
                ) : (
                  <div className="rd-title-row">
                    <div className="rd-title">{head.name || 'untitled'}</div>
                    <Fires cues={press.chain} />
                  </div>
                )}
                {note !== '' && <div className="rd-note">{note}</div>}
                {failure !== null && <div className="rd-failed" title={`Last run failed: ${failure}`}><Ico name="warn" />Failed: {failure}</div>}
              </div>
              <div className="rd-does">
                {open ? (
                  <div className="rd-thing rd-thing-sum">
                    <span />
                    <span className="rd-thing-words">{press.things.length} things</span>
                    <span />
                    <span className="rd-thing-time">{press.openEnded ? <Ico name="loop" /> : shortTime(press.lengthMs)}</span>
                  </div>
                ) : lone !== null ? (
                  // Pressed while its group is the selected press, it is the cue the panel is about;
                  // picked up, it is moved on its own, out of the group or into another.
                  <button
                    className="rd-lone" data-sel={lone.cue.id === selectedId} title="Open this one"
                    draggable={renaming !== press.id}
                    onClick={e => {
                      if (!isSel || several || e.shiftKey || e.metaKey || e.ctrlKey) return
                      e.stopPropagation()
                      select(lone.cue.id)
                    }}
                    onDoubleClick={e => { if (isSel) e.stopPropagation() }}
                    onDragStart={e => pickUpCue(e, lone.cue.id)}
                    onDragEnd={letGo}
                  >
                    <ThingLine thing={lone} order={order} byId={byId} solo={false} />
                  </button>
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
              {open && <PressTimeline press={press} order={order} selectedId={selectedId} spot={spot} onSpot={aim} />}
            </div>
          )
        })}
        <div className="rd-order-end" data-drop={spot?.kind === 'end'} />
      </div>
      {filesOver && <div className="rd-dropveil">Drop to add</div>}
    </div>
  )
}

/**
 * Why a press's last run failed, in the runner's own words, or null when it did not. The row
 * says it because GO moves the hand on as it fires: by the time a cue has failed, the cue
 * panel is showing the next one, and the row is the only part of the cue still on screen.
 */
export function failureOf(press: Press, lastRuns: Record<string, CueRunResult>): string | null {
  for (const cue of [...press.chain, ...press.things.map(thing => thing.cue)]) {
    const last = lastRuns[cue.id]
    if (last?.outcome === 'error') return last.error ?? 'the cue did not complete'
  }
  return null
}

export function runningIn(press: Press, running: Map<string, RunningCue>): boolean {
  return press.chain.some(cue => running.has(cue.id)) || press.things.some(thing => running.has(thing.cue.id))
}

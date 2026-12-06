import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type JSX, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useStore, type RunningCue } from '../store'
import type { AudioCue, Cue, CueType } from '../../../shared/cue'
import { ownListId } from '../../../shared/cueLists'
import { isPlayableAudioFile } from '../../../shared/media'
import { isMidiFileName } from '../../../shared/midiFile'
import { audioEngine } from '../engine/audioEngineClient'
import { cueEngine } from '../engine/CueEngine'
import { tileKeyOf, tileKeyRefusal } from '../hooks/useTileKeys'
import { CueIcon } from '../utils/cueIcons'
import { CUE_COLOR_VAR } from '../utils/cueColors'
import { cueNameFromFile } from '../utils/cueDefaults'
import { groupDurationMs } from '../utils/cueDuration'
import { addMidiFileCuesFromFiles } from '../utils/midiFileDrop'
import { runTiming } from '../utils/runTiming'
import { refusedDropNotice } from '../components/cue-list/CueList'
import { Ico, StopGlyph } from './icons'
import { useMenuKeys } from './keys'
import { addCueAfterSelection, addSoundFromPicker } from './RunningOrder'
import { shortTime, TYPE_LABEL } from './presses'

// A list that is a wall of buttons: one button for each cue at the top of the list (a group is
// one button, which plays it whole), played in whatever order the scene asks for them. A press
// goes through the same runner as GO, so a skipped cue, a list left out of the show and "if
// fired again" all hold here too.

/** What a button's drag carries: its cue's id. A list's name takes it as well (Lists.tsx). */
export const TILE_DRAG = 'application/x-rd-ls-tile'

// Enough to read a countdown by.
const TICK_MS = 100

const ADD_FIRST: CueType[] = ['fade', 'stop', 'wait', 'group', 'memo']
const ADD_MORE: CueType[] = [
  'light', 'mic', 'scene', 'video', 'image', 'text', 'camera', 'input', 'devamp',
  'midi', 'midiFile', 'osc', 'network', 'script', 'msc', 'timecode', 'control'
]

/** The number key a button answers by its place: 1 to 9, then 0 for the tenth, none after. */
function numberKey(index: number): string | null {
  if (index < 9) return String(index + 1)
  return index === 9 ? '0' : null
}

/** A key as it is printed on its cap. */
function capOf(key: string): string {
  return key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1)
}

/** m:ss, as the Show room counts a sound down. */
function clock(ms: number): string {
  const whole = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** The buttons of a list: its cues at the top level that can be played. A heading is not one. */
function buttonsOf(cues: readonly Cue[], listId: string): Cue[] {
  return cues.filter(cue => cue.parentId === null && ownListId(cue) === listId && cue.type !== 'memo')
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

/** Moves a button, with everything under it, to sit in front of another (or to the end). */
function moveButton(id: string, beforeId: string | null): void {
  if (id === beforeId) return
  const { cues, moveCue } = useStore.getState()
  const from = cues.findIndex(cue => cue.id === id)
  const to = beforeId === null ? cues.length : cues.findIndex(cue => cue.id === beforeId)
  if (from < 0 || to < 0) return
  moveCue(from, to, null)
}

function Pencil() {
  return (
    <svg className="rd-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M3 13l.6-2.8L10.9 2.9a1.3 1.3 0 0 1 1.8 0l.4.4a1.3 1.3 0 0 1 0 1.8L5.8 12.4zM9.8 4l2.2 2.2" />
    </svg>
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
    <div className="rd-ls-add" ref={ref}>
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
        </div>
      )}
    </div>
  )
}

interface TileProps {
  cue: Cue
  cues: Cue[]
  run: RunningCue | undefined
  now: number
  /** The number key it answers while the wall is up, or null past the tenth. */
  place: string | null
  /** The key of its own, which plays it from any list, or null. */
  ownKey: string | null
  selected: boolean
  /** It is waiting for its key to be pressed; `refused` is why the last one could not be it. */
  keying: boolean
  refused: string | null
  dropBefore: boolean
  onPlay: () => void
  onOpen: () => void
  onKey: () => void
  onDragOver: (e: DragEvent) => void
  /** Running the show: the button is played and nothing about it is changed. */
  locked: boolean
}

function Tile({ cue, cues, run, now, place, ownKey, selected, keying, refused, dropBefore, locked, onPlay, onOpen, onKey, onDragOver }: TileProps) {
  const audio = cue.type === 'audio' ? cue as AudioCue : null
  const totalMs = cue.type === 'group' ? groupDurationMs(cues, cue.id) : cue.duration
  const timing = run === undefined ? null : runTiming(cue, run, totalMs, now, audio !== null ? audioEngine.getProgress(cue.id) : null)
  const loops = audio !== null && audio.loopCount < 0
  const key = ownKey ?? place
  const name = cue.name || 'untitled'

  let keyTitle = 'Give this button a key of its own'
  if (ownKey !== null) keyTitle = `${capOf(ownKey)} plays this from any list. Press to change it.`
  else if (place !== null) keyTitle = `${place} plays this while the wall is up. Press to give it a key that works from any list.`
  if (locked) keyTitle = ownKey !== null ? `${capOf(ownKey)} plays this from any list` : place !== null ? `${place} plays this while the wall is up` : ''

  return (
    <div
      className="rd-ls-tile" role="button" tabIndex={0} draggable={!keying && !locked}
      data-cue-id={cue.id} data-state={run?.state ?? 'idle'} data-sel={selected} data-skipped={!cue.isArmed}
      data-keying={keying} data-drop={dropBefore}
      style={{ ['--rd-ls-c' as string]: CUE_COLOR_VAR[cue.colorLabel] } as CSSProperties}
      title={cue.isArmed ? undefined : 'Skipped tonight'}
      aria-label={cue.isArmed ? `Play ${name}` : `${name}, skipped tonight`}
      onClick={onPlay}
      onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); onPlay() } }}
      onDragStart={e => { e.dataTransfer.setData(TILE_DRAG, cue.id); e.dataTransfer.effectAllowed = 'move' }}
      onDragOver={onDragOver}
    >
      <span className="rd-ls-tile-top">
        <strong className="rd-ls-tile-name">{name}</strong>
        <button
          className="rd-ls-cap" data-own={ownKey !== null} data-none={key === null && !keying} title={keying ? undefined : keyTitle}
          aria-label={key === null ? 'Give this button a key' : `Key ${capOf(key)}. Change it.`}
          disabled={locked} hidden={locked && key === null}
          onClick={e => { e.stopPropagation(); onKey() }}
        >
          {keying ? 'Press a key' : key === null ? 'Key' : capOf(key)}
        </button>
      </span>
      <span className="rd-ls-tile-foot">
        {keying ? (
          <span className="rd-ls-tile-hint" data-refused={refused !== null}>{refused ?? 'Backspace for none'}</span>
        ) : (
          <>
            <CueIcon type={cue.type} className="rd-thing-icon" />
            <span className="rd-ls-tile-time">
              {timing === null
                ? (loops ? <Ico name="loop" /> : shortTime(totalMs))
                : run?.state === 'paused' ? 'paused'
                  : loops || timing.remainingMs === null ? clock(timing.elapsedMs) : `−${clock(timing.remainingMs)}`}
            </span>
          </>
        )}
        <span className="rd-ls-tile-acts">
          {!keying && !locked && (
            <button className="rd-ls-tile-open" title="Change this button without playing it" aria-label={`Change ${name}`}
              onClick={e => { e.stopPropagation(); onOpen() }}><Pencil /></button>
          )}
          {run !== undefined && (
            <button className="rd-ls-tile-stop" title="Stop" aria-label={`Stop ${name}`}
              onClick={e => { e.stopPropagation(); cueEngine.stop(cue.id) }}><StopGlyph /></button>
          )}
        </span>
      </span>
      {timing !== null && <span className="rd-ls-tile-bar"><i style={{ transform: `scaleX(${loops ? 1 : timing.fraction ?? 0})` }} /></span>}
    </div>
  )
}

/** The active list when it is a cart: the wall of buttons. */
export function Cart({ locked = false }: { locked?: boolean } = {}): JSX.Element {
  const cues = useStore(s => s.cues)
  const running = useStore(s => s.running)
  const activeListId = useStore(s => s.activeListId)
  const list = useStore(s => s.cueLists.find(entry => entry.id === s.activeListId))
  const selectedId = useStore(s => s.selectedId)
  const select = useStore(s => s.select)
  const updateCueList = useStore(s => s.updateCueList)

  const [now, setNow] = useState(() => Date.now())
  /** The button waiting for a key of its own, while one is being chosen. */
  const [keying, setKeying] = useState<string | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [filesOver, setFilesOver] = useState(false)
  const [dropBefore, setDropBefore] = useState<string | 'end' | null>(null)
  const overCount = useRef(0)
  const wallRef = useRef<HTMLDivElement>(null)

  const rows = cues.filter(cue => cue.parentId === null && ownListId(cue) === activeListId)
  const buttons = rows.filter(cue => cue.type !== 'memo')
  const ownKey = (cueId: string): string | null => list?.tileKeys?.find(entry => entry.cueId === cueId)?.key ?? null

  const active = running.size > 0
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [active])

  // The first ten buttons answer the number keys while the wall is up.
  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !/^[0-9]$/.test(e.key)) return
      if (useStore.getState().modals > 0) return
      const el = e.target as HTMLElement | null
      const tag = el?.tagName
      if ((tag === 'INPUT' && (el as HTMLInputElement).type !== 'range') || tag === 'TEXTAREA' || tag === 'SELECT') return
      const state = useStore.getState()
      const button = buttonsOf(state.cues, state.activeListId)[e.key === '0' ? 9 : Number(e.key) - 1]
      if (!button) return
      e.preventDefault()
      cueEngine.goById(button.id)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // A button being given a key takes the next press: Backspace takes its key away, Escape
  // leaves it as it was, and a key the window already answers is refused with the reason.
  useEffect(() => {
    if (keying === null) return
    const done = (): void => { setKeying(null); setRefused(null) }
    const handler = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') { done(); return }
      const kept = (list?.tileKeys ?? []).filter(entry => entry.cueId !== keying)
      if (e.key === 'Backspace' || e.key === 'Delete') { updateCueList(activeListId, { tileKeys: kept }); done(); return }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
      const refusal = tileKeyRefusal(e.key)
      if (refusal !== null) { setRefused(refusal); return }
      const key = tileKeyOf(e.key)
      // One key, one button: a key moved here is taken off the button that had it.
      updateCueList(activeListId, { tileKeys: [...kept.filter(entry => entry.key !== key), { cueId: keying, key }] })
      done()
    }
    // A press anywhere else leaves it too, so the keyboard is never left caught.
    const away = (e: MouseEvent): void => {
      if (!(e.target instanceof Element) || e.target.closest('.rd-ls-cap') === null) done()
    }
    window.addEventListener('keydown', handler, true)
    document.addEventListener('mousedown', away)
    return () => { window.removeEventListener('keydown', handler, true); document.removeEventListener('mousedown', away) }
  }, [keying, list, activeListId, updateCueList])
  useEffect(() => { setKeying(null); setRefused(null) }, [activeListId])

  const play = (cue: Cue): void => {
    // The button just played is the one the cue's sentence is about.
    select(cue.id)
    cueEngine.goById(cue.id)
  }

  /** Moves the hand from button to button with the arrow keys, by where they sit on the wall. */
  const step = (key: string): string | null => {
    const tiles = Array.from(wallRef.current?.querySelectorAll<HTMLElement>('.rd-ls-tile') ?? [])
    const at = tiles.findIndex(tile => tile.dataset.cueId === selectedId)
    if (at < 0) return tiles[0]?.dataset.cueId ?? null
    let next: HTMLElement | undefined
    if (key === 'ArrowLeft') next = tiles[at - 1]
    else if (key === 'ArrowRight') next = tiles[at + 1]
    else {
      const here = tiles[at].getBoundingClientRect()
      const down = key === 'ArrowDown'
      let best = Infinity
      for (const tile of tiles) {
        const box = tile.getBoundingClientRect()
        if (down ? box.top <= here.top + 4 : box.top >= here.top - 4) continue
        const far = Math.abs(box.top - here.top) * 1000 + Math.abs(box.left - here.left)
        if (far < best) { best = far; next = tile }
      }
    }
    next?.focus()
    return next?.dataset.cueId ?? null
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (keying !== null || useStore.getState().modals > 0) return
    const el = e.target as HTMLElement
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return
    const mod = e.metaKey || e.ctrlKey
    const state = useStore.getState()
    if (e.key.startsWith('Arrow') && !mod && !e.altKey) {
      const next = step(e.key)
      if (next !== null) { e.preventDefault(); select(next) }
    } else if (locked) {
      // Running the show, the wall is only played.
    } else if (e.key === 'Delete' || (e.key === 'Backspace' && mod)) {
      if (state.selectedIds.length > 0) state.removeCues(state.selectedIds)
    } else if (e.key.toLowerCase() === 'd' && mod) {
      e.preventDefault()
      if (state.selectedIds.length > 0) state.duplicateCues(state.selectedIds)
    }
  }

  const hasFiles = (e: DragEvent): boolean => e.dataTransfer.types.includes('Files')
  const hasTile = (e: DragEvent): boolean => e.dataTransfer.types.includes(TILE_DRAG)
  const onDragEnter = (e: DragEvent): void => {
    if (locked || !hasFiles(e)) return
    e.preventDefault()
    overCount.current++
    setFilesOver(true)
  }
  const onDragLeave = (e: DragEvent): void => {
    if (locked || !hasFiles(e)) return
    overCount.current = Math.max(0, overCount.current - 1)
    if (overCount.current === 0) setFilesOver(false)
  }
  const onDragOver = (e: DragEvent): void => {
    if (locked) return
    if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; return }
    if (hasTile(e)) { e.preventDefault(); setDropBefore('end') }
  }
  const onDrop = (e: DragEvent): void => {
    if (locked) return
    if (hasFiles(e)) {
      e.preventDefault()
      overCount.current = 0
      setFilesOver(false)
      addDroppedFiles(Array.from(e.dataTransfer.files))
      return
    }
    const id = e.dataTransfer.getData(TILE_DRAG)
    const before = dropBefore
    setDropBefore(null)
    if (id === '' || before === null) return
    e.preventDefault()
    moveButton(id, before === 'end' ? null : before)
  }
  const over = (id: string) => (e: DragEvent): void => {
    if (!hasTile(e)) return
    e.preventDefault()
    e.stopPropagation()
    setDropBefore(id)
  }

  let place = 0
  return (
    <div
      className="rd-ls-cart" data-locked={locked} data-files-over={filesOver} data-out={list?.disarmed === true}
      onKeyDown={onKeyDown} onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop}
      onDragEnd={() => setDropBefore(null)}
    >
      <header className="rd-ls-cart-head">
        {!locked && <AddMenu />}
        {buttons.length > 0 && <span className="rd-ls-count">{buttons.length === 1 ? '1 button' : `${buttons.length} buttons`}</span>}
      </header>
      {rows.length === 0 ? (
        <div className="rd-ls-empty">
          {locked ? <div className="rd-ls-well"><h2>No buttons on this wall yet</h2><p>They are added in the Build room.</p></div> : (
            <div className="rd-ls-well">
              <h2>Drop sound files here</h2>
              <p>Each one becomes a button. Press a button to play it.</p>
              <button className="rd-btn rd-btn-main" onClick={() => { void addSoundFromPicker() }}>Choose a file</button>
            </div>
          )}
        </div>
      ) : (
        <div className="rd-ls-wall" ref={wallRef} role="group" aria-label={list?.name ?? 'Buttons'}>
          {rows.map(cue => {
            if (cue.type === 'memo') {
              return (
                <h3 className="rd-ls-heading" key={cue.id} data-sel={cue.id === selectedId} data-drop={dropBefore === cue.id}
                  onClick={() => select(cue.id)} onDragOver={over(cue.id)}>
                  {cue.name || 'Heading'}<i />
                </h3>
              )
            }
            const index = place++
            return (
              <Tile
                key={cue.id} cue={cue} cues={cues} run={running.get(cue.id)} now={now}
                place={numberKey(index)} ownKey={ownKey(cue.id)} selected={cue.id === selectedId}
                keying={keying === cue.id} refused={keying === cue.id ? refused : null} dropBefore={dropBefore === cue.id}
                locked={locked}
                onPlay={() => play(cue)} onOpen={() => select(cue.id)}
                onKey={() => { setRefused(null); setKeying(current => current === cue.id ? null : cue.id) }}
                onDragOver={over(cue.id)}
              />
            )
          })}
          <div className="rd-ls-wall-end" data-drop={dropBefore === 'end'} />
        </div>
      )}
      {filesOver && <div className="rd-ls-dropveil">Drop to add</div>}
    </div>
  )
}

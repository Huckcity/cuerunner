import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type JSX } from 'react'
import { useStore } from '../store'
import type { CueColor } from '../../../shared/cue'
import {
  cuesOfList, CUE_LIST_NAME_MAX, CUE_LIST_OFFSET_MAX_FRAMES, listMembership, MAIN_CUE_LIST_ID, newListName,
  type CueListInfo
} from '../../../shared/cueLists'
import { CUE_COLORS, CUE_COLOR_SWATCH, CUE_COLOR_VAR } from '../utils/cueColors'
import { useTimecodeSettings } from '../engine/timecodeStatus'
import { CART_KEY } from '../hooks/useShowMode'
import { Ico } from './icons'
import { buildOrder } from './presses'
import { Pick, useWords } from './words'
import { TILE_DRAG } from './ListsCart'
import './lists.css'

export { Cart } from './ListsCart'

// A show's lists: the main running order, a wall of sound effects, a pre-show loop. Each is a
// named thing. A press on a name goes to that list; a press on the one already in front opens
// it, where its name is typed on and what it is is said in a sentence whose words change it.
// A show with one plain list has none of this on screen, only a quiet way to make a second.
// "Timecode" here is the incoming clock from other gear, as the cue's own sentence calls it.

/** What a row of the running order carries when it is dragged (RunningOrder.tsx): its press. */
const PRESS_DRAG = 'application/x-rd-press'
/** What a list's own name carries when it is dragged along the row. */
const LIST_DRAG = 'application/x-rd-ls-list'

type Clause = 'colour' | 'clock'

/** A list that says nothing a new list would not: a running order, in the show, following the show's clock. */
function isPlain(list: CueListInfo): boolean {
  return list.cart !== true && list.disarmed !== true && (list.color ?? 'none') === 'none' && list.timecode === undefined
}

function Wall() {
  return (
    <svg className="rd-ico rd-ls-mark" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M2.5 3h4.5v4H2.5zM9 3h4.5v4H9zM2.5 9h4.5v4H2.5zM9 9h4.5v4H9z" />
    </svg>
  )
}

/** A whole number of frames, typed. Kept on Enter or on leaving it; Escape leaves it as it was. */
function Frames({ value, onKeep }: { value: number; onKeep: (frames: number) => void }) {
  const [text, setText] = useState(String(value))
  const live = useRef(text)
  live.current = text
  const act = useRef(onKeep)
  act.current = onKeep
  const kept = useRef(value)
  const dropped = useRef(false)
  const read = (from: string): number | null => {
    const frames = Math.round(Number(from))
    return from.trim() === '' || !Number.isFinite(frames) || Math.abs(frames) > CUE_LIST_OFFSET_MAX_FRAMES ? null : frames
  }
  const keep = (): void => {
    const next = read(live.current)
    if (dropped.current || next === null || next === kept.current) return
    kept.current = next
    act.current(next)
  }
  useEffect(() => {
    // Heard before the word's own Escape, which closes the editor under the field.
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') dropped.current = true }
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('keydown', key, true); keep() }
  }, [])
  return (
    <span className="rd-ls-choice">
      <span className="rd-num-edit">
        <input type="number" autoFocus value={text} step={1} aria-invalid={read(text) === null}
          onFocus={e => e.currentTarget.select()} onChange={e => setText(e.currentTarget.value)} onBlur={keep} />
        frames late
      </span>
      <em>On top of the show’s own offset. A minus makes it early.</em>
    </span>
  )
}

/** What the list in front is, said as a sentence. Its words are its settings. */
function Saying({ list, clockOffered }: { list: CueListInfo; clockOffered: boolean }) {
  const updateCueList = useStore(s => s.updateCueList)
  const { tok, setOpen } = useWords(list.id)
  /** Clauses asked for that still say what a list says by default; they go when the list is left. */
  const [added, setAdded] = useState<Clause[]>([])
  useEffect(() => setAdded([]), [list.id])
  const update = (patch: Partial<Omit<CueListInfo, 'id'>>): void => updateCueList(list.id, patch)

  const colour = list.color ?? 'none'
  const clock = list.timecode ?? { enabled: true, offsetFrames: 0 }
  const hasColour = colour !== 'none' || added.includes('colour')
  const hasClock = list.timecode !== undefined || added.includes('clock')
  const out = list.disarmed === true
  const late = clock.offsetFrames
  const frames = (count: number): string => count === 1 ? '1 frame' : `${count} frames`

  const offers = [
    hasColour ? null : { id: 'colour', label: 'A colour', add: () => { setAdded(now => [...now, 'colour']); setOpen('colour') } },
    out ? null : { id: 'out', label: 'Leave it out tonight', add: () => update({ disarmed: true }) },
    hasClock || !clockOffered ? null : { id: 'clock', label: 'Timecode', add: () => { setAdded(now => [...now, 'clock']); setOpen('clock') } }
  ].filter(offer => offer !== null)

  return (
    <div className="rd-ls-saying">
      <p className="rd-ls-say">
        This list is a {tok('face', list.cart === true ? 'wall of buttons' : 'running order', (
          <span className="rd-ls-choice">
            <Pick
              value={list.cart === true ? 'wall' : 'order'}
              options={[{ value: 'order', label: 'Running order' }, { value: 'wall', label: 'Wall of buttons' }]}
              onChange={face => { update({ cart: face === 'wall' }); setOpen(null) }}
            />
            <em>GO plays a running order from the top. A wall plays any button, in any order.</em>
          </span>
        ))}
        {hasColour && <>, marked {tok('colour', (
          <>{colour !== 'none' && <i className="rd-ls-dot" style={{ background: CUE_COLOR_VAR[colour] }} />}{colour === 'none' ? 'no colour' : colour}</>
        ), (
          <span className="rd-ls-swatches" role="group" aria-label="Colour">
            {CUE_COLORS.map((entry: CueColor) => (
              <button key={entry} data-on={colour === entry} title={entry === 'none' ? 'No colour' : entry} aria-label={entry === 'none' ? 'No colour' : entry}
                style={{ background: entry === 'none' ? 'transparent' : CUE_COLOR_SWATCH[entry] }}
                onClick={() => { update({ color: entry }); if (entry === 'none') setAdded(now => now.filter(clause => clause !== 'colour')); setOpen(null) }} />
            ))}
          </span>
        ))}</>}.
        {out && <> It is {tok('out', 'left out tonight', (
          <span className="rd-ls-choice">
            <Pick
              value="out"
              options={[{ value: 'in', label: 'In the show' }, { value: 'out', label: 'Left out tonight' }]}
              onChange={next => { update({ disarmed: next === 'out' }); setOpen(null) }}
            />
            <em>Nothing in a list left out plays, whatever asks for it.</em>
          </span>
        ))}.</>}
        {hasClock && <> Its cues {tok('clock', clock.enabled ? 'follow' : 'ignore', (
          <Pick
            value={clock.enabled ? 'follow' : 'ignore'}
            options={[{ value: 'follow', label: 'Follow timecode' }, { value: 'ignore', label: 'Ignore timecode' }]}
            onChange={next => { update({ timecode: { ...clock, enabled: next === 'follow' } }); setOpen(null) }}
          />
        ))} timecode{clock.enabled && <>, {tok('late', late === 0 ? 'on time' : late > 0 ? `${frames(late)} late` : `${frames(-late)} early`, (
          <Frames value={late} onKeep={offsetFrames => update({ timecode: { ...clock, offsetFrames } })} />
        ))}</>}.</>}
      </p>
      {offers.length > 0 && (
        <div className="rd-ls-adder">
          <Ico name="plus" />
          {offers.map(offer => <button key={offer.id} onClick={offer.add}>{offer.label}</button>)}
        </div>
      )}
    </div>
  )
}

/** Renders nothing for a one-list show unless `always`; otherwise the way to move between lists, add one, and change the one you are on. */
export function ListSwitch({ locked = false }: { locked?: boolean } = {}): JSX.Element | null {
  const lists = useStore(s => s.cueLists)
  const activeListId = useStore(s => s.activeListId)
  const cues = useStore(s => s.cues)
  const running = useStore(s => s.running)
  const setActiveList = useStore(s => s.setActiveList)
  const addCueList = useStore(s => s.addCueList)
  const updateCueList = useStore(s => s.updateCueList)
  const moveCueList = useStore(s => s.moveCueList)
  const removeCueList = useStore(s => s.removeCueList)
  const moveCuesToList = useStore(s => s.moveCuesToList)
  const clockIn = useTimecodeSettings()

  /** The list that is open: its name being typed on, its sentence under it. Only the one in front can be. */
  const [openId, setOpenId] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [dropOn, setDropOn] = useState<{ id: string; kind: 'cues' | 'list' } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const active = lists.find(list => list.id === activeListId)
  const open = active !== undefined && openId === active.id ? active : null

  // How many cues are running in each list: a name with sound behind it says so.
  const busy = useMemo(() => {
    const membership = listMembership(cues)
    const count = new Map<string, number>()
    for (const cueId of running.keys()) {
      const listId = membership.get(cueId)
      if (listId !== undefined) count.set(listId, (count.get(listId) ?? 0) + 1)
    }
    return count
  }, [cues, running])

  // A list that has just been made opens, its name ready to be typed over, wherever it was made.
  const known = useRef<Set<string> | null>(null)
  useEffect(() => {
    const before = known.current
    known.current = new Set(lists.map(list => list.id))
    if (before === null || lists.length !== before.size + 1) return
    const fresh = lists.filter(list => !before.has(list.id))
    if (fresh.length === 1 && fresh[0].id === activeListId) { setOpenId(fresh[0].id); setAsking(false) }
  }, [lists, activeListId])
  // Only the list in front is open: going to another one closes it.
  useEffect(() => setOpenId(now => now !== null && now !== activeListId ? null : now), [activeListId])
  useEffect(() => { if (open !== null) { nameRef.current?.focus(); nameRef.current?.select() } }, [open?.id])
  useEffect(() => { if (asking) keepRef.current?.focus() }, [asking])
  // The open list's sentence hangs under its name, over the page, so opening and closing it
  // moves nothing; it is pulled back inside the page when the name sits near the edge.
  useLayoutEffect(() => {
    const panel = panelRef.current
    const root = rootRef.current
    if (panel === null || root === null) return
    const host = root.getBoundingClientRect()
    const under = root.querySelector('.rd-ls-name-open')?.getBoundingClientRect().left ?? host.left
    const left = Math.max(8, under - host.left - 6)
    panel.style.left = `${left}px`
    const over = panel.getBoundingClientRect().right - (host.right - 12)
    if (over > 0) panel.style.left = `${Math.max(8, left - over)}px`
  })

  const keepName = (): void => {
    const field = nameRef.current
    const list = useStore.getState().cueLists.find(entry => entry.id === openId)
    if (field === null || list === undefined || field.value.trim() === '' || field.value.trim() === list.name) return
    updateCueList(list.id, { name: field.value })
  }
  const close = (): void => { keepName(); setOpenId(null); setAsking(false) }
  const closeRef = useRef(close)
  closeRef.current = close

  // An open list closes on a press anywhere else, and on Escape, which goes no further: on
  // its way past it would stop the show. A word of the sentence that is open takes Escape first.
  useEffect(() => {
    if (open === null) return
    const away = (e: MouseEvent): void => {
      if (rootRef.current !== null && !rootRef.current.contains(e.target as Node)) closeRef.current()
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || rootRef.current?.querySelector('.rd-tok-pop') != null) return
      e.stopPropagation()
      e.preventDefault()
      if (rootRef.current?.querySelector('.rd-ls-ask') != null) { setAsking(false); return }
      // The name goes back to what it was.
      if (nameRef.current !== null && document.activeElement === nameRef.current) nameRef.current.value = open.name
      closeRef.current()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true) }
  }, [open?.id, open?.name])

  // Ctrl+PageDown and Ctrl+PageUp walk the lists, as they walk the tabs of a browser.
  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      if (!e.ctrlKey || (e.key !== 'PageDown' && e.key !== 'PageUp')) return
      const state = useStore.getState()
      if (state.modals > 0 || state.cueLists.length < 2) return
      const at = state.cueLists.findIndex(list => list.id === state.activeListId)
      const next = state.cueLists[(at + (e.key === 'PageDown' ? 1 : -1) + state.cueLists.length) % state.cueLists.length]
      if (next === undefined) return
      e.preventDefault()
      state.setActiveList(next.id)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // F6 flips the list in view between a running order and a wall of buttons, and the View
  // menu's item does the same. Build only: in the dark rooms a list stays what it was made.
  const lockedRef = useRef(locked)
  lockedRef.current = locked
  useEffect(() => {
    const flip = (): void => {
      const state = useStore.getState()
      if (lockedRef.current === true || state.modals > 0) return
      const list = state.cueLists.find(entry => entry.id === state.activeListId)
      if (list !== undefined) state.updateCueList(list.id, { cart: list.cart !== true })
    }
    const handler = (e: KeyboardEvent): void => {
      if (e.key !== CART_KEY || e.repeat) return
      e.preventDefault()
      flip()
    }
    window.addEventListener('keydown', handler)
    const off = window.cuerunner.app.onMenuAction(action => { if (action === 'cart') flip() })
    return () => { window.removeEventListener('keydown', handler); off() }
  }, [])

  const add = (): void => addCueList(newListName(lists, 'List'))

  if (active === undefined) return null
  // One plain list: no names and no sentence. A second list is made from the Add menu.
  if (lists.length === 1 && isPlain(active) && open === null) return null
  // Running the show, the lists are only somewhere to go: nothing about them can be changed.
  if (locked) {
    if (lists.length < 2) return null
    return (
      <div className="rd-ls rd-ls-locked">
        <div className="rd-ls-row" role="tablist" aria-label="Lists">
          {lists.map(list => {
            const on = list.id === activeListId
            const playing = busy.get(list.id) ?? 0
            const colour = list.color ?? 'none'
            return (
              <button className="rd-ls-name" key={list.id} role="tab" aria-selected={on} data-on={on} data-out={list.disarmed === true}
                onClick={() => setActiveList(list.id)}>
                {colour !== 'none' && <i className="rd-ls-dot" style={{ background: CUE_COLOR_VAR[colour] }} />}
                {list.cart === true && <Wall />}
                <span>{list.name}</span>
                {playing > 0 && <i className="rd-ls-live" aria-label={`${playing} playing`} />}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const dragKind = (e: DragEvent): 'cues' | 'list' | null => {
    if (e.dataTransfer.types.includes(PRESS_DRAG) || e.dataTransfer.types.includes(TILE_DRAG)) return 'cues'
    return e.dataTransfer.types.includes(LIST_DRAG) ? 'list' : null
  }
  const onDrop = (e: DragEvent, list: CueListInfo, index: number): void => {
    const kind = dragKind(e)
    setDropOn(null)
    if (kind === null) return
    e.preventDefault()
    e.stopPropagation()
    if (kind === 'list') {
      const moving = e.dataTransfer.getData(LIST_DRAG)
      if (moving !== '') moveCueList(moving, index)
      return
    }
    const tile = e.dataTransfer.getData(TILE_DRAG)
    if (tile !== '') { moveCuesToList([tile], list.id); return }
    // A press goes whole: every cue GO runs through with it.
    const id = e.dataTransfer.getData(PRESS_DRAG)
    const press = buildOrder(cuesOfList(cues, activeListId)).presses.find(entry => entry.id === id)
    if (id !== '') moveCuesToList(press === undefined ? [id] : press.chain.map(cue => cue.id), list.id)
  }

  const count = open === null ? 0 : cuesOfList(cues, open.id).length
  const clockOffered = (clockIn !== null && clockIn.source !== 'none')
    || (open !== null && cuesOfList(cues, open.id).some(cue => cue.triggers?.some(trigger => trigger.kind === 'timecode') === true))

  return (
    <div className="rd-ls rd-bounds" ref={rootRef}>
      <div className="rd-ls-row" role="tablist" aria-label="Lists">
        {lists.map((list, index) => {
          const on = list.id === activeListId
          const playing = busy.get(list.id) ?? 0
          const colour = list.color ?? 'none'
          const marks = (
            <>
              {colour !== 'none' && <i className="rd-ls-dot" style={{ background: CUE_COLOR_VAR[colour] }} />}
              {list.cart === true && <Wall />}
            </>
          )
          const drops = {
            'data-drop': dropOn?.id === list.id ? dropOn.kind : undefined,
            onDragOver: (e: DragEvent) => {
              const kind = dragKind(e)
              if (kind === null || (kind === 'cues' && on)) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setDropOn({ id: list.id, kind })
            },
            onDragLeave: () => setDropOn(now => now?.id === list.id ? null : now),
            onDrop: (e: DragEvent) => onDrop(e, list, index)
          }
          if (open !== null && on) {
            return (
              <span className="rd-ls-name rd-ls-name-open" key={list.id} data-on="true" data-out={list.disarmed === true} {...drops}>
                {marks}
                <input
                  ref={nameRef} key={`${list.id}:${list.name}`} defaultValue={list.name} maxLength={CUE_LIST_NAME_MAX}
                  aria-label="List name" spellCheck={false}
                  onBlur={keepName}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                />
                <button className="rd-ls-shut" onClick={close} title="Done" aria-label="Done"><Ico name="down" /></button>
              </span>
            )
          }
          const says = [
            list.cart === true ? 'a wall of buttons' : null,
            list.disarmed === true ? 'left out tonight' : null,
            playing > 0 ? `${playing} playing` : null
          ].filter(fact => fact !== null).join(', ')
          return (
            <button
              className="rd-ls-name" key={list.id} role="tab" aria-selected={on} data-on={on} data-out={list.disarmed === true}
              data-list-id={list.id} draggable
              title={on ? 'Rename it, or change what this list is' : says === '' ? undefined : `${list.name}, ${says}`}
              onClick={() => { if (on) { setOpenId(list.id); setAsking(false) } else setActiveList(list.id) }}
              onKeyDown={e => {
                if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
                e.preventDefault()
                moveCueList(list.id, index + (e.key === 'ArrowLeft' ? -1 : 1))
              }}
              onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData(LIST_DRAG, list.id) }}
              onDragEnd={() => setDropOn(null)}
              {...drops}
            >
              {marks}
              <span>{list.name}</span>
              {playing > 0 && <i className="rd-ls-live" aria-label={`${playing} playing`} />}
              {on && <Ico name="down" className="rd-ls-chev" />}
            </button>
          )
        })}
        <button className="rd-icon-btn rd-ls-plus" onClick={add} title="Another list" aria-label="Another list"><Ico name="plus" /></button>
      </div>

      {open !== null && (
        <div className="rd-ls-open" ref={panelRef}>
          {asking ? (
            <div className="rd-ls-ask" role="alertdialog" aria-label="Delete this list">
              <p>
                Delete <b>{open.name}</b>{count === 0 ? '' : count === 1 ? ' and its cue' : ` and its ${count} cues`}? Undo brings {count === 0 ? 'it' : 'them'} back.
              </p>
              <button className="rd-btn rd-ls-delete" onClick={() => { const id = open.id; setAsking(false); setOpenId(null); removeCueList(id) }}>Delete</button>
              <button className="rd-btn" ref={keepRef} onClick={() => setAsking(false)}>Keep</button>
            </div>
          ) : (
            <>
              <Saying list={open} clockOffered={clockOffered} />
              <button
                className="rd-icon-btn rd-ls-bin" onClick={() => setAsking(true)} disabled={open.id === MAIN_CUE_LIST_ID}
                title={open.id === MAIN_CUE_LIST_ID ? 'This list came with the show, and stays' : 'Delete this list'} aria-label="Delete this list"
              ><Ico name="trash" /></button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

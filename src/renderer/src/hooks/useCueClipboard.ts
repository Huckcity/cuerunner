import type { ClipboardEvent as ReactClipboardEvent } from 'react'
import { useStore } from '../store'
import {
  CUE_CLIPBOARD_TYPE, copyBlock, describeBlock, heldBlock, holdBlock, parseBlock, pastePlace, pastedBlock
} from '../utils/cueClipboard'
import type { Cue } from '../../../shared/cue'

/** Copies the cues, their subtrees with them, and says how many were taken. */
export function copyCues(ids: readonly string[]): Cue[] {
  const block = copyBlock(useStore.getState().cues, ids)
  if (block.length > 0) holdBlock(block)
  return block
}

/** Copies the cues and takes them out of the show, as one edit. */
export function cutCues(ids: readonly string[]): Cue[] {
  const block = copyCues(ids)
  if (block.length > 0) useStore.getState().removeCues([...ids])
  return block
}

/** Pastes a block after the cue the operator stands on, as one edit; the first copy is selected. */
export function pasteCues(block: readonly Cue[] = heldBlock()): void {
  if (block.length === 0) return
  const { cues, selectedId, insertCues } = useStore.getState()
  const place = pastePlace(cues, selectedId)
  insertCues(pastedBlock(block, cues, place.parentId), { beforeIndex: place.beforeIndex })
}

/** Whether there is anything to paste. */
export function canPaste(): boolean {
  return heldBlock().length > 0
}

/** What a clipboard event is to these handlers, whether React hands it over or the page does. */
type Clip = Pick<ReactClipboardEvent | ClipboardEvent, 'target' | 'preventDefault'> & { clipboardData: DataTransfer | null }

/** A copy or paste aimed at a text field is the field's: its own text, not the cues. */
function inTextField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  const tag = el?.tagName
  return (tag === 'INPUT' && (el as HTMLInputElement).type !== 'range') || tag === 'TEXTAREA' || el?.isContentEditable === true
}

/**
 * The cue list's clipboard events. Edit → Copy, Cut and Paste, and their keys, reach the list
 * as the page's own copy, cut and paste events, so the menu and the keyboard are one path. A
 * copy puts the cues on the system clipboard as well — as JSON under the app's own type, and
 * as plain lines a note or a mail can take — so a paste in another Cuerunner window brings them.
 */
export function clipboardHandlers(selectedIds: () => readonly string[]) {
  const copy = (e: Clip, cut: boolean): void => {
    if (inTextField(e.target) || e.clipboardData === null) return
    const ids = selectedIds()
    if (ids.length === 0) return
    e.preventDefault()
    const block = cut ? cutCues(ids) : copyCues(ids)
    e.clipboardData.setData(CUE_CLIPBOARD_TYPE, JSON.stringify(block))
    e.clipboardData.setData('text/plain', describeBlock(block))
  }
  return {
    onCopy: (e: Clip) => copy(e, false),
    onCut: (e: Clip) => copy(e, true),
    onPaste: (e: Clip) => {
      if (inTextField(e.target) || e.clipboardData === null) return
      const carried = parseBlock(e.clipboardData.getData(CUE_CLIPBOARD_TYPE))
      if (carried === null && !canPaste()) return
      e.preventDefault()
      if (carried !== null) holdBlock(carried)
      pasteCues(carried ?? heldBlock())
    }
  }
}

/**
 * The same events when the hand is not on the list: on the cue's own panel beside it, or on
 * nothing at all. A cue opened from its group's clock leaves the hand on the panel, and Copy
 * there still means the cue. Words marked with the pointer are copied as words, a field keeps
 * its own text, and a sheet or a menu that is up keeps the keys. Returns the way to stop.
 */
export function clipboardBeside(list: () => HTMLElement | null, selectedIds: () => readonly string[]): () => void {
  const handlers = clipboardHandlers(selectedIds)
  // Chromium aims the event at whatever holds the caret, and a caret can be left in a field
  // that no longer has the focus (the panel redrawn under it): what has the focus decides.
  const aimed = (e: ClipboardEvent): HTMLElement | null => {
    const target = e.target instanceof HTMLElement ? e.target : null
    const focused = document.activeElement
    return target !== null && inTextField(target) && focused !== target && focused instanceof HTMLElement ? focused : target
  }
  const beside = (e: ClipboardEvent): boolean => {
    if (useStore.getState().modals > 0) return false
    const el = aimed(e)
    if (el === null || list()?.contains(el) === true) return false
    if (el !== document.body && el.closest('.rd-cue') === null) return false
    if (el.closest('.rd-menu, .rd-tok-pop, .rd-sheet') !== null) return false
    return e.type === 'paste' || window.getSelection()?.isCollapsed !== false
  }
  const as = (e: ClipboardEvent): Clip => ({ target: aimed(e), preventDefault: () => e.preventDefault(), clipboardData: e.clipboardData })
  const copy = (e: ClipboardEvent): void => { if (beside(e)) handlers.onCopy(as(e)) }
  const cut = (e: ClipboardEvent): void => { if (beside(e)) handlers.onCut(as(e)) }
  const paste = (e: ClipboardEvent): void => { if (beside(e)) handlers.onPaste(as(e)) }
  document.addEventListener('copy', copy)
  document.addEventListener('cut', cut)
  document.addEventListener('paste', paste)
  return () => {
    document.removeEventListener('copy', copy)
    document.removeEventListener('cut', cut)
    document.removeEventListener('paste', paste)
  }
}

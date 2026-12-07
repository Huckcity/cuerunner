// @vitest-environment jsdom
// Copy, Cut and Paste when the hand is beside the list: on the cue's own panel, or on nothing.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clipboardBeside } from './useCueClipboard'
import { useStore } from '../store'
import { createCue } from '../utils/cueDefaults'
import { heldBlock, holdBlock } from '../utils/cueClipboard'

let list: HTMLElement
let panel: HTMLElement
let stop: () => void

/** A clipboard event as the page sends one, carrying somewhere to put what is copied. */
function send(type: 'copy' | 'cut' | 'paste', from: Element): Event {
  const event = new Event(type, { bubbles: true, cancelable: true })
  const kept = new Map<string, string>()
  Object.defineProperty(event, 'clipboardData', {
    value: { setData: (kind: string, text: string) => { kept.set(kind, text) }, getData: (kind: string) => kept.get(kind) ?? '' }
  })
  from.dispatchEvent(event)
  return event
}

const names = (): string[] => useStore.getState().cues.map(cue => cue.name)

beforeEach(() => {
  document.body.innerHTML = '<div class="rd-order"><button id="row">row</button></div><aside class="rd-cue"><button id="word">word</button><input id="name" /><div class="rd-tok-pop"><button id="choice">choice</button></div></aside><div class="rd-sheet"><button id="in-sheet">sheet</button></div><div id="elsewhere"><button id="other">other</button></div>'
  list = document.querySelector<HTMLElement>('.rd-order')!
  panel = document.querySelector<HTMLElement>('.rd-cue')!
  const cues = [{ ...createCue('wait', '1'), id: 'a', name: 'First' }, { ...createCue('wait', '2'), id: 'b', name: 'Second' }]
  useStore.setState({ cues, selectedId: 'a', selectedIds: ['a'], modals: 0 })
  holdBlock([])
  stop = clipboardBeside(() => list, () => useStore.getState().selectedIds)
})

afterEach(() => {
  stop()
  window.getSelection()?.removeAllRanges()
  document.body.innerHTML = ''
})

describe('copy, cut and paste beside the list', () => {
  it('copies the cue the panel shows when the hand is on the panel, and pastes it after', () => {
    const copy = send('copy', panel.querySelector('#word')!)
    expect(copy.defaultPrevented).toBe(true)
    expect(heldBlock().map(cue => cue.name)).toEqual(['First'])

    send('paste', panel.querySelector('#word')!)
    expect(names()).toEqual(['First', 'First', 'Second'])
  })

  it('does the same when the hand is on nothing at all', () => {
    send('cut', document.body)
    expect(names()).toEqual(['Second'])
    useStore.setState({ selectedId: 'b', selectedIds: ['b'] })
    send('paste', document.body)
    expect(names()).toEqual(['Second', 'First'])
  })

  it('leaves the list to its own handlers, so nothing is done twice', () => {
    expect(send('copy', list.querySelector('#row')!).defaultPrevented).toBe(false)
    expect(heldBlock()).toEqual([])
  })

  it('leaves a field its own text, and a word’s choices, a sheet and another page alone', () => {
    for (const id of ['name', 'choice', 'in-sheet', 'other']) {
      document.getElementById(id)!.focus()
      expect(send('cut', document.getElementById(id)!).defaultPrevented, id).toBe(false)
    }
    expect(names()).toEqual(['First', 'Second'])
  })

  it('means the cue when the caret was left in a field that no longer has the focus', () => {
    // Chromium aims the event at whatever holds the caret: a panel redrawn under the hand can
    // leave it in the number field while the focus is on nothing.
    const field = document.getElementById('name')!
    expect(document.activeElement).toBe(document.body)
    expect(send('cut', field).defaultPrevented).toBe(true)
    expect(names()).toEqual(['Second'])
    field.focus()
    expect(send('cut', field).defaultPrevented).toBe(false)
  })

  it('copies marked words as words', () => {
    const range = document.createRange()
    range.selectNodeContents(panel.querySelector('#word')!)
    window.getSelection()!.addRange(range)
    expect(send('copy', panel.querySelector('#word')!).defaultPrevented).toBe(false)
    expect(heldBlock()).toEqual([])
  })

  it('keeps out while something is up over the window', () => {
    useStore.setState({ modals: 1 })
    expect(send('copy', document.body).defaultPrevented).toBe(false)
  })

  it('stops when it is told to', () => {
    stop()
    expect(send('copy', document.body).defaultPrevented).toBe(false)
  })
})

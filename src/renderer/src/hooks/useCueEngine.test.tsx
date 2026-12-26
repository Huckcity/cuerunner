// The transport bindings are what run the show from the keyboard, so what is tested here
// is the one rule that keeps them out of the way: while a modal panel is up it owns the
// keyboard, and Space and Escape do nothing to the cues behind it.
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useKeyboard } from './useCueEngine'
import { useModal } from './useModal'
import { useStore } from '../store'

/** A surface that binds the transport keys, with or without a modal over it. */
function Host({ modal }: { modal: boolean }) {
  useKeyboard(go, stop, panic)
  return modal ? <Panel /> : null
}

/** Stands in for any modal panel: registering is all it has to do. */
function Panel() {
  useModal()
  return null
}

let go: Mock<() => void>
let stop: Mock<() => void>
let panic: Mock<() => void>

function press(init: KeyboardEventInit): void {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { ...init, cancelable: true }))
  })
}

describe('useKeyboard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    go = vi.fn()
    stop = vi.fn()
    panic = vi.fn()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    useStore.setState({ modals: 0 })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('runs the show from the keyboard when nothing is in the way', () => {
    act(() => root.render(<Host modal={false} />))

    press({ code: 'Space' })
    press({ code: 'Escape' })
    press({ code: 'Escape', shiftKey: true })

    expect(go).toHaveBeenCalledTimes(1)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(panic).toHaveBeenCalledTimes(1)
  })

  it('stands down while a modal panel is up, and comes back when it closes', () => {
    act(() => root.render(<Host modal />))
    expect(useStore.getState().modals).toBe(1)

    press({ code: 'Space' })
    press({ code: 'Escape' })

    expect(go).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()

    act(() => root.render(<Host modal={false} />))
    expect(useStore.getState().modals).toBe(0)

    press({ code: 'Space' })
    expect(go).toHaveBeenCalledTimes(1)
  })

  it('takes a held key as one press, and keeps its repeats from whatever has the focus', () => {
    act(() => root.render(<Host modal={false} />))

    for (const [init, fired] of [
      [{ code: 'Space' }, go], [{ code: 'Escape' }, stop], [{ code: 'Escape', shiftKey: true }, panic]
    ] as Array<[KeyboardEventInit, Mock<() => void>]>) {
      press(init)
      const repeat = new KeyboardEvent('keydown', { ...init, repeat: true, cancelable: true })
      act(() => { window.dispatchEvent(repeat) })
      expect(fired).toHaveBeenCalledTimes(1)
      expect(repeat.defaultPrevented).toBe(true)
    }
  })

  it('lets a held Enter press the button it is on once', () => {
    act(() => root.render(<Host modal={false} />))
    const button = document.createElement('button')
    container.append(button)
    const enter = (repeat: boolean): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat, bubbles: true, cancelable: true })
      act(() => { button.dispatchEvent(event) })
      return event.defaultPrevented
    }

    // The browser presses the button for every Enter nobody has refused.
    expect(enter(false)).toBe(false)
    expect(enter(true)).toBe(true)
    button.remove()
  })

  it('still leaves a field alone whatever else is going on', () => {
    act(() => root.render(<Host modal={false} />))
    const field = document.createElement('input')
    document.body.append(field)

    act(() => {
      field.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }))
    })
    field.remove()

    expect(go).not.toHaveBeenCalled()
  })
})

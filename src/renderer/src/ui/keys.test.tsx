// Who has the keyboard. Space is GO and a letter can be a cue's own key, and both are heard by
// the whole window; so while a word, a menu or a small panel is open, what is typed belongs to
// it and must not also run the show behind it. A slider is the one exception, and a menu's own
// keys (the arrows, Home, End, Escape) never reach the page.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act, useRef, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useMenuKeys, useOpenThingsOwnKeys } from './keys'

/** The keys the show itself hears: listened for on the window, as GO and the cue keys are. */
let heard: string[] = []
const show = (e: KeyboardEvent): void => { heard.push(e.code === 'Space' ? 'Space' : e.key) }

function press(target: Element | null, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => { (target ?? document.body).dispatchEvent(event) })
  return event
}
const space = (target: Element | null, more: KeyboardEventInit = {}): KeyboardEvent => press(target, { key: ' ', code: 'Space', ...more })
const letter = (target: Element | null, key: string, more: KeyboardEventInit = {}): KeyboardEvent => press(target, { key, code: `Key${key.toUpperCase()}`, ...more })

describe('keys', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    heard = []
    window.addEventListener('keydown', show)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    window.removeEventListener('keydown', show)
  })

  describe('an open thing keeps the keys typed into it', () => {
    function Window({ children }: { children?: ReactNode }) {
      useOpenThingsOwnKeys()
      return <div>{children}<button id="elsewhere">Elsewhere</button></div>
    }
    const mount = (children?: ReactNode): void => act(() => { root.render(<Window>{children}</Window>) })
    const at = (selector: string): Element => container.querySelector(selector)!

    it('lets Space and letters through to the show when nothing is open', () => {
      mount()
      space(at('#elsewhere'))
      letter(at('#elsewhere'), 'p')
      press(at('#elsewhere'), { key: '3', code: 'Digit3' })
      expect(heard).toEqual(['Space', 'p', '3'])
    })

    it.each([
      ['a word of a sentence', 'rd-tok-pop'],
      ['a menu', 'rd-menu'],
      ['the file menu', 'rd-file-menu'],
      ['a mixer strip’s panel', 'rd-mx-pop'],
      ['the Check panel', 'rd-check'],
      ['a list that is open', 'rd-ls-open']
    ])('keeps Space, letters and numbers from the show while %s is open', (_what, className) => {
      mount(<span className={className}><button id="choice">Choice</button></span>)
      space(at('#choice'))
      letter(at('#choice'), 'p')
      press(at('#choice'), { key: '3', code: 'Digit3' })
      expect(heard).toEqual([])
    })

    it('keeps them wherever the focus is, not only inside the open thing', () => {
      mount(<span className="rd-menu"><button>Choice</button></span>)
      space(at('#elsewhere'))
      space(document.body)
      expect(heard).toEqual([])
    })

    it('does not take the press away from the choice that has the focus: only the show loses it', () => {
      mount(<span className="rd-menu"><button id="choice">Choice</button></span>)
      const event = space(at('#choice'))
      // Not prevented, so the browser still presses the button with it.
      expect(event.defaultPrevented).toBe(false)
    })

    it('gives the keys back to the show the moment the thing closes', () => {
      mount(<span className="rd-menu"><button>Choice</button></span>)
      space(at('#elsewhere'))
      mount()
      space(at('#elsewhere'))
      expect(heard).toEqual(['Space'])
    })

    it('lets a slider through: a level being ridden does not hold up the next GO', () => {
      mount(<span className="rd-mx-pop"><input id="level" type="range" /></span>)
      space(at('#level'))
      expect(heard).toEqual(['Space'])
    })

    it('leaves the keys that do not type alone: Escape, the arrows, Enter and the function keys', () => {
      mount(<span className="rd-menu"><button id="choice">Choice</button></span>)
      for (const key of ['Escape', 'ArrowDown', 'Enter', 'F6', 'Tab']) press(at('#choice'), { key, code: key })
      expect(heard).toEqual(['Escape', 'ArrowDown', 'Enter', 'F6', 'Tab'])
    })

    it('leaves a key pressed with Ctrl, Cmd or Alt alone, so Save still saves with a word open', () => {
      mount(<span className="rd-tok-pop"><button id="choice">Choice</button></span>)
      letter(at('#choice'), 's', { ctrlKey: true })
      letter(at('#choice'), 's', { metaKey: true })
      letter(at('#choice'), 'f', { altKey: true })
      expect(heard).toEqual(['s', 's', 'f'])
    })

    it('does not swallow what is typed into a field of the open thing: the field has to hear its own keys', () => {
      mount(
        <span className="rd-tok-pop">
          <input id="text" type="text" /><textarea id="area" /><select id="select"><option>one</option></select>
          <span className="rd-common-catch"><b id="catch" tabIndex={0}>Press a key</b></span>
          <span className="rd-ls-cap"><b id="cap" tabIndex={0}>Q</b></span>
        </span>
      )
      for (const id of ['text', 'area', 'select', 'catch', 'cap']) letter(at(`#${id}`), 'q')
      // The show's own listeners stand down for a field by themselves; the guard only has to
      // leave the event whole so the field's handlers, which sit further in, still get it.
      expect(heard).toEqual(['q', 'q', 'q', 'q', 'q'])
    })

    it('stops guarding when the window that set it up has gone', () => {
      mount(<span className="rd-menu"><button id="choice">Choice</button></span>)
      act(() => root.unmount())
      root = createRoot(container)
      const stray = document.createElement('span')
      stray.className = 'rd-menu'
      document.body.appendChild(stray)
      space(document.body)
      stray.remove()
      expect(heard).toEqual(['Space'])
    })
  })

  describe('a menu’s own keys', () => {
    let closed = 0
    function Menu({ open, kind = 'rd-menu' }: { open: boolean; kind?: string }) {
      const ref = useRef<HTMLDivElement>(null)
      useMenuKeys(open, () => { closed += 1 }, ref)
      return (
        <div ref={ref}>
          <button id="opener">Add</button>
          {open && (
            <div className={kind}>
              <button id="one">One</button>
              <button id="two" disabled>Two</button>
              <button id="three">Three</button>
              <button id="four">Four</button>
            </div>
          )}
        </div>
      )
    }
    const mount = (open: boolean, kind?: string): void => act(() => { root.render(<><Menu open={open} kind={kind} /><button id="page">Page</button></>) })
    const focused = (): string | undefined => (document.activeElement as HTMLElement | null)?.id
    const focus = (id: string): void => act(() => { container.querySelector<HTMLElement>(`#${id}`)!.focus() })
    const key = (name: string): KeyboardEvent => press(document.activeElement, { key: name, code: name })

    beforeEach(() => { closed = 0 })

    it('walks down the choices with the down arrow, past one that cannot be chosen, and round again', () => {
      mount(true)
      focus('opener')
      expect([key('ArrowDown'), focused()][1]).toBe('one')
      expect([key('ArrowDown'), focused()][1]).toBe('three')
      expect([key('ArrowDown'), focused()][1]).toBe('four')
      expect([key('ArrowDown'), focused()][1]).toBe('one')
    })

    it('walks up with the up arrow, and from the button that opened it goes to the last', () => {
      mount(true)
      focus('opener')
      expect([key('ArrowUp'), focused()][1]).toBe('four')
      expect([key('ArrowUp'), focused()][1]).toBe('three')
      expect([key('ArrowUp'), focused()][1]).toBe('one')
      expect([key('ArrowUp'), focused()][1]).toBe('four')
    })

    it('goes to its ends with Home and End', () => {
      mount(true)
      focus('three')
      expect([key('End'), focused()][1]).toBe('four')
      expect([key('Home'), focused()][1]).toBe('one')
    })

    it('keeps its arrows from the page behind, where they move through the running order', () => {
      mount(true)
      focus('one')
      const event = key('ArrowDown')
      key('ArrowUp'); key('Home'); key('End')
      expect(heard).toEqual([])
      expect(event.defaultPrevented).toBe(true)
    })

    it('closes on Escape, hands the focus back to the button that opened it, and does not stop the show', () => {
      mount(true)
      focus('three')
      const event = key('Escape')
      expect(closed).toBe(1)
      expect(focused()).toBe('opener')
      expect(heard).toEqual([])
      expect(event.defaultPrevented).toBe(true)
    })

    it('does the same for the file menu', () => {
      mount(true, 'rd-file-menu')
      focus('opener')
      expect([key('ArrowDown'), focused()][1]).toBe('one')
      key('Escape')
      expect(closed).toBe(1)
    })

    it('leaves every other key alone', () => {
      mount(true)
      focus('one')
      key('Enter'); key('Tab')
      expect(heard).toEqual(['Enter', 'Tab'])
      expect(closed).toBe(0)
    })

    it('takes no keys while it is shut: Escape and the arrows are the page’s again', () => {
      mount(false)
      focus('page')
      key('Escape'); key('ArrowDown')
      expect(heard).toEqual(['Escape', 'ArrowDown'])
      expect(closed).toBe(0)
      expect(focused()).toBe('page')
    })

    it('gives the keys back once it has closed', () => {
      mount(true)
      mount(false)
      focus('page')
      key('ArrowDown'); key('Escape')
      expect(heard).toEqual(['ArrowDown', 'Escape'])
      expect(closed).toBe(0)
    })
  })
})

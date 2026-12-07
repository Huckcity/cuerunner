// The words the Packs page types and chooses with. A receiver's name or address is live the
// moment it changes, so a typed word is written once, on the way out of its open word, and
// never a letter at a time; Escape throws it away; and where a stray press must not make
// something, only Enter keeps it.
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Tok } from './words'
import { Choice, Menu, Shown, Typed, TypedNum } from './PacksWords'

let container: HTMLDivElement
let root: Root
let heard: string[] = []
const show = (e: KeyboardEvent): void => { heard.push(e.key) }
let scrolled: Mock

const mount = (node: ReactNode): void => act(() => { root.render(node) })
const at = <T extends Element = HTMLElement>(selector: string): T => container.querySelector<T>(selector)!
const click = (target: Element): void => act(() => { (target as HTMLElement).click() })
const mouseDown = (target: Element): void => act(() => { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
function key(name: string, target: Element | null = document.activeElement): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => { (target ?? document.body).dispatchEvent(event) })
  return event
}
function type(text: string): void {
  const input = at<HTMLInputElement>('.rd-tok-pop input')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setValue.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  heard = []
  window.addEventListener('keydown', show)
  // jsdom lays nothing out and has no scrolling of its own.
  scrolled = vi.fn()
  Element.prototype.scrollIntoView = scrolled as unknown as Element['scrollIntoView']
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  window.removeEventListener('keydown', show)
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
})

/** One word of a sentence with an editor in it, opened by a press as it is on the page. */
function Word({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <p><Tok open={open} onOpen={setOpen} editor={children(() => setOpen(false))}>{label}</Tok></p>
      <button id="elsewhere">Elsewhere</button>
    </div>
  )
}
const open = (): void => click(at('.rd-tok'))
const isOpen = (): boolean => container.querySelector('.rd-tok-pop') !== null

describe('a word that is typed', () => {
  const named = (kept: string[], more: { enterOnly?: boolean } = {}): void =>
    mount(<Word label="Rack A">{() => <Typed value="Rack A" placeholder="Name" onCommit={value => kept.push(value)} {...more} />}</Word>)

  it('writes nothing while it is being typed: a name is live the moment it changes', () => {
    const kept: string[] = []
    named(kept)
    open()
    type('R')
    type('Rack')
    type('Rack B')
    expect(kept).toEqual([])
    expect(isOpen()).toBe(true)
  })

  it('writes what was typed once, when Enter closes the word', () => {
    const kept: string[] = []
    named(kept)
    open()
    type('Rack B')
    key('Enter')
    expect(isOpen()).toBe(false)
    expect(kept).toEqual(['Rack B'])
  })

  it('writes it when a press somewhere else closes the word', () => {
    const kept: string[] = []
    named(kept)
    open()
    type('Rack B')
    mouseDown(at('#elsewhere'))
    expect(kept).toEqual(['Rack B'])
  })

  it('throws it away when Escape closes the word', () => {
    const kept: string[] = []
    named(kept)
    open()
    type('Rack B')
    key('Escape')
    expect(isOpen()).toBe(false)
    expect(kept).toEqual([])
    expect(heard).toEqual([])
  })

  it('writes it without the space around it, and nothing when only the space changed', () => {
    const kept: string[] = []
    named(kept)
    open()
    type('  Rack B  ')
    key('Enter')
    open()
    type('  Rack A ')
    key('Enter')
    expect(kept).toEqual(['Rack B'])
  })

  it('writes nothing for a word opened and closed unchanged', () => {
    const kept: string[] = []
    named(kept)
    open()
    key('Enter')
    open()
    mouseDown(at('#elsewhere'))
    expect(kept).toEqual([])
  })

  it('opens with the cursor in it and its text selected, and says what it is for', () => {
    named([])
    open()
    const field = at<HTMLInputElement>('.rd-tok-pop input')
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6])
    expect(field.getAttribute('aria-label')).toBe('Name')
    expect(field.placeholder).toBe('Name')
  })

  describe('where a stray press must not make something', () => {
    it('keeps it only when Enter closed the word', () => {
      const kept: string[] = []
      named(kept, { enterOnly: true })
      open()
      type('10.0.0.20')
      mouseDown(at('#elsewhere'))
      expect(isOpen()).toBe(false)
      expect(kept).toEqual([])

      open()
      type('10.0.0.20')
      key('Enter')
      expect(kept).toEqual(['10.0.0.20'])
    })

    it('does not put the cursor in it by itself', () => {
      named([], { enterOnly: true })
      open()
      expect(document.activeElement).not.toBe(at('.rd-tok-pop input'))
    })
  })
})

describe('a number that is typed', () => {
  interface Opts { value?: number; min?: number; max?: number; places?: number; below?: boolean; note?: string; back?: { label: string; value: number } }
  const numbered = (kept: number[], { value = 20, min = 0, max = 100, places = 0, below = false, note, back }: Opts = {}): void =>
    mount(
      <Word label={`${value}`}>{close => (
        <TypedNum value={value} unit="%" min={min} max={max} places={places} below={below} note={note}
          back={back === undefined ? undefined : { ...back, done: close }} onCommit={next => kept.push(next)} />
      )}</Word>
    )
  const typed = (text: string, opts?: Opts, leave = 'Enter'): number[] => {
    const kept: number[] = []
    numbered(kept, opts)
    open()
    type(text)
    if (leave === 'away') mouseDown(at('#elsewhere')); else key(leave)
    return kept
  }

  it('is written once, on the way out, by Enter or by a press somewhere else', () => {
    const kept: number[] = []
    numbered(kept)
    open()
    type('3')
    type('35')
    expect(kept).toEqual([])
    key('Enter')
    expect(kept).toEqual([35])
    expect(typed('35', undefined, 'away')).toEqual([35])
  })

  it('is thrown away by Escape', () => {
    expect(typed('35', undefined, 'Escape')).toEqual([])
  })

  it('is brought inside its limits', () => {
    expect(typed('250')).toEqual([100])
    expect(typed('-4', { min: 5 })).toEqual([5])
  })

  it('is rounded to the places it is kept to', () => {
    expect(typed('35.6')).toEqual([36])
    expect(typed('470.1256', { max: 900, places: 3 })).toEqual([470.126])
  })

  it('reads a comma as the decimal point, and a typeset minus as a minus', () => {
    expect(typed('606,5', { max: 900, places: 1 })).toEqual([606.5])
    expect(typed('−12', { min: -50, max: 50 })).toEqual([-12])
  })

  it('changes nothing for something that is not a number, an empty field, or the number it already was', () => {
    expect(typed('lots')).toEqual([])
    expect(typed('')).toEqual([])
    expect(typed('   ')).toEqual([])
    expect(typed('20')).toEqual([])
    expect(typed('20.2')).toEqual([])
  })

  it('takes a level that is always under zero without its minus sign', () => {
    expect(typed('70', { value: -80, min: -120, max: -20, below: true })).toEqual([-70])
    expect(typed('-70', { value: -80, min: -120, max: -20, below: true })).toEqual([-70])
    expect(typed('5', { value: -80, min: -120, max: -20, below: true })).toEqual([-20])
  })

  it('shows its unit, the note it is given, and says the unit to a screen reader', () => {
    numbered([], { note: 'Most packs warn at 20.' })
    open()
    expect(at('.rd-tok-pop .rd-num-edit').textContent).toBe('%')
    expect(at('.rd-tok-pop em').textContent).toBe('Most packs warn at 20.')
    expect(at('.rd-tok-pop input').getAttribute('aria-label')).toBe('%')
  })

  it('offers the usual value again, and pressing that writes it whatever was typed', () => {
    const kept: number[] = []
    numbered(kept, { value: 40, back: { label: 'Back to 25%', value: 25 } })
    open()
    type('90')
    const back = at<HTMLButtonElement>('.rd-tok-pop button')
    expect(back.textContent).toBe('Back to 25%')
    click(back)
    expect(isOpen()).toBe(false)
    expect(kept).toEqual([25])
  })

  it('is brought into view as its word opens', () => {
    numbered([])
    open()
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect(scrolled.mock.contexts[0]).toBe(at('.rd-tok-pop'))
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' })
  })
})

describe('whatever else an open word holds', () => {
  it('is brought into view whole as it opens: the editor, not only what is in it', () => {
    mount(<Word label="Channel 3">{() => <Shown><button>Channel 4</button></Shown>}</Word>)
    open()
    expect(scrolled).toHaveBeenCalledTimes(1)
    expect(scrolled.mock.contexts[0]).toBe(at('.rd-tok-pop'))
  })

  it('brings itself into view when it is not inside a word', () => {
    mount(<Shown><button>Channel 4</button></Shown>)
    expect(scrolled.mock.contexts[0]).toBe(at('.rd-pk-shown'))
  })
})

describe('a button that opens a short list', () => {
  const picked: string[] = []
  const menu = (more: { disabled?: boolean; quiet?: boolean; main?: boolean } = {}): void => {
    picked.length = 0
    mount(
      <div>
        <Menu label="Add a receiver" {...more}>
          <Choice say="Shure, by its address" onPick={() => picked.push('shure')}>Shure</Choice>
          <Choice onPick={() => picked.push('sennheiser')}>Sennheiser</Choice>
        </Menu>
        <button id="elsewhere">Elsewhere</button>
      </div>
    )
  }
  const opener = (): HTMLButtonElement => at<HTMLButtonElement>('.rd-pk-menu > button')
  const list = (): HTMLElement | null => container.querySelector('[role="menu"]')
  const choices = (): HTMLButtonElement[] => [...container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]

  it('is shut until pressed, and says so', () => {
    menu()
    expect(list()).toBeNull()
    expect(opener().getAttribute('aria-expanded')).toBe('false')
    expect(opener().getAttribute('aria-haspopup')).toBe('menu')
    click(opener())
    expect(opener().getAttribute('aria-expanded')).toBe('true')
    expect(choices().map(choice => choice.querySelector('b')?.textContent)).toEqual(['Shure', 'Sennheiser'])
    expect(choices()[0].querySelector('small')?.textContent).toBe('Shure, by its address')
    expect(choices()[1].querySelector('small')).toBeNull()
  })

  it('shuts on a second press of its button', () => {
    menu()
    click(opener())
    click(opener())
    expect(list()).toBeNull()
  })

  it('does what the choice pressed does, and shuts', () => {
    menu()
    click(opener())
    click(choices()[1])
    expect(picked).toEqual(['sennheiser'])
    expect(list()).toBeNull()
  })

  it('shuts on a press somewhere else, and stays open for a press inside it', () => {
    menu()
    click(opener())
    mouseDown(list()!)
    expect(list()).not.toBeNull()
    mouseDown(at('#elsewhere'))
    expect(list()).toBeNull()
  })

  it('shuts on Escape, which goes no further: it does not stop the show', () => {
    menu()
    click(opener())
    const event = key('Escape', choices()[0])
    expect(list()).toBeNull()
    expect(heard).toEqual([])
    expect(event.defaultPrevented).toBe(true)
  })

  it('leaves Escape to the page while it is shut', () => {
    menu()
    key('Escape', opener())
    expect(heard).toEqual(['Escape'])
  })

  it('is brought into view as it opens, for a button near the foot of the page', () => {
    menu()
    click(opener())
    expect(scrolled.mock.contexts[0]).toBe(list())
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('cannot be opened while it is switched off', () => {
    menu({ disabled: true })
    expect(opener().disabled).toBe(true)
    click(opener())
    expect(list()).toBeNull()
  })
})

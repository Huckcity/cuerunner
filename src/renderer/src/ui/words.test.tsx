// A setting is a word in a sentence: press it and it opens to be changed where it stands.
// These are the rules every sentence in the window leans on: how a word opens and closes,
// what closing it keeps and what Escape throws away, that the keys it takes go no further,
// and that its editor is brought into view when the word sits at the edge of its panel.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Num, percent, Pick, seconds, Text, Tok, useWords } from './words'

let container: HTMLDivElement
let root: Root
/** The keys that got as far as the show: Escape there stops everything, Enter is a press of GO on some desks. */
let heard: string[] = []
const show = (e: KeyboardEvent): void => { heard.push(e.key) }

const mount = (node: ReactNode): void => act(() => { root.render(node) })
const at = <T extends Element = HTMLElement>(selector: string): T => container.querySelector<T>(selector)!
const word = (): HTMLElement => at('.rd-tok')
const editor = (): HTMLElement | null => container.querySelector('.rd-tok-pop')
const click = (target: Element): void => act(() => { (target as HTMLElement).click() })
const mouseDown = (target: Element): void => act(() => { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
function key(name: string, target: Element | null = document.activeElement): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => { (target ?? document.body).dispatchEvent(event) })
  return event
}
/** Types into a field the way a keyboard does, so a field that follows each letter hears it. */
function type(input: HTMLInputElement, text: string): void {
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
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  window.removeEventListener('keydown', show)
  vi.restoreAllMocks()
})

/** A sentence with one typed word, and a place to press that is not the word. */
function Named({ kept, start = 'Rain' }: { kept: (value: string) => void; start?: string }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(start)
  return (
    <div>
      <p>Play <Tok open={open} onOpen={setOpen} editor={<Text value={name} placeholder="Name" onChange={value => { setName(value); kept(value) }} />}>{name}</Tok>.</p>
      <button id="elsewhere">Elsewhere</button>
    </div>
  )
}

describe('a word that opens', () => {
  it('shows only the word until it is pressed, then its editor under it', () => {
    mount(<Named kept={() => {}} />)
    expect(word().textContent).toBe('Rain')
    expect(word().getAttribute('role')).toBe('button')
    expect(editor()).toBeNull()

    click(word())
    expect(editor()).not.toBeNull()
    expect(word().getAttribute('data-open')).toBe('true')
  })

  it('closes on a second press of the word', () => {
    mount(<Named kept={() => {}} />)
    click(word())
    click(word())
    expect(editor()).toBeNull()
  })

  it('opens from the keyboard with Enter, and Enter on the open word closes it again', () => {
    mount(<Named kept={() => {}} />)
    act(() => word().focus())
    key('Enter', word())
    expect(editor()).not.toBeNull()
    act(() => word().focus())
    key('Enter', word())
    expect(editor()).toBeNull()
  })

  it('puts the cursor in a typed word as it opens, with what is there selected to be typed over', () => {
    mount(<Named kept={() => {}} />)
    click(word())
    const field = at<HTMLInputElement>('.rd-tok-pop input')
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 4])
  })

  it('keeps what was typed when Enter closes it', () => {
    const kept: string[] = []
    mount(<Named kept={value => kept.push(value)} />)
    click(word())
    type(at<HTMLInputElement>('.rd-tok-pop input'), 'Thunder')
    key('Enter')
    expect(editor()).toBeNull()
    expect(kept).toEqual(['Thunder'])
    expect(word().textContent).toBe('Thunder')
  })

  it('keeps what was typed when a press somewhere else closes it', () => {
    const kept: string[] = []
    mount(<Named kept={value => kept.push(value)} />)
    click(word())
    type(at<HTMLInputElement>('.rd-tok-pop input'), 'Thunder')
    mouseDown(at('#elsewhere'))
    expect(editor()).toBeNull()
    expect(kept).toEqual(['Thunder'])
  })

  it('throws away what was typed when Escape closes it', () => {
    const kept: string[] = []
    mount(<Named kept={value => kept.push(value)} />)
    click(word())
    type(at<HTMLInputElement>('.rd-tok-pop input'), 'Thunder')
    key('Escape')
    expect(editor()).toBeNull()
    expect(kept).toEqual([])
    expect(word().textContent).toBe('Rain')
  })

  it('does not write a word that was opened and closed unchanged', () => {
    const kept: string[] = []
    mount(<Named kept={value => kept.push(value)} />)
    click(word())
    key('Enter')
    click(word())
    mouseDown(at('#elsewhere'))
    expect(kept).toEqual([])
  })

  it('stays open for a press inside its own editor', () => {
    mount(<Named kept={() => {}} />)
    click(word())
    mouseDown(at('.rd-tok-pop input'))
    mouseDown(editor()!)
    expect(editor()).not.toBeNull()
  })

  it('takes the Escape and the Enter that close it whole: neither reaches the show', () => {
    mount(<Named kept={() => {}} />)
    click(word())
    key('Escape')
    click(word())
    key('Enter')
    expect(heard).toEqual([])
  })

  it('leaves Enter on a choice to press that choice, and still keeps it from the show', () => {
    mount(<Tok open onOpen={open => { if (!open) throw new Error('closed') }} editor={<Pick value="a" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} onChange={() => {}} />}>A</Tok>)
    const event = key('Enter', container.querySelectorAll('.rd-pick button')[1])
    // The press itself is the browser's to make, so long as nothing has refused it.
    expect(event.defaultPrevented).toBe(false)
    expect(editor()).not.toBeNull()
    expect(heard).toEqual([])
  })

  it('takes them ahead of anything that began listening after it opened', () => {
    mount(<Named kept={() => {}} />)
    click(word())
    const later: string[] = []
    const listener = (e: KeyboardEvent): void => { later.push(e.key) }
    document.addEventListener('keydown', listener, true)
    key('Escape')
    document.removeEventListener('keydown', listener, true)
    expect(later).toEqual([])
  })

  it('leaves Escape and Enter to the page while it is shut', () => {
    mount(<Named kept={() => {}} />)
    key('Escape', at('#elsewhere'))
    key('Enter', at('#elsewhere'))
    expect(heard).toEqual(['Escape', 'Enter'])
  })

  it('lets every other key through to its editor', () => {
    mount(<Named kept={() => {}} />)
    click(word())
    key('ArrowDown')
    key('a')
    expect(editor()).not.toBeNull()
    expect(heard).toEqual(['ArrowDown', 'a'])
  })

  it('reads as something to add when it offers what the sentence does not have yet', () => {
    mount(<Tok open={false} onOpen={() => {}} editor={<i />} add>+</Tok>)
    expect(word().title).toBe('Add')
    expect(word().className).toContain('rd-tok-add')
  })
})

describe('one word of a sentence open at a time', () => {
  function Sentence({ about }: { about: string }) {
    const { tok, open } = useWords(about)
    return (
      <p data-open-word={open ?? ''}>
        Play {tok('what', 'Rain', <i id="what-editor" />)} at {tok('level', '80%', <i id="level-editor" />)} {tok('more', '+', <i id="more-editor" />, true)}
      </p>
    )
  }
  const words = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.rd-tok')]

  it('opens the word pressed and closes the one that was open', () => {
    mount(<Sentence about="cue-1" />)
    click(words()[0])
    expect(container.querySelector('#what-editor')).not.toBeNull()
    click(words()[1])
    expect(container.querySelector('#what-editor')).toBeNull()
    expect(container.querySelector('#level-editor')).not.toBeNull()
    expect(container.querySelectorAll('.rd-tok-pop')).toHaveLength(1)
  })

  it('closes its open word when the sentence becomes about something else', () => {
    mount(<Sentence about="cue-1" />)
    click(words()[1])
    mount(<Sentence about="cue-1" />)
    expect(container.querySelector('#level-editor')).not.toBeNull()
    mount(<Sentence about="cue-2" />)
    expect(container.querySelectorAll('.rd-tok-pop')).toHaveLength(0)
  })

  it('marks the word that offers more as an addition', () => {
    mount(<Sentence about="cue-1" />)
    expect(words().map(entry => entry.title)).toEqual(['', '', 'Add'])
  })
})

describe('the editors a word opens', () => {
  it('lists a choice’s options with the one in force marked, and answers with the one pressed', () => {
    const chosen: string[] = []
    mount(<Pick value="on-end" options={[{ value: 'none', label: 'wait for GO' }, { value: 'on-end', label: 'start the next one when this ends' }]} onChange={value => chosen.push(value)} />)
    const options = [...container.querySelectorAll<HTMLButtonElement>('.rd-pick button')]
    expect(options.map(option => [option.textContent, option.getAttribute('data-on')])).toEqual([
      ['wait for GO', 'false'],
      ['start the next one when this ends', 'true']
    ])
    click(options[0])
    expect(chosen).toEqual(['none'])
  })

  it('takes a number as it is typed, with its unit beside it', () => {
    const typed: number[] = []
    mount(<Num value={2} unit="s" onChange={value => typed.push(value)} />)
    expect(at('.rd-num-edit').textContent).toBe('s')
    const field = at<HTMLInputElement>('input')
    expect(document.activeElement).toBe(field)
    type(field, '3.5')
    expect(typed).toEqual([3.5])
  })

  it('holds a typed number inside its limits', () => {
    const typed: number[] = []
    mount(<Num value={50} unit="%" min={10} max={100} onChange={value => typed.push(value)} />)
    type(at<HTMLInputElement>('input'), '250')
    type(at<HTMLInputElement>('input'), '4')
    type(at<HTMLInputElement>('input'), '60')
    expect(typed).toEqual([100, 10, 60])
  })

  it('leaves what is being typed alone while the number it wrote is held inside its limits', () => {
    // The least is 2 and the hand is on its way to 12: the 1 is written as 2, and the field
    // must still read 1 for the next key to make 12 of it, not 22.
    function Times() {
      const [count, setCount] = useState(3)
      return <><Num value={count} unit="times" min={2} max={999} step={1} onChange={setCount} /><output>{count}</output><button id="elsewhere">Elsewhere</button></>
    }
    mount(<Times />)
    const field = at<HTMLInputElement>('input')
    type(field, '1')
    expect(at('output').textContent).toBe('2')
    expect(field.value).toBe('1')
    type(field, '12')
    expect(at('output').textContent).toBe('12')

    // Left on a number its limits changed, the field reads what was kept.
    type(field, '1')
    act(() => at('#elsewhere').focus())
    expect(field.value).toBe('2')
  })

  it('never takes a number below nothing unless it is told it may', () => {
    const typed: number[] = []
    mount(<Num value={2} unit="s" onChange={value => typed.push(value)} />)
    type(at<HTMLInputElement>('input'), '-3')
    expect(typed).toEqual([0])
  })

  it('keeps a typed word on Enter or on leaving it, and writes nothing when it has not changed', () => {
    const kept: string[] = []
    mount(<><Text value="Rain" placeholder="Name" onChange={value => kept.push(value)} /><button id="elsewhere">Elsewhere</button></>)
    const field = at<HTMLInputElement>('input')
    expect(field.placeholder).toBe('Name')
    key('Enter', field)
    expect(kept).toEqual([])
    expect(document.activeElement).not.toBe(field)

    act(() => field.focus())
    type(field, 'Thunder')
    key('Enter', field)
    expect(kept).toEqual(['Thunder'])

    act(() => field.focus())
    type(field, 'Wind')
    act(() => at('#elsewhere').focus())
    expect(kept).toEqual(['Thunder', 'Wind'])
  })

  it('writes a time in seconds to the tenth and a level as a whole percentage', () => {
    expect(seconds(0)).toBe('0s')
    expect(seconds(1500)).toBe('1.5s')
    expect(seconds(2000)).toBe('2s')
    expect(seconds(2449)).toBe('2.4s')
    expect(seconds(61_000)).toBe('61s')
    expect(percent(0)).toBe('0%')
    expect(percent(0.5)).toBe('50%')
    expect(percent(0.826)).toBe('83%')
    expect(percent(1.2)).toBe('120%')
  })
})

describe('an editor at the edge of its panel', () => {
  type Box = { top?: number; bottom?: number; left?: number; right?: number }
  /** Where things are on screen, by class: jsdom lays nothing out, so the test says. */
  let boxes: Record<string, Box> = {}
  const rect = ({ top = 0, bottom = 0, left = 0, right = 0 }: Box): DOMRect =>
    ({ top, bottom, left, right, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => ({}) })

  beforeEach(() => {
    boxes = {}
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      for (const [className, box] of Object.entries(boxes)) if (this.classList.contains(className)) return rect(box)
      return rect({})
    })
  })

  /** A panel that scrolls, 400 tall on screen from 100 down, with more in it than it shows. */
  function Panel({ open, inner = false }: { open: boolean; inner?: boolean }) {
    const tok = <Tok open={open} onOpen={() => {}} editor={<i />}>word</Tok>
    return (
      <div className="rd-bounds" style={{ overflowX: 'hidden' }}>
        <div className="panel" style={{ overflowY: 'auto' }}>
          {inner ? <div className="short" style={{ overflowY: 'auto' }}><p>{tok}</p></div> : <p>{tok}</p>}
        </div>
      </div>
    )
  }
  function sized(selector: string, scrollHeight: number, clientHeight: number): HTMLElement {
    const el = at(selector)
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight })
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight })
    return el
  }
  function openIn(pop: Box, inner = false): HTMLElement {
    mount(<Panel open={false} inner={inner} />)
    const panel = sized('.panel', 1200, 400)
    if (inner) sized('.short', 60, 60)
    boxes = { panel: { top: 100, bottom: 500, left: 0, right: 600 }, 'rd-bounds': { top: 100, bottom: 500, left: 0, right: 600 }, 'rd-tok-pop': pop }
    mount(<Panel open inner={inner} />)
    return panel
  }

  it('moves the panel just far enough to show all of an editor that would hang below its foot', () => {
    // 620 is 120 past the foot; ten more keeps it off the edge.
    const panel = openIn({ top: 460, bottom: 620 })
    expect(panel.scrollTop).toBe(130)
  })

  it('leaves the panel where it is when the editor is in view already', () => {
    const panel = openIn({ top: 200, bottom: 360 })
    expect(panel.scrollTop).toBe(0)
  })

  it('never moves the word it hangs from out of the top to show the foot of a tall editor', () => {
    // 210 over, but the editor's top is only 50 below the panel's: 40 is kept for the word.
    const panel = openIn({ top: 150, bottom: 700 })
    expect(panel.scrollTop).toBe(10)
  })

  it('moves the panel that scrolls, past a box around the word that has nothing to scroll', () => {
    const panel = openIn({ top: 460, bottom: 620 }, true)
    expect(panel.scrollTop).toBe(130)
    expect(at('.short').scrollTop).toBe(0)
  })

  it('does it once, as the word opens: the panel can be scrolled by hand with the word open', () => {
    const panel = openIn({ top: 460, bottom: 620 })
    panel.scrollTop = 0
    mount(<Panel open />)
    expect(panel.scrollTop).toBe(0)
  })

  it('pulls an editor that would run off the side back inside its panel, twelve clear of the edge', () => {
    openIn({ top: 200, bottom: 360, left: 500, right: 650 })
    expect(editor()!.style.transform).toBe('translateX(-62px)')
  })

  it('leaves an editor that fits where it opens, under its word', () => {
    openIn({ top: 200, bottom: 360, left: 300, right: 450 })
    expect(editor()!.style.transform).toBe('')
  })

  it('measures again on every draw, because a change made in the editor can move its word', () => {
    openIn({ top: 200, bottom: 360, left: 500, right: 650 })
    boxes['rd-tok-pop'] = { top: 200, bottom: 360, left: 300, right: 450 }
    mount(<Panel open />)
    expect(editor()!.style.transform).toBe('')
  })

  it('puts a panel back that a field dragged sideways as it took the cursor', () => {
    mount(<Panel open={false} />)
    const panel = sized('.panel', 1200, 400)
    panel.scrollLeft = 80
    at('.rd-bounds').scrollLeft = 30
    boxes = { 'rd-tok-pop': { top: 200, bottom: 360 } }
    mount(<Panel open />)
    expect(panel.scrollLeft).toBe(0)
    expect(at('.rd-bounds').scrollLeft).toBe(0)
  })
})

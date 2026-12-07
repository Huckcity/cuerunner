// How a fade runs, for every cue that fades: one set of words for the shapes, one way to
// choose between them, and one curve to draw by its two handles. A shape is chosen by what it
// does ("quick at first"), and a curve of the user's own keeps its handles when it is chosen
// again.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DEFAULT_BEZIER, FADE_SHAPE_PRESETS, shapePath, type FadeShape } from '../../../../shared/fadeShape'
import { choiceOf, SHAPE_CHOICES, SHAPE_SAID, ShapeEditor, ShapeGlyph, ShapePick, ShapePlot, type DrawnShape } from './shape'

let container: HTMLDivElement
let root: Root
const mount = (node: React.ReactNode): void => act(() => { root.render(node) })
const click = (target: Element): void => act(() => { (target as HTMLElement).click() })
const options = (): HTMLButtonElement[] => [...container.querySelectorAll<HTMLButtonElement>('.rd-shape-pick button')]
const option = (says: string): HTMLButtonElement => options().find(entry => entry.textContent === says)!

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

const OWN: DrawnShape = { kind: 'bezier', x1: 0.2, y1: 0.9, x2: 0.6, y2: 0.1 }

describe('the shapes by name', () => {
  it('reads a named shape as itself and any drawn curve as the one choice', () => {
    for (const preset of FADE_SHAPE_PRESETS) expect(choiceOf({ kind: 'preset', preset })).toBe(preset)
    expect(choiceOf(OWN)).toBe('bezier')
    expect(choiceOf(DEFAULT_BEZIER)).toBe('bezier')
  })

  it('offers every shape a fade can have, with the curve of your own last', () => {
    expect(SHAPE_CHOICES).toEqual([...FADE_SHAPE_PRESETS, 'bezier'])
  })

  it('says each one by what it does to the fade, each in different words', () => {
    const said = SHAPE_CHOICES.map(choice => SHAPE_SAID[choice])
    expect(said).toEqual(['steady', 'gentle at both ends', 'quick at first', 'slow at first', 'equal power', 'a curve of your own'])
    expect(new Set(said).size).toBe(said.length)
  })
})

describe('a shape drawn small', () => {
  const path = (): string => container.querySelector('path')!.getAttribute('d')!
  const flipped = (): boolean => container.querySelector('path')!.hasAttribute('transform')

  it('is named for someone who cannot see it', () => {
    mount(<ShapeGlyph shape={{ kind: 'preset', preset: 'logarithmic' }} />)
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('quick at first')
    mount(<ShapeGlyph shape={OWN} />)
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('a curve of your own')
  })

  it('is the curve the fade will follow, and falls instead of rising for a fade out', () => {
    mount(<ShapeGlyph shape={{ kind: 'preset', preset: 'sCurve' }} />)
    expect(path()).toBe(shapePath({ kind: 'preset', preset: 'sCurve' }, 18, 11))
    expect(flipped()).toBe(false)
    mount(<ShapeGlyph shape={{ kind: 'preset', preset: 'sCurve' }} down />)
    expect(flipped()).toBe(true)
  })
})

describe('choosing a shape', () => {
  it('lists them by name with the one in force marked', () => {
    mount(<ShapePick value="logarithmic" onChange={() => {}} />)
    expect(options().map(entry => entry.textContent)).toEqual(SHAPE_CHOICES.map(choice => SHAPE_SAID[choice]))
    expect(options().filter(entry => entry.getAttribute('data-on') === 'true').map(entry => entry.textContent)).toEqual(['quick at first'])
  })

  it('says each one\'s name once to someone who cannot see them: the drawing beside the name is not read as well', () => {
    mount(<ShapePick value="linear" onChange={() => {}} />)
    for (const entry of options()) {
      expect(entry.querySelector('[role="img"], [aria-label]')).toBeNull()
      expect(entry.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('answers with the shape pressed', () => {
    const chosen: string[] = []
    mount(<ShapePick value="linear" onChange={choice => chosen.push(choice)} />)
    click(option('gentle at both ends'))
    click(option('a curve of your own'))
    expect(chosen).toEqual(['sCurve', 'bezier'])
  })

  it('draws each shape beside its name', () => {
    mount(<ShapePick value="linear" onChange={() => {}} />)
    expect(option('slow at first').querySelector('path')?.getAttribute('d')).toBe(shapePath({ kind: 'preset', preset: 'exponential' }, 18, 11))
  })

  it('shows the curve that was drawn beside "a curve of your own", and a sample until one has been', () => {
    mount(<ShapePick value="linear" onChange={() => {}} />)
    const sample = option('a curve of your own').querySelector('path')!.getAttribute('d')
    mount(<ShapePick value="bezier" drawn={OWN} onChange={() => {}} />)
    const own = option('a curve of your own').querySelector('path')!.getAttribute('d')
    expect(own).toBe(shapePath(OWN, 18, 11))
    expect(own).not.toBe(sample)
    // The sample is a curve, not a straight line: it must not look like "steady".
    expect(sample).not.toBe(shapePath({ kind: 'preset', preset: 'linear' }, 18, 11))
  })
})

describe('a word’s editor for how a fade runs', () => {
  function Fade({ start, changed }: { start: FadeShape; changed: (shape: FadeShape) => void }) {
    const [shape, setShape] = useState(start)
    return <ShapeEditor shape={shape} onChange={next => { setShape(next); changed(next) }} />
  }
  const plot = (): Element | null => container.querySelector('.rd-shape-plot')

  it('writes a named shape when one is chosen, and has no curve to draw for it', () => {
    const changed: FadeShape[] = []
    mount(<Fade start={{ kind: 'preset', preset: 'linear' }} changed={shape => changed.push(shape)} />)
    expect(plot()).toBeNull()
    click(option('equal power'))
    expect(changed).toEqual([{ kind: 'preset', preset: 'equalPower' }])
    expect(plot()).toBeNull()
  })

  it('starts a curve of your own from an even one, and opens it to be drawn', () => {
    const changed: FadeShape[] = []
    mount(<Fade start={{ kind: 'preset', preset: 'linear' }} changed={shape => changed.push(shape)} />)
    click(option('a curve of your own'))
    expect(changed).toEqual([DEFAULT_BEZIER])
    expect(plot()).not.toBeNull()
  })

  it('keeps the curve that is drawn when "a curve of your own" is pressed again', () => {
    const changed: FadeShape[] = []
    mount(<Fade start={OWN} changed={shape => changed.push(shape)} />)
    expect(plot()).not.toBeNull()
    click(option('a curve of your own'))
    expect(changed).toEqual([OWN])
  })

  it('draws the curve on dark ground, in either room', () => {
    mount(<Fade start={OWN} changed={() => {}} />)
    expect(plot()?.closest('.rd-dark')).not.toBeNull()
  })

  it('puts the curve away when a named shape is chosen over it', () => {
    mount(<Fade start={OWN} changed={() => {}} />)
    click(option('steady'))
    expect(plot()).toBeNull()
  })
})

describe('a curve drawn by hand', () => {
  /** The plot is 240 by 120 on screen, its corner at 100, 50. */
  const BOX = { left: 100, top: 50, width: 240, height: 120, right: 340, bottom: 170, x: 100, y: 50, toJSON: () => ({}) }
  let drawn: DrawnShape[] = []

  beforeEach(() => {
    drawn = []
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(BOX)
  })

  const handle = (which: 1 | 2): SVGCircleElement => container.querySelector<SVGCircleElement>(`.rd-shape-handle[data-handle="${which}"]`)!
  const grab = (which: 1 | 2): void => act(() => { handle(which).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  const moveTo = (clientX: number, clientY: number): void => act(() => { window.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY })) })
  const letGo = (): void => act(() => { window.dispatchEvent(new MouseEvent('pointerup')) })
  // A drag ends when the pointer is let go, in a test as on a desk.
  afterEach(letGo)
  const plotOf = (shape: DrawnShape, down = false): void => mount(<ShapePlot shape={shape} down={down} onChange={next => drawn.push(next)} />)

  it('stands its handles where the curve’s two points are: time left to right, the change bottom to top', () => {
    plotOf(OWN)
    expect(Number(handle(1).getAttribute('cx'))).toBeCloseTo(0.2 * 240)
    expect(Number(handle(1).getAttribute('cy'))).toBeCloseTo((1 - 0.9) * 120)
    expect(Number(handle(2).getAttribute('cx'))).toBeCloseTo(0.6 * 240)
    expect(Number(handle(2).getAttribute('cy'))).toBeCloseTo((1 - 0.1) * 120)
  })

  it('moves the first handle with the pointer, as shares of the plot, and leaves the second alone', () => {
    plotOf(OWN)
    grab(1)
    moveTo(100 + 60, 50 + 30)
    expect(drawn).toEqual([{ ...OWN, x1: 0.25, y1: 0.75 }])
  })

  it('moves the second handle and leaves the first alone', () => {
    plotOf(OWN)
    grab(2)
    moveTo(100 + 180, 50 + 90)
    expect(drawn).toEqual([{ ...OWN, x2: 0.75, y2: 0.25 }])
  })

  it('holds a handle inside the plot however far the pointer goes', () => {
    plotOf(OWN)
    grab(1)
    moveTo(0, 0)
    moveTo(900, 900)
    expect(drawn).toEqual([{ ...OWN, x1: 0, y1: 1 }, { ...OWN, x1: 1, y1: 0 }])
  })

  it('keeps a handle to the thousandth', () => {
    plotOf(OWN)
    grab(1)
    moveTo(100 + 80, 50 + 40)
    expect(drawn).toEqual([{ ...OWN, x1: 0.333, y1: 0.667 }])
  })

  it('stops following once the pointer is let go', () => {
    plotOf(OWN)
    grab(1)
    moveTo(160, 80)
    letGo()
    moveTo(200, 100)
    expect(drawn).toHaveLength(1)
  })

  it('reads a fade out the other way up: the change runs top to bottom', () => {
    plotOf(OWN, true)
    expect(Number(handle(1).getAttribute('cy'))).toBeCloseTo(0.9 * 120)
    grab(1)
    moveTo(100 + 60, 50 + 30)
    expect(drawn).toEqual([{ ...OWN, x1: 0.25, y1: 0.25 }])
  })

  it('says what it is and how it is worked', () => {
    plotOf(OWN)
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('The curve, start to end. Drag its two handles.')
  })
})

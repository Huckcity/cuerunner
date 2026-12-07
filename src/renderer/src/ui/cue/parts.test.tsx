// What a cue's details are made of. A plain cue is not a page of things it does not do: one
// or two facts it could have are offered by name, more than that wait behind one quiet line.
// Every sentence that was added can be taken out again, what is drawn sits on dark ground in
// either room, and how the cue's last run went is one line that is not there until it has run.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Cue, CueType } from '../../../../shared/cue'
import { createCue, formatClock } from '../../utils/cueDefaults'
import { useStore, type CueRunResult } from '../../store'
import { Adder, Drop, Instrument, LastRan, Line, Lines, Unset, Warn, type Offer } from './parts'

let container: HTMLDivElement
let root: Root
const mount = (node: React.ReactNode): void => act(() => { root.render(node) })
const click = (target: Element): void => act(() => { (target as HTMLElement).click() })
const buttons = (): HTMLButtonElement[] => [...container.querySelectorAll<HTMLButtonElement>('button')]
const said = (): string[] => buttons().map(entry => entry.textContent ?? '')
const button = (says: string): HTMLButtonElement => buttons().find(entry => entry.textContent === says)!

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('the facts a cue could have and does not', () => {
  /** A cue's details: each fact is offered until it is added, as a cue type's module writes them. */
  function Details({ facts, has = [], label, added }: { facts: string[]; has?: string[]; label?: string; added?: (id: string) => void }) {
    const [present, setPresent] = useState(has)
    const offers: Offer[] = facts.map(fact => ({
      id: fact, label: fact, present: present.includes(fact),
      add: () => { setPresent(now => [...now, fact]); added?.(fact) }
    }))
    return <Adder offers={offers} label={label} />
  }

  it('offers one or two by name, a press from being added', () => {
    mount(<Details facts={['A fade in']} />)
    expect(said()).toEqual(['A fade in'])
    mount(<Details facts={['A fade in', 'Loops']} key="two" />)
    expect(said()).toEqual(['A fade in', 'Loops'])
  })

  it('folds more than two behind one quiet line', () => {
    mount(<Details facts={['A fade in', 'Loops', 'A level']} />)
    expect(said()).toEqual(['More it can do'])
    expect(button('More it can do').getAttribute('aria-expanded')).toBe('false')
  })

  it('counts only what the cue does not have yet towards the fold', () => {
    mount(<Details facts={['A fade in', 'Loops', 'A level', 'A speed']} has={['Loops', 'A speed']} />)
    expect(said()).toEqual(['A fade in', 'A level'])
  })

  it('lays them all out when the line is pressed', () => {
    mount(<Details facts={['A fade in', 'Loops', 'A level', 'A speed']} />)
    click(button('More it can do'))
    expect(said()).toEqual(['A fade in', 'Loops', 'A level', 'A speed'])
  })

  it('adds the one chosen and folds the rest away again', () => {
    const added: string[] = []
    mount(<Details facts={['A fade in', 'Loops', 'A level', 'A speed']} added={id => added.push(id)} />)
    click(button('More it can do'))
    click(button('Loops'))
    expect(added).toEqual(['Loops'])
    expect(said()).toEqual(['More it can do'])
  })

  it('names the last two once adding has brought the cue down to them', () => {
    mount(<Details facts={['A fade in', 'Loops', 'A level']} />)
    click(button('More it can do'))
    click(button('A level'))
    expect(said()).toEqual(['A fade in', 'Loops'])
    click(button('A fade in'))
    expect(said()).toEqual(['Loops'])
  })

  it('is gone when there is nothing left to offer', () => {
    mount(<Details facts={['A fade in']} />)
    click(button('A fade in'))
    expect(container.querySelector('.rd-adder')).toBeNull()
    expect(container.textContent).toBe('')
  })

  it('says its quiet line in the words it is given', () => {
    mount(<Details facts={['A key', 'A time of day', 'A MIDI note']} label="How else it is fired" />)
    expect(said()).toEqual(['How else it is fired'])
  })
})

describe('taking a sentence out again', () => {
  it('is a cross that says what it takes out, to the eye and to a screen reader', () => {
    mount(<Drop onPress={() => {}} />)
    expect(buttons()[0].title).toBe('Take this out')
    expect(buttons()[0].getAttribute('aria-label')).toBe('Take this out')
    mount(<Drop onPress={() => {}} what="the fade in" />)
    expect(buttons()[0].title).toBe('Take the fade in out')
    mount(<Drop onPress={() => {}} title="Play it straight" />)
    expect(buttons()[0].getAttribute('aria-label')).toBe('Play it straight')
  })

  it('takes it out on a press', () => {
    let taken = 0
    mount(<Drop onPress={() => { taken += 1 }} />)
    click(buttons()[0])
    expect(taken).toBe(1)
  })
})

describe('more sentences about a cue', () => {
  it('sets each as a sentence of its own in one box, a quieter one marked so', () => {
    mount(<Lines><Line>It fades in over 2s.</Line><Line dim>It plays once.</Line></Lines>)
    const lines = [...container.querySelectorAll('.rd-lines > p.rd-line')]
    expect(lines.map(line => line.textContent)).toEqual(['It fades in over 2s.', 'It plays once.'])
    expect(lines.map(line => line.getAttribute('data-dim'))).toEqual(['false', 'true'])
  })

  it('marks a word that still has to be chosen, and a fact that needs looking at', () => {
    mount(<Line>Fade <Unset title="Nothing chosen">choose a cue</Unset>. <Warn>It fades nothing.</Warn></Line>)
    expect(container.querySelector('.rd-unset')?.textContent).toBe('choose a cue')
    expect(container.querySelector<HTMLElement>('.rd-unset')?.title).toBe('Nothing chosen')
    expect(container.querySelector('.rd-warn')?.textContent).toBe('It fades nothing.')
    expect(container.querySelector('.rd-warn svg')).not.toBeNull()
  })
})

describe('something seen or drawn', () => {
  it('sits on dark ground in either room', () => {
    mount(<div className="rd-light"><Instrument><canvas /></Instrument></div>)
    expect(container.querySelector('canvas')?.closest('.rd-dark')).not.toBeNull()
  })

  it('is a named group when it is given a name, and only then', () => {
    mount(<Instrument label="Where it plays"><i /></Instrument>)
    expect(container.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Where it plays')
    mount(<Instrument><i /></Instrument>)
    expect(container.querySelector('[role="group"]')).toBeNull()
  })
})

describe('how the cue’s last run went', () => {
  const AT = new Date(2026, 11, 6, 21, 14, 5).getTime()
  function ran(type: CueType, result: Partial<CueRunResult> | null): void {
    const cue = { ...createCue(type, '1'), id: 'cue' } as Cue
    useStore.setState({ cues: [cue], lastRuns: result === null ? {} : { cue: { startedAt: AT, durationMs: 1234, outcome: 'success', ...result } } })
    mount(<LastRan cue={cue} />)
  }
  const line = (): string => (container.querySelector('.rd-ran')?.textContent ?? '').replace(/\s+/g, ' ').trim()

  it('says nothing until the cue has run', () => {
    ran('audio', null)
    expect(container.textContent).toBe('')
  })

  it('says when it ran and how long it took', () => {
    ran('audio', {})
    expect(line()).toBe(`Last played at ${formatClock(AT)}, and took 1.2s.`)
    expect(line()).toContain('21:14:05')
    expect(container.querySelector('.rd-ran')?.getAttribute('data-failed')).toBe('false')
    expect(container.querySelector('.rd-lampdot')?.getAttribute('data-level')).toBe('ok')
  })

  it('times a run of under a second to the hundredth', () => {
    ran('osc', { durationMs: 42 })
    expect(line()).toBe('Last sent at 21:14:05, and took 0.04s.')
  })

  it('says it in the verb of the kind of cue', () => {
    const verb = (type: CueType): string => { ran(type, {}); return line().split(' ')[1] }
    expect(verb('audio')).toBe('played')
    expect(verb('midiFile')).toBe('played')
    expect(verb('input')).toBe('opened')
    for (const type of ['video', 'image', 'text', 'camera'] as const) expect(verb(type)).toBe('shown')
    for (const type of ['osc', 'midi', 'msc', 'network', 'scene'] as const) expect(verb(type)).toBe('sent')
    for (const type of ['fade', 'stop', 'script', 'light', 'wait'] as const) expect(verb(type)).toBe('ran')
  })

  it('gives the answer that came back, and shows what came with it', () => {
    ran('network', { status: 200, statusText: 'OK', body: '{"lamp":"on"}' })
    expect(line()).toBe('Last sent at 21:14:05, and took 1.2s, with the answer 200 OK.')
    const back = container.querySelector('[role="group"][aria-label="What came back"]')
    expect(back?.textContent).toBe('{"lamp":"on"}')
    expect(back?.classList.contains('rd-dark')).toBe(true)
  })

  it('gives an answer that has only a number', () => {
    ran('network', { status: 204 })
    expect(line()).toBe('Last sent at 21:14:05, and took 1.2s, with the answer 204.')
    expect(container.querySelector('[role="group"]')).toBeNull()
  })

  it('says a failed run failed, and why, under a broken light', () => {
    ran('network', { outcome: 'error', error: 'the desk did not answer in 5s' })
    expect(line()).toBe('Last sent at 21:14:05, and it failed: the desk did not answer in 5s.')
    expect(container.querySelector('.rd-ran')?.getAttribute('data-failed')).toBe('true')
    expect(container.querySelector('.rd-lampdot')?.getAttribute('data-level')).toBe('broken')
  })

  it('gives the answer as the reason when a failed run has no other, and owns up when it has none', () => {
    ran('network', { outcome: 'error', status: 503, statusText: 'Service Unavailable' })
    expect(line()).toBe('Last sent at 21:14:05, and it failed: 503 Service Unavailable.')
    ran('script', { outcome: 'error' })
    expect(line()).toBe('Last ran at 21:14:05, and it failed: no reason was given.')
  })
})

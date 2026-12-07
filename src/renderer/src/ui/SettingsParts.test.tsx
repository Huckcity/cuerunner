// What every connection's set-up is written with. Two things are owed here. How a
// connection stands is said in a word the operator would use: the runtime's "stopped" reads
// as a failure when it means nobody has switched it on. And a typed word is written when it
// is left, never a letter at a time, and one the setting will not take stays on screen with
// the reason instead of the old value sliding back as if nothing had happened.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import { levelOf, listed, Standing, standingWords, Typed, TypedNum } from './SettingsParts'
import { useWords } from './words'
import { key, leave, plain, press, read, stage, typeInto, word, type Stage } from '../../../test/pageHands'
import type { ServiceStatus } from '../../../shared/show'

function service(state: ServiceStatus['state'], detail: string, error?: string): ServiceStatus {
  return { id: 'osc-in', label: 'OSC input', state, detail, since: 0, ...(error === undefined ? {} : { error }) }
}

describe('how a connection stands', () => {
  it('says On, and what the connection is doing about it', () => {
    expect(standingWords(service('running', 'listening on port 53000'), true))
      .toEqual({ level: 'ok', words: 'On.', detail: 'listening on port 53000' })
  })

  it('says Off without a reason: the reason is the switch beside it', () => {
    expect(standingWords(service('stopped', 'disabled'), false)).toEqual({ level: 'off', words: 'Off.', detail: '' })
    // Whatever the service last said, a connection that is switched off is off.
    expect(standingWords(service('failed', 'port 53000 is in use'), false)).toEqual({ level: 'off', words: 'Off.', detail: '' })
  })

  it('says a failure is one, with why', () => {
    expect(standingWords(service('failed', 'port 53000 is in use'), true))
      .toEqual({ level: 'broken', words: 'Not working.', detail: 'Port 53000 is in use.' })
    // The fault itself is said in preference to the line the service was last showing.
    expect(standingWords(service('failed', 'listening', 'address in use (EADDRINUSE)'), true).detail).toBe('Address in use.')
  })

  it('names trouble as trouble rather than as a state machine word', () => {
    expect(standingWords(service('degraded', 'rack unreachable'), true))
      .toEqual({ level: 'look', words: 'Having trouble.', detail: 'Rack unreachable.' })
    expect(standingWords(service('starting', ''), true).words).toBe('Starting…')
  })

  it('says a connection that is on and has not reported is not started, and never that it failed', () => {
    expect(standingWords(undefined, true)).toEqual({ level: 'off', words: 'On, and not started yet.', detail: '' })
    expect(standingWords(service('stopped', 'disabled'), true).words).toBe('On, and not started yet.')
    expect(standingWords(undefined, false).words).toBe('Off.')
  })

  it('lights the lamp to match', () => {
    expect(levelOf(undefined)).toBe('off')
    expect(levelOf(service('stopped', ''))).toBe('off')
    expect(levelOf(service('running', ''))).toBe('ok')
    expect(levelOf(service('starting', ''))).toBe('look')
    expect(levelOf(service('degraded', ''))).toBe('look')
    expect(levelOf(service('failed', ''))).toBe('broken')
  })

  it('reads a list of names the way it is said aloud', () => {
    expect(listed([])).toBe('')
    expect(listed(['Desk'])).toBe('Desk')
    expect(listed(['Desk', 'Pedal'])).toBe('Desk and Pedal')
    expect(listed(['Desk', 'Pedal', 'Keys'])).toBe('Desk, Pedal and Keys')
  })
})

/** A sentence with a typed word in it, held the way the app holds one: what is kept comes back. */
function Sentence({ initial, onKeep, check }: { initial: string; onKeep?: (value: string) => void; check?: (text: string) => string | null }) {
  const [value, setValue] = useState(initial)
  const { tok } = useWords()
  return (
    <div className="rd-bounds">
      <p className="rd-say">It is called {tok('name', value, <Typed value={value} check={check} onKeep={next => { onKeep?.(next); setValue(next) }} />)}.</p>
      <button>Elsewhere</button>
    </div>
  )
}

function Count({ initial, onKeep, min, max, scale }: { initial: number; onKeep?: (value: number) => void; min: number; max: number; scale?: number }) {
  const [value, setValue] = useState(initial)
  const { tok } = useWords()
  return (
    <div className="rd-bounds">
      <p className="rd-say">It waits {tok('wait', scale === undefined ? value : value / scale, (
        <TypedNum value={value} min={min} max={max} scale={scale} unit="seconds" onKeep={next => { onKeep?.(next); setValue(next) }} />
      ))} seconds.</p>
    </div>
  )
}

describe('a word that is typed', () => {
  let page: Stage

  beforeEach(() => { page = stage() })
  afterEach(() => page.close())

  const field = (): HTMLInputElement => page.container.querySelector<HTMLInputElement>('.rd-tok-pop input')!
  const sentence = (): string => read(page.container.querySelector('.rd-say'))
  const said = (): string => plain(page.container.querySelector('.rd-tok-pop em'))

  it('opens with the cursor in it, and is written when the field is left', async () => {
    const onKeep = vi.fn()
    await page.show(<Sentence initial="Walk-in" onKeep={onKeep} />)
    await press(word(page.container, 'Walk-in'))
    expect(document.activeElement).toBe(field())

    // Nothing is written a letter at a time: an address or a port is live the moment it changes.
    await typeInto(field(), 'W')
    await typeInto(field(), 'Walk-out')
    expect(onKeep).not.toHaveBeenCalled()

    await leave(field())
    expect(onKeep).toHaveBeenCalledTimes(1)
    expect(onKeep).toHaveBeenCalledWith('Walk-out')
    expect(sentence()).toBe('It is called Walk-out.')
  })

  it('takes Enter as leaving, and closes the word', async () => {
    const onKeep = vi.fn()
    await page.show(<Sentence initial="Act One" onKeep={onKeep} />)
    await press(word(page.container, 'Act One'))
    await typeInto(field(), 'Act Two')
    key('Enter', {}, field())

    expect(onKeep).toHaveBeenCalledWith('Act Two')
    expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
    expect(sentence()).toBe('It is called Act Two.')
  })

  it('keeps what was typed when a press elsewhere closes the word under it', async () => {
    const onKeep = vi.fn()
    await page.show(<Sentence initial="Act One" onKeep={onKeep} />)
    await press(word(page.container, 'Act One'))
    await typeInto(field(), 'Act Two')
    const elsewhere = page.container.querySelector('button')!
    elsewhere.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await press(elsewhere)

    expect(onKeep).toHaveBeenCalledWith('Act Two')
    expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
  })

  it('drops what was typed on Escape', async () => {
    const onKeep = vi.fn()
    await page.show(<Sentence initial="Act One" onKeep={onKeep} />)
    await press(word(page.container, 'Act One'))
    await typeInto(field(), 'Act Two')
    key('Escape', {}, field())

    expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
    expect(onKeep).not.toHaveBeenCalled()
    expect(sentence()).toBe('It is called Act One.')
  })

  it('writes nothing when the value typed is the one it already had, or was typed away and back', async () => {
    const onKeep = vi.fn()
    await page.show(<Sentence initial="2.5" onKeep={onKeep} />)
    await press(word(page.container, '2.5'))
    await typeInto(field(), '3')
    await typeInto(field(), '2.5')
    await leave(field())
    expect(onKeep).not.toHaveBeenCalled()
  })

  it('does not keep a word its setting will not take, and says why', async () => {
    const onKeep = vi.fn()
    const check = (text: string): string | null => (text === '' ? 'An address or a name is needed.' : null)
    await page.show(<Sentence initial="10.0.0.20" onKeep={onKeep} check={check} />)
    await press(word(page.container, '10.0.0.20'))
    await typeInto(field(), '')

    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(said()).toBe('An address or a name is needed.')
    await leave(field())
    expect(onKeep).not.toHaveBeenCalled()
  })

  it('drops a number the setting will not take, and says why rather than putting the old one back', async () => {
    const onKeep = vi.fn()
    await page.show(<Count initial={30} min={5} max={3600} onKeep={onKeep} />)
    await press(word(page.container, '30'))
    await typeInto(field(), '3')

    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(said()).toBe('From 5 to 3600.')

    await leave(field())
    // Nothing was written, and the number typed stays on screen with the reason: the two
    // numbers cannot be mistaken for each other while the operator is looking.
    expect(onKeep).not.toHaveBeenCalled()
    expect(field().value).toBe('3')
    expect(field().getAttribute('aria-invalid')).toBe('true')
  })

  it('takes a number that is inside the range again after a refusal', async () => {
    const onKeep = vi.fn()
    await page.show(<Count initial={10} min={0} max={60} onKeep={onKeep} />)
    await press(word(page.container, '10'))
    await typeInto(field(), '90')
    expect(field().getAttribute('aria-invalid')).toBe('true')

    await typeInto(field(), '45')
    expect(field().getAttribute('aria-invalid')).toBe('false')
    expect(page.container.querySelector('.rd-tok-pop em')).toBeNull()

    await leave(field())
    expect(onKeep).toHaveBeenCalledWith(45)
  })

  it('writes a whole-number setting as a whole number', async () => {
    const onKeep = vi.fn()
    await page.show(<Count initial={2} min={0} max={60} onKeep={onKeep} />)
    await press(word(page.container, '2'))
    await typeInto(field(), '2.6')
    await leave(field())
    expect(onKeep).toHaveBeenCalledWith(3)
  })

  it('shows seconds for a setting kept in milliseconds, and keeps the milliseconds', async () => {
    const onKeep = vi.fn()
    await page.show(<Count initial={1500} min={100} max={10_000} scale={1000} onKeep={onKeep} />)
    await press(word(page.container, '1.5'))
    expect(field().value).toBe('1.5')

    await typeInto(field(), '0.25')
    await leave(field())
    expect(onKeep).toHaveBeenCalledWith(250)

    await typeInto(field(), '11')
    expect(said()).toBe('From 0.1 to 10.')
  })

  it('leaves an emptied number as it was: there is no number to keep', async () => {
    const onKeep = vi.fn()
    await page.show(<Count initial={2500} min={0} max={10_000} onKeep={onKeep} />)
    await press(word(page.container, '2500'))
    await typeInto(field(), '')
    await leave(field())
    expect(onKeep).not.toHaveBeenCalled()
    expect(sentence()).toBe('It waits 2500 seconds.')
  })
})

describe('the first line of a set-up', () => {
  let page: Stage

  beforeEach(() => { page = stage() })
  afterEach(() => page.close())

  it('says how it stands with its switch beside it, and the switch says which way it is', async () => {
    const onSwitch = vi.fn()
    await page.show(<Standing level="broken" detail="Port 53000 is in use." on onSwitch={onSwitch} label="Remote control">Not working.</Standing>)

    expect(plain(page.container.querySelector('.rd-st-standing p'))).toBe('Not working.Port 53000 is in use.')
    expect(page.container.querySelector('.rd-lampdot')?.getAttribute('data-level')).toBe('broken')
    const lever = page.container.querySelector<HTMLButtonElement>('[role="switch"][aria-label="Remote control"]')!
    expect(lever.getAttribute('aria-checked')).toBe('true')

    await press(lever)
    expect(onSwitch).toHaveBeenCalledWith(false)
  })
})

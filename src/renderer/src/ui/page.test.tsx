// What every page is made of. Two things here are rules and not furniture: what a service
// says about itself is written for a log and names places in a window that is gone, so it is
// reworded before it is read on a page (`plainly`); and a sheet owns Space and Escape while
// it is up, so GO does not fire behind it and closing it does not stop the show.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NO_AUDITION_OUTPUT } from '../engine/audition'
import { useStore } from '../store'
import { plainly, Sheet } from './page'
import { Text, Tok } from './words'

describe('what a service says, as a sentence', () => {
  it('is nothing when the service said nothing', () => {
    expect(plainly(undefined)).toBe('')
    expect(plainly('')).toBe('')
    expect(plainly('   ')).toBe('')
  })

  it('starts with a capital and ends with a full stop', () => {
    expect(plainly('listening on port 53000')).toBe('Listening on port 53000.')
  })

  it('leaves a sentence that already ends alone', () => {
    expect(plainly('Is the receiver switched on?')).toBe('Is the receiver switched on?')
    expect(plainly('Still looking…')).toBe('Still looking…')
    expect(plainly('Connected.')).toBe('Connected.')
  })

  it('reads a dash between two thoughts as two sentences', () => {
    expect(plainly('receiver unreachable — retrying in 5 s')).toBe('Receiver unreachable. Retrying in 5 s.')
    expect(plainly('port busy – another program has it')).toBe('Port busy. Another program has it.')
  })

  it('keeps a hyphen inside a word, and a range, as they are', () => {
    expect(plainly('Art-Net on 2.0.0.1, universes 1-4')).toBe('Art-Net on 2.0.0.1, universes 1-4.')
  })

  it('leaves the system’s code for the fault to the log', () => {
    expect(plainly('connection refused (ECONNREFUSED)')).toBe('Connection refused.')
    expect(plainly('could not open the port (errno -13)')).toBe('Could not open the port.')
    expect(plainly('desk not answering — timed out (ETIMEDOUT)')).toBe('Desk not answering. Timed out.')
  })

  it('keeps brackets that are not a fault code', () => {
    expect(plainly('listening (2 clients)')).toBe('Listening (2 clients).')
  })

  describe('a place named in the window that is gone', () => {
    it('sends the sound card to Sound', () => {
      // The sound engine's own sentence for a main device opened as an extra output: the engine
      // is built apart from the window, and this is the one old place name it still carries.
      expect(plainly('the main device is opened in Settings → Audio, not as an extra output'))
        .toBe('The main device is opened in Sound, not as an extra output.')
      expect(plainly('Settings > Audio has the buffer')).toBe('Sound has the buffer.')
      for (const arrow of ['›', '→', '>']) expect(plainly(`look in Settings ${arrow} Audio for it`)).toBe('Look in Sound for it.')
    })
  })

  describe('what the services say about places, which is already in this window’s words', () => {
    // Each of these is said at its source now, so the page changes nothing but the shape of the
    // sentence. A source that goes back to an old place name would be read out as it stands, which
    // is why each source's own test holds its words.
    it('leaves a pack’s password where the service says it is', () => {
      expect(plainly('no password set — add it on the Packs page')).toBe('No password set. Add it on the Packs page.')
    })

    it('says where to listen is chosen, for a cue that cannot be heard yet', () => {
      expect(NO_AUDITION_OUTPUT).not.toMatch(/Settings|[›→>]/)
      expect(plainly(NO_AUDITION_OUTPUT)).toBe('Choose where to listen, in Sound, first.')
    })

    it('leaves the updater’s refusal as the updater wrote it', () => {
      const refusal = 'Update checks are locked out from 18:00 to 23:30. Change that in Settings, under this copy’s version.'
      expect(plainly(refusal)).toBe(refusal)
    })
  })
})

describe('a sheet', () => {
  let container: HTMLDivElement
  let root: Root
  let closed = 0
  let heard: string[] = []
  const show = (e: KeyboardEvent): void => { heard.push(e.key) }

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    closed = 0
    heard = []
    useStore.setState({ modals: 0 })
    window.addEventListener('keydown', show)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    window.removeEventListener('keydown', show)
  })

  const escape = (): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => { (document.activeElement ?? document.body).dispatchEvent(event) })
    return event
  }
  const mouseDown = (target: Element): void => act(() => { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
  const click = (target: Element): void => act(() => { (target as HTMLElement).click() })

  /** A sheet with a typed word in it, as the Sound sheet and the file sheets have. */
  function Example({ kept }: { kept: (value: string) => void }) {
    const [open, setOpen] = useState(false)
    return (
      <Sheet title="Sound" onClose={() => { closed += 1 }}>
        <p>Plays through <Tok open={open} onOpen={setOpen} editor={<Text value="Desk" placeholder="Name" onChange={kept} />}>Desk</Tok>.</p>
      </Sheet>
    )
  }

  it('is a dialog with its title, and stands the show’s keys down for as long as it is up', () => {
    act(() => { root.render(<Sheet title="Compare" onClose={() => {}}>inside</Sheet>) })
    expect(container.querySelector('[role="dialog"] h2')?.textContent).toBe('Compare')
    expect(useStore.getState().modals).toBe(1)
    act(() => { root.render(<></>) })
    expect(useStore.getState().modals).toBe(0)
  })

  it('closes on Escape, and the Escape goes no further: it does not stop the show', () => {
    act(() => { root.render(<Sheet title="Compare" onClose={() => { closed += 1 }}>inside</Sheet>) })
    const event = escape()
    expect(closed).toBe(1)
    expect(heard).toEqual([])
    expect(event.defaultPrevented).toBe(true)
  })

  it('closes on its cross and on a press outside it, and not on a press inside it', () => {
    act(() => { root.render(<Sheet title="Compare" onClose={() => { closed += 1 }}><b id="inside">inside</b></Sheet>) })
    mouseDown(container.querySelector('#inside')!)
    mouseDown(container.querySelector('.rd-sheet')!)
    expect(closed).toBe(0)
    mouseDown(container.querySelector('.rd-veil')!)
    expect(closed).toBe(1)
    click(container.querySelector('button[title="Close"]')!)
    expect(closed).toBe(2)
  })

  it('gives the first Escape to a word that is open in it, and takes the next for itself', () => {
    const kept: string[] = []
    act(() => { root.render(<Example kept={value => kept.push(value)} />) })
    click(container.querySelector('.rd-tok')!)
    expect(container.querySelector('.rd-tok-pop')).not.toBeNull()

    escape()
    expect(container.querySelector('.rd-tok-pop')).toBeNull()
    expect(closed).toBe(0)

    escape()
    expect(closed).toBe(1)
    expect(heard).toEqual([])
  })

  it('answers Escape with the close it was last given', () => {
    const first = (): void => { closed += 1 }
    const second = (): void => { closed += 10 }
    act(() => { root.render(<Sheet title="Compare" onClose={first}>inside</Sheet>) })
    act(() => { root.render(<Sheet title="Compare" onClose={second}>inside</Sheet>) })
    escape()
    expect(closed).toBe(10)
  })

  it('takes the keyboard as it opens and gives it back to what opened it', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    act(() => { root.render(<Sheet title="Compare" onClose={() => {}}><button id="inside">inside</button></Sheet>) })
    expect(document.activeElement).toBe(container.querySelector('.rd-sheet'))

    ;(container.querySelector('#inside') as HTMLElement).focus()
    act(() => { root.render(<></>) })
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('leaves the keyboard with a field of its own that took it first', () => {
    act(() => { root.render(<Sheet title="Compare" onClose={() => {}}><input id="name" autoFocus /></Sheet>) })
    expect(document.activeElement).toBe(container.querySelector('#name'))
  })

  it('does not pull the keyboard back from somewhere it was put while the sheet closed', () => {
    const opener = document.createElement('button')
    const other = document.createElement('button')
    document.body.append(opener, other)
    opener.focus()
    act(() => { root.render(<Sheet title="Compare" onClose={() => {}}>inside</Sheet>) })
    other.focus()
    act(() => { root.render(<></>) })
    expect(document.activeElement).toBe(other)
    opener.remove(); other.remove()
  })

  it('keeps Tab going round inside it', () => {
    act(() => { root.render(<Sheet title="Compare" onClose={() => {}}><button id="a">a</button><button id="b">b</button></Sheet>) })
    const tab = (shiftKey: boolean): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
      act(() => { document.activeElement!.dispatchEvent(event) })
      return event
    }
    const last = container.querySelector<HTMLElement>('#b')!
    const first = container.querySelector<HTMLElement>('button[title="Close"]')!
    last.focus()
    expect(tab(false).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(first)
    expect(tab(true).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(last)
    // In the middle, Tab is the browser's own.
    container.querySelector<HTMLElement>('#a')!.focus()
    expect(tab(false).defaultPrevented).toBe(false)
  })

  it('lets go of Escape once it is gone', () => {
    act(() => { root.render(<Sheet title="Compare" onClose={() => { closed += 1 }}>inside</Sheet>) })
    act(() => { root.render(<></>) })
    escape()
    expect(closed).toBe(0)
    expect(heard).toEqual(['Escape'])
  })
})

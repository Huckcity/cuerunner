// What a test of the cue panel does with its hands. A cue is said as sentences whose words
// are pressed to change them, so a test reads the sentences as the operator reads them,
// presses a word by what it says, and types into what the word opens.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { vi } from 'vitest'
import { useStore } from '../renderer/src/store'
import { buildOrder } from '../renderer/src/ui/presses'
import { CuePanel } from '../renderer/src/ui/CuePanel'

export interface Stage {
  container: HTMLDivElement
  show: (node: ReactNode) => Promise<void>
  close: () => void
}

/** Somewhere to draw, with the one thing jsdom lacks that an open word asks for. */
export function stage(): Stage {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  if (!('ResizeObserver' in globalThis)) {
    vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  return {
    container,
    // Twice round, so what the panel asks of the engine as it appears has answered.
    show: async node => {
      await act(async () => { root.render(node) })
      await act(async () => { await Promise.resolve() })
    },
    close: () => {
      act(() => root.unmount())
      container.remove()
    }
  }
}

/** The cue panel as the window draws it: the selected cue of the show in the store. */
export function Panel() {
  const cues = useStore(s => s.cues)
  return <CuePanel order={buildOrder(cues)} />
}

/** Text as it is read: a hard space is a space, and a run of them is one. */
export const plain = (node: Element | null | undefined): string =>
  (node?.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim()

/** A sentence as it reads, without the editor an open word of it has hanging under it. */
function read(sentence: Element): string {
  const copy = sentence.cloneNode(true) as Element
  for (const pop of copy.querySelectorAll('.rd-tok-pop')) pop.remove()
  return plain(copy)
}

/** Every sentence on screen, in order: the cue's own, and the ones under it. */
export const sentences = (within: Element): string[] =>
  [...within.querySelectorAll('.rd-sentence, .rd-line')].map(read)

/** The one sentence that holds this text. */
export function sentence(within: Element, holding: string): string {
  const found = sentences(within).filter(text => text.includes(holding))
  if (found.length !== 1) throw new Error(`${found.length} sentences hold "${holding}" in: ${JSON.stringify(sentences(within))}`)
  return found[0]
}

/** A word of a sentence that can be pressed, by what it says. */
export function word(within: Element, says: string): HTMLElement {
  const words = [...within.querySelectorAll<HTMLElement>('[role="button"].rd-tok, [role="button"].rd-link')]
  const found = words.find(entry => plain(entry) === says)
  if (!found) throw new Error(`no word says "${says}"; the words are ${JSON.stringify(words.map(plain))}`)
  return found
}

/** A button by what it says, or by its name where it is only a drawing. */
export function button(within: Element, says: string): HTMLButtonElement {
  const buttons = [...within.querySelectorAll<HTMLButtonElement>('button')]
  const found = buttons.find(entry => plain(entry) === says) ?? buttons.find(entry => entry.getAttribute('aria-label') === says || entry.title === says)
  if (!found) throw new Error(`no button says "${says}"; the buttons are ${JSON.stringify(buttons.map(entry => plain(entry) || entry.getAttribute('aria-label') || entry.title))}`)
  return found
}

export const has = (within: Element, says: string): boolean =>
  [...within.querySelectorAll<HTMLButtonElement>('button')].some(entry => plain(entry) === says || entry.getAttribute('aria-label') === says || entry.title === says)

/** A press of the mouse: down, which is what an open word elsewhere closes on, then the click. */
export async function press(el: Element): Promise<void> {
  await act(async () => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })) })
  await act(async () => { (el as HTMLElement).click() })
  await act(async () => { await Promise.resolve() })
}

/** Types into a field the way React hears it. */
export async function type(field: Element, text: string): Promise<void> {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  await act(async () => {
    setter.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** A key, pressed where the keyboard is. */
export async function key(name: string, on: Element = document.activeElement ?? document.body): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  await act(async () => { on.dispatchEvent(event) })
  await act(async () => { await Promise.resolve() })
  return event
}

/** The field of the word that is open. */
export function field(within: Element): HTMLInputElement {
  const found = within.querySelector<HTMLInputElement>('.rd-tok-pop input')
  if (!found) throw new Error('no word is open with a field in it')
  return found
}

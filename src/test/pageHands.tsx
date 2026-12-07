// What a test of a page, a sheet or the window itself does with its hands: reads what is
// said, presses a button or a word by what it says, and types into what a word opens.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

export interface Stage {
  container: HTMLDivElement
  show: (node: ReactNode) => Promise<void>
  close: () => void
}

/** Somewhere to draw. jsdom scrolls nothing, so the two ways the window scrolls are stood in for. */
export function stage(): Stage {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.scrollTo = (() => {}) as Element['scrollTo']
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  return {
    container,
    show: async node => {
      await act(async () => { root.render(node) })
      await settle()
    },
    close: () => {
      act(() => root.unmount())
      container.remove()
    }
  }
}

/** Lets what the page asked of the bridge as it appeared come back. */
export async function settle(): Promise<void> {
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
}

/** Text as it is read: a hard space is a space, and a run of them is one. */
export const plain = (node: Element | null | undefined): string =>
  (node?.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim()

/** An element as it reads without the editor an open word of it has hanging under it. */
export function read(node: Element | null | undefined): string {
  if (!node) return ''
  const copy = node.cloneNode(true) as Element
  for (const pop of copy.querySelectorAll('.rd-tok-pop')) pop.remove()
  return plain(copy)
}

const named = (entry: Element): string => plain(entry) || entry.getAttribute('aria-label') || entry.getAttribute('title') || ''

/** A button by what it says, or by its name where it is only a drawing. */
export function button(within: ParentNode, says: string): HTMLButtonElement {
  const buttons = [...within.querySelectorAll<HTMLButtonElement>('button')]
  const found = buttons.find(entry => plain(entry) === says)
    ?? buttons.find(entry => entry.getAttribute('aria-label') === says || entry.title === says)
  if (!found) throw new Error(`no button says "${says}"; the buttons are ${JSON.stringify(buttons.map(named))}`)
  return found
}

/** Whether there is such a button at all. */
export function hasButton(within: ParentNode, says: string): boolean {
  return [...within.querySelectorAll('button')].some(entry => plain(entry) === says || entry.getAttribute('aria-label') === says || entry.title === says)
}

/** A word of a sentence that can be pressed, by what it says. */
export function word(within: ParentNode, says: string): HTMLElement {
  const words = [...within.querySelectorAll<HTMLElement>('[role="button"].rd-tok')]
  const found = words.find(entry => plain(entry) === says)
  if (!found) throw new Error(`no word says "${says}"; the words are ${JSON.stringify(words.map(entry => plain(entry)))}`)
  return found
}

/** A press, as a pointer makes one. */
export async function press(target: Element): Promise<void> {
  await act(async () => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  await settle()
}

/** A key, pressed with the focus where it is given (the page itself by default). */
export function key(name: string, init: KeyboardEventInit = {}, on: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
  act(() => { on.dispatchEvent(event) })
  return event
}

/** Types into a field the way a keyboard does: the value, then the change it makes. */
export async function typeInto(field: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Leaves a field, as a press elsewhere does. */
export async function leave(field: HTMLElement): Promise<void> {
  await act(async () => { field.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
}

/** Drags a slider to a value. */
export async function slide(slider: HTMLInputElement, value: number): Promise<void> {
  await typeInto(slider, String(value))
}

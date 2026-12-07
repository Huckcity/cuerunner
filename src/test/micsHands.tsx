// What a test of the Mics page does with its hands. The page is a grid of mics against
// scenes with a sentence about the desk over it, so a test finds a mic's switch by whose it is
// and in which scene, presses a word by what it says, and types into a name where it stands.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useStore } from '../renderer/src/store'
import { defaultShowSettings } from '../shared/show'
import type {
  CastSettings, Dca, DeskSettings, Ensemble, MicScene, Performer, RowMember, SceneDcaPlacement, ShowChannel
} from '../shared/show'
import type { Cue } from '../shared/cue'
import type { DeskState } from '../renderer/src/utils/scenes'

// The store as a window that has just opened has it, so one test's show is not the next one's.
const FRESH = useStore.getState()

export interface Stage {
  container: HTMLDivElement
  draw: (node: ReactNode) => Promise<void>
  close: () => void
}

/** Somewhere to draw, and the store put back to a new window's when it is closed. */
export function stage(): Stage {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom lays nothing out, so it has nothing to scroll to.
  if (typeof Element.prototype.scrollIntoView !== 'function') Element.prototype.scrollIntoView = () => {}
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  return {
    container,
    // Twice round, so what the page asks of the bridge as it appears has answered.
    draw: async node => {
      await act(async () => { root.render(node) })
      await act(async () => { await Promise.resolve() })
    },
    close: () => {
      act(() => root.unmount())
      container.remove()
      useStore.setState(FRESH, true)
    }
  }
}

// ── A show ─────────────────────────────────────────────────────────────────

export const mic = (id: string, name = ''): ShowChannel => ({ id, name })
export const dca = (id: string, deskNumber: number | null = null): Dca => ({ id, deskNumber })
export const person = (id: string, name: string, channelId: string | null, more: Partial<Performer> = {}): Performer =>
  ({ id, name, role: '', notes: '', channelId, ...more })
export const group = (id: string, name: string, channelIds: string[]): Ensemble => ({ id, name, channelIds })
export const scene = (id: string, name: string, dcas: SceneDcaPlacement[] = []): MicScene => ({ id, name, dcas, notes: '' })
export const on = (dcaId: string, kind: RowMember['kind'], memberId: string): SceneDcaPlacement => ({ dcaId, kind, memberId })

export interface Show {
  cast?: Partial<CastSettings>
  scenes?: MicScene[]
  desk?: Partial<DeskSettings>
  /** Whether a mic may be on more than one DCA in a scene. On unless a test says so. */
  allowDuplicates?: boolean
  highestWins?: boolean
  deskState?: Partial<DeskState>
  deskSceneId?: string | null
  cues?: Cue[]
  selectedId?: string | null
}

/** Puts a show in the store, over a new show's own settings. */
export async function setShow(show: Show = {}): Promise<void> {
  const defaults = defaultShowSettings()
  await act(async () => {
    useStore.setState({
      showSettings: {
        ...defaults,
        desk: { ...defaults.desk, ...show.desk },
        cast: { ...defaults.cast, ...show.cast },
        scenes: {
          list: show.scenes ?? [],
          allowDuplicateAssignment: show.allowDuplicates ?? true,
          ...(show.highestWins === undefined ? {} : { highestWins: show.highestWins })
        }
      },
      deskState: { mutes: show.deskState?.mutes ?? {}, assignments: show.deskState?.assignments ?? {} },
      deskSceneId: show.deskSceneId ?? null,
      ...(show.cues === undefined ? {} : { cues: show.cues }),
      ...(show.selectedId === undefined ? {} : { selectedId: show.selectedId }),
      past: [],
      future: []
    })
  })
}

export const cast = (): CastSettings => useStore.getState().showSettings.cast
export const scenes = (): MicScene[] => useStore.getState().showSettings.scenes.list
export const desk = (): DeskSettings => useStore.getState().showSettings.desk
/** How many edits an undo could take back. */
export const edits = (): number => useStore.getState().past.length
export async function undo(): Promise<void> {
  await act(async () => { useStore.getState().undo() })
}

// ── Reading ────────────────────────────────────────────────────────────────

/** Text as it is read: a hard space is a space, and a run of them is one. */
export const plain = (node: Element | null | undefined): string =>
  (node?.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim()

/** A row of a sheet as it is read: its sentence, then the smaller line under it. */
export function sentenceOf(row: Element): string {
  const say = (row.querySelector('.rd-row-say') ?? row).cloneNode(true) as Element
  const under = [...say.querySelectorAll('small')].map(plain)
  say.querySelectorAll('small').forEach(line => line.remove())
  return [plain(say), ...under].join(' ')
}

const said = (entry: Element): string => plain(entry) || entry.getAttribute('aria-label') || entry.getAttribute('title') || ''

/** A button by what it says, or by its name or its tooltip where it is only a drawing. */
export function button(within: Element, says: string): HTMLButtonElement {
  const buttons = [...within.querySelectorAll<HTMLButtonElement>('button')]
  const found = buttons.find(entry => plain(entry) === says) ??
    buttons.find(entry => entry.getAttribute('aria-label') === says || entry.title === says)
  if (!found) throw new Error(`no button says "${says}"; the buttons are ${JSON.stringify(buttons.map(said))}`)
  return found
}

export const has = (within: Element, says: string): boolean =>
  [...within.querySelectorAll<HTMLButtonElement>('button')]
    .some(entry => plain(entry) === says || entry.getAttribute('aria-label') === says || entry.title === says)

/** A word of a sentence that can be pressed, by what it says. */
export function word(within: Element, says: string): HTMLElement {
  const words = [...within.querySelectorAll<HTMLElement>('[role="button"].rd-tok')]
  const found = words.find(entry => plain(entry) === says)
  if (!found) throw new Error(`no word says "${says}"; the words are ${JSON.stringify(words.map(said))}`)
  return found
}

/** A field by its name. */
export function field(within: Element, name: string): HTMLInputElement {
  const found = [...within.querySelectorAll<HTMLInputElement>('input')].find(entry => entry.getAttribute('aria-label') === name)
  if (!found) throw new Error(`no field named "${name}"; the fields are ${JSON.stringify([...within.querySelectorAll('input')].map(entry => entry.getAttribute('aria-label')))}`)
  return found
}

/** What the open word offers: the one editor that is open. */
export function editor(within: Element): HTMLElement {
  const open = within.querySelectorAll<HTMLElement>('.rd-tok-pop')
  if (open.length !== 1) throw new Error(`${open.length} words are open`)
  return open[0]
}

/** The sheet standing over the page. */
export function sheet(within: Element): HTMLElement {
  const found = within.querySelector<HTMLElement>('.rd-sheet[role="dialog"]')
  if (!found) throw new Error('no sheet is up')
  return found
}

/** The switch of one mic, or one group, in one scene. */
export function dot(within: Element, who: string, sceneName: string): HTMLButtonElement {
  const switches = [...within.querySelectorAll<HTMLButtonElement>('button[role="switch"]')]
  const found = switches.find(entry => entry.getAttribute('aria-label') === `${who} in ${sceneName}`)
  if (!found) throw new Error(`no switch for ${who} in ${sceneName}; the switches are ${JSON.stringify(switches.map(said))}`)
  return found
}

export const isOn = (within: Element, who: string, sceneName: string): boolean =>
  dot(within, who, sceneName).getAttribute('aria-checked') === 'true'

/** The DCA said beside a switch, on a desk that is told: null where none is said. */
export function dcaWord(within: Element, who: string, sceneName: string): HTMLButtonElement | null {
  return [...within.querySelectorAll<HTMLButtonElement>('button.rd-mx-dca')].find(entry => {
    const name = entry.getAttribute('aria-label') ?? ''
    return name.startsWith(`${who} is on DCA `) && name.endsWith(` in ${sceneName}`)
  }) ?? null
}

/** The head of a scene's column: its name, and what sends it. */
export function head(within: Element, sceneName: string): HTMLElement {
  const heads = [...within.querySelectorAll<HTMLElement>('.rd-mx-head')]
  const found = heads.find(entry => entry.querySelector<HTMLInputElement>('input[aria-label="Scene name"]')?.value === sceneName)
  if (!found) throw new Error(`no scene called ${sceneName}`)
  return found
}

/** The scenes, as their columns are named, left to right. */
export const sceneNames = (within: Element): string[] =>
  [...within.querySelectorAll<HTMLInputElement>('input[aria-label="Scene name"]')].map(entry => entry.value)

/** The mics that have a row: the desk input each is on, and what the row calls it. */
export const micRows = (within: Element): Array<[string, string]> =>
  [...within.querySelectorAll<HTMLElement>('.rd-mx-row:not(.rd-mx-row-add):not(.rd-mx-row-group):not(.rd-mx-row-cues) .rd-mx-who')].map(who => {
    const name = who.querySelector<HTMLInputElement>('input')!
    return [plain(who.querySelector('.rd-mx-n')), name.value || name.placeholder]
  })

// ── Pressing and typing ────────────────────────────────────────────────────

export async function press(el: Element): Promise<void> {
  await act(async () => { (el as HTMLElement).click() })
  await act(async () => { await Promise.resolve() })
}

/** A press as a mouse makes it: down first, then the click, each drawn before the next. */
export async function mouse(el: Element): Promise<void> {
  await act(async () => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
  await press(el)
}

/** Types into a field the way React hears it. Nothing is kept until the field is left. */
export async function type(input: HTMLInputElement, text: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    input.focus()
    setter.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** A key, pressed where the keyboard is. */
export async function key(name: string, at: Element = document.activeElement ?? document.body): Promise<void> {
  await act(async () => { at.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
  await act(async () => { await Promise.resolve() })
}

/** Leaves a field, as a press somewhere else does. */
export async function leave(input: HTMLElement): Promise<void> {
  await act(async () => {
    if (document.activeElement === input) input.blur()
    else input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
}

/** Types into a field and presses Enter in it. */
export async function enter(input: HTMLInputElement, text: string): Promise<void> {
  await type(input, text)
  await key('Enter', input)
}

/** Presses a word open and gives back what it offers. */
export async function open(within: Element, says: string): Promise<HTMLElement> {
  await press(word(within, says))
  return editor(within)
}

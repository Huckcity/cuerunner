import type { Cue } from '../../../shared/cue'
import { useStore } from '../store'

/**
 * Moving cues by the hand: a press picked up off the running order, a cue picked up from where
 * its group lists it (the open press's clock, the group's paragraph in the cue panel, the one
 * line of a group with one cue in it), let go in front of another cue, at the end of a group,
 * or at the end of the show. Wherever it was picked up and let go, it is one move to undo.
 */

/** What a press carries when it is picked up: its id, which a list's name also takes. */
export const PRESS_DRAG = 'application/x-rd-press'
/** What a cue inside a group carries when it is picked up from where its group lists it. */
export const CUE_DRAG = 'application/x-rd-cue'

/** Where moved cues land: inside a group (or loose in the list), in front of a cue or at the end. */
export interface Place {
  parentId: string | null
  beforeId: string | null
}

/** The cues being carried now, in the order they stand in. A drag shows its data only on the drop. */
let carrying: string[] = []

export function carry(ids: readonly string[]): void {
  carrying = [...ids]
}

export function carried(): string[] {
  return carrying
}

/** Whether a drag over this element is one of ours: a press or a cue being moved. */
export function isMove(types: readonly string[]): boolean {
  return types.includes(PRESS_DRAG) || types.includes(CUE_DRAG)
}

/**
 * Where a drag over the running order would let go: in front of a row, inside a group at its
 * end, in front of a cue inside a group (where it joins that cue's group), or at the end of the show.
 */
export type Spot =
  | { kind: 'before'; id: string }
  | { kind: 'into'; id: string }
  | { kind: 'child'; id: string }
  | { kind: 'end' }

export function placeOf(spot: Spot, cues: readonly Cue[]): Place {
  switch (spot.kind) {
    case 'before': return { parentId: null, beforeId: spot.id }
    case 'into': return { parentId: spot.id, beforeId: null }
    case 'child': return { parentId: cues.find(cue => cue.id === spot.id)?.parentId ?? null, beforeId: spot.id }
    case 'end': return { parentId: null, beforeId: null }
  }
}

/** Whether what is being carried can land at this spot (not on or inside itself). */
export function canLand(spot: Spot, cues: readonly Cue[] = useStore.getState().cues): boolean {
  return movable(cues, carrying, placeOf(spot, cues)).length > 0
}

/** Picks up one cue from where its group lists it. */
export function pickUpCue(e: { stopPropagation(): void; dataTransfer: DataTransfer }, id: string): void {
  // The row it is listed in would pick up its whole press: this is the cue alone.
  e.stopPropagation()
  e.dataTransfer.setData(CUE_DRAG, id)
  e.dataTransfer.effectAllowed = 'move'
  carry([id])
}

/** The index just past a cue's subtree: its children are stored right behind it. */
function pastSubtree(cues: readonly Cue[], at: number): number {
  const inside = new Set([cues[at].id])
  let end = at + 1
  while (end < cues.length && cues[end].parentId !== null && inside.has(cues[end].parentId as string)) {
    inside.add(cues[end].id)
    end++
  }
  return end
}

/** Whether `id` is one of `ids` or sits anywhere inside one of them. */
function within(cues: readonly Cue[], id: string, ids: ReadonlySet<string>): boolean {
  const byId = new Map(cues.map(cue => [cue.id, cue]))
  for (let at: string | null = id; at !== null;) {
    if (ids.has(at)) return true
    at = byId.get(at)?.parentId ?? null
  }
  return false
}

/**
 * The cues a move takes, in the order they stand in: a cue inside another one being moved goes
 * with it and is not moved twice. Empty when the place is inside what is moving, or in front of
 * it, where the cues would land on themselves.
 */
export function movable(cues: readonly Cue[], ids: readonly string[], place: Place): string[] {
  const asked = new Set(ids.filter(id => cues.some(cue => cue.id === id)))
  if (asked.size === 0) return []
  if (place.parentId !== null && within(cues, place.parentId, asked)) return []
  if (place.beforeId !== null && within(cues, place.beforeId, asked)) return []
  if (place.parentId !== null && !cues.some(cue => cue.id === place.parentId && cue.type === 'group')) return []
  return cues
    .filter(cue => asked.has(cue.id) && (cue.parentId === null || !within(cues, cue.parentId, asked)))
    .map(cue => cue.id)
}

/**
 * Moves cues, each with whatever is inside it, to a place: in front of a cue, or at the end of
 * the group (or of the list) when no cue is named. Returns whether the show changed. However
 * many cues went, it is one step to undo: a drag is one thing the hand did.
 */
export function moveCues(ids: readonly string[], place: Place): boolean {
  const going = movable(useStore.getState().cues, ids, place)
  let steps = 0
  for (const id of going) {
    const { cues, moveCue, past } = useStore.getState()
    const from = cues.findIndex(cue => cue.id === id)
    let to: number
    if (place.beforeId !== null) to = cues.findIndex(cue => cue.id === place.beforeId)
    else if (place.parentId === null) to = cues.length
    else to = pastSubtree(cues, cues.findIndex(cue => cue.id === place.parentId))
    if (from < 0 || to < 0) continue
    moveCue(from, to, place.parentId)
    if (useStore.getState().past !== past) steps++
  }
  // Each move left the show as it was before it at the end of the history: keep the first.
  if (steps > 1) useStore.setState(state => ({ past: state.past.slice(0, state.past.length - (steps - 1)) }))
  return steps > 0
}

import { create } from 'zustand'
import { useStore } from '../store'

/** The pages of the Build room. The rail shows the ones this show uses. */
export type View = 'order' | 'script' | 'mics' | 'lights' | 'wireless' | 'screens' | 'activity' | 'settings'

interface Nav {
  view: View
  /** The sheet standing over the page, if one is. */
  sheet: 'sound' | null
  /** The light cue the Lights page is changing, when it was opened from that cue's sentence. */
  lookCueId: string | null
  /** The setting the Settings page should open on: 'midi', 'remote', 'tablet', 'network-watch', 'backup', 'timecode', 'updates'. */
  setting: string | null
  /** Goes to the Settings page with one setting open. */
  openSetting: (setting: string | null) => void
  go: (view: View) => void
  openSheet: (sheet: Nav['sheet']) => void
  editLook: (cueId: string | null) => void
  /** Counts the times a page has asked for the Build room, so the shell can leave the dark rooms even when the page asked for is the one already up. */
  asked: number
}

/**
 * Where the Build room is standing. It is its own small store so a page can send the user
 * to another one — a cue's sentence to the Lights page, a problem to the cue that has it.
 */
export const useNav = create<Nav>(set => ({
  view: 'order',
  sheet: null,
  lookCueId: null,
  setting: null,
  openSetting: setting => set(setting === null ? { setting } : { setting, view: 'settings', lookCueId: null }),
  go: view => set(view === 'lights' ? { view } : { view, lookCueId: null }),
  openSheet: sheet => set({ sheet }),
  editLook: lookCueId => set(lookCueId === null ? { lookCueId } : { lookCueId, view: 'lights' }),
  asked: 0
}))

/** Back to the running order, standing on this cue. */
export function showCueInOrder(cueId: string): void {
  useNav.setState(state => ({ asked: state.asked + 1 }))
  useNav.getState().go('order')
  useStore.getState().select(cueId)
}

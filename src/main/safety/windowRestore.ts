import { systemPreferences } from 'electron'

// After an app has crashed shortly after launching, macOS holds its next launch on a modal
// alert: "The application quit unexpectedly while it was reopening windows. Do you want to
// try to reopen its windows again?" The alert runs in main before Cuerunner's window
// exists, so the desk sees no window until somebody clicks it — the worst moment for it,
// the relaunch after a crash. On the hosted Mac runners nobody clicks, and every launch
// after the crash sat there until the run ended (#2: the hung app's main thread was in
// `-[NSPersistentUIRestorer promptToIgnorePersistentStateWithCrashHistory:]` →
// `-[NSAlert runModal]`).
//
// The alert offers to bring back AppKit's saved window state, which Cuerunner has no use
// for: its windows are rebuilt by main, and their place on screen is its own
// (windowState.ts). `ApplePersistenceIgnoreState` tells AppKit to leave saved state alone
// and keep new state where no later launch reads it, so there is nothing to offer and no
// alert. It is written to the app's own defaults domain, never the global one, and it
// persists: AppKit may read it before this module runs, so it is the launch after the
// first one that is certain to have it — every launch that could follow a crash.

/** The NSUserDefaults key AppKit reads to skip restoring saved window state. */
export const IGNORE_SAVED_WINDOW_STATE = 'ApplePersistenceIgnoreState'

/** Turns AppKit's window restoration off for this app. Does nothing off macOS. */
export function ignoreSavedWindowState(platform: NodeJS.Platform = process.platform): void {
  if (platform !== 'darwin') return
  systemPreferences.setUserDefault(IGNORE_SAVED_WINDOW_STATE, 'boolean', true)
}

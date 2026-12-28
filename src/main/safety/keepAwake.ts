import { powerSaveBlocker } from 'electron'

// macOS naps an app that has no window on screen and is not playing audio, and a napped
// app's timers come back late: on the CI runners a three-second wait took eight. That is
// the show's own clock, not a benchmark — due cues are dispatched off a 25 ms renderer
// interval (audioEngineClient.ts), and the scheduler the cue stack runs on is built from
// it. `backgroundThrottling: false` covers Chromium's clamp for a window that is off
// screen; App Nap is the OS, and it takes an assertion to hold off.
//
// `prevent-display-sleep` is the assertion that fits, because a show can go half an hour
// without a key being touched. A display left to sleep takes the projector to black under a
// still picture, and a machine that locks as it sleeps gives the next Space to the lock
// screen instead of to GO. It is held for as long as the app is open, not only while a cue
// runs: the quiet stretch before the first GO is when the desk is left alone longest.
//
// It keeps the timers too, so `prevent-app-suspension` is not wanted beside it: Electron
// applies only the stronger of the two, and Chromium's stronger one holds the system awake
// as well as the screen (a second request on Windows 10, the one request on Windows 11, the
// no-display-sleep assertion on macOS, the idle inhibit on GNOME). What it cannot stop is a
// sleep somebody asks for (the lid, the power button) or a lock a company's policy imposes.
//
// Nothing releases the blocker. The process exiting releases it anyway, and a quit that
// the renderer cancels — the unsaved-changes prompt does exactly that — would otherwise
// leave the desk nappable for the rest of the session.

let blockerId: number | null = null

/** Asks the OS to keep the displays lit and this app's timers running. */
export function keepAwake(): void {
  if (blockerId !== null) return
  blockerId = powerSaveBlocker.start('prevent-display-sleep')
}

/**
 * Whether main is holding the OS off, as Electron itself reports it. Nothing in the
 * product reads this: the end-to-end suite asks it, because "the desk is never napped" is
 * a claim about this process, and an assertion against the page would prove the wrong
 * thing. The API's own answer, so a blocker that has been stopped is not reported held.
 */
export function keepAwakeHeld(): boolean {
  return blockerId !== null && powerSaveBlocker.isStarted(blockerId)
}

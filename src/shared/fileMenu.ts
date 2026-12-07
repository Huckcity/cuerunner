// The File menu, defined once. The application menu (the menu bar on Windows and Linux,
// the top of the screen on a Mac) and the file menu in the window, behind the mark at the top
// left of the bar, both draw from this list, so they cannot come to disagree about what is in
// it or what it is called. The words are the window's own.

export type FileMenuAction =
  | 'new'
  | 'open'
  | 'open-demo'
  | 'save'
  | 'save-as'
  | 'history'
  | 'compare'
  | 'merge'
  | 'export-bundle'
  | 'import-bundle'
  | 'import-qlab'
  | 'report-problem'
  | 'open-logs'
  | 'show-settings'
  | 'settings'

/**
 * What the View menu asks of the window: the Show room, the show in large type with nothing in
 * it that can be changed, and the list in view as a wall of buttons — each in and out. Not File
 * items, so the window's file menu does not draw them; the window answers F5 and F6 itself.
 */
export type ViewMenuAction = 'show-mode' | 'cart'

/** Everything the application menu can ask the window to do. */
export type MenuAction = 'undo' | 'redo' | FileMenuAction | ViewMenuAction

export interface FileMenuItem {
  action: FileMenuAction
  label: string
  /** Electron's accelerator syntax; the window writes it for the keyboard it is on. */
  accelerator?: string
}

export type FileMenuEntry = FileMenuItem | 'separator'

export const FILE_MENU: FileMenuEntry[] = [
  { action: 'new', label: 'New show', accelerator: 'CmdOrCtrl+N' },
  { action: 'open', label: 'Open…', accelerator: 'CmdOrCtrl+O' },
  { action: 'open-demo', label: 'Open the demo show' },
  'separator',
  { action: 'save', label: 'Save', accelerator: 'CmdOrCtrl+S' },
  { action: 'save-as', label: 'Save as…', accelerator: 'CmdOrCtrl+Shift+S' },
  'separator',
  // What the file has done, and what another version of it did differently. The file
  // records its history whether or not this machine can read it: the data is the show's.
  { action: 'history', label: 'History…' },
  { action: 'compare', label: 'Compare with another show…' },
  { action: 'merge', label: 'Merge another show in…' },
  'separator',
  // Handover: the show and the audio it plays as one file, in and out.
  { action: 'export-bundle', label: 'Pack the show to hand over…' },
  { action: 'import-bundle', label: 'Open a packed show…' },
  // Coming from QLab: a QLab file, or a QLab that is running, as a new show.
  { action: 'import-qlab', label: 'Bring in a QLab show…' },
  'separator',
  // Something went wrong, or is not clear: the report is built here, shown in full, and
  // goes nowhere until the operator copies it, saves it or mails it.
  { action: 'report-problem', label: 'Report a problem…' },
  // The session log on disk, which outlives the window: where last night's show is read.
  { action: 'open-logs', label: 'Open the logs folder' },
  'separator',
  // Two places in the window, which its own file menu leaves out because the rail holds them:
  // the show's mics, which travel with the show, and this machine's settings, which do not.
  { action: 'show-settings', label: 'The Mics page' },
  { action: 'settings', label: 'The Settings page', accelerator: 'CmdOrCtrl+,' }
]

/** The menu item's id in the application menu, for anything that has to find it. */
export function fileMenuItemId(action: FileMenuAction): string {
  return `file-${action}`
}

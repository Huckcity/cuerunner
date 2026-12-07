// Every file dialog the app opens, and the folder it opens in.
//
// Since Electron 43, a dialog given no `defaultPath` opens in Downloads, and the OS no longer
// remembers where the operator last was. An operator works between a show folder and its media
// folders, so starting every pick in Downloads would mean navigating back to the show folder
// each time. This module remembers the last folder chosen in any dialog, as the OS used to, in
// `dialog-folder.json` in the user-data folder (a fact about this machine, like `osc.json`), so
// it survives a restart.
//
// What it changes about a dialog's options:
// - no `defaultPath`: the remembered folder, if it is still there (a removed USB stick is not)
// - a bare file name (a Save dialog's suggestion): that name in the remembered folder
// - an absolute path: left alone, because the caller chose it (Find Missing Media, Save Report)

import { dialog, type BrowserWindow, type OpenDialogOptions, type OpenDialogReturnValue, type SaveDialogOptions, type SaveDialogReturnValue } from 'electron'
import { readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { writeFileAtomically } from './workspace/recovery'

/** The file is one path: anything larger is not a file this machine wrote. */
const MAX_FILE_BYTES = 64 * 1024
/** Longer than any path Windows, macOS or Linux will hand back from a dialog. */
const MAX_PATH_LENGTH = 4096

export interface DialogFolder {
  /** The folder the next dialog should open in, or null to let the OS decide. */
  current(): string | null
  /** The `defaultPath` a dialog opens with: the caller's, or the remembered folder filled in. */
  defaultPathFor(defaultPath: string | undefined): string | undefined
  /** Remembers where a finished dialog left the operator. A cancelled dialog changes nothing. */
  noteOpen(result: OpenDialogReturnValue, properties: OpenDialogOptions['properties']): Promise<void>
  noteSave(result: SaveDialogReturnValue): Promise<void>
}

export function createDialogFolder(options: {
  filePath: string
  /** Test seam: whether a folder is there to open in. */
  isFolder?: (path: string) => boolean
}): DialogFolder {
  const isFolder = options.isFolder ?? ((path: string) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true)
  let folder: string | null | undefined

  const read = (): string | null => {
    try {
      if (statSync(options.filePath).size > MAX_FILE_BYTES) return null
      const parsed: unknown = JSON.parse(readFileSync(options.filePath, 'utf8'))
      const value = (parsed as { folder?: unknown } | null)?.folder
      return typeof value === 'string' && value.length <= MAX_PATH_LENGTH && isAbsolute(value) ? value : null
    } catch {
      return null
    }
  }

  const remember = async (next: string): Promise<void> => {
    if (!isAbsolute(next) || next.length > MAX_PATH_LENGTH || next === folder) return
    folder = next
    try {
      await writeFileAtomically(options.filePath, `${JSON.stringify({ folder: next }, null, 2)}\n`)
    } catch {
      // The folder is still remembered for this session; a read-only user-data folder is not
      // a reason for a file dialog to fail.
    }
  }

  const current = (): string | null => {
    if (folder === undefined) folder = read()
    return folder !== null && isFolder(folder) ? folder : null
  }

  return {
    current,
    defaultPathFor(defaultPath) {
      if (defaultPath !== undefined && defaultPath !== '' && isAbsolute(defaultPath)) return defaultPath
      const there = current()
      if (there === null) return defaultPath
      return defaultPath === undefined || defaultPath === '' ? there : join(there, defaultPath)
    },
    async noteOpen(result, properties) {
      const first = result.filePaths[0]
      if (result.canceled || first === undefined) return
      // A folder picker's answer is the folder itself. A Mac package (a QLab 5 workspace) is a
      // folder on disk but a file to the operator, so only a folder picker keeps it whole.
      const folderPicker = properties?.includes('openDirectory') === true
      const pickedFolder = folderPicker && (properties?.includes('openFile') !== true || isFolder(first))
      await remember(pickedFolder ? first : dirname(first))
    },
    async noteSave(result) {
      if (result.canceled || !result.filePath) return
      await remember(dirname(result.filePath))
    }
  }
}

let shared: DialogFolder | null = null

/** Sets the store every dialog below uses. Main calls it once, with the user-data folder known. */
export function useDialogFolder(store: DialogFolder): void {
  shared = store
}

/**
 * `dialog.showOpenDialog`, opened in the remembered folder. `dialog` is read at call time, so
 * a spec that answers the dialog in the main process still answers this one.
 */
export async function showOpenDialog(win: BrowserWindow | null, options: OpenDialogOptions): Promise<OpenDialogReturnValue> {
  const opened = withDefaultPath(options)
  const result = win === null ? await dialog.showOpenDialog(opened) : await dialog.showOpenDialog(win, opened)
  await shared?.noteOpen(result, options.properties)
  return result
}

/** `dialog.showSaveDialog`, opened in the remembered folder. */
export async function showSaveDialog(win: BrowserWindow | null, options: SaveDialogOptions): Promise<SaveDialogReturnValue> {
  const opened = withDefaultPath(options)
  const result = win === null ? await dialog.showSaveDialog(opened) : await dialog.showSaveDialog(win, opened)
  await shared?.noteSave(result)
  return result
}

function withDefaultPath<T extends { defaultPath?: string }>(options: T): T {
  if (shared === null) return options
  const defaultPath = shared.defaultPathFor(options.defaultPath)
  return defaultPath === undefined ? options : { ...options, defaultPath }
}

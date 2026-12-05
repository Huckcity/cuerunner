// The folder a file dialog opens in. Since Electron 43 a dialog with no `defaultPath` opens in
// Downloads and the OS forgets where the operator last was, so main remembers it: these hold
// what is remembered, where a dialog then opens, and that the memory survives a restart.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'

const electron = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn() }))

vi.mock('electron', () => ({
  dialog: { showOpenDialog: electron.open, showSaveDialog: electron.save }
}))

import { createDialogFolder, showOpenDialog, showSaveDialog, useDialogFolder } from './dialogs'

let dir: string
let showFolder: string
let mediaFolder: string
let filePath: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cuerunner-dialogs-'))
  showFolder = join(dir, 'Show')
  mediaFolder = join(dir, 'Show', 'Audio')
  mkdirSync(mediaFolder, { recursive: true })
  filePath = join(dir, 'user-data', 'dialog-folder.json')
  mkdirSync(join(dir, 'user-data'))
  electron.open.mockReset()
  electron.save.mockReset()
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('createDialogFolder', () => {
  it('knows no folder until a dialog has picked one, so the first dialog is the OS’s to place', () => {
    const folder = createDialogFolder({ filePath })
    expect(folder.current()).toBeNull()
    expect(folder.defaultPathFor(undefined)).toBeUndefined()
    expect(folder.defaultPathFor('Show.cuerunner')).toBe('Show.cuerunner')
  })

  it('remembers the folder of a picked file, and the folder itself from a folder picker', async () => {
    const folder = createDialogFolder({ filePath })
    await folder.noteOpen({ canceled: false, filePaths: [join(mediaFolder, 'thunder.wav')] }, ['openFile'])
    expect(folder.current()).toBe(mediaFolder)
    await folder.noteOpen({ canceled: false, filePaths: [showFolder] }, ['openDirectory', 'createDirectory'])
    expect(folder.current()).toBe(showFolder)
  })

  it('keeps a Mac package whole only from a folder picker', async () => {
    const folder = createDialogFolder({ filePath })
    // A QLab 5 workspace is a folder on disk but the file the operator picked.
    const pkg = join(showFolder, 'Show.qlab5')
    mkdirSync(pkg)
    await folder.noteOpen({ canceled: false, filePaths: [pkg] }, ['openFile', 'treatPackageAsDirectory'])
    expect(folder.current()).toBe(showFolder)
  })

  it('remembers where a save went', async () => {
    const folder = createDialogFolder({ filePath })
    await folder.noteSave({ canceled: false, filePath: join(showFolder, 'Show.cuerunner') })
    expect(folder.current()).toBe(showFolder)
  })

  it('changes nothing when the operator cancels', async () => {
    const folder = createDialogFolder({ filePath })
    await folder.noteSave({ canceled: false, filePath: join(showFolder, 'Show.cuerunner') })
    await folder.noteOpen({ canceled: true, filePaths: [] }, ['openFile'])
    await folder.noteSave({ canceled: true, filePath: '' })
    expect(folder.current()).toBe(showFolder)
  })

  it('opens an open dialog in the remembered folder, and puts a suggested name in it', async () => {
    const folder = createDialogFolder({ filePath })
    await folder.noteSave({ canceled: false, filePath: join(showFolder, 'Show.cuerunner') })
    expect(folder.defaultPathFor(undefined)).toBe(showFolder)
    expect(folder.defaultPathFor('')).toBe(showFolder)
    expect(folder.defaultPathFor('Act 2.cuerunner')).toBe(join(showFolder, 'Act 2.cuerunner'))
  })

  it('leaves a path the caller chose alone', async () => {
    const folder = createDialogFolder({ filePath })
    await folder.noteSave({ canceled: false, filePath: join(showFolder, 'Show.cuerunner') })
    const original = join(mediaFolder, 'missing.wav')
    expect(folder.defaultPathFor(original)).toBe(original)
  })

  it('survives a restart', async () => {
    await createDialogFolder({ filePath }).noteOpen({ canceled: false, filePaths: [join(mediaFolder, 'a.wav')] }, ['openFile'])
    expect(JSON.parse(readFileSync(filePath, 'utf8'))).toEqual({ folder: mediaFolder })
    expect(createDialogFolder({ filePath }).current()).toBe(mediaFolder)
  })

  it('forgets a folder that is no longer there, such as a removed USB stick', async () => {
    const folder = createDialogFolder({ filePath })
    await folder.noteSave({ canceled: false, filePath: join(mediaFolder, 'x.cuerunner') })
    rmSync(mediaFolder, { recursive: true })
    expect(folder.current()).toBeNull()
    expect(folder.defaultPathFor(undefined)).toBeUndefined()
  })

  it('reads nothing from a file it did not write', () => {
    writeFileSync(filePath, JSON.stringify({ folder: 'relative/path' }))
    expect(createDialogFolder({ filePath }).current()).toBeNull()
    writeFileSync(filePath, '{ not json')
    expect(createDialogFolder({ filePath }).current()).toBeNull()
    writeFileSync(filePath, JSON.stringify({ folder: showFolder, padding: 'x'.repeat(70 * 1024) }))
    expect(createDialogFolder({ filePath }).current()).toBeNull()
  })

  it('still remembers for the session when the file cannot be written', async () => {
    const folder = createDialogFolder({ filePath: join(dir, 'no-such-dir', 'dialog-folder.json') })
    await folder.noteSave({ canceled: false, filePath: join(showFolder, 'Show.cuerunner') })
    expect(folder.current()).toBe(showFolder)
  })
})

describe('showOpenDialog and showSaveDialog', () => {
  const win = {} as BrowserWindow

  afterEach(() => useDialogFolder(createDialogFolder({ filePath: join(dir, 'unused.json') })))

  it('open each dialog where the last one left the operator', async () => {
    useDialogFolder(createDialogFolder({ filePath }))
    electron.open.mockResolvedValue({ canceled: false, filePaths: [join(mediaFolder, 'thunder.wav')] })
    await showOpenDialog(win, { title: 'Select Audio File', properties: ['openFile'] })
    expect(electron.open.mock.calls[0]).toEqual([win, { title: 'Select Audio File', properties: ['openFile'] }])

    electron.save.mockResolvedValue({ canceled: true, filePath: '' })
    await showSaveDialog(win, { title: 'Save Workspace', defaultPath: 'Show.cuerunner' })
    expect(electron.save.mock.calls[0]).toEqual([win, { title: 'Save Workspace', defaultPath: join(mediaFolder, 'Show.cuerunner') }])

    await showOpenDialog(null, { title: 'Select Video', properties: ['openFile'] })
    expect(electron.open.mock.calls[1]).toEqual([{ title: 'Select Video', properties: ['openFile'], defaultPath: mediaFolder }])
  })
})

// A show is a folder that gets copied to whichever machine is running it. This is the
// whole journey in the real app: a saved show whose media sits beside it, the folder
// moved the way an operator moves one, the Check lamp saying exactly what it cannot find,
// one pick in the file dialog putting all of it back, and a save that survives the next
// reopen.
import { test, expect, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  answerOpenDialog, checkLamp, checkRow, go, logProblems, openActivity, openCheck, openFromRecent, press, presses, saveShow,
  selectPress, sentence, unsavedDot, word
} from './window'

// A real audio file, so everything downstream of the relink — reading metadata, drawing
// a waveform — deals with a file that is actually playable.
const DEMO_AUDIO = path.join(process.cwd(), 'resources/demo/walk-in.wav')

interface MovedShow {
  root: string
  cuerunner: string
  media: string[]
}

let tempDirs: string[] = []

function audioCue(id: string, number: string, name: string, filePath: string): unknown {
  return {
    id,
    number,
    name,
    colorLabel: 'none',
    parentId: null,
    preWait: 0,
    postWait: 0,
    timelineOffset: 0,
    duration: 500,
    advance: 'none',
    isArmed: true,
    notes: '',
    type: 'audio',
    filePath,
    startTime: 0,
    endTime: null,
    fadeInDuration: 0,
    volume: 1,
    pan: 0,
    outputs: null,
    loopCount: 0,
    playbackRate: 1,
    trim: 1
  }
}

/**
 * A saved show with its media beside it, as it arrives after the whole folder was copied to
 * another machine: the show still names every file where it was on the old one. The folder is
 * written where it lands rather than renamed there, because on Windows a folder of files just
 * written can be held by the indexer or Defender, and the rename then fails with EPERM.
 */
function movedShow(): MovedShow {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-missing-media-'))
  tempDirs.push(root)
  // Where the show was made, which never exists on this machine, and where it is now.
  const before = path.join(root, 'old-machine')
  const after = path.join(root, 'new-machine')
  fs.mkdirSync(path.join(after, 'media'), { recursive: true })
  fs.copyFileSync(DEMO_AUDIO, path.join(after, 'media', 'walk-in.wav'))
  fs.copyFileSync(DEMO_AUDIO, path.join(after, 'media', 'sting.wav'))

  const workspace = {
    version: 1,
    id: 'w-moved',
    name: 'Tour Show',
    createdAt: new Date().toISOString(),
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [
      audioCue('a1', '1', 'Walk-in Music', path.join(before, 'media', 'walk-in.wav')),
      audioCue('a2', '2', 'Sting', path.join(before, 'media', 'sting.wav'))
    ]
  }
  // No mount point from the old machine: the files the workspace names are simply not there.
  fs.writeFileSync(path.join(after, 'Tour Show.cuerunner'), JSON.stringify(workspace, null, 2))
  return {
    root,
    cuerunner: path.join(after, 'Tour Show.cuerunner'),
    media: [path.join(after, 'media', 'walk-in.wav'), path.join(after, 'media', 'sting.wav')]
  }
}

test.afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true })
  tempDirs = []
})

/** The lines of the pre-show check that say a cue has lost its file. */
const lost = (check: Locator): Locator => checkRow(check, 'has lost its file')

/** Opens the check, reads how many cues have lost their file, and closes it again. */
async function lostFiles(page: Page): Promise<number> {
  const check = await openCheck(page)
  const count = await lost(check).count()
  await check.getByRole('button', { name: 'Close' }).click()
  await expect(check).toHaveCount(0)
  return count
}

test('a moved show folder reports its missing media and one pick relinks it', async () => {
  const show = movedShow()
  let { app, page, userDataDir } = await launchApp()

  try {
    await openFromRecent(page, userDataDir, show.cuerunner)

    // Both files are named by the show and neither is where it says: the lamp counts them,
    // and the check names each cue with the file it has lost.
    await expect(checkLamp(page)).toHaveText(/^\d+ to check$/)
    const check = await openCheck(page)
    await expect(lost(check)).toHaveCount(2)
    const walkIn = checkRow(check, '1 Walk-in Music has lost its file')
    await expect(walkIn).toHaveAttribute('data-level', 'broken')
    await expect(walkIn.locator('p')).toHaveText('walk-in.wav')
    await expect(checkRow(check, '2 Sting has lost its file').locator('p')).toHaveText('sting.wav')
    await check.getByRole('button', { name: 'Close' }).click()
    // The stored path is on the cue's own file word, not just the name: it is what tells the
    // operator which copy of the show this is.
    await selectPress(press(page, 'Walk-in Music'))
    await expect(word(sentence(page), 'walk-in.wav')).toHaveAttribute('title', path.join(show.root, 'old-machine', 'media', 'walk-in.wav'))

    // The file dialog belongs to the OS and cannot be driven; it is answered in the main
    // process, and everything after it — mapping the move, resolving the rest, updating
    // the session — runs for real.
    await answerOpenDialog(app, show.media[0])
    await checkRow(await openCheck(page), '1 Walk-in Music has lost its file').getByRole('button', { name: 'Find it' }).click()

    // One pick accounted for both files.
    await expect(word(sentence(page), 'walk-in.wav')).toHaveAttribute('title', show.media[0])
    const found = await openCheck(page)
    await expect(checkRow(found, 'All 2 sound files found')).toHaveAttribute('data-level', 'ok')
    await expect(lost(found)).toHaveCount(0)
    await found.getByRole('button', { name: 'Close' }).click()
    // Relinking changed the show, so it is unsaved.
    await expect(unsavedDot(page)).toHaveCount(1)

    await saveShow(page)

    // The saved file carries both locations per file: relative for the media inside the
    // folder, and the absolute path it is at now.
    const saved = JSON.parse(fs.readFileSync(show.cuerunner, 'utf-8')) as {
      cues: Array<{ filePath: string; media?: { path: string; originalPath: string } }>
    }
    expect(saved.cues[0].media).toEqual({
      path: path.join('media', 'walk-in.wav'),
      originalPath: show.media[0]
    })
    expect(saved.cues[1].media).toEqual({
      path: path.join('media', 'sting.wav'),
      originalPath: show.media[1]
    })

    // Reopening the saved show — even launched fresh — finds everything.
    await closeApp(app)
    ;({ app, page } = await launchApp({ userDataDir }))
    await openFromRecent(page, userDataDir, show.cuerunner)
    await expect(presses(page)).toHaveCount(2)
    expect(await lostFiles(page)).toBe(0)
  } finally {
    await closeApp(app)
  }
})

/**
 * The show as this build writes it: each cue points at the route beside its folder and
 * carries the pair with the absolute the file was last seen at — here, where the media
 * really is, in the folder the copy was taken from.
 */
function showWithRoutes(show: MovedShow): unknown {
  const cue = (i: number): Record<string, unknown> => {
    const entry = i === 0 ? 'walk-in.wav' : 'sting.wav'
    return {
      ...(audioCue(`a${i + 1}`, String(i + 1), i === 0 ? 'Walk-in Music' : 'Sting', path.join('media', entry)) as Record<string, unknown>),
      media: { path: path.join('media', entry), originalPath: show.media[i] }
    }
  }
  return {
    version: 1,
    id: 'w-copied',
    name: 'Tour Show',
    createdAt: new Date().toISOString(),
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    cues: [cue(0), cue(1)]
  }
}

test('a save keeps the stored route when the media is only at the old absolute', async () => {
  const show = movedShow()
  let { app, page, userDataDir } = await launchApp()

  try {
    // The showfile is copied elsewhere while its media stays where it was: the show still
    // plays, from the absolute each pair records, and the route it was saved with is the
    // relative one beside the folder it came from.
    const copied = path.join(show.root, 'copied')
    fs.mkdirSync(copied, { recursive: true })
    const cuerunner = path.join(copied, 'Tour Show.cuerunner')
    fs.writeFileSync(cuerunner, JSON.stringify(showWithRoutes(show), null, 2))

    await openFromRecent(page, userDataDir, cuerunner)
    await expect(presses(page)).toHaveCount(2)
    expect(await lostFiles(page)).toBe(0)

    await saveShow(page)

    // The route the show already had, in both fields, with the absolute it resolved to
    // kept as the pair's other half. A save that wrote the path this machine happened to
    // use would put the old machine's absolute in both.
    const saved = JSON.parse(fs.readFileSync(cuerunner, 'utf-8')) as {
      cues: Array<{ filePath: string; media?: { path: string; originalPath: string } }>
    }
    for (const [i, cue] of saved.cues.entries()) {
      const route = path.join('media', i === 0 ? 'walk-in.wav' : 'sting.wav')
      expect(cue.filePath).toBe(route)
      expect(cue.media).toEqual({ path: route, originalPath: show.media[i] })
    }

    // And the show opens again finding its media where it stayed.
    await closeApp(app)
    ;({ app, page } = await launchApp({ userDataDir }))
    await openFromRecent(page, userDataDir, cuerunner)
    await expect(presses(page)).toHaveCount(2)
    expect(await lostFiles(page)).toBe(0)
  } finally {
    await closeApp(app)
  }
})

test('a pick that accounts for nothing else leaves the rest missing', async () => {
  const show = movedShow()
  const { app, page, userDataDir } = await launchApp()

  try {
    // One of the files is moved somewhere unrelated, so mapping the pick does not find
    // the other. Choosing a file must not guess on its behalf.
    const elsewhere = path.join(show.root, 'elsewhere')
    fs.mkdirSync(elsewhere, { recursive: true })
    const lone = path.join(elsewhere, 'walk-in.wav')
    fs.copyFileSync(DEMO_AUDIO, lone)

    await openFromRecent(page, userDataDir, show.cuerunner)
    const check = await openCheck(page)
    await expect(lost(check)).toHaveCount(2)

    await answerOpenDialog(app, lone)
    await checkRow(check, '1 Walk-in Music has lost its file').getByRole('button', { name: 'Find it' }).click()

    // The picked file is found; the other keeps its last known location and stays
    // on the check rather than being written off.
    await selectPress(press(page, 'Walk-in Music'))
    await expect(word(sentence(page), 'walk-in.wav')).toHaveAttribute('title', lone)
    const after = await openCheck(page)
    await expect(lost(after)).toHaveCount(1)
    await expect(checkRow(after, '2 Sting has lost its file').locator('p')).toHaveText('sting.wav')
    await after.getByRole('button', { name: 'Close' }).click()
    await selectPress(press(page, 'Sting'))
    await expect(word(sentence(page), 'sting.wav')).toHaveAttribute('title', path.join(show.root, 'old-machine', 'media', 'sting.wav'))
  } finally {
    await closeApp(app)
  }
})

// The engine sniffs a file's first bytes to learn what it is, and a file that is not there
// has none — so a show whose media had been moved was told, on GO, that its format was
// "unrecognised (expected wav, mp3, …)": an instruction to convert a file that only needed
// finding. The row and the log say what the engine could not do.
test('firing a cue whose file is gone says the file was not found, not that it is the wrong format', async () => {
  const show = movedShow()
  const { app, page, userDataDir } = await launchApp()

  try {
    await openFromRecent(page, userDataDir, show.cuerunner)
    expect(await lostFiles(page)).toBe(2)

    const row = press(page, 'Walk-in Music')
    await selectPress(row)
    await go(page)

    // The row's own word for the last run: GO has moved the selection on by the time it lands.
    await expect(row).toHaveAttribute('data-failed', 'true')
    await expect(row.locator('.rd-failed')).toContainText('file not found')
    await expect(row.locator('.rd-failed')).not.toContainText('format')

    await openActivity(page)
    await expect(logProblems(page).filter({ hasText: 'file not found' }).first()).toBeVisible()
  } finally {
    await closeApp(app)
  }
})

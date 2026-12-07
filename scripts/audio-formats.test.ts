// One list of the audio files the window offers, held to the places that read it and to the
// words the guide uses for it.
//
// A drop on the cue list, the Browse dialog and the relink dialog each had a list of their
// own, and they had drifted: the drop took kinds the engine has no decoder for, and the
// dialogs left out `.aif`. `src/shared/media.ts` is the list now; this is what keeps a
// fourth from being written beside it, and the sentence the notice says from parting
// with the guide's.
//
// The window is `src/renderer/src/ui/` now, where a drop lands in two places: the running order
// (`RunningOrder.tsx`) and a wall of buttons (`ListsCart.tsx`). So the whole folder is walked
// rather than one file named: no source in it may spell out an audio extension, and the two
// that take a drop must sort the files with the shared list's own test. Main's two dialogs are
// the same two files they were.
//
// What it cannot see: a list written some other way than as quoted extensions (a regular
// expression over file names, say), and a third place taking drops that sorts them by nothing.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { AUDIO_FILE_EXTENSIONS, AUDIO_FORMATS_SENTENCE } from '../src/shared/media'

/** The new window's folder: every source in it is read. */
const WINDOW = 'src/renderer/src/ui'
/** The two places in the window a dropped file becomes a cue. */
const DROPS = [`${WINDOW}/RunningOrder.tsx`, `${WINDOW}/ListsCart.tsx`]
/** The two dialogs in main that offer audio files: Browse, and finding a lost file. */
const DIALOGS = ['src/main/ipc/handlers.ts', 'src/main/workspace/WorkspaceManager.ts']

/** A quoted audio extension, with or without its dot: the shape every drifted list had. */
const OWN_LIST = /['"]\.?(mp3|flac|aiff?)['"]/

/** Every source of the window, tests left out: a test may name a file by its extension. */
function windowSources(): string[] {
  const files = readdirSync(WINDOW, { recursive: true, encoding: 'utf8' })
    .map(entry => `${WINDOW}/${entry.split('\\').join('/')}`)
    .filter(file => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  if (files.length === 0) throw new Error(`${WINDOW} holds no source to read, so a pass here would mean nothing`)
  return files
}

describe('the audio files the window offers', () => {
  it('is the one list: nothing else in the app spells out audio extensions of its own', () => {
    // The three lists this replaced had drifted apart. A fourth, written by hand, would
    // drift the same way.
    for (const file of [...windowSources(), ...DIALOGS]) {
      const source = readFileSync(file, 'utf8')
      expect(source, `${file} has an extension list of its own`).not.toMatch(OWN_LIST)
    }
  })

  it('sorts a dropped file by the one list, wherever the window takes a drop', () => {
    for (const file of DROPS) {
      const source = readFileSync(file, 'utf8')
      expect(source, `${file} takes a drop without the shared list's own test`).toMatch(
        /import \{[^}]*\bisPlayableAudioFile\b[^}]*\} from '[./]+\/shared\/media'/
      )
      expect(source, `${file} no longer filters dropped files with isPlayableAudioFile`).toMatch(/\.filter\(file => isPlayableAudioFile\(file\.name\)\)/)
    }
    for (const file of DIALOGS) {
      expect(readFileSync(file, 'utf8'), `${file} offers audio files without the shared list`).toContain('[...AUDIO_FILE_EXTENSIONS]')
    }
  })

  it('would see a list written beside it', () => {
    expect("const AUDIO = ['wav', 'mp3']").toMatch(OWN_LIST)
    expect("if (name.endsWith('.aif')) play()").toMatch(OWN_LIST)
    expect("import { isPlayableAudioFile } from '../../../shared/media'").not.toMatch(OWN_LIST)
  })

  it('tells an operator the formats in the guide\'s own words', () => {
    const guide = readFileSync('website/docs/guides.mjs', 'utf8')
    // "WAV, AIFF, FLAC, MP3, M4A and OGG all play."
    expect(guide).toContain(`${AUDIO_FORMATS_SENTENCE} all play`)
    // And each word in the sentence is a kind the list takes.
    for (const word of AUDIO_FORMATS_SENTENCE.replace(' and ', ', ').split(', ')) {
      const extension = word === 'AIFF' ? 'aiff' : word.toLowerCase()
      expect(AUDIO_FILE_EXTENSIONS as readonly string[], word).toContain(extension)
    }
  })
})

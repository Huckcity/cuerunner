// Track-name tidying suggestions on import: real album/download batches (shared show prefix,
// track numbers, backing-track suffixes, YouTube ids, underscores, mixed outliers) and every
// natural naming pattern that must be left alone.
import { describe, expect, it } from 'vitest'
import { describeImportRename, suggestImportRenames, type NamedItem } from './importNames'

const items = (names: string[]): NamedItem[] => names.map((name, i) => ({ id: `c${i + 1}`, name }))

describe('suggestImportRenames', () => {
  it('strips a shared show prefix and track numbers ("Dear Evan Hansen - 01 - ...")', () => {
    const plan = suggestImportRenames(items([
      'Dear Evan Hansen - 01 - Anybody Have a Map',
      'Dear Evan Hansen - 02 - Waving Through a Window',
      'Dear Evan Hansen - 03 - For Forever',
      'Dear Evan Hansen - 04 - Sincerely, Me'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.prefixes).toEqual(['Dear Evan Hansen'])
    expect(plan!.trackNumbers).toBe(true)
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever',
      'Sincerely, Me'
    ])
    expect(describeImportRename(plan!)).toBe('4 tracks share “Dear Evan Hansen” and track numbers.')
  })

  it('peels track numbers before a shared show prefix too ("01 - Dear Evan Hansen - ...")', () => {
    const plan = suggestImportRenames(items([
      '01 - Dear Evan Hansen - Anybody Have a Map',
      '02 - Dear Evan Hansen - Waving Through a Window',
      '03 - Dear Evan Hansen - For Forever'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
  })

  it('strips shared parenthetical/bracketed suffixes and yt-dlp video ids', () => {
    const plan = suggestImportRenames(items([
      '[Dear Evan Hansen] 01 Anybody Have a Map (Official Audio) [aBcDeF12345]',
      '[Dear Evan Hansen] 02 Waving Through a Window (Official Audio) [xYz987_6543]',
      '[Dear Evan Hansen] 03 For Forever (Official Audio) [qWeRtY-0123]'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.videoIds).toBe(true)
    expect(plan!.suffixes).toEqual(['(Official Audio)'])
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
  })

  it('cleans underscore-delimited batches and strips shared prefix, track number and suffix', () => {
    const plan = suggestImportRenames(items([
      'Dear_Evan_Hansen_01_Anybody_Have_a_Map_Backing',
      'Dear_Evan_Hansen_02_Waving_Through_a_Window_Backing',
      'Dear_Evan_Hansen_03_For_Forever_Backing'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.underscores).toBe(true)
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
  })

  it('still catches a dominant prefix when an unrelated file is dropped in the same batch', () => {
    const plan = suggestImportRenames(items([
      'Dear Evan Hansen - 01 - Anybody Have a Map',
      'Dear Evan Hansen - 02 - Waving Through a Window',
      'Dear Evan Hansen - 03 - For Forever',
      'Dear Evan Hansen - 04 - Sincerely, Me',
      'Doorbell'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.changes.map(c => [c.id, c.to])).toEqual([
      ['c1', 'Anybody Have a Map'],
      ['c2', 'Waving Through a Window'],
      ['c3', 'For Forever'],
      ['c4', 'Sincerely, Me']
    ])
  })

  it('handles space-separated multi-word show prefixes without dashes', () => {
    const plan = suggestImportRenames(items([
      'Dear Evan Hansen 01 Anybody Have a Map',
      'Dear Evan Hansen 02 Waving Through a Window',
      'Dear Evan Hansen 03 For Forever'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
  })

  it('strips delimited track numbers on their own', () => {
    const plan = suggestImportRenames(items([
      '01. Anybody Have a Map',
      '02. Waving Through a Window',
      '03. For Forever'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.trackNumbers).toBe(true)
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
    expect(describeImportRename(plan!)).toBe('3 tracks start with track numbers.')
  })

  it('matches prefixes case-insensitively', () => {
    const plan = suggestImportRenames(items([
      'Dear Evan Hansen - Anybody Have a Map',
      'Dear evan hansen - Waving Through a Window',
      'DEAR EVAN HANSEN - For Forever'
    ]))
    expect(plan).not.toBeNull()
    expect(plan!.changes.map(c => c.to)).toEqual([
      'Anybody Have a Map',
      'Waving Through a Window',
      'For Forever'
    ])
  })

  // ── False-positive traps that must stay untouched ──

  it('returns null for a single track or tracks with nothing redundant', () => {
    expect(suggestImportRenames(items(['Dear Evan Hansen - 01 - Anybody Have a Map']))).toBeNull()
    expect(suggestImportRenames(items(['Rain', 'Thunder', 'Doorbell', 'Phone']))).toBeNull()
  })

  it('never strips a prefix that equals another cue in the batch ("House music" / "House music out")', () => {
    expect(suggestImportRenames(items(['House music', 'House music out']))).toBeNull()
    expect(suggestImportRenames(items(['Interval music', 'Interval music out']))).toBeNull()
  })

  it('never splits natural English song titles that share leading words', () => {
    expect(suggestImportRenames(items([
      'The Story of Tonight',
      'The Schuyler Sisters',
      'The Room Where It Happens'
    ]))).toBeNull()
    expect(suggestImportRenames(items(['Wait for Me', 'Wait for It']))).toBeNull()
    expect(suggestImportRenames(items(['All You Wanna Do', 'All You Need Is Love']))).toBeNull()
    expect(suggestImportRenames(items(['In the Heights', 'In the Dark']))).toBeNull()
  })

  it('never strips structural labels like "Act 1" / "Cue 1" or musical roles like "- Reprise"', () => {
    expect(suggestImportRenames(items(['Act 1 Scene 1', 'Act 1 Scene 2', 'Act 1 Scene 3']))).toBeNull()
    expect(suggestImportRenames(items(['Cue 1', 'Cue 2', 'Cue 3']))).toBeNull()
    expect(suggestImportRenames(items(['For Forever - Reprise', 'Words Fail - Reprise']))).toBeNull()
  })

  it('never strips song titles that happen to start with numbers ("21 Guns", "76 Trombones")', () => {
    expect(suggestImportRenames(items(['21 Guns', '76 Trombones']))).toBeNull()
    expect(suggestImportRenames(items(['9 to 5', '525600 Minutes']))).toBeNull()
  })

  it('never collapses two distinct cues into the same name', () => {
    const plan = suggestImportRenames(items([
      'Dear Evan Hansen - 01 - Reprise',
      'Dear Evan Hansen - 02 - Reprise',
      'Dear Evan Hansen - 03 - For Forever'
    ]))
    expect(plan).not.toBeNull()
    // The two colliding cues stay distinct (original names kept); the non-colliding one still renames.
    expect(plan!.changes.map(c => [c.id, c.to])).toEqual([['c3', 'For Forever']])
  })
})

// The words the File menu's sheets are written in. A showfile's history and a comparison of
// two files name things the way the file does (`fadeInDuration`, `show.rf.plot`, an ISO stamp);
// somebody reading a sheet is told a day, a field in the cue's own words, and the page a
// setting is changed on.
import { describe, it, expect, beforeEach } from 'vitest'
import type { ShowHistoryEntry } from '../../../shared/showfile'
import { ago, dayOf, fieldWord, fileName, listed, placeWord, plural, saveSentence, settingHome, sidesOf, since, timeOf } from './FileSheetsWords'
import { useNav } from './nav'

/** A moment on this machine's own calendar, so the test reads the same in any time zone. */
const local = (year: number, month: number, day: number, hour = 12, minute = 0): Date => new Date(year, month - 1, day, hour, minute)
const iso = (at: Date): string => at.toISOString()
const weekday = (at: Date): string => at.toLocaleDateString(undefined, { weekday: 'long' })

/** A Sunday evening in the booth. */
const NOW = local(2026, 12, 6, 21, 30)

describe('small words', () => {
  it('reads a file’s name off a path from either kind of machine', () => {
    expect(fileName('C:\\Shows\\Storm\\Storm.cuerunner')).toBe('Storm.cuerunner')
    expect(fileName('/Users/sm/Shows/Storm.cuerunner')).toBe('Storm.cuerunner')
    expect(fileName('Storm.cuerunner')).toBe('Storm.cuerunner')
  })

  it('counts one as one and anything else as many', () => {
    expect(plural(1, 'cue', 'cues')).toBe('1 cue')
    expect(plural(0, 'cue', 'cues')).toBe('0 cues')
    expect(plural(4, 'entry', 'entries')).toBe('4 entries')
  })

  it('lists things the way they are said aloud', () => {
    expect(listed([])).toBe('')
    expect(listed(['the lights'])).toBe('the lights')
    expect(listed(['the lights', 'the script'])).toBe('the lights and the script')
    expect(listed(['the lights', 'the script', 'the cast'])).toBe('the lights, the script and the cast')
  })
})

describe('when a save was made', () => {
  it('says today and yesterday by the calendar, not by the hours between', () => {
    expect(dayOf(iso(local(2026, 12, 6, 0, 5)), NOW)).toBe('Today')
    expect(dayOf(iso(local(2026, 12, 5, 23, 55)), NOW)).toBe('Yesterday')
    // Twenty minutes apart across midnight is still yesterday.
    expect(dayOf(iso(local(2026, 12, 5, 23, 50)), local(2026, 12, 6, 0, 10))).toBe('Yesterday')
  })

  it('names the weekday for the rest of the last week', () => {
    for (const back of [2, 3, 4, 5, 6]) {
      const at = local(2026, 12, 6 - back, 15)
      expect(dayOf(iso(at), NOW)).toBe(weekday(at))
    }
  })

  it('gives the date from a week back, with the year only when it is not this one', () => {
    const lastWeek = dayOf(iso(local(2026, 11, 29)), NOW)
    expect(lastWeek).toContain('29')
    expect(lastWeek).toContain(weekday(local(2026, 11, 29)))
    expect(lastWeek).not.toContain('2026')

    const lastYear = dayOf(iso(local(2025, 3, 14)), NOW)
    expect(lastYear).toContain('14')
    expect(lastYear).toContain('2025')
  })

  it('hands back a stamp it cannot read as it was written, and no time for it', () => {
    expect(dayOf('not a date', NOW)).toBe('not a date')
    expect(ago('not a date', NOW)).toBe('not a date')
    expect(timeOf('not a date')).toBe('')
  })

  it('says the day inside a sentence without its capital, and leaves a weekday its own', () => {
    expect(since(iso(local(2026, 12, 6, 9)), NOW)).toBe('today')
    expect(since(iso(local(2026, 12, 5, 9)), NOW)).toBe('yesterday')
    const wednesday = local(2026, 12, 2, 9)
    expect(since(iso(wednesday), NOW)).toBe(weekday(wednesday))
  })

  it('writes the time of day with its hour and its minutes', () => {
    const time = timeOf(iso(local(2026, 12, 6, 9, 5)))
    expect(time).toMatch(/0?9.05/)
  })

  describe('how long ago, for a sheet’s opening sentence', () => {
    const minutesBack = (minutes: number): string => iso(new Date(NOW.getTime() - minutes * 60_000))

    it('says just now inside the first half minute, and for a stamp a clock has put ahead', () => {
      expect(ago(minutesBack(0), NOW)).toBe('just now')
      expect(ago(minutesBack(0.4), NOW)).toBe('just now')
      expect(ago(minutesBack(-5), NOW)).toBe('just now')
    })

    it('counts the minutes inside the hour', () => {
      expect(ago(minutesBack(1), NOW)).toBe('1 minute ago')
      expect(ago(minutesBack(12), NOW)).toBe('12 minutes ago')
      expect(ago(minutesBack(59), NOW)).toBe('59 minutes ago')
    })

    it('counts minutes across midnight too: half an hour ago is not "yesterday"', () => {
      expect(ago(iso(local(2026, 12, 5, 23, 50)), local(2026, 12, 6, 0, 20))).toBe('30 minutes ago')
    })

    it('gives the time of day for earlier today and for yesterday', () => {
      const morning = iso(local(2026, 12, 6, 10, 15))
      expect(ago(morning, NOW)).toBe(`today at ${timeOf(morning)}`)
      const lastNight = iso(local(2026, 12, 5, 22, 40))
      expect(ago(lastNight, NOW)).toBe(`yesterday at ${timeOf(lastNight)}`)
    })

    it('gives the weekday inside a week and the date after it', () => {
      const wednesday = local(2026, 12, 2, 19)
      expect(ago(iso(wednesday), NOW)).toBe(`on ${weekday(wednesday)}`)
      const weeksBack = ago(iso(local(2026, 11, 14)), NOW)
      expect(weeksBack).toMatch(/^on /)
      expect(weeksBack).toContain('14')
      expect(weeksBack).not.toContain('2026')
      expect(ago(iso(local(2024, 11, 14)), NOW)).toContain('2024')
    })
  })
})

describe('a cue’s field in the words its sentence uses', () => {
  it('names the fields a cue’s sentence names', () => {
    expect(fieldWord('preWait')).toBe('wait before')
    expect(fieldWord('advance')).toBe('what happens next')
    expect(fieldWord('isArmed')).toBe('switched on')
    expect(fieldWord('volume')).toBe('level')
    expect(fieldWord('pan')).toBe('left and right')
    expect(fieldWord('colorLabel')).toBe('colour')
    expect(fieldWord('triggers')).toBe('what fires it')
  })

  it('spells out a field nobody has named, without the file’s own endings', () => {
    expect(fieldWord('stopTargetWhenDone')).toBe('stop target when done')
    expect(fieldWord('loadToMs')).toBe('load to')
    expect(fieldWord('sceneId')).toBe('scene')
    expect(fieldWord('artnet_host')).toBe('artnet host')
  })
})

describe('the two sides of a changed field', () => {
  const sides = (field: string, from: unknown, to: unknown): { was: string; now: string } | null => sidesOf({ field, from, to })

  it('uses the words the file’s own comparison gives, where it gives them', () => {
    expect(sidesOf({ field: 'targets', from: ['id-1'], to: ['id-2'], shown: { from: '1 Rain', to: '2 Thunder' } }))
      .toEqual({ was: '1 Rain', now: '2 Thunder' })
  })

  it('writes a time in seconds, and in minutes from a minute up', () => {
    expect(sides('preWait', 0, 1500)).toEqual({ was: '0s', now: '1.5s' })
    expect(sides('fadeInDuration', 250, 2000)).toEqual({ was: '0.25s', now: '2s' })
    expect(sides('duration', 59_994, 90_000)).toEqual({ was: '59.99s', now: '1:30' })
    expect(sides('loadToMs', 0, 3000)).toEqual({ was: '0s', now: '3s' })
  })

  it('writes a level and a speed as a percentage, and left and right as a side', () => {
    expect(sides('volume', 1, 0.5)).toEqual({ was: '100%', now: '50%' })
    expect(sides('playbackRate', 1, 1.25)).toEqual({ was: '100%', now: '125%' })
    expect(sides('pan', 0, -0.3)).toEqual({ was: 'centre', now: '30% left' })
    expect(sides('pan', -0.3, 1)).toEqual({ was: '30% left', now: '100% right' })
  })

  it('writes any other number plainly, to the thousandth', () => {
    expect(sides('loopCount', 0, 3)).toEqual({ was: '0', now: '3' })
    expect(sides('trim', 1, 0.70711)).toEqual({ was: '1', now: '0.707' })
  })

  it('reads a switch as yes or no, and one a file never wrote as off', () => {
    expect(sides('isArmed', true, false)).toEqual({ was: 'yes', now: 'no' })
    expect(sides('trimSilence', undefined, true)).toEqual({ was: 'no', now: 'yes' })
    expect(sides('trimSilence', undefined, false)).toBeNull()
  })

  it('says what happens next the way the cue’s sentence does', () => {
    expect(sides('advance', 'none', 'on-end')).toEqual({ was: 'waits for GO', now: 'goes on when it ends' })
    expect(sides('advance', 'on-start', 'none')).toEqual({ was: 'goes on with the next', now: 'waits for GO' })
  })

  it('says nothing was there for an empty value', () => {
    expect(sides('notes', '', 'Wait for the door')).toEqual({ was: 'nothing', now: 'Wait for the door' })
    expect(sides('endTime', null, 4000)).toEqual({ was: 'nothing', now: '4s' })
    expect(sides('media', undefined, 'rain.wav')).toEqual({ was: 'nothing', now: 'rain.wav' })
  })

  it('cuts a long piece of text short', () => {
    const said = sides('notes', 'short', 'x'.repeat(200))!
    expect(said.now).toHaveLength(80)
    expect(said.now.endsWith('…')).toBe(true)
    expect(sides('notes', 'short', 'y'.repeat(80))!.now).toBe('y'.repeat(80))
  })

  it('counts the entries of a list', () => {
    expect(sides('messages', [], [{}, {}])).toEqual({ was: 'nothing', now: '2 entries' })
    expect(sides('messages', [{}], [{}, {}, {}])).toEqual({ was: '1 entry', now: '3 entries' })
  })

  it('has nothing to show when a side cannot be said in a few words, or both read the same', () => {
    expect(sides('geometry', { x: 0 }, { x: 1 })).toBeNull()
    expect(sides('messages', [{ a: 1 }, { a: 2 }], [{ a: 3 }, { a: 4 }])).toBeNull()
    expect(sides('volume', 0.5, 0.501)).toBeNull()
  })
})

describe('where a cue sits', () => {
  it('says first, or what it comes after, and the group it is in', () => {
    const rain = { id: 'a', label: '1 Rain' }
    const storm = { id: 'g', label: '3 Storm' }
    expect(placeWord({ parent: null, after: null })).toBe('first')
    expect(placeWord({ parent: null, after: rain })).toBe('after 1 Rain')
    expect(placeWord({ parent: storm, after: null })).toBe('first in 3 Storm')
    expect(placeWord({ parent: storm, after: rain })).toBe('after 1 Rain in 3 Storm')
  })
})

describe('where a setting lives', () => {
  beforeEach(() => useNav.setState({ view: 'order', setting: null, lookCueId: null, sheet: null }))

  const goes = (path: string): { view: string; setting: string | null } | null => {
    useNav.setState({ view: 'order', setting: null })
    const home = settingHome(path)
    if (home.go === undefined) return null
    home.go()
    const { view, setting } = useNav.getState()
    return { view, setting }
  }

  it('names the part of the show and the setting, in the Settings page’s own words where it has them', () => {
    expect(settingHome('guard.windowMs')).toMatchObject({ where: 'GO and Stop', said: 'how GO and Stop behave', what: 'GO ignores a second press within' })
    expect(settingHome('show.rf.plot')).toMatchObject({ where: 'Mic packs', said: 'the mic packs', what: 'who wears which pack' })
    expect(settingHome('lighting.outputs')).toMatchObject({ where: 'Lights', what: 'how the lights are reached' })
  })

  it('spells out a setting nobody has named', () => {
    expect(settingHome('audio.sampleRate')).toMatchObject({ where: 'Sound', said: 'the sound set-up', what: 'sample rate' })
    expect(settingHome('show.desk.midiPort')).toMatchObject({ where: 'Mics', said: 'the sound desk', what: 'midi port' })
    expect(settingHome('timecode.generator.frameRate').what).toBe('generator, frame rate')
  })

  it('says a whole part changed in that part’s own words', () => {
    expect(settingHome('midi').what).toBe('the MIDI set-up')
    expect(settingHome('show.script').what).toBe('the script')
  })

  it('files a setting it has never heard of under the show, with nowhere to go', () => {
    const home = settingHome('somethingNew.fooBar')
    expect(home).toMatchObject({ where: 'The show', said: 'foo bar', what: 'foo bar' })
    expect(home.go).toBeUndefined()
    expect(settingHome('name').go).toBeUndefined()
  })

  it('goes to the page each thing is changed on now', () => {
    expect(goes('lighting.fixtures')).toEqual({ view: 'lights', setting: null })
    expect(goes('outputs')).toEqual({ view: 'screens', setting: null })
    expect(goes('pictures')).toEqual({ view: 'screens', setting: null })
    expect(goes('show.rf.sources')).toEqual({ view: 'wireless', setting: null })
    expect(goes('show.cast.performers')).toEqual({ view: 'mics', setting: null })
    expect(goes('show.scenes')).toEqual({ view: 'mics', setting: null })
    expect(goes('show.script.path')).toEqual({ view: 'script', setting: null })
    expect(goes('lists')).toEqual({ view: 'order', setting: null })
    expect(goes('audio.outputDeviceId')).toEqual({ view: 'settings', setting: null })
  })

  it('opens Settings on the one setting, for the ones that live there', () => {
    expect(goes('midi.outputPortName')).toEqual({ view: 'settings', setting: 'midi' })
    expect(goes('show.midiIn')).toEqual({ view: 'settings', setting: 'midi' })
    expect(goes('timecode.source')).toEqual({ view: 'settings', setting: 'timecode' })
    expect(goes('show.oscIn.port')).toEqual({ view: 'settings', setting: 'remote' })
    expect(goes('show.presence')).toEqual({ view: 'settings', setting: 'network-watch' })
    expect(goes('show.companion.enabled')).toEqual({ view: 'settings', setting: 'tablet' })
  })
})

describe('what one save did, as a sentence', () => {
  const save = (kinds: Array<ShowHistoryEntry['cues'][number]['kind']>, settings: string[] = [], omitted?: ShowHistoryEntry['omitted']): ShowHistoryEntry => ({
    at: '2026-12-06T21:14:00.000Z', by: 'sm',
    cues: kinds.map((kind, index) => ({ kind, id: `c${index}`, label: `${index}` })) as ShowHistoryEntry['cues'],
    settings, omitted
  })

  it('says only that it was saved when the save lists nothing', () => {
    expect(saveSentence(save([]))).toBe('Saved.')
  })

  it('says the noun once, however many things were done to cues', () => {
    expect(saveSentence(save(['added']))).toBe('Added 1 cue.')
    expect(saveSentence(save(['added', 'added', 'edited', 'edited', 'edited']))).toBe('Added 2 cues and changed 3.')
    expect(saveSentence(save(['added', 'added', 'edited', 'moved', 'removed']))).toBe('Added 2 cues, changed 1, moved 1 and removed 1.')
    expect(saveSentence(save(['removed', 'moved', 'moved']))).toBe('Moved 2 cues and removed 1.')
  })

  it('says a change to settings by the part of the show it belongs to, each part once', () => {
    expect(saveSentence(save([], ['lighting.fixtures', 'lighting.groups']))).toBe('Changed the lights.')
    expect(saveSentence(save([], ['lighting.fixtures', 'show.rf.plot', 'audio.outputDeviceId'])))
      .toBe('Changed the lights, the mic packs and the sound set-up.')
  })

  it('says cues first and settings after', () => {
    expect(saveSentence(save(['edited'], ['show.script.path']))).toBe('Changed 1 cue. Also changed the script.')
  })

  it('owns up to what a very large save left out', () => {
    expect(saveSentence(save(['added'], [], { cues: 40 }))).toBe('Added 1 cue and touched 40 more.')
    expect(saveSentence(save([], ['lighting.fixtures'], { settings: 1 }))).toBe('Changed the lights and 1 more setting.')
    expect(saveSentence(save([], ['lighting.fixtures'], { settings: 3 }))).toBe('Changed the lights and 3 more settings.')
  })
})

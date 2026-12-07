// The running order is read off the cue list every time it is drawn: which cues one press of
// GO runs through, when each of them starts on that press's clock, and which sounds are still
// going when the press is over (the thread lines down the margin). Nothing of it is stored,
// so these rules are the whole of what the operator is shown.
import { describe, it, expect } from 'vitest'
import type { Cue, CueType } from '../../../shared/cue'
import { createCue } from '../utils/cueDefaults'
import { buildOrder, cueLengthMs, firingPress, firstLine, pressOfCue, shortTime, standbyPress, THREAD_COLOURS, TYPE_LABEL, type Order } from './presses'

/** A cue of one type whose id is its name, so a test reads as the list it describes. */
function cue(type: CueType, id: string, patch: Record<string, unknown> = {}): Cue {
  return { ...createCue(type, id), id, name: id, ...patch } as Cue
}

/** A sound of a known length, ms. */
const sound = (id: string, ms: number, patch: Record<string, unknown> = {}): Cue => cue('audio', id, { duration: ms, ...patch })
/** A sound that goes round until something stops it. */
const loop = (id: string, patch: Record<string, unknown> = {}): Cue => sound(id, 4000, { loopCount: -1, ...patch })
const stopAll = (id: string, patch: Record<string, unknown> = {}): Cue => cue('stop', id, patch)
const stopOf = (id: string, targets: string[], patch: Record<string, unknown> = {}): Cue =>
  cue('stop', id, { targetCueId: undefined, targetCueIds: targets, ...patch })
const fadeOut = (id: string, targets: string[], patch: Record<string, unknown> = {}): Cue =>
  cue('fade', id, { targetCueIds: targets, ...patch })
const heading = (id: string): Cue => cue('memo', id)

const heads = (order: Order): string[] => order.presses.map(press => press.id)
const rowsOf = (order: Order): string[] => order.rows.map(row => row.kind === 'press' ? `press ${row.press.id}` : `heading ${row.cue.id}`)
const starts = (order: Order, pressId: string): Record<string, number | null> =>
  Object.fromEntries(order.presses.find(press => press.id === pressId)!.things.map(thing => [thing.cue.id, thing.startMs]))
const threadsOf = (order: Order): Array<[string, number, number | null]> => order.threads.map(thread => [thread.cueId, thread.from, thread.to])

describe('how long a cue lasts', () => {
  it('reads a sound as the part of its file it plays', () => {
    expect(cueLengthMs(sound('a', 10_000), [])).toBe(10_000)
    expect(cueLengthMs(sound('a', 10_000, { startTime: 2000, endTime: 7000 }), [])).toBe(5000)
    // An end before the start plays nothing: never a length below zero.
    expect(cueLengthMs(sound('a', 10_000, { startTime: 8000, endTime: 3000 }), [])).toBe(0)
  })

  it('counts every pass of a sound that repeats, and the speed it plays at', () => {
    expect(cueLengthMs(sound('a', 4000, { loopCount: 2 }), [])).toBe(12_000)
    expect(cueLengthMs(sound('a', 4000, { playbackRate: 2 }), [])).toBe(2000)
    expect(cueLengthMs(sound('a', 4000, { playbackRate: 0.5 }), [])).toBe(8000)
    // A speed no file can play at is read as the file's own.
    expect(cueLengthMs(sound('a', 4000, { playbackRate: 0 }), [])).toBe(4000)
  })

  it('has no length for a sound that loops until it is stopped', () => {
    expect(cueLengthMs(loop('a'), [])).toBeNull()
  })

  it('reads a sound cut into slices as its slices play: each its own number of times, one passed over not at all', () => {
    // 0–1 s once, 1–2 s three times, 2–3 s passed over, 3–4 s once.
    const cut = sound('a', 4000, { slices: { markers: [1000, 2000, 3000], playCounts: [1, 3, 0, 1] } })
    expect(cueLengthMs(cut, [])).toBe(5000)
    expect(cueLengthMs({ ...cut, playbackRate: 2 } as Cue, [])).toBe(2500)
    // Only the part of the file the cue plays is cut: a cut outside it cuts nothing.
    expect(cueLengthMs(sound('a', 4000, { startTime: 1500, slices: { markers: [1000], playCounts: [0, 1] } }), [])).toBe(2500)
  })

  it('has no length for a sound with a slice held in a loop until it is released', () => {
    expect(cueLengthMs(sound('a', 4000, { slices: { markers: [1000], playCounts: [1, -1] } }), [])).toBeNull()
  })

  it('reads any other cue as its own duration, never below nothing', () => {
    expect(cueLengthMs(cue('wait', 'w', { duration: 2500 }), [])).toBe(2500)
    expect(cueLengthMs(cue('fade', 'f', { duration: 3000 }), [])).toBe(3000)
    expect(cueLengthMs(cue('memo', 'm', { duration: -5 }), [])).toBe(0)
  })

  it('adds a group that plays in turn, waits included', () => {
    const cues = [
      cue('group', 'g', { mode: 'sequence' }),
      sound('a', 3000, { parentId: 'g', preWait: 500, postWait: 250 }),
      sound('b', 2000, { parentId: 'g' })
    ]
    expect(cueLengthMs(cues[0], cues)).toBe(5750)
  })

  it('reads a timeline group as far as its last thing reaches', () => {
    const cues = [
      cue('group', 'g', { mode: 'timeline' }),
      sound('a', 3000, { parentId: 'g', timelineOffset: 0 }),
      sound('b', 2000, { parentId: 'g', timelineOffset: 4000 }),
      sound('c', 500, { parentId: 'g', timelineOffset: 1000 })
    ]
    expect(cueLengthMs(cues[0], cues)).toBe(6000)
  })

  it('gives a group that plays one thing per GO no length of its own', () => {
    for (const mode of ['playlist', 'random']) {
      const cues = [cue('group', 'g', { mode }), sound('a', 3000, { parentId: 'g' }), sound('b', 2000, { parentId: 'g' })]
      expect(cueLengthMs(cues[0], cues)).toBe(0)
    }
  })

  it('has no length for a group with something in it that never ends', () => {
    const cues = [cue('group', 'g', { mode: 'sequence' }), sound('a', 3000, { parentId: 'g' }), loop('b', { parentId: 'g' })]
    expect(cueLengthMs(cues[0], cues)).toBeNull()
  })
})

describe('one row per press of GO', () => {
  it('makes a press of each cue that waits for GO', () => {
    const order = buildOrder([sound('a', 1000), sound('b', 1000), sound('c', 1000)])
    expect(rowsOf(order)).toEqual(['press a', 'press b', 'press c'])
    expect(order.rows.map(row => row.index)).toEqual([0, 1, 2])
  })

  it('folds the cues a press hands over to into that press', () => {
    const order = buildOrder([
      sound('a', 1000, { advance: 'on-start' }),
      sound('b', 1000, { advance: 'on-end' }),
      sound('c', 1000),
      sound('d', 1000)
    ])
    expect(heads(order)).toEqual(['a', 'd'])
    expect(order.presses[0].chain.map(entry => entry.id)).toEqual(['a', 'b', 'c'])
    expect(order.presses[1].chain.map(entry => entry.id)).toEqual(['d'])
  })

  it('ends a press at the end of the list when its last cue hands over to nothing', () => {
    const order = buildOrder([sound('a', 1000), sound('b', 1000, { advance: 'on-start' })])
    expect(heads(order)).toEqual(['a', 'b'])
    expect(order.presses[1].chain.map(entry => entry.id)).toEqual(['b'])
  })

  it('reads a note that hands over to nothing as a heading, which is not a press', () => {
    const order = buildOrder([heading('Act one'), sound('a', 1000), heading('Act two'), sound('b', 1000)])
    expect(rowsOf(order)).toEqual(['heading Act one', 'press a', 'heading Act two', 'press b'])
    expect(heads(order)).toEqual(['a', 'b'])
  })

  it('keeps a note that hands over as the head of its press', () => {
    const order = buildOrder([cue('memo', 'note', { advance: 'on-start' }), sound('a', 1000)])
    expect(rowsOf(order)).toEqual(['press note'])
    expect(order.presses[0].chain.map(entry => entry.id)).toEqual(['note', 'a'])
  })

  it('keeps a note inside a chain inside its press', () => {
    const order = buildOrder([sound('a', 1000, { advance: 'on-start' }), heading('note'), sound('b', 1000)])
    expect(rowsOf(order)).toEqual(['press a', 'press b'])
    expect(order.presses[0].chain.map(entry => entry.id)).toEqual(['a', 'note'])
  })

  it('opens a group up: its children are things of the press, and the group is not', () => {
    const order = buildOrder([
      cue('group', 'g', { mode: 'timeline' }),
      sound('a', 1000, { parentId: 'g' }),
      sound('b', 1000, { parentId: 'g' }),
      sound('c', 1000)
    ])
    expect(heads(order)).toEqual(['g', 'c'])
    const things = order.presses[0].things
    expect(things.map(thing => thing.cue.id)).toEqual(['a', 'b'])
    expect(things.map(thing => thing.depth)).toEqual([1, 1])
    expect(things.every(thing => thing.group?.id === 'g')).toBe(true)
    expect(order.presses[1].things.map(thing => [thing.cue.id, thing.depth, thing.group])).toEqual([['c', 0, null]])
  })

  it('goes down through a group inside a group', () => {
    const order = buildOrder([
      cue('group', 'outer', { mode: 'timeline' }),
      cue('group', 'inner', { mode: 'timeline', parentId: 'outer', timelineOffset: 1000 }),
      sound('a', 1000, { parentId: 'inner', timelineOffset: 500 })
    ])
    const [thing] = order.presses[0].things
    expect([thing.cue.id, thing.depth, thing.group?.id, thing.startMs]).toEqual(['a', 2, 'inner', 1500])
  })
})

describe('when each thing of a press starts', () => {
  it('starts a cue after its own wait', () => {
    const order = buildOrder([sound('a', 1000, { preWait: 750 })])
    expect(starts(order, 'a')).toEqual({ a: 750 })
    expect(order.presses[0].lengthMs).toBe(1750)
  })

  it('starts the next cue with this one when it hands over at once', () => {
    const order = buildOrder([sound('a', 5000, { advance: 'on-start' }), sound('b', 1000, { preWait: 200 })])
    expect(starts(order, 'a')).toEqual({ a: 0, b: 200 })
    expect(order.presses[0].lengthMs).toBe(5000)
  })

  it('starts the next cue when this one ends, waits on both sides counted', () => {
    const order = buildOrder([
      sound('a', 5000, { advance: 'on-end', preWait: 100, postWait: 400 }),
      sound('b', 1000)
    ])
    expect(starts(order, 'a')).toEqual({ a: 100, b: 5500 })
    expect(order.presses[0].lengthMs).toBe(6500)
    expect(order.presses[0].openEnded).toBe(false)
  })

  it('cannot say when the next cue starts after one that never ends', () => {
    const order = buildOrder([loop('a', { advance: 'on-end' }), sound('b', 1000)])
    expect(starts(order, 'a')).toEqual({ a: 0, b: null })
    expect(order.presses[0].openEnded).toBe(true)
    // Its length is what is known of it: nothing here has an end.
    expect(order.presses[0].lengthMs).toBe(0)
  })

  it('marks a press open-ended when a sound in it loops, and still measures the rest', () => {
    const order = buildOrder([loop('bed', { advance: 'on-start' }), sound('sting', 2000)])
    expect(order.presses[0].openEnded).toBe(true)
    expect(order.presses[0].lengthMs).toBe(2000)
  })

  it('plays a sequence group one after another', () => {
    const order = buildOrder([
      cue('group', 'g', { mode: 'sequence', preWait: 100 }),
      sound('a', 3000, { parentId: 'g', postWait: 500 }),
      sound('b', 2000, { parentId: 'g', preWait: 250 }),
      sound('c', 1000, { parentId: 'g' })
    ])
    expect(starts(order, 'g')).toEqual({ a: 100, b: 3850, c: 5850 })
    expect(order.presses[0].lengthMs).toBe(6850)
  })

  it('places a timeline group’s children where they sit on its clock', () => {
    const order = buildOrder([
      cue('group', 'g', { mode: 'timeline' }),
      sound('a', 3000, { parentId: 'g', timelineOffset: 0 }),
      sound('b', 2000, { parentId: 'g', timelineOffset: 4000 })
    ])
    expect(starts(order, 'g')).toEqual({ a: 0, b: 4000 })
    expect(order.presses[0].lengthMs).toBe(6000)
  })

  it('starts every child of a one-per-GO group at the beginning: each is its own start', () => {
    const order = buildOrder([
      cue('group', 'g', { mode: 'playlist' }),
      sound('a', 3000, { parentId: 'g' }),
      sound('b', 2000, { parentId: 'g' })
    ])
    expect(starts(order, 'g')).toEqual({ a: 0, b: 0 })
  })

  it('starts what follows a group when the whole group has ended', () => {
    const order = buildOrder([
      cue('group', 'g', { mode: 'sequence', advance: 'on-end' }),
      sound('a', 3000, { parentId: 'g' }),
      sound('b', 2000, { parentId: 'g' }),
      sound('after', 1000)
    ])
    expect(starts(order, 'g')).toEqual({ a: 0, b: 3000, after: 5000 })
  })
})

describe('the thread lines: a sound that outlives its press', () => {
  it('draws a looping sound from where it starts to the press that stops it', () => {
    const order = buildOrder([loop('bed'), sound('line', 1000), stopOf('out', ['bed'])])
    expect(threadsOf(order)).toEqual([['bed', 0, 2]])
    expect(order.lanes.map(row => row[0]?.mark)).toEqual(['start', 'thru', 'end'])
    expect(order.threadOf.get('bed')?.to).toBe(2)
  })

  it('ends it at a fade that takes it to silence or stops it when done', () => {
    const toSilence = buildOrder([loop('bed'), fadeOut('f', ['bed'], { stopTargetWhenDone: false, targetValue: 0 })])
    expect(threadsOf(toSilence)).toEqual([['bed', 0, 1]])
    const stopsIt = buildOrder([loop('bed'), fadeOut('f', ['bed'], { stopTargetWhenDone: true, targetValue: 0.5 })])
    expect(threadsOf(stopsIt)).toEqual([['bed', 0, 1]])
  })

  it('does not end it at a fade that only turns it down, or one that moves it left and right', () => {
    const down = buildOrder([loop('bed'), fadeOut('f', ['bed'], { stopTargetWhenDone: false, targetValue: 0.4 })])
    expect(threadsOf(down)).toEqual([['bed', 0, null]])
    const pan = buildOrder([loop('bed'), fadeOut('f', ['bed'], { stopTargetWhenDone: false, fadeProperty: 'pan', targetValue: 0 })])
    expect(threadsOf(pan)).toEqual([['bed', 0, null]])
  })

  it('ends it at the cue that releases it from its loop, for a loop and for a slice held in one', () => {
    const released = buildOrder([loop('bed'), sound('line', 1000), cue('devamp', 'out', { targetCueId: 'bed' })])
    expect(threadsOf(released)).toEqual([['bed', 0, 2]])
    const held = sound('track', 4000, { slices: { markers: [1000], playCounts: [1, -1] } })
    expect(threadsOf(buildOrder([held, cue('devamp', 'out', { targetCueId: 'track' })]))).toEqual([['track', 0, 1]])
    // With nothing to let it go, a held slice is a sound nothing stops.
    expect(threadsOf(buildOrder([held, sound('line', 1000)]))).toEqual([['track', 0, null]])
  })

  it('ends it at the next press that stops everything', () => {
    const order = buildOrder([loop('bed'), sound('line', 1000), stopAll('out'), sound('next', 1000)])
    expect(threadsOf(order)).toEqual([['bed', 0, 2]])
    expect(order.lanes[3][0]).toBeNull()
  })

  it('runs it on through a stop of everything in its own press, which fires before it', () => {
    const order = buildOrder([stopAll('clear', { advance: 'on-start' }), loop('bed'), sound('line', 1000)])
    expect(threadsOf(order)).toEqual([['bed', 0, null]])
  })

  it('draws nothing for a loop its own press stops by name', () => {
    const order = buildOrder([loop('bed', { advance: 'on-start' }), stopOf('out', ['bed'], { preWait: 8000 })])
    expect(order.threads).toEqual([])
    expect(order.laneCount).toBe(0)
  })

  it('marks a loop nothing ever stops as loose, on every row under it', () => {
    const order = buildOrder([sound('a', 1000), loop('bed'), sound('b', 1000), sound('c', 1000)])
    expect(threadsOf(order)).toEqual([['bed', 1, null]])
    expect(order.lanes.map(row => row[0]?.mark ?? null)).toEqual([null, 'start', 'loose', 'loose'])
  })

  it('draws no line for a sound that ends by itself', () => {
    const order = buildOrder([sound('sting', 2000), sound('line', 1000), stopAll('out')])
    expect(order.threads).toEqual([])
  })

  it('draws one for a sound that ends by itself when a later press reaches for it by name', () => {
    const order = buildOrder([sound('song', 180_000), sound('line', 1000), fadeOut('f', ['song'], { stopTargetWhenDone: false, targetValue: 0.4 })])
    expect(threadsOf(order)).toEqual([['song', 0, 2]])
  })

  it('ends a line at a stop aimed at the group the sound is in', () => {
    const order = buildOrder([
      cue('group', 'g', { mode: 'timeline' }),
      loop('bed', { parentId: 'g' }),
      sound('line', 1000),
      stopOf('out', ['g'])
    ])
    expect(threadsOf(order)).toEqual([['bed', 0, 2]])
  })

  it('counts headings as rows, so a line passes through them', () => {
    const order = buildOrder([loop('bed'), heading('Act two'), stopOf('out', ['bed'])])
    expect(threadsOf(order)).toEqual([['bed', 0, 2]])
    expect(order.lanes[1][0]?.mark).toBe('thru')
  })

  it('threads video, a camera and a live input the way it threads sound, and nothing else', () => {
    const order = buildOrder([
      cue('video', 'film', { duration: 60_000 }),
      cue('camera', 'cam'),
      cue('input', 'mic-in'),
      cue('image', 'slide'),
      cue('light', 'wash'),
      stopOf('out', ['film', 'cam', 'mic-in', 'slide', 'wash'])
    ])
    expect(order.threads.map(thread => thread.cueId)).toEqual(['film', 'cam', 'mic-in'])
  })

  it('gives each line that overlaps another its own lane, and hands a lane on once its line has ended', () => {
    const order = buildOrder([
      loop('one'),                       // row 0
      loop('two'),                       // row 1
      stopOf('end-one', ['one']),        // row 2
      loop('three'),                     // row 3: lane 0 is free again
      stopOf('end-rest', ['two', 'three'])
    ])
    const lane = Object.fromEntries(order.threads.map(thread => [thread.cueId, thread.lane]))
    expect(lane).toEqual({ one: 0, two: 1, three: 0 })
    expect(order.laneCount).toBe(2)
  })

  it('keeps a lane for the row its line ends on: a line starting there takes another', () => {
    const order = buildOrder([
      loop('one'),
      stopOf('end-one', ['one'], { advance: 'on-start' }), loop('two'),
      stopOf('end-two', ['two'])
    ])
    expect(threadsOf(order)).toEqual([['one', 0, 1], ['two', 1, 2]])
    expect(order.threads.map(thread => thread.lane)).toEqual([0, 1])
    expect(order.lanes[1].map(mark => mark?.mark)).toEqual(['end', 'start'])
  })

  it('never opens more than four lanes, however many sounds are going', () => {
    const order = buildOrder([loop('a'), loop('b'), loop('c'), loop('d'), loop('e'), loop('f')])
    expect(order.threads).toHaveLength(6)
    expect(order.laneCount).toBe(4)
    expect(order.threads.map(thread => thread.lane)).toEqual([0, 1, 2, 3, 3, 3])
    for (const row of order.lanes) expect(row).toHaveLength(4)
  })

  it('walks the line colours round in the order the lines begin', () => {
    const order = buildOrder([loop('a'), loop('b'), loop('c'), loop('d'), loop('e')])
    expect(order.threads.map(thread => thread.colour)).toEqual([0, 1, 2, 3, 0])
    expect(Math.max(...order.threads.map(thread => thread.colour))).toBeLessThan(THREAD_COLOURS)
    // The colour a row draws is its line's own.
    expect(order.lanes[1][1]).toEqual({ mark: 'start', colour: 1 })
  })
})

describe('the press a cue belongs to', () => {
  const order = buildOrder([
    heading('Act one'),
    heading('Scene one'),
    sound('a', 1000, { advance: 'on-start' }),
    cue('group', 'g', { mode: 'timeline' }),
    sound('child', 1000, { parentId: 'g' }),
    sound('b', 1000),
    heading('End')
  ])

  it('finds the press a cue heads, is chained into, or sits inside a group of', () => {
    expect(pressOfCue(order, 'a')?.id).toBe('a')
    expect(pressOfCue(order, 'g')?.id).toBe('a')
    expect(pressOfCue(order, 'child')?.id).toBe('a')
    expect(pressOfCue(order, 'b')?.id).toBe('b')
  })

  it('finds none for a heading, a cue that is not in the list, or nothing selected', () => {
    expect(pressOfCue(order, 'Act one')).toBeNull()
    expect(pressOfCue(order, 'elsewhere')).toBeNull()
    expect(pressOfCue(order, null)).toBeNull()
  })

  it('stands by the first press under a heading, past any heading between', () => {
    expect(standbyPress(order, 'Act one')?.id).toBe('a')
    expect(standbyPress(order, 'Scene one')?.id).toBe('a')
  })

  it('stands by a cue’s own press, and by nothing on a heading with nothing under it', () => {
    expect(standbyPress(order, 'child')?.id).toBe('a')
    expect(standbyPress(order, 'End')).toBeNull()
    expect(standbyPress(order, 'elsewhere')).toBeNull()
    expect(standbyPress(order, null)).toBeNull()
  })
})

// GO names the press it fires. The runner steps over a cue skipped tonight, so the press GO
// names from there is the next one with something still in the show.
describe('the press GO fires', () => {
  const order = buildOrder([
    heading('Act one'),
    sound('a', 1000),
    sound('b', 1000, { isArmed: false }),
    sound('c', 1000, { isArmed: false, advance: 'on-start' }),
    sound('d', 1000),
    sound('e', 1000),
    sound('f', 1000, { isArmed: false })
  ])

  it('is the press stood on, or the first under a heading, when that press is in the show', () => {
    expect(firingPress(order, 'a')?.id).toBe('a')
    expect(firingPress(order, 'Act one')?.id).toBe('a')
    expect(firingPress(order, 'e')?.id).toBe('e')
  })

  it('steps over a press skipped tonight to the next one that is not', () => {
    expect(firingPress(order, 'b')?.id).toBe('c')
    // The selection has not moved: it is still the skipped cue's own press that is stood on.
    expect(standbyPress(order, 'b')?.id).toBe('b')
  })

  it('stays on a press whose first cue is skipped while a cue it hands over to is not', () => {
    expect(firingPress(order, 'c')?.id).toBe('c')
  })

  it('is nothing with only skipped cues left, and nothing with nothing selected', () => {
    expect(firingPress(order, 'f')).toBeNull()
    expect(firingPress(order, null)).toBeNull()
  })
})

describe('a length as the running order writes it', () => {
  it('writes nothing for no length and the endless sign for no end', () => {
    expect(shortTime(0)).toBe('')
    expect(shortTime(-40)).toBe('')
    expect(shortTime(null)).toBe('∞')
  })

  it('keeps tenths only under ten seconds', () => {
    expect(shortTime(400)).toBe('0.4s')
    expect(shortTime(2500)).toBe('2.5s')
    expect(shortTime(3000)).toBe('3s')
    expect(shortTime(9960)).toBe('10s')
    expect(shortTime(12_400)).toBe('12s')
    expect(shortTime(38_000)).toBe('38s')
  })

  it('writes a minute or more as minutes and seconds', () => {
    expect(shortTime(60_000)).toBe('1:00')
    expect(shortTime(108_000)).toBe('1:48')
    expect(shortTime(605_400)).toBe('10:05')
  })

  it('never writes sixty seconds: a length that rounds up to the minute is written as the minute', () => {
    expect(shortTime(59_400)).toBe('59s')
    expect(shortTime(59_600)).toBe('1:00')
    expect(shortTime(119_700)).toBe('2:00')
  })
})

describe('the first line of a note', () => {
  it('is the first line with anything on it, without the space around it', () => {
    expect(firstLine('\n\n   Places, please.  \nHouse to half.')).toBe('Places, please.')
    expect(firstLine('One line')).toBe('One line')
    expect(firstLine('  \n \n')).toBe('')
    expect(firstLine('')).toBe('')
  })
})

describe('new cues', () => {
  it('are born with the name the Add menu calls them', () => {
    for (const [type, label] of Object.entries(TYPE_LABEL) as Array<[CueType, string]>) {
      expect(createCue(type).name, type).toBe(label)
    }
  })
})

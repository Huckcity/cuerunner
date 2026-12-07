#!/usr/bin/env node
// The oldest macOS an update is offered to, written into the Mac update feed.
//
// `build.mac.minimumSystemVersion` is what macOS reads to refuse to launch the app on an older
// system. It does nothing for the updater: an installed copy on that older system would still
// download the update, replace itself, and then not open. That happened as soon as Electron
// stopped supporting a macOS (44 dropped Monterey). electron-updater offers an update only if
// the feed's `minimumSystemVersion` is at or below `os.release()`, and `os.release()` on a Mac is
// the Darwin kernel's version (Ventura is 22.x), not the macOS one. electron-builder never
// writes the field, so this script writes it after packaging, and the release gate refuses a
// Mac feed without it. A machine below the floor keeps the version it has, which still works.
//
//   node scripts/mac-feed-floor.mjs expected      prints the Darwin floor for package.json's macOS floor
//   node scripts/mac-feed-floor.mjs stamp <feed>  writes it into the feed
//   node scripts/mac-feed-floor.mjs check <feed>  fails unless the feed carries it
//
// The feed is edited line by line, like feed-digests.mjs: one top-level line is added or
// replaced before `releaseNotes`, and the rest of the file is left as electron-builder wrote it.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The Darwin major each macOS major ships with. Apple renumbered macOS after 15 (Sequoia) to 26. */
export const DARWIN_OF_MACOS = { 11: 20, 12: 21, 13: 22, 14: 23, 15: 24, 26: 25 }

/**
 * The Darwin version `os.release()` is at least on a given macOS floor, such as '13.0' → '22.0.0'.
 * Only a whole-major floor is accepted: a point release's Darwin minor does not follow its own.
 */
export function darwinFloor(macVersion) {
  const match = /^(\d+)(?:\.0)?(?:\.0)?$/.exec(String(macVersion))
  const darwin = match ? DARWIN_OF_MACOS[Number(match[1])] : undefined
  if (darwin === undefined) throw new Error(`no Darwin version is known for a macOS floor of '${macVersion}'`)
  return `${darwin}.0.0`
}

/** The floor package.json declares for the Mac build, as the Darwin version the feed carries. */
export function expectedFloor(pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))) {
  return darwinFloor(pkg.build?.mac?.minimumSystemVersion)
}

const TOP_KEY = /^minimumSystemVersion:\s*['"]?([^'"\s]*)['"]?\s*$/

/** The top-level lines of the feed, before the free text of `releaseNotes`. */
function headerLength(lines) {
  const notes = lines.findIndex(line => /^releaseNotes:/.test(line))
  return notes === -1 ? lines.length : notes
}

/** The feed's `minimumSystemVersion`, or null when it has none. */
export function readFloor(text) {
  const lines = text.split('\n')
  for (const line of lines.slice(0, headerLength(lines))) {
    const found = TOP_KEY.exec(line)
    if (found) return found[1]
  }
  return null
}

/** The feed with its `minimumSystemVersion` set to `floor`, replaced where it is or added before the notes. */
export function stampFloor(text, floor) {
  const lines = text.split('\n')
  const end = headerLength(lines)
  const at = lines.slice(0, end).findIndex(line => TOP_KEY.test(line))
  const line = `minimumSystemVersion: ${floor}`
  if (at !== -1) lines[at] = line
  else if (end === lines.length && lines[end - 1] === '') lines.splice(end - 1, 0, line)
  else lines.splice(end, 0, line)
  return lines.join('\n')
}

/** What is wrong with a feed's floor, or null when it carries `floor`. */
export function checkFloor(text, floor) {
  const said = readFloor(text)
  if (said === floor) return null
  return said === null
    ? `carries no minimumSystemVersion, so a Mac below the floor would be offered an update it cannot open (want ${floor})`
    : `carries minimumSystemVersion ${said}, not ${floor}`
}

function main([command, feed]) {
  if (command === 'expected') {
    console.log(expectedFloor())
    return 0
  }
  if ((command !== 'stamp' && command !== 'check') || !feed) {
    console.error('usage: mac-feed-floor.mjs expected | stamp <feed> | check <feed>')
    return 2
  }
  const floor = expectedFloor()
  const text = readFileSync(feed, 'utf8')
  if (command === 'stamp') {
    writeFileSync(feed, stampFloor(text, floor))
    console.log(`${feed}: minimumSystemVersion ${floor}`)
  }
  const problem = checkFloor(readFileSync(feed, 'utf8'), floor)
  if (problem !== null) {
    console.error(`::error::${feed} ${problem}`)
    return 1
  }
  if (command === 'check') console.log(`ok  ${feed}  minimumSystemVersion ${floor}`)
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}

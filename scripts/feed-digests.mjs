#!/usr/bin/env node
// The digests an update feed carries, held to the bytes it names.
//
// electron-builder writes each `latest*.yml` with the SHA-512 and size of every file as it left
// the packager. On macOS the dmg is changed after that: the notarisation ticket is stapled into
// it, which rewrites the file, so v0.18.1's `latest-mac.yml` named its dmg with a digest no copy
// of that dmg has (#28). The app checks a download against the feed's digest and refuses a
// mismatch, so a feed entry that does not match its file is a file the feed offers and the app
// would reject.
//
//   node scripts/feed-digests.mjs restamp <feed> <file>
//     Rewrites the entry naming <file> (by basename) with the file's own SHA-512 and size, and
//     the top-level `sha512` when `path` is that file. A `blockMapSize` on that entry is dropped:
//     the blockmap was made from the bytes before the change, and an entry without one is
//     downloaded whole rather than patched from a map of different bytes.
//
//   node scripts/feed-digests.mjs check <feed> <file>...
//     Fails unless every file entry in the feed is one of <file>... (by basename) and carries its
//     SHA-512 and size, and the top-level `path` and `sha512` agree with that entry.
//
// The feed is edited line by line rather than parsed and re-serialised: only the entries' lines
// change, and the release notes after them are left byte for byte as electron-builder wrote them.

import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** A file's SHA-512 (base64, as electron-builder writes it) and size, read as a stream. */
export async function digestOf(file) {
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return { sha512: hash.digest('base64'), size: statSync(file).size }
}

const unquote = (value) => value.trim().replace(/^(['"])(.*)\1$/, '$2')

/**
 * The feed's entries and its top-level `path`/`sha512`, with the line each value sits on. Only
 * the part before `releaseNotes` is read: the notes are free text.
 */
export function parseFeed(text) {
  const lines = text.split('\n')
  const entries = []
  const top = { path: null, sha512: null, pathLine: -1, sha512Line: -1 }
  let current = null
  let inFiles = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^releaseNotes:/.test(line)) break
    if (/^[A-Za-z]/.test(line)) {
      current = null
      inFiles = /^files:\s*$/.test(line)
      const key = /^(path|sha512):\s*(.*)$/.exec(line)
      if (key) {
        top[key[1]] = unquote(key[2])
        top[`${key[1]}Line`] = i
      }
      continue
    }
    if (!inFiles) continue
    const start = /^\s*-\s+url:\s*(.*)$/.exec(line)
    if (start) {
      current = { url: unquote(start[1]), urlLine: i, sha512: null, sha512Line: -1, size: null, sizeLine: -1, blockMapLine: -1 }
      entries.push(current)
      continue
    }
    if (!current) continue
    const field = /^\s+(sha512|size|blockMapSize):\s*(.*)$/.exec(line)
    if (!field) continue
    if (field[1] === 'sha512') {
      current.sha512 = unquote(field[2])
      current.sha512Line = i
    } else if (field[1] === 'size') {
      current.size = Number(unquote(field[2]))
      current.sizeLine = i
    } else {
      current.blockMapLine = i
    }
  }
  return { lines, entries, top }
}

/** The feed with the entry naming `name` carrying `digest`; throws when no entry names it. */
export function restamp(text, name, digest) {
  const { lines, entries, top } = parseFeed(text)
  const entry = entries.find((each) => basename(each.url) === name)
  if (!entry) throw new Error(`the feed names no file ${name}`)
  if (entry.sha512Line < 0 || entry.sizeLine < 0) {
    throw new Error(`the feed's entry for ${name} carries no sha512 or no size to replace`)
  }
  const indent = (i) => /^\s*/.exec(lines[i])[0]
  const out = [...lines]
  out[entry.sha512Line] = `${indent(entry.sha512Line)}sha512: ${digest.sha512}`
  out[entry.sizeLine] = `${indent(entry.sizeLine)}size: ${digest.size}`
  if (top.path !== null && basename(top.path) === name && top.sha512Line >= 0) {
    out[top.sha512Line] = `sha512: ${digest.sha512}`
  }
  if (entry.blockMapLine >= 0) out.splice(entry.blockMapLine, 1)
  return out.join('\n')
}

/** Every way the feed disagrees with `digests` (a Map from basename to digest); empty when none. */
export function checkFeed(text, digests) {
  const { entries, top } = parseFeed(text)
  const problems = []
  if (entries.length === 0) problems.push('the feed names no files')
  for (const entry of entries) {
    const name = basename(entry.url)
    const digest = digests.get(name)
    if (!digest) {
      problems.push(`the feed names ${name}, which is not one of the files it was checked against`)
      continue
    }
    if (entry.sha512 !== digest.sha512) {
      problems.push(`the feed's sha512 for ${name} is not the file's: ${entry.sha512} against ${digest.sha512}`)
    }
    if (entry.size !== digest.size) {
      problems.push(`the feed's size for ${name} is not the file's: ${entry.size} against ${digest.size}`)
    }
  }
  if (top.path !== null) {
    const entry = entries.find((each) => each.url === top.path)
    if (!entry) problems.push(`the feed's path ${top.path} is none of its files`)
    else if (top.sha512 !== entry.sha512) problems.push(`the feed's top-level sha512 is not the one its entry for ${top.path} carries`)
  }
  return problems
}

async function main(argv) {
  const [command, feed, ...files] = argv
  if (command === 'restamp' && feed && files.length === 1) {
    const text = readFileSync(feed, 'utf8')
    const digest = await digestOf(files[0])
    writeFileSync(feed, restamp(text, basename(files[0]), digest))
    console.log(`${feed}: ${basename(files[0])} is ${digest.size} bytes, sha512 ${digest.sha512}`)
    return 0
  }
  if (command === 'check' && feed && files.length > 0) {
    const digests = new Map()
    for (const file of files) digests.set(basename(file), await digestOf(file))
    const problems = checkFeed(readFileSync(feed, 'utf8'), digests)
    for (const problem of problems) console.log(`::error::${feed}: ${problem}`)
    if (problems.length === 0) console.log(`${feed}: every entry matches its file (${files.map((f) => basename(f)).join(', ')})`)
    return problems.length === 0 ? 0 : 1
  }
  console.error('usage: feed-digests.mjs restamp <feed> <file> | check <feed> <file>...')
  return 2
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = await main(process.argv.slice(2))
}

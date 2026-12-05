#!/usr/bin/env node
// The download mirror, read back over HTTPS the way a user's machine reads it.
//
// `latest/` on pub.cuerunner.app is what every installed copy polls and what every download card
// hands out. A release is staged under its own `versions/<tag>/` first, checked here from the
// served URLs, and only then promoted to `latest/` (build.yml); the `latest/` it replaces is kept
// under `previous/<tag>/` so `restore-latest.yml` can put it back. Everything below reads what
// the CDN serves, never what the runner holds, because the served bytes are the ones that ship.
//
//   node scripts/mirror.mjs verify --base <url> --feed-base <url> --targets <url> --version <v>
//                                  --cards <a,b> --feeds <x,y> [--mac-floor <darwin>] [--keep <dir>]
//                                  [--bust <token>]
//     `<base>SHA256SUMS` names exactly --cards, and each card served under <base> has that
//     digest. Each feed in --feeds is served under <base>, carries --version, and every file it
//     offers, resolved against --feed-base (where the app reads the feed from), lies under
//     --targets and has the SHA-512 and size the feed gives it. --keep writes the checked cards,
//     feeds and sums file to <dir> by name: those bytes, and no others, are what gets promoted.
//     --mac-floor also requires `latest-mac.yml` to carry that `minimumSystemVersion`.
//
//   node scripts/mirror.mjs snapshot --base <url> --names <a,b> --out <dir> [--bust <token>]
//     Downloads every name in --names that <base> serves into <dir> and writes <dir>/MANIFEST,
//     one `<sha256>  <name>` line each. A 404 is a name the mirror does not hold; any other
//     failure fails the command, so a CDN hiccup is never recorded as an absent file.
//
//   node scripts/mirror.mjs match --base <url> --manifest <file> --names <a,b> [--bust <token>]
//     <base> serves every name in the manifest with its digest, and answers 404 for every name
//     in --names the manifest does not hold: the served state is the recorded one, whole.
//
// --bust appends `?mirror=<token>` to every request, so a cached answer from an earlier run
// cannot pass for the bytes this run wrote.

import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

import { checkFeed, parseFeed } from './feed-digests.mjs'
import { checkFloor } from './mac-feed-floor.mjs'

const RETRIES = 3

/** One request, retried on a network failure or a 5xx; a 4xx is an answer, not a hiccup. */
async function request(url, bust) {
  const target = bust ? `${url}${url.includes('?') ? '&' : '?'}mirror=${encodeURIComponent(bust)}` : url
  let last
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await fetch(target, { cache: 'no-store', redirect: 'follow' })
      if (response.status < 500) return response
      last = new Error(`${url} answered ${response.status}`)
      await response.body?.cancel()
    } catch (cause) {
      last = new Error(`${url} could not be fetched: ${cause.message}`)
    }
    if (attempt < RETRIES) await new Promise((done) => setTimeout(done, 1000 * attempt))
  }
  throw last
}

/**
 * A served file streamed to disk and digested on the way: SHA-256 (what SHA256SUMS carries,
 * hex), SHA-512 (what a feed carries, base64) and size. `null` for a 404.
 */
async function download(url, file, bust) {
  const response = await request(url, bust)
  if (response.status === 404) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok || response.body === null) {
    await response.body?.cancel()
    throw new Error(`${url} answered ${response.status}`)
  }
  const sha256 = createHash('sha256')
  const sha512 = createHash('sha512')
  let size = 0
  const source = Readable.fromWeb(response.body)
  source.on('data', (chunk) => {
    sha256.update(chunk)
    sha512.update(chunk)
    size += chunk.length
  })
  await pipeline(source, createWriteStream(file))
  return { file, sha256: sha256.digest('hex'), sha512: sha512.digest('base64'), size }
}

/** `<sha256>  <name>` lines, as coreutils writes them; a line of any other shape is a problem. */
export function parseSums(text) {
  const sums = new Map()
  const problems = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line)
    if (!match) problems.push(`SHA256SUMS carries a line that is not \`<sha256>  <name>\`: ${line}`)
    else if (sums.has(match[2])) problems.push(`SHA256SUMS names ${match[2]} twice`)
    else sums.set(match[2], match[1])
  }
  return { sums, problems }
}

const list = (value) => (value ?? '').split(/[\s,]+/).filter((each) => each !== '')
const slash = (url) => (url.endsWith('/') ? url : `${url}/`)

/** A scratch directory per run, and a fetcher that downloads each URL once. */
function fetcher(bust) {
  const scratch = mkdtempSync(join(tmpdir(), 'mirror-'))
  const seen = new Map()
  let count = 0
  const get = (url) => {
    if (!seen.has(url)) seen.set(url, download(url, join(scratch, String(count++)), bust))
    return seen.get(url)
  }
  return { get, done: () => rmSync(scratch, { recursive: true, force: true }) }
}

/** Every way the release staged under `base` disagrees with itself; empty when none. */
export async function verify({ base, feedBase, targets, version, cards, feeds, macFloor, keep, bust, log = console.log }) {
  base = slash(base)
  feedBase = slash(feedBase)
  targets = slash(targets)
  const problems = []
  const { get, done } = fetcher(bust)
  const kept = []
  try {
    if (cards.length === 0) problems.push('no card was named, so there is nothing to check and nothing to promote')

    const sumsFile = await get(`${base}SHA256SUMS`)
    if (sumsFile === null) {
      problems.push(`${base}SHA256SUMS answers 404`)
    } else {
      kept.push(['SHA256SUMS', sumsFile.file])
      const { sums, problems: malformed } = parseSums(readFileSync(sumsFile.file, 'utf8'))
      problems.push(...malformed)
      for (const name of sums.keys()) {
        if (!cards.includes(name)) problems.push(`SHA256SUMS names ${name}, which this release does not publish`)
      }
      for (const name of cards) {
        const expected = sums.get(name)
        if (expected === undefined) {
          problems.push(`SHA256SUMS does not name ${name}`)
          continue
        }
        const served = await get(`${base}${name}`)
        if (served === null) {
          problems.push(`${base}${name} answers 404`)
          continue
        }
        if (served.sha256 !== expected) {
          problems.push(`${base}${name} has sha256 ${served.sha256}; SHA256SUMS says ${expected}`)
          continue
        }
        log(`ok  ${name}  ${served.size} bytes  sha256 ${served.sha256}`)
        kept.push([name, served.file])
      }
    }

    for (const feed of feeds) {
      const served = await get(`${base}${feed}`)
      if (served === null) {
        problems.push(`${base}${feed} answers 404`)
        continue
      }
      const text = readFileSync(served.file, 'utf8')
      const said = /^version:\s*['"]?([^'"\s]+)['"]?\s*$/m.exec(text)?.[1]
      if (said !== version) problems.push(`${feed} offers version ${said ?? '(none)'}, not ${version}`)
      // A Mac feed without the floor offers the update to Macs it will not open on (mac-feed-floor.mjs).
      const floorProblem = macFloor && feed === 'latest-mac.yml' ? checkFloor(text, macFloor) : null
      if (floorProblem !== null) problems.push(`${feed} ${floorProblem}`)
      else if (macFloor && feed === 'latest-mac.yml') log(`ok  ${feed}  minimumSystemVersion ${macFloor}`)
      const { entries } = parseFeed(text)
      const digests = new Map()
      for (const entry of entries) {
        const url = new URL(entry.url, feedBase).href
        if (!url.startsWith(targets)) {
          problems.push(`${feed} offers ${entry.url}, which resolves to ${url}, outside ${targets}`)
          continue
        }
        const file = await get(url)
        if (file === null) {
          problems.push(`${feed} offers ${entry.url}, and ${url} answers 404`)
          continue
        }
        digests.set(basename(entry.url), file)
      }
      const mismatches = checkFeed(text, digests).filter(
        // A target outside --targets or a 404 is already named above, by its URL.
        (problem) => !/which is not one of the files it was checked against/.test(problem)
      )
      for (const problem of mismatches) problems.push(`${feed}: ${problem}`)
      if (mismatches.length === 0 && entries.length === digests.size) {
        log(`ok  ${feed}  version ${said}, ${entries.length} file(s) served with the feed's sha512 and size`)
      }
      kept.push([feed, served.file])
    }

    if (keep && problems.length === 0) {
      mkdirSync(keep, { recursive: true })
      for (const [name, file] of kept) renameSync(file, join(keep, name))
    }
    return problems
  } finally {
    done()
  }
}

/** Downloads what `base` serves of `names` into `out`, with a MANIFEST of what it found. */
export async function snapshot({ base, names, out, bust, log = console.log }) {
  base = slash(base)
  mkdirSync(out, { recursive: true })
  const lines = []
  for (const name of names) {
    const got = await download(`${base}${name}`, join(out, name), bust)
    if (got === null) {
      rmSync(join(out, name), { force: true })
      log(`--  ${name}  not served`)
      continue
    }
    log(`ok  ${name}  ${got.size} bytes  sha256 ${got.sha256}`)
    lines.push(`${got.sha256}  ${name}`)
  }
  writeFileSync(join(out, 'MANIFEST'), lines.map((line) => `${line}\n`).join(''))
  return lines.length
}

/** Every way what `base` serves differs from the manifest; empty when none. */
export async function match({ base, manifest, names, bust, log = console.log }) {
  base = slash(base)
  const { sums, problems } = parseSums(manifest)
  const { get, done } = fetcher(bust)
  try {
    for (const [name, expected] of sums) {
      const served = await get(`${base}${name}`)
      if (served === null) problems.push(`${base}${name} answers 404; the manifest holds it`)
      else if (served.sha256 !== expected) problems.push(`${base}${name} has sha256 ${served.sha256}; the manifest says ${expected}`)
      else log(`ok  ${name}  sha256 ${served.sha256}`)
    }
    for (const name of names) {
      if (sums.has(name)) continue
      const served = await get(`${base}${name}`)
      if (served !== null) problems.push(`${base}${name} is served; the manifest does not hold it`)
      else log(`ok  ${name}  not served, as recorded`)
    }
    return problems
  } finally {
    done()
  }
}

function options(argv) {
  const parsed = {}
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`cannot read the argument ${argv[i]}`)
    parsed[argv[i].slice(2)] = argv[i + 1]
  }
  return parsed
}

const required = (parsed, ...keys) => {
  for (const key of keys) if (parsed[key] === undefined) throw new Error(`--${key} is required`)
}

async function main(argv) {
  const [command, ...rest] = argv
  const parsed = options(rest)
  let problems
  if (command === 'verify') {
    required(parsed, 'base', 'feed-base', 'targets', 'version', 'cards')
    problems = await verify({
      base: parsed.base,
      feedBase: parsed['feed-base'],
      targets: parsed.targets,
      version: parsed.version,
      cards: list(parsed.cards),
      feeds: list(parsed.feeds),
      macFloor: parsed['mac-floor'],
      keep: parsed.keep,
      bust: parsed.bust
    })
  } else if (command === 'snapshot') {
    required(parsed, 'base', 'names', 'out')
    const count = await snapshot({ base: parsed.base, names: list(parsed.names), out: parsed.out, bust: parsed.bust })
    console.log(`${parsed.out}/MANIFEST records ${count} file(s)`)
    return 0
  } else if (command === 'match') {
    required(parsed, 'base', 'manifest', 'names')
    problems = await match({
      base: parsed.base,
      manifest: readFileSync(parsed.manifest, 'utf8'),
      names: list(parsed.names),
      bust: parsed.bust
    })
  } else {
    console.error('usage: mirror.mjs verify|snapshot|match --option value ...')
    return 2
  }
  for (const problem of problems) console.log(`::error::${problem}`)
  if (problems.length === 0) console.log(`${command}: the mirror serves what it should`)
  return problems.length === 0 ? 0 : 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    process.exitCode = await main(process.argv.slice(2))
  } catch (cause) {
    console.log(`::error::${cause.message}`)
    process.exitCode = 1
  }
}

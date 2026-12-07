// The download mirror's gate, run against a fake R2: a stub `aws` that writes into a directory,
// and a local HTTP server that serves that directory the way pub.cuerunner.app serves the bucket.
// So the verifier reads over HTTP, the promotion and the restore write through the same CLI calls
// the workflow makes, and what is asserted is what the fake mirror then serves.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { match, parseSums, verify } from './mirror.mjs'
import { stampFloor } from './mac-feed-floor.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = path.join(root, 'scripts', 'mirror-r2.sh')
const BUILD = path.join(root, '.github', 'workflows', 'build.yml')
const RESTORE = path.join(root, '.github', 'workflows', 'restore-latest.yml')

let bucket: string
let server: http.Server
let pub: string
/** Paths the fake mirror answers 500 for, to stand in for a CDN that is having a bad minute. */
const failing = new Set<string>()
const requests: string[] = []

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    requests.push(url.pathname + url.search)
    if (failing.has(url.pathname)) {
      response.writeHead(500).end('bad gateway')
      return
    }
    const file = path.join(bucket, decodeURIComponent(url.pathname))
    if (!file.startsWith(bucket) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end('not found')
      return
    }
    response.writeHead(200)
    fs.createReadStream(file).pipe(response)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  pub = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
})

afterAll(async () => {
  await new Promise((done) => server.close(done))
})

beforeEach(() => {
  bucket = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-bucket-'))
  failing.clear()
  requests.length = 0
})

const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')
const sha512 = (bytes: string | Buffer) => createHash('sha512').update(bytes).digest('base64')

function put(key: string, bytes: string | Buffer) {
  const file = path.join(bucket, key)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, bytes)
}
const served = (key: string) => (fs.existsSync(path.join(bucket, key)) ? fs.readFileSync(path.join(bucket, key), 'utf8') : null)

function feed(version: string, label: string, files: Array<[string, string]>, path_ = files[0][0]) {
  const entries = files.map(([name, bytes]) => `  - url: ../versions/${label}/${name}\n    sha512: ${sha512(bytes)}\n    size: ${Buffer.byteLength(bytes)}\n`)
  const top = files.find(([name]) => name === path_)!
  return `version: ${version}\nfiles:\n${entries.join('')}path: ../versions/${label}/${path_}\nsha512: ${sha512(top[1])}\nreleaseNotes: |\n  path: not a file\nreleaseDate: '2026-12-03T00:00:00.000Z'\n`
}

/** A release staged the way build.yml's stage step leaves one, under `<root>versions/<label>/`. */
function stageRelease(version: string, rootPrefix = '', options: { withheldWindows?: boolean } = {}) {
  const feedBase = `${rootPrefix}latest/`
  const label = `v${version}`
  const at = `${rootPrefix}versions/${label}/`
  const bytes: Record<string, string> = {
    'Cuerunner-Setup.exe': `windows ${version}`,
    'Cuerunner.dmg': `dmg ${version}`,
    'Cuerunner.AppImage': `appimage ${version}`,
    'Cuerunner.deb': `deb ${version}`,
    'Cuerunner-mac.zip': `zip ${version}`
  }
  const cards = ['Cuerunner-Setup.exe', 'Cuerunner.dmg', 'Cuerunner.AppImage', 'Cuerunner.deb'].filter(
    (name) => !(options.withheldWindows && name === 'Cuerunner-Setup.exe')
  )
  for (const name of [...cards, 'Cuerunner-mac.zip']) put(at + name, bytes[name])
  const feeds: Record<string, string> = {
    'latest-mac.yml': feed(version, label, [['Cuerunner-mac.zip', bytes['Cuerunner-mac.zip']], ['Cuerunner.dmg', bytes['Cuerunner.dmg']]]),
    'latest-linux.yml': feed(version, label, [['Cuerunner.AppImage', bytes['Cuerunner.AppImage']], ['Cuerunner.deb', bytes['Cuerunner.deb']]])
  }
  if (!options.withheldWindows) {
    feeds['latest.yml'] = feed(version, label, [['Cuerunner-Setup.exe', bytes['Cuerunner-Setup.exe']]])
  }
  for (const [name, text] of Object.entries(feeds)) put(at + name, text)
  put(at + 'SHA256SUMS', cards.map((name) => `${sha256(bytes[name])}  ${name}\n`).join(''))
  return { label, at, feedBase, cards, feeds: Object.keys(feeds), bytes }
}

function verifyStaged(staged: ReturnType<typeof stageRelease>, version: string, extra: Partial<Parameters<typeof verify>[0]> = {}) {
  return verify({
    base: pub + staged.at,
    feedBase: pub + staged.feedBase,
    targets: pub + staged.at,
    version,
    cards: staged.cards,
    feeds: staged.feeds,
    log: () => {},
    ...extra
  })
}

/** Runs mirror-r2.sh with a stub `aws` that writes into the fake bucket; every call is logged. */
function r2(args: string[], env: Record<string, string> = {}): Promise<{ status: number; output: string; calls: string[][] }> {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-bin-'))
  const log = path.join(bin, 'aws.log')
  fs.writeFileSync(log, '')
  fs.writeFileSync(
    path.join(bin, 'aws'),
    `#!/usr/bin/env bash
set -eu
printf '%s\\n' "$*" >> "${log}"
[ "$1" = s3 ] || exit 2
case "$2" in
  cp)
    case "$4" in s3://bucket/*) ;; *) exit 2 ;; esac
    if [ -n "\${AWS_REFUSE:-}" ] && [[ "$4" == $AWS_REFUSE ]]; then echo "refused $4" >&2; exit 1; fi
    key="\${4#s3://bucket/}"
    mkdir -p "$(dirname "${bucket}/$key")"
    cp "$3" "${bucket}/$key"
    ;;
  rm)
    if [ "$3" = --recursive ]; then exit 2; fi
    if [ -n "\${AWS_REFUSE_RM:-}" ] && [ "$3" = "$AWS_REFUSE_RM" ]; then echo "refused $3" >&2; exit 1; fi
    key="\${3#s3://bucket/}"
    rm -f "${bucket}/$key"
    ;;
  *) exit 2 ;;
esac
`,
    { mode: 0o755 }
  )
  return new Promise((done) => {
    const child = spawn('bash', [SCRIPT, ...args], {
      cwd: fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-cwd-')),
      env: {
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        R2_BUCKET: 'bucket',
        R2_ENDPOINT: 'https://example.r2.cloudflarestorage.com',
        PUB_URL: pub,
        BUST: 'test',
        ...env
      }
    })
    let output = ''
    child.stdout.on('data', (chunk) => (output += chunk))
    child.stderr.on('data', (chunk) => (output += chunk))
    child.on('close', (status) => {
      const calls = fs
        .readFileSync(log, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => line.split(' '))
      fs.rmSync(bin, { recursive: true, force: true })
      done({ status: status ?? 1, output, calls })
    })
  })
}

/** What build.yml's promote job does, in order, against the fake mirror. */
async function promoteRelease(staged: ReturnType<typeof stageRelease>, version: string, rootPrefix = '') {
  const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-checked-'))
  const problems = await verifyStaged(staged, version, { keep })
  expect(problems).toEqual([])
  const kept = await r2(['snapshot', 'latest', `${rootPrefix}previous/${staged.label}`])
  expect(kept.status, kept.output).toBe(0)
  const promoted = await r2(['promote', keep, `${rootPrefix}latest`])
  expect(promoted.status, promoted.output).toBe(0)
  const readBack = await verify({
    base: `${pub}${rootPrefix}latest/`,
    feedBase: `${pub}${rootPrefix}latest/`,
    targets: pub + staged.at,
    version,
    cards: staged.cards,
    feeds: staged.feeds,
    log: () => {}
  })
  expect(readBack).toEqual([])
  return promoted
}

describe('the verifier reads a staged release back over HTTP', () => {
  it('passes a release whose sums, feeds and files agree, and keeps exactly the bytes it checked', async () => {
    const staged = stageRelease('0.18.2')
    const keep = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-keep-')), 'checked')
    expect(await verifyStaged(staged, '0.18.2', { keep })).toEqual([])
    expect(fs.readdirSync(keep).sort()).toEqual(
      ['Cuerunner-Setup.exe', 'Cuerunner.dmg', 'Cuerunner.AppImage', 'Cuerunner.deb', 'SHA256SUMS', 'latest.yml', 'latest-mac.yml', 'latest-linux.yml'].sort()
    )
    expect(fs.readFileSync(path.join(keep, 'Cuerunner.dmg'), 'utf8')).toBe('dmg 0.18.2')
  })

  it('refuses a card whose served bytes are not the ones SHA256SUMS names', async () => {
    const staged = stageRelease('0.18.2')
    put(staged.at + 'Cuerunner.deb', 'a different deb')
    const problems = await verifyStaged(staged, '0.18.2')
    expect(problems).toHaveLength(3)
    expect(problems[0]).toMatch(/Cuerunner\.deb has sha256 [0-9a-f]{64}; SHA256SUMS says/)
    // The Linux feed offers the same file, and neither its SHA-512 nor its size matches either.
    expect(problems[1]).toMatch(/latest-linux\.yml: the feed's sha512 for Cuerunner\.deb is not the file's/)
    expect(problems[2]).toMatch(/latest-linux\.yml: the feed's size for Cuerunner\.deb is not the file's: 10 against 15/)
  })

  it('refuses a feed whose digest is not its file’s: the stale dmg entry v0.18.1 shipped (#28)', async () => {
    const staged = stageRelease('0.18.2')
    put(staged.at + 'latest-mac.yml', feed('0.18.2', staged.label, [['Cuerunner-mac.zip', 'zip 0.18.2'], ['Cuerunner.dmg', 'the dmg before the staple']]))
    const problems = await verifyStaged(staged, '0.18.2')
    expect(problems.join('\n')).toMatch(/latest-mac\.yml: the feed's sha512 for Cuerunner\.dmg is not the file's/)
    expect(problems.join('\n')).toMatch(/latest-mac\.yml: the feed's size for Cuerunner\.dmg is not the file's/)
  })

  it('refuses a Mac feed without the macOS floor, so a Mac the build cannot run on is not offered it', async () => {
    const staged = stageRelease('0.19.0')
    expect(await verifyStaged(staged, '0.19.0', { macFloor: '22.0.0' })).toEqual([
      'latest-mac.yml carries no minimumSystemVersion, so a Mac below the floor would be offered an update it cannot open (want 22.0.0)'
    ])
    const text = feed('0.19.0', staged.label, [['Cuerunner-mac.zip', staged.bytes['Cuerunner-mac.zip']], ['Cuerunner.dmg', staged.bytes['Cuerunner.dmg']]])
    put(staged.at + 'latest-mac.yml', stampFloor(text, '22.0.0'))
    expect(await verifyStaged(staged, '0.19.0', { macFloor: '22.0.0' })).toEqual([])
    // The other feeds are not Macs' and carry no floor.
    expect(await verifyStaged(staged, '0.19.0')).toEqual([])
  })

  it('refuses a feed that offers another version, or a file outside this release', async () => {
    const staged = stageRelease('0.18.2')
    stageRelease('0.18.1')
    put(staged.at + 'latest-linux.yml', feed('0.18.1', 'v0.18.1', [['Cuerunner.AppImage', 'appimage 0.18.1']]))
    const problems = await verifyStaged(staged, '0.18.2')
    expect(problems).toContain('latest-linux.yml offers version 0.18.1, not 0.18.2')
    expect(problems.join('\n')).toMatch(/latest-linux\.yml offers \.\.\/versions\/v0\.18\.1\/Cuerunner\.AppImage, which resolves to .*, outside/)
  })

  it('refuses sums that name a file the release does not publish, and a card the mirror does not serve', async () => {
    const staged = stageRelease('0.18.2')
    fs.rmSync(path.join(bucket, staged.at, 'Cuerunner.AppImage'))
    const sums = served(staged.at + 'SHA256SUMS')!
    put(staged.at + 'SHA256SUMS', `${sums}${sha256('x')}  Cuerunner-extra.pkg\n`)
    const problems = await verifyStaged(staged, '0.18.2')
    expect(problems).toContain('SHA256SUMS names Cuerunner-extra.pkg, which this release does not publish')
    expect(problems.join('\n')).toMatch(/Cuerunner\.AppImage answers 404/)
  })

  it('keeps nothing when anything failed, so nothing unchecked can be promoted', async () => {
    const staged = stageRelease('0.18.2')
    put(staged.at + 'latest.yml', feed('0.18.0', staged.label, [['Cuerunner-Setup.exe', 'windows 0.18.2']]))
    const keep = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-keep-')), 'checked')
    expect(await verifyStaged(staged, '0.18.2', { keep })).not.toEqual([])
    expect(fs.existsSync(keep)).toBe(false)
  })

  it('retries a 500 and then fails, rather than reading a bad minute as a missing file', async () => {
    const staged = stageRelease('0.18.2')
    failing.add(`/${staged.at}Cuerunner.dmg`)
    await expect(verifyStaged(staged, '0.18.2')).rejects.toThrow(/Cuerunner\.dmg answered 500/)
    expect(requests.filter((each) => each.startsWith(`/${staged.at}Cuerunner.dmg`))).toHaveLength(3)
  }, 15_000)

  it('asks for every file with the run’s cache-busting query', async () => {
    const staged = stageRelease('0.18.2')
    expect(await verifyStaged(staged, '0.18.2', { bust: 'run-7' })).toEqual([])
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((each) => each.endsWith('?mirror=run-7'))).toBe(true)
  })

  it('reads coreutils’ sums format and nothing looser', () => {
    expect(parseSums(`${'a'.repeat(64)}  Cuerunner.deb\n`).problems).toEqual([])
    expect(parseSums('abc  Cuerunner.deb\n').problems).toHaveLength(1)
  })
})

// These run scripts/mirror-r2.sh, a POSIX shell script the release lanes run on Ubuntu, against
// a stub `aws` that is itself a bash script: a Windows runner has neither, and the script is not
// meant to run there (the same reason release-path.test.ts skips its mirror cases on win32).
//
// Each case is a few dozen processes (the script, and a stub `aws` per object it moves), and
// a promotion and its way back is two promotions and a restore. That is work, not waiting: the
// file takes 11 s on Linux, 10.5 s on GitHub's hosted Mac and 27-30 s on the Mac mini (Slipway, 6
// Dec 2026), where process start is slower, and there the heaviest cases crossed vitest's 5 s
// default in 1 run of 3. The budget is the work's, with room for the slowest machine that runs it.
describe.skipIf(process.platform === 'win32')('promotion, the snapshot and the way back', { timeout: 30_000 }, () => {
  it('serves the checked release as latest/, with the sums written last', async () => {
    const staged = stageRelease('0.18.2')
    const { calls } = await promoteRelease(staged, '0.18.2')
    const writes = calls.filter((call) => call[2]?.startsWith('s3://bucket/latest/') || call[3]?.startsWith('s3://bucket/latest/'))
    expect(writes.at(-1)).toEqual(expect.arrayContaining(['s3://bucket/latest/SHA256SUMS']))
    expect(served('latest/Cuerunner.deb')).toBe('deb 0.18.2')
    expect(served('latest/latest-linux.yml')).toContain('url: ../versions/v0.18.2/Cuerunner.deb')
    expect(calls.find((call) => call.includes('s3://bucket/latest/latest.yml'))).toEqual(
      expect.arrayContaining(['--cache-control', 'public,', 'max-age=300'])
    )
  })

  it('removes a card a release withholds, and leaves the feed that platform last had', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    const withheld = stageRelease('0.18.2', '', { withheldWindows: true })
    await promoteRelease(withheld, '0.18.2')
    expect(served('latest/Cuerunner-Setup.exe')).toBeNull()
    expect(served('latest/latest.yml')).toContain('version: 0.18.1')
    expect(served('latest/latest-linux.yml')).toContain('version: 0.18.2')
  })

  it('keeps what latest/ served under previous/<tag>/ before replacing it, and puts it back', async () => {
    await promoteRelease(stageRelease('0.18.1', '', { withheldWindows: true }), '0.18.1')
    const before = Object.fromEntries(
      ['Cuerunner-Setup.exe', 'Cuerunner.dmg', 'Cuerunner.AppImage', 'Cuerunner.deb', 'latest-mac.yml', 'latest-linux.yml', 'SHA256SUMS'].map((name) => [name, served(`latest/${name}`)])
    )
    await promoteRelease(stageRelease('0.18.2'), '0.18.2')
    expect(served('latest/Cuerunner-Setup.exe')).toBe('windows 0.18.2')
    expect(served('previous/v0.18.2/MANIFEST')).toMatch(/  Cuerunner\.dmg\n/)
    expect(served('previous/v0.18.2/Cuerunner-Setup.exe')).toBeNull()

    const restored = await r2(['restore', 'previous/v0.18.2', 'latest'])
    expect(restored.status, restored.output).toBe(0)
    for (const [name, text] of Object.entries(before)) expect(served(`latest/${name}`), name).toBe(text)
    // The card v0.18.1 did not carry is gone again, rather than left pointing at v0.18.2.
    expect(served('latest/Cuerunner-Setup.exe')).toBeNull()
  })

  it('does not overwrite a snapshot an earlier attempt took', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    const staged = stageRelease('0.18.2')
    await promoteRelease(staged, '0.18.2')
    const manifest = served('previous/v0.18.2/MANIFEST')
    // A re-run for the same tag: latest/ is already v0.18.2, and the record of v0.18.1 stays.
    const again = await r2(['snapshot', 'latest', 'previous/v0.18.2'])
    expect(again.status, again.output).toBe(0)
    expect(again.output).toMatch(/already served/)
    expect(served('previous/v0.18.2/MANIFEST')).toBe(manifest)
    expect(served('previous/v0.18.2/Cuerunner.deb')).toBe('deb 0.18.1')
  })

  it('takes no snapshot when it cannot tell whether one exists', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    failing.add('/previous/v0.18.2/MANIFEST')
    const kept = await r2(['snapshot', 'latest', 'previous/v0.18.2'])
    expect(kept.status).not.toBe(0)
    expect(kept.output).toMatch(/answered 500/)
    expect(served('previous/v0.18.2/MANIFEST')).toBeNull()
  })

  it('restores nothing from a snapshot whose files are not what its manifest records', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    await promoteRelease(stageRelease('0.18.2'), '0.18.2')
    put('previous/v0.18.2/Cuerunner.deb', 'tampered')
    const restored = await r2(['restore', 'previous/v0.18.2', 'latest'])
    expect(restored.status).not.toBe(0)
    expect(restored.output).toMatch(/not what its MANIFEST records/)
    expect(served('latest/Cuerunner.deb')).toBe('deb 0.18.2')
  })

  it('promotes nothing that is not a checked release', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-empty-'))
    fs.writeFileSync(path.join(empty, 'Cuerunner.deb'), 'unchecked')
    const promoted = await r2(['promote', empty, 'latest'])
    expect(promoted.status).not.toBe(0)
    expect(promoted.calls).toEqual([])
  })

  it('stops at a refused upload with the earlier sums still served', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    const sums = served('latest/SHA256SUMS')
    const staged = stageRelease('0.18.2')
    const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-checked-'))
    expect(await verifyStaged(staged, '0.18.2', { keep })).toEqual([])
    const promoted = await r2(['promote', keep, 'latest'], { AWS_REFUSE: 's3://bucket/latest/Cuerunner.deb' })
    expect(promoted.status).not.toBe(0)
    expect(served('latest/SHA256SUMS')).toBe(sums)
  })

  it('stops at a refused removal, with the earlier sums still served', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    const sums = served('latest/SHA256SUMS')
    const staged = stageRelease('0.18.2', '', { withheldWindows: true })
    const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-gate-checked-'))
    expect(await verifyStaged(staged, '0.18.2', { keep })).toEqual([])
    const bin = await r2(['promote', keep, 'latest'], { AWS_REFUSE_RM: 's3://bucket/latest/Cuerunner-Setup.exe' })
    expect(bin.status).not.toBe(0)
    expect(served('latest/SHA256SUMS')).toBe(sums)
  })

  it('runs a dry run entirely under its own staging root', async () => {
    await promoteRelease(stageRelease('0.18.1'), '0.18.1')
    const before = fs.readdirSync(path.join(bucket, 'latest')).map((name) => [name, served(`latest/${name}`)])
    const staged = stageRelease('0.18.2', 'staging/42/')
    await promoteRelease(staged, '0.18.2', 'staging/42/')
    expect(served('staging/42/latest/Cuerunner.deb')).toBe('deb 0.18.2')
    expect(served('staging/42/previous/v0.18.2/Cuerunner.deb')).toBe('deb 0.18.1')
    const drill = await r2(['restore', 'staging/42/previous/v0.18.2', 'staging/42/latest'])
    expect(drill.status, drill.output).toBe(0)
    expect(served('staging/42/latest/Cuerunner.deb')).toBe('deb 0.18.1')
    expect(fs.readdirSync(path.join(bucket, 'latest')).map((name) => [name, served(`latest/${name}`)])).toEqual(before)
  })

  it('matches a served state against a manifest, absences included', async () => {
    put('latest/Cuerunner.deb', 'deb')
    put('latest/Cuerunner.dmg', 'dmg')
    const manifest = `${sha256('deb')}  Cuerunner.deb\n`
    const problems = await match({ base: `${pub}latest/`, manifest, names: ['Cuerunner.deb', 'Cuerunner.dmg'], log: () => {} })
    expect(problems).toEqual([`${pub}latest/Cuerunner.dmg is served; the manifest does not hold it`])
  })
})

describe('the workflows that drive the gate', () => {
  const build = fs.readFileSync(BUILD, 'utf8')
  const job = (yaml: string, name: string) => {
    const start = yaml.indexOf(`\n  ${name}:\n`)
    expect(start, `${name} job`).toBeGreaterThan(-1)
    const rest = yaml.slice(start + 1)
    const end = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/)
    return end === -1 ? rest : rest.slice(0, end + 1)
  }

  it('writes the card names mirror-r2.sh promotes and removes', () => {
    const names = /NAMES='([^']+)'/.exec(job(build, 'stage'))![1].split(' ').map((pair) => pair.split('=')[1])
    const cards = /^CARDS='([^']+)'/m.exec(fs.readFileSync(SCRIPT, 'utf8'))![1].split(' ')
    expect(cards).toEqual(names)
  })

  it('stages at the bucket root only for a tag ref', () => {
    const where = job(build, 'stage')
    expect(where).toMatch(/if \[ "\$REF_TYPE" = tag \]; then[\s\S]*?root=''[\s\S]*?else\s+root="staging\/\$RUN_ID\/"/)
    // Nothing in the stage step names `latest/`: staging writes only the release's own folder.
    const upload = where.slice(where.indexOf('- name: Upload to R2'))
    expect(upload).not.toMatch(/\/latest\//)
    expect(upload).toMatch(/s3:\/\/\$R2_BUCKET\/\$STAGE\//)
  })

  it('promotes only after every check of the served release passed', () => {
    const promote = job(build, 'promote')
    expect(promote).toMatch(/needs: \[ stage, verify-staged, verify-windows, verify-mac \]/)
    expect(promote).toMatch(/if: success\(\)/)
    const order = ['Read the staged release back and keep its bytes', 'Keep the latest/ this release replaces', 'Promote', 'Read latest/ back', 'Put the previous latest/ back']
    const at = order.map((name) => promote.indexOf(`- name: ${name}\n`))
    expect(at.every((index) => index > -1), at.join()).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(promote).toMatch(/mirror-r2\.sh promote checked/)
    expect(promote).toMatch(/if: failure\(\) && steps\.promote\.outcome != 'skipped'/)
  })

  it('removes only a dry run’s own staging prefix', () => {
    const clean = job(build, 'clean-staging')
    expect(clean).toMatch(/needs\.stage\.outputs\.root != ''/)
    expect(clean).toMatch(/staging\/\[0-9\]\*\/\) ;;/)
  })

  it('restores by hand through the same script, one run at a time with the build', () => {
    const restore = fs.readFileSync(RESTORE, 'utf8')
    expect(restore).toMatch(/workflow_dispatch:/)
    expect(restore).toMatch(/group: build-latest/)
    expect(build).toMatch(/group: build-latest/)
    expect(restore).toMatch(/bash scripts\/mirror-r2\.sh restore "previous\/\$TAG" latest/)
  })
})

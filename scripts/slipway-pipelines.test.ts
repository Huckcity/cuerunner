// The Slipway pipelines (.slipway/*.yaml), held to what they stand for (decisions 2026-12-06). Read as
// text, like the workflow guards beside this: the repository carries no YAML parser of its own.
// scripts/public-runners.test.ts holds where they run; this holds what they run.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (file: string): string => readFileSync(join(__dirname, '..', file), 'utf-8')
const code = (text: string): string => text.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n')
const ci = read('.slipway/ci.yaml')
const soak = read('.slipway/soak.yaml')
const pack = read('.slipway/package.yaml')
const github = (file: string): string => read(`.github/workflows/${file}`)

/** One job's lines: from its `- name:` to the next job of the same list. */
function job(text: string, name: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => new RegExp(`^(\\s*)- name: ${name}\\s*$`).test(line))
  expect(start, `job ${name}`).toBeGreaterThan(-1)
  const indent = lines[start].length - lines[start].trimStart().length
  const end = lines.findIndex(
    (line, index) => index > start && line.trim() !== '' && line.length - line.trimStart().length <= indent && !/^\s*#/.test(line)
  )
  return lines.slice(start, end === -1 ? undefined : end).join('\n')
}

const ffmpegPin = /const FFMPEG_VERSION = '([^']+)'/.exec(read('scripts/build-ffmpeg-linux.mjs'))?.[1]

describe('.slipway/ci.yaml', () => {
  it('runs every lane the pull-request CI had, on Slipway', () => {
    const names = [...ci.matchAll(/^ {2}- name: (\S+)\s*$/gm)].map((m) => m[1])
    expect(names).toEqual(
      expect.arrayContaining([
        'typecheck',
        'unit-test-linux',
        'unit-test-macos',
        'unit-test-windows',
        'electron-install',
        'e2e-linux',
        'e2e-windows',
        'integration',
        'native',
        'native-tsan'
      ])
    )
    for (const name of ['typecheck', 'unit-test-linux', 'unit-test-macos', 'unit-test-windows', 'electron-install']) {
      expect(job(ci, name), `${name} runs Node 24 and 26`).toMatch(/node: \["24", "26"\]/)
    }
  })

  it('makes no lane advisory', () => {
    expect(code(ci)).not.toMatch(/allow_failure|continue_on_error/)
  })

  it('runs for pull requests to main, on the paths ci.yml ran on, and its own', () => {
    expect(ci).toMatch(/^on:\n {2}pull_request:\n {4}branches: \[main\]/m)
    const paths = (text: string) => [...text.matchAll(/^ {6}- '([^']+)'$/gm)].map((m) => m[1])
    expect(paths(ci)).toEqual(expect.arrayContaining([...paths(github('ci.yml')), '.slipway/**']))
  })

  it('caches the FFmpeg decoder under a key that follows the pin', () => {
    expect(ffmpegPin).toBeTruthy()
    for (const file of ['ci.yaml', 'soak.yaml', 'package.yaml']) {
      const keys = [...read(`.slipway/${file}`).matchAll(/- key: (ffmpeg-decoder-\S+)/g)].map((m) => m[1])
      expect(keys.length, file).toBeGreaterThan(0)
      for (const key of keys) expect(key, file).toBe(`ffmpeg-decoder-${ffmpegPin}`)
    }
  })

  it("sends Chromium straight to SwiftShader on the NUC, whose service session has no GPU it can use", () => {
    // Without it Chromium's hardware try died at every launch and GPU cases lost their WebGL to
    // the fallback on Electron 41 and 45 alike; with it, no GPU process died (diag-gl, 6 Dec 2026).
    expect(job(ci, 'e2e-windows')).toMatch(/\n {6}CUERUNNER_E2E_GL: swiftshader\n/)
    const helpers = read('e2e/helpers.ts')
    expect(helpers).toContain("env['CUERUNNER_E2E_GL'] === 'swiftshader' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []")
    expect(helpers).toMatch(/'--ozone-platform=x11',\n {6}\.\.\.softwareGl\(\),/)
  })

  it('never hosts an ASIO driver on the NUC: hosting one plays a tone through its speakers', () => {
    const windows = job(ci, 'e2e-windows')
    expect(windows).toMatch(/asio-smoke\.mjs --report test-results\/asio-lane\.json --no-driver "/)
    expect(code(windows)).not.toMatch(/test:native:asio|test:native:device|device-smoke/)
  })
})

describe('.slipway/soak.yaml', () => {
  it('runs the same eight shards as the GitHub night', () => {
    expect(github('soak.yml')).toContain('shard: [0, 1, 2, 3, 4, 5, 6, 7]')
    expect(soak).toContain('shard: [0, 1, 2, 3, 4, 5, 6, 7]')
    expect(soak).toContain('--shards 8')
    expect(github('soak.yml')).toContain('--shards 8')
  })

  it('runs the same kill tests', () => {
    const specs = /e2e\/engine-restart\.spec\.ts e2e\/reliability\.spec\.ts e2e\/durability\.spec\.ts e2e\/device-loss\.spec\.ts/
    expect(github('soak.yml')).toMatch(specs)
    expect(soak).toMatch(specs)
  })

  it('keeps the timing-sensitive group and does not start a second nightly', () => {
    expect(soak).toContain('group: timing-sensitive')
    expect(code(soak)).not.toMatch(/^\s+schedule:/m)
  })

  it('downloads every shard report by name (a run cannot list all its artifacts)', () => {
    for (let i = 0; i < 8; i++) expect(soak).toContain(`name: soak-shard-${i}, path: artifacts`)
  })
})

describe('.slipway/package.yaml', () => {
  it('builds with the same scripts as the GitHub release jobs', () => {
    for (const script of ['npm run dist:linux', 'npm run dist:win']) {
      expect(github('build.yml')).toContain(script)
      expect(pack).toContain(script)
    }
    expect(pack.match(/node scripts\/electron-headers\.mjs/g)?.length).toBe(2)
  })

  it('keeps the packaged-MIDI check on both', () => {
    expect(pack.match(/node scripts\/verify-packaged-midi\.mjs dist/g)?.length).toBe(2)
  })

  it('checks each feed against its installer and records SHA256SUMS', () => {
    // Both Linux packages, as build.yml checks them: electron-builder lists the .deb in the feed
    // too, and a check handed the AppImage alone refuses a feed naming a file it was not given.
    expect(github('build.yml')).toContain('node scripts/feed-digests.mjs check dist/latest-linux.yml "$APPI" "$DEB"')
    expect(pack).toContain('node scripts/feed-digests.mjs check dist/latest-linux.yml "dist/$appi" "dist/$deb"')
    expect(pack).toContain('node scripts/feed-digests.mjs check dist/latest.yml')
    expect(pack).toContain('sha256sum -c SHA256SUMS')
    expect(pack).toMatch(/dist\\SHA256SUMS/)
  })

  it('builds the Windows installer that can ship: no ASIO SDK linked', () => {
    expect(job(pack, 'windows')).toContain('scripts/ci/msvc-env.ps1 -NoAsio')
  })

  it('publishes nothing: no feed, no secrets, no schedule', () => {
    expect(code(pack)).not.toMatch(/pub\.cuerunner\.app|secrets\.|R2_|CSC_|AZURE_|APPLE_|schedule:/)
  })
})

describe('.slipway/repeat.yaml', () => {
  const repeat = read('.slipway/repeat.yaml')

  it('counts every failure: no retries, on either pool', () => {
    for (const name of ['repeat-windows', 'repeat-linux']) {
      expect(job(repeat, name)).toMatch(/node scripts\/run-e2e\.js "?\$(env:)?SPEC"? "--repeat-each=\$(env:)?TIMES" --retries=0/)
    }
  })

  it('checks its inputs before anything else, and reads them from the environment', () => {
    for (const name of ['repeat-windows', 'repeat-linux']) {
      // The NUC's first step must bring Node (see the shell-executor case below); the check comes
      // straight after it, before anything is installed or built.
      const steps = job(repeat, name)
        .split('\n')
        .filter((line) => /^\s+run: /.test(line) && !line.includes('scripts/ci/setup-node'))
      expect(steps[0], name).toContain('node scripts/ci/repeat-args.mjs')
      expect(code(job(repeat, name)), name).not.toMatch(/run: .*\$\{\{\s*inputs\./)
    }
  })

  it('stays off the Mac mini, and leaves nothing running on the NUC', () => {
    expect(code(repeat)).not.toMatch(/mac-mini|macos/)
    expect(job(repeat, 'repeat-windows')).toMatch(/- name: Leave nothing running\n\s+if: always\(\)\n\s+shell: pwsh\n\s+run: pwsh -NoProfile -File scripts\/ci\/sweep\.ps1/)
  })

  it('is started by hand only', () => {
    expect(code(repeat)).not.toMatch(/schedule:|pull_request:|push:/)
  })
})

// The Mac mini and the NUC run jobs on a shell executor: no container brings Node, and nothing is
// installed system-wide, so `node`, `npm` or `npx` resolves only after scripts/ci/setup-node.* has
// put the runner's cached toolchain on PATH. repeat.yaml's first run on the NUC (16 Dec 2026) checked
// its inputs with `node` before that step and stopped at "The term 'node' is not recognized".
describe('shell-executor jobs', () => {
  const files = ['ci', 'soak', 'package', 'repeat', 'records', 'integration-vendor', 'integration-hardware']
  const jobs = files.flatMap((file) => {
    const text = read(`.slipway/${file}.yaml`)
    return text
      .split(/\n(?= {2}- name: )/)
      .filter((block) => /^ {4}runs_on: \[(windows|macos)\b/m.test(block))
      .map((block) => ({ id: `${file}: ${/- name: (\S+)/.exec(block)?.[1]}`, block }))
  })

  it('finds the jobs it holds', () => {
    expect(jobs.map((j) => j.id)).toEqual(expect.arrayContaining(['repeat: repeat-windows', 'ci: e2e-windows']))
  })

  it.each(jobs.map((j) => [j.id, j.block]))('%s brings Node before it calls node, npm or npx', (_id, block) => {
    const lines = code(block)
      .split('\n')
      .filter((line) => !/^\s*(-\s*)?(name|description|if|shell):/.test(line))
    const setup = lines.findIndex((line) => line.includes('scripts/ci/setup-node'))
    const first = lines.findIndex((line) => !line.includes('scripts/ci/setup-node') && /(^|[\s;&|(:])(node|npm|npx)\s/.test(line))
    if (first === -1) return
    expect(setup, 'a setup-node step').toBeGreaterThan(-1)
    expect(first, lines[first]).toBeGreaterThan(setup)
  })
})

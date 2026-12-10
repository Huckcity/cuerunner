// Tests for the `overrides` in package.json (#77). An override puts a version under a package that
// never asked for it, so each one is held here to three things: the reason it exists, the fact
// that it still does what that reason says, and the line it may not cross, which is what ships.
// A runtime change gets its own pull request with the update-feed tests and a signed dry run
// (#74); an override is for the tooling only.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { createRequire } from 'module'
import path from 'path'

const root = path.join(__dirname, '..')
const json = (file: string): any => JSON.parse(readFileSync(path.join(root, file), 'utf8'))
const pkg = json('package.json')
const lock = json('package-lock.json').packages as Record<string, any>

/** Why each override is there. An override with no line here, or a line with no override, fails. */
const REASONS: Record<string, string> = {
  '@electron/rebuild>node-gyp':
    'node-gyp 12 extracts the Electron header tarball with tar 7 while it downloads, before the ' +
    'checksum is read; 13.2 extracts with tar 8. @electron/rebuild 4.2.1 still asks for ^12.2.0.'
}

/** Every override as `parent>child` (or `child` when it applies everywhere). */
function overrides(tree: Record<string, any>, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([name, value]) =>
    typeof value === 'string' ? [prefix + name] : overrides(value, `${prefix}${name}>`)
  )
}

/** Where Node would find `name` from the lockfile entry at `from`, walking up as require does. */
function resolveIn(from: string, name: string): string | undefined {
  let base = from
  for (;;) {
    const candidate = base ? `${base}/node_modules/${name}` : `node_modules/${name}`
    if (lock[candidate]) return candidate
    if (!base) return undefined
    const up = base.lastIndexOf('/node_modules/')
    base = up === -1 ? '' : base.slice(0, up)
  }
}

/** The lockfile entries the app ships: its dependencies and everything they pull in. */
function shipped(): Set<string> {
  const seen = new Set<string>()
  const names = (entry: any): string[] =>
    Object.keys({ ...entry.dependencies, ...entry.optionalDependencies, ...entry.peerDependencies })
  const queue: Array<[string, string]> = names({ ...lock[''], peerDependencies: {} }).map(n => ['', n])
  while (queue.length > 0) {
    const [from, name] = queue.pop()!
    const at = resolveIn(from, name)
    if (!at || seen.has(at)) continue
    seen.add(at)
    for (const next of names(lock[at])) queue.push([at, next])
  }
  return seen
}

describe('package.json overrides', () => {
  it('each have a reason, and every reason has its override', () => {
    expect(overrides(pkg.overrides ?? {}).sort()).toEqual(Object.keys(REASONS).sort())
  })

  it('never reach what the app ships', () => {
    const ships = shipped()
    // The closure is real: the updater and the OSC stack are in it, the packager is not.
    expect(ships.has('node_modules/electron-updater')).toBe(true)
    expect(ships.has('node_modules/node-osc')).toBe(true)
    expect(ships.has('node_modules/electron-builder')).toBe(false)
    for (const key of overrides(pkg.overrides ?? {})) {
      for (const name of key.split('>')) {
        const at = resolveIn('', name)
        expect(at && ships.has(at), `${name} is shipped, so ${key} needs its own runtime pull request`).toBeFalsy()
      }
    }
  })
})

describe('node-gyp under @electron/rebuild', () => {
  const rebuildDir = path.join(root, 'node_modules/@electron/rebuild')
  const fromRebuild = createRequire(path.join(rebuildDir, 'package.json'))

  it('is still needed: @electron/rebuild has not moved past node-gyp 12 on its own', () => {
    const asked = json('node_modules/@electron/rebuild/package.json').dependencies['node-gyp']
    expect(asked, 'once @electron/rebuild asks for node-gyp 13.2 or later, drop the override and its reason').toMatch(/^\^12\./)
  })

  it('is the node-gyp the header fetch runs, so the headers land for the version that builds', () => {
    // scripts/electron-headers.mjs runs node_modules/node-gyp; the rebuild imports `node-gyp`.
    expect(fromRebuild.resolve('node-gyp/package.json')).toBe(path.join(root, 'node_modules/node-gyp/package.json'))
    expect(json('node_modules/node-gyp/package.json').version).toMatch(/^13\.(?:[2-9]|\d{2,})\./)
  })

  it('extracts with tar 8 or later', () => {
    const fromGyp = createRequire(fromRebuild.resolve('node-gyp/package.json'))
    const tar = JSON.parse(readFileSync(fromGyp.resolve('tar/package.json'), 'utf8')).version as string
    expect(Number(tar.split('.')[0])).toBeGreaterThanOrEqual(8)
  })
})

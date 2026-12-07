#!/usr/bin/env node
// Builds `midi` for the Electron the app ships and loads it inside that Electron, so a pull
// request finds out what only the release build used to.
//
//   node scripts/electron-headers.mjs && node scripts/midi-in-electron.mjs
//
// `midi` is the app's one native addon. `npm ci` builds it for the Node that runs npm, and the
// e2e lanes launch Electron on that build, where `require('midi')` fails and the app falls back
// to "MIDI unavailable" without a test noticing. Only the packager rebuilds it for Electron, and
// only build.yml packages. So moving to Electron 45 broke the release twice with every PR lane
// green: node-abi 4.29.0 had no ABI for 45.6.1, and nan 2.26.2 does not compile against its V8.
//
// This is the packager's own path, in the electron-install lane: @electron/rebuild, sequential
// (electron-builder's mode, building from the headers electron-headers.mjs fetched), then a
// `require` of the result inside Electron run as Node. The ABI Electron reports must be the one
// node-abi gave the rebuild, or the addon was built for something else.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(resolve(root, 'package.json'))

/** The rebuild's arguments: only `midi`, rebuilt even if a build is there, in sequential mode. */
export function rebuildArgs(version) {
  return ['--version', version, '--only', 'midi', '--force', '--sequential', '--module-dir', '.']
}

/** What Electron, run as Node, is asked to do: load the addon and say what it loaded. */
export const LOAD_PROBE = [
  "const m = require('midi')",
  "if (typeof m.Input !== 'function' || typeof m.Output !== 'function') throw new Error('midi has no Input/Output')",
  'console.log(JSON.stringify({ electron: process.versions.electron, modules: process.versions.modules }))'
].join('; ')

/**
 * Checks what Electron reported against what the rebuild was asked for.
 *
 * @param {string} stdout - the probe's output
 * @param {{ version: string, abi: string }} want
 * @returns {string | null} what is wrong, or null
 */
export function judgeLoad(stdout, want) {
  const line = stdout.trim().split('\n').pop() ?? ''
  let seen
  try { seen = JSON.parse(line) } catch { return `the probe printed no report: ${JSON.stringify(stdout.slice(-200))}` }
  if (seen.electron !== want.version) return `the probe ran in Electron ${seen.electron}, not ${want.version}`
  if (seen.modules !== want.abi) return `Electron ${want.version} reports ABI ${seen.modules}; node-abi gave the rebuild ${want.abi}`
  return null
}

function main() {
  const version = JSON.parse(readFileSync(resolve(root, 'node_modules/electron/package.json'), 'utf8')).version
  // The node-abi the rebuilder resolves, which is the one the packager's rebuild asks.
  const fromRebuild = createRequire(require.resolve('@electron/rebuild'))
  const abi = fromRebuild('node-abi').getAbi(version, 'electron')
  const cli = resolve(root, 'node_modules/@electron/rebuild/lib/cli.js')
  console.log(`rebuilding midi for Electron ${version} (ABI ${abi})`)
  const built = spawnSync(process.execPath, [cli, ...rebuildArgs(version)], { cwd: root, stdio: 'inherit' })
  if (built.status !== 0) throw new Error(`@electron/rebuild could not build midi for Electron ${version}`)

  const electron = require('electron')
  const loaded = spawnSync(electron, ['-e', LOAD_PROBE], {
    cwd: root,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8'
  })
  if (loaded.status !== 0) throw new Error(`midi did not load in Electron ${version}: ${(loaded.stderr || '').trim()}`)
  const wrong = judgeLoad(loaded.stdout, { version, abi })
  if (wrong) throw new Error(wrong)
  console.log(`midi loads in Electron ${version} (ABI ${abi})`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(`::error::${error.message}`)
    process.exit(1)
  }
}

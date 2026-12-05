#!/usr/bin/env node
// The Electron headers a packaging job needs, fetched before the packager asks for them.
//
// electron-builder rebuilds `midi` against Electron through @electron/rebuild, which runs
// node-gyp, which downloads Electron's headers on its first use with a 10 s connect timeout and
// no retry. One slow connection from a hosted runner fails the whole release (#41: build-windows,
// `UND_ERR_CONNECT_TIMEOUT`, then `node-gyp failed to rebuild`). Fetched here first, with
// retries, into the directory @electron/rebuild builds from, the packager finds them in place
// and makes no request of its own.
//
//   node scripts/electron-headers.mjs [--attempts N]
//
// The directory and the URL are @electron/rebuild's own: `~/.electron-gyp` (its devDir in the
// sequential mode electron-builder uses) and https://www.electronjs.org/headers. The version
// is the installed Electron's, which is the one the packager builds for.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HEADER_URL = 'https://www.electronjs.org/headers'
export const DEV_DIR = resolve(homedir(), '.electron-gyp')

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** node-gyp's arguments for one fetch: the same target, URL and directory the rebuild uses. */
export function installArgs(version, arch, devDir = DEV_DIR) {
  return ['install', `--target=${version}`, `--arch=${arch}`, `--dist-url=${HEADER_URL}`, `--devdir=${devDir}`]
}

/**
 * Runs `attempt` until it succeeds or `attempts` have failed, waiting `delayMs * n` before try n+1.
 * Returns the attempt number that succeeded; throws once every attempt has failed.
 */
export async function withRetries(attempt, { attempts = 4, delayMs = 5000, sleep = ms => new Promise(r => setTimeout(r, ms)), log = console.log } = {}) {
  for (let n = 1; n <= attempts; n += 1) {
    if (attempt(n)) return n
    if (n < attempts) {
      log(`::warning::fetching the Electron headers failed (attempt ${n} of ${attempts}); trying again`)
      await sleep(delayMs * n)
    }
  }
  throw new Error(`the Electron headers could not be fetched in ${attempts} attempts`)
}

async function main(argv) {
  const at = argv.indexOf('--attempts')
  const attempts = at === -1 ? 4 : Number(argv[at + 1])
  if (!Number.isInteger(attempts) || attempts < 1) throw new Error('--attempts takes a whole number above zero')
  const version = JSON.parse(readFileSync(resolve(root, 'node_modules/electron/package.json'), 'utf8')).version
  const gyp = resolve(root, 'node_modules/node-gyp/bin/node-gyp.js')
  const args = installArgs(version, process.arch)
  console.log(`fetching the Electron ${version} headers into ${DEV_DIR}`)
  const n = await withRetries(() => spawnSync(process.execPath, [gyp, ...args], { stdio: 'inherit' }).status === 0, { attempts })
  console.log(`the Electron ${version} headers are in place (attempt ${n})`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(`::error::${error.message}`)
    process.exit(1)
  })
}

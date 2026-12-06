// The engine is spawned from Electron's main and must keep nothing of main's by accident: while it
// held one end of a renderer's IPC channel, a renderer that died was never seen to die (#51 on
// Linux and macOS, #53 on Windows, where it was a Mojo pipe inherited during a renderer's launch).
// native/audio/tests/inherited-fds.mjs proves it on each platform; these hold that it runs on each
// platform, and that the engine does it before anything else.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const root = path.join(__dirname, '..')
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8')

describe('where inherited-fds.mjs runs', () => {
  it('runs in test:native, which the Linux native lane runs', () => {
    expect(JSON.parse(read('package.json')).scripts['test:native']).toContain('node native/audio/tests/inherited-fds.mjs')
  })

  /** The steps between a lane's `The engine keeps nothing it inherited` and its `E2E tests`. */
  const before = (lane: string): string => {
    const step = lane.indexOf('- name: The engine keeps nothing it inherited')
    const suite = lane.indexOf('- name: E2E tests')
    expect(step, 'the step is in the lane').toBeGreaterThan(-1)
    expect(suite, 'and comes before the suite').toBeGreaterThan(step)
    return lane.slice(step, suite)
  }
  const builds = (body: string): void => {
    expect(body.indexOf('node scripts/ensure-native.mjs')).toBeGreaterThan(-1)
    expect(body.indexOf('node scripts/ensure-native.mjs')).toBeLessThan(body.indexOf('node native/audio/tests/inherited-fds.mjs'))
  }

  // The Windows e2e lane is Slipway's, on the NUC; the macOS one stays on GitHub's hosted Mac
  // (decisions 2026-12-06).
  it('runs on the Windows e2e lane, with MSVC set up, before the suite', () => {
    const ci = read('.slipway/ci.yaml')
    const start = ci.indexOf('\n  - name: e2e-windows\n')
    expect(start).toBeGreaterThan(-1)
    const next = ci.indexOf('\n  - name: ', start + 1)
    const lane = ci.slice(start, next < 0 ? undefined : next)
    expect(lane.indexOf('- name: The engine keeps nothing it inherited')).toBeGreaterThan(lane.indexOf('scripts/ci/msvc-env.ps1'))
    builds(before(lane))
  })

  it('runs on the macOS e2e lane before the suite', () => {
    const ci = read('.github/workflows/ci.yml')
    const start = ci.indexOf('\n  e2e:\n')
    expect(start).toBeGreaterThan(-1)
    const next = ci.slice(start + 1).search(/\n {2}[a-z0-9-]+:\n/)
    const lane = next < 0 ? ci.slice(start) : ci.slice(start, start + 1 + next)
    expect(lane).toContain('runs-on: [macos-15]')
    const body = before(lane)
    expect(body).toContain('shell: bash')
    builds(body)
  })

  it('tests Windows rather than skipping it, behind a handle that cannot be asked about', () => {
    const test = read('native/audio/tests/inherited-fds.mjs')
    expect(test).toContain("if (process.platform === 'win32') process.exit(process.argv.includes('--windows-child') ? await windowsCase() : await windowsParent())")
    expect(test).not.toMatch(/win32[^\n]*\n[^\n]*skipped/)
    // The child's stdin is a synchronous pipe end with a read in progress, as main's was (#53).
    expect(test).toContain("stdio: ['pipe', 'pipe', 'inherit']")
    expect(test).toContain(`new Worker("require('node:fs').readSync(0, Buffer.alloc(1))", { eval: true })`)
  })
})

describe('the engine at startup', () => {
  const main = read('native/audio/src/main.cpp')
  const entry = main.slice(main.indexOf('int main(int argc, char** argv) {'))

  it('lets go of what it inherited before anything else, on every platform', () => {
    expect(entry).toMatch(/^int main\(int argc, char\*\* argv\) \{\n#ifndef _WIN32\n[^\n]*\n {2}closeInheritedDescriptors\(\);\n#else\n[^\n]*\n {2}closeInheritedMojoPipes\(\);\n#endif\n/)
  })

  it('closes Mojo pipes only on Windows, by name', () => {
    expect(main).toContain('return name.find(L"\\\\mojo.") != std::wstring_view::npos;')
    expect(main).toMatch(/return isMojoPipeName\(std::wstring_view\(info->FileName, [^\n]*\)\);/)
  })

  it('asks only about what it inherited, and never waits on a handle that does not answer', () => {
    const scan = main.slice(main.indexOf('void closeInheritedMojoPipes() {'))
    const body = scan.slice(0, scan.indexOf('\n}\n'))
    expect(body).toContain('if (!(flags & HANDLE_FLAG_INHERIT)) continue;')
    expect(body).toContain('if (handle == stdio[0] || handle == stdio[1] || handle == stdio[2]) continue;')
    // Each question on a thread of its own, given 250 ms; only the scan closes, and only on a
    // timely yes.
    expect(body).toContain('const bool mojo = isMojoPipe(handle);')
    expect(body).toMatch(/wait_for\(hold, std::chrono::milliseconds\(250\), \[&\] \{ return answer->given; \}\) &&\s+answer->mojo\) \{\s+CloseHandle\(handle\);/)
    expect(body.match(/CloseHandle\(/g)).toHaveLength(1)
  })
})

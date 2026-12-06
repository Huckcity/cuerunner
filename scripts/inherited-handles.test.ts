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

  it('runs on the Windows and macOS e2e lanes, after the engine is built and before the suite', () => {
    const ci = read('.github/workflows/ci.yml')
    const lane = ci.slice(ci.indexOf('\n  e2e:'))
    const step = lane.indexOf('- name: The engine keeps nothing it inherited')
    const suite = lane.indexOf('- name: E2E tests')
    expect(step).toBeGreaterThan(lane.indexOf('- name: Set up MSVC'))
    expect(suite).toBeGreaterThan(step)
    const body = lane.slice(step, suite)
    expect(body).toContain("if: runner.os != 'Linux'")
    expect(body).toContain('shell: bash')
    expect(body.indexOf('node scripts/ensure-native.mjs')).toBeLessThan(body.indexOf('node native/audio/tests/inherited-fds.mjs'))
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

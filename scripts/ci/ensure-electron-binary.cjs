// Make sure Electron's binary arrived after `npm ci`, and fetch it again if it did not.
//
// `package.json` already approves Electron's install script for npm 12 (`allowScripts`, which npm 11
// ignores), so this is not the install-scripts gate. It is order: npm runs a dependency's install
// scripts before the root postinstall, so on Node 26 Electron's own postinstall extracts its zip
// *before* `scripts/postinstall.js` has patched fd-slicer, and that extraction stalls in silence (see
// patch-fd-slicer.js: no error, no non-zero exit, a partial `dist`, no `path.txt`). The root
// postinstall patches fd-slicer and re-runs the extraction; this guards that outcome. Bounded retry
// for the network, and the job fails if the binary truly cannot be had rather than letting one test
// file report it. The `electron-install` lane covers the same install on a clean tree.
//
//   node scripts/ci/ensure-electron-binary.cjs
const { execFileSync } = require('node:child_process')

const works = () => {
  try {
    execFileSync(process.execPath, ['-e', "require('electron')"], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

if (works()) {
  console.log("Electron's binary is already in place")
} else {
  let arrived = false
  for (let attempt = 1; attempt <= 3 && !arrived; attempt++) {
    try {
      execFileSync(process.execPath, ['node_modules/electron/install.js'], { stdio: 'inherit' })
    } catch (error) {
      console.log(`attempt ${attempt} did not finish: ${error.message}`)
    }
    if (works()) {
      console.log(`Electron's binary arrived on attempt ${attempt}`)
      arrived = true
    }
  }
  if (!arrived) {
    console.error("Electron's binary could not be downloaded")
    process.exitCode = 1
  }
}

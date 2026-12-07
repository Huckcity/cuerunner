// The OSC port is the show's alone. A port another program holds (even one that shares with
// address reuse, as QLab's listener does) is refused and said in Remote control's set-up, on
// its Settings row, on the Activity page and in the log, and a port this show holds cannot be
// joined by such a program.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { createSocket, type Socket } from 'node:dgram'
import { closeApp, launchApp } from './helpers'
import {
  closeSheet, logLine, openActivity, openSetup, oscPortOfItsOwn, settingsRow, typeWord
} from './window'

let app: ElectronApplication
let page: Page
const held: Socket[] = []

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  for (const socket of held.splice(0)) socket.close()
  await closeApp(app)
})

/** Binds a port the way a listener that shares ports does, and answers whether it got it. */
function bindSharing(port: number): Promise<{ socket: Socket; error: string | null }> {
  const socket = createSocket({ type: 'udp4', reuseAddr: true })
  held.push(socket)
  return new Promise(resolve => {
    socket.once('error', error => resolve({ socket, error: (error as NodeJS.ErrnoException).code ?? error.message }))
    socket.once('listening', () => resolve({ socket, error: null }))
    socket.bind(port, '0.0.0.0')
  })
}

test('a port another program shares is refused, and the set-up, Activity and the log say why', async () => {
  // Bound with reuse, the way QLab and other listeners do: the case the old listener joined in silence.
  const { socket, error } = await bindSharing(0)
  expect(error).toBeNull()
  const port = socket.address().port

  const remote = await openSetup(page, 'Remote control')
  const standing = remote.locator('.rd-st-standing')
  const said = remote.locator('.rd-row').filter({ hasText: 'Other gear sends OSC to' })
  await typeWord(said.locator('.rd-tok').last(), port)

  // Said as two sentences an operator can act on; the system's code for it is the log's.
  await expect(standing).toHaveAttribute('data-level', 'look')
  await expect(standing).toContainText('Having trouble.')
  await expect(standing).toContainText(
    `Port ${port} is in use by another program (QLab, another Cuerunner, a bridge). ` +
    'This show cannot hear OSC there until it is let go or the port is changed.'
  )
  await closeSheet(remote)
  // The same on the row the set-up was opened from, without opening anything.
  await expect(settingsRow(page, 'Remote control')).toContainText('Remote control is having trouble.')
  await expect(settingsRow(page, 'Remote control')).toContainText(`Port ${port} is in use by another program`)

  await openActivity(page)
  // It needs a look, and is offered again from where it is said.
  const trouble = page.locator('.rd-page[data-page="activity"] .rd-row').filter({ hasText: 'Remote control (OSC) is having trouble.' })
  await expect(trouble).toContainText(`Port ${port} is in use by another program`)
  await expect(trouble.getByRole('button', { name: 'Try again' })).toBeVisible()
  // The log keeps the platform's own code for a port held by another socket: EADDRINUSE, or
  // WSAEACCES on Windows. The sentence before it is the same either way.
  await expect(logLine(page, new RegExp(
    `port ${port} is in use by another program \\(QLab, another Cuerunner, a bridge\\) — ` +
    'this show cannot hear OSC there until it is let go or the port is changed \\((EADDRINUSE|EACCES)\\)'
  )).first()).toBeVisible()

  // The other program lets go, and trying again from here is all it takes.
  socket.close()
  held.splice(held.indexOf(socket), 1)
  await trouble.getByRole('button', { name: 'Try again' }).click()
  await expect(trouble).toHaveCount(0)
  await expect(page.locator('.rd-page[data-page="activity"] .rd-row').filter({ hasText: /^Remote control \(OSC\)/ }))
    .toHaveText(`Remote control (OSC)Listening on port ${port}.`)
})

test('a port this show holds cannot be joined by a program that shares ports', async () => {
  const port = await oscPortOfItsOwn(page)
  const { error } = await bindSharing(port)
  // Refused: EADDRINUSE, or on Windows WSAEACCES, which is what a bind with SO_REUSEADDR gets
  // on a port held with SO_EXCLUSIVEADDRUSE.
  expect(error).toBe(process.platform === 'win32' ? 'EACCES' : 'EADDRINUSE')
  // And this show is still the one listening on it.
  const remote = await openSetup(page, 'Remote control')
  await expect(remote.locator('.rd-st-standing')).toHaveAttribute('data-level', 'ok')
  await expect(remote.locator('.rd-st-standing')).toContainText(`listening on port ${port}`)
  await closeSheet(remote)
  await expect(settingsRow(page, 'Remote control')).toContainText(`Remote control is on, listening on port ${port}`)
})

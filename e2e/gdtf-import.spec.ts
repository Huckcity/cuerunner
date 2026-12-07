// A GDTF fixture type, imported through the real window and the real main process: the file is
// a zip written here by hand — a description and a model beside it, no downloaded fixture — and
// the file input behind "A kind that is not here" is handed it, the way an operator's pick
// arrives. Main reads the archive and the XML; the window makes the kind the one about to be
// added and says what the file had to say, the light is added, and its slider says which of a
// channel's functions a value is in. A file that is not GDTF is refused with a sentence.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import { writeZip } from '../src/main/workspace/zip'
import { goToPage, openWord, typeWord, word, wordEditor } from './window'

let app: ElectronApplication
let page: Page
let root: string

const DESCRIPTION = [
  '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
  '<GDTF DataVersion="1.2">',
  '  <FixtureType Name="Spot" ShortName="SP" LongName="Suite Spot 300" Manufacturer="Suite Lights" FixtureTypeID="5A2C1F1E-0000-4000-8000-000000000002">',
  '    <AttributeDefinitions><Attributes>',
  '      <Attribute Name="Dimmer" Pretty="Dim"/>',
  '      <Attribute Name="Shutter1" Pretty="Shutter"/>',
  '      <Attribute Name="Pan" Pretty="Pan"/>',
  '    </Attributes></AttributeDefinitions>',
  '    <DMXModes>',
  '      <DMXMode Name="Standard" Geometry="Base"><DMXChannels>',
  '        <DMXChannel DMXBreak="1" Offset="1,2" Geometry="Yoke" InitialFunction="Yoke_Pan.Pan.Pan 1">',
  '          <LogicalChannel Attribute="Pan"><ChannelFunction Name="Pan 1" Attribute="Pan" DMXFrom="0/1" Default="32768/2"/></LogicalChannel>',
  '        </DMXChannel>',
  '        <DMXChannel DMXBreak="1" Offset="3" Geometry="Beam" InitialFunction="Beam_Shutter1.Shutter1.Open">',
  '          <LogicalChannel Attribute="Shutter1">',
  '            <ChannelFunction Name="Closed" Attribute="Shutter1" DMXFrom="0/1" Default="0/1"/>',
  '            <ChannelFunction Name="Open" Attribute="Shutter1" DMXFrom="32/1" Default="32/1"/>',
  '            <ChannelFunction Name="Strobe" Attribute="Shutter1" DMXFrom="64/1" Default="64/1"/>',
  '          </LogicalChannel>',
  '        </DMXChannel>',
  '        <DMXChannel DMXBreak="1" Offset="4,5,6" Geometry="Beam">',
  '          <LogicalChannel Attribute="Dimmer"><ChannelFunction Name="Dimmer 1" Attribute="Dimmer" DMXFrom="0/3" Default="0/3"/></LogicalChannel>',
  '        </DMXChannel>',
  '      </DMXChannels></DMXMode>',
  '    </DMXModes>',
  '  </FixtureType>',
  '</GDTF>'
].join('\n')

/** The sentence that adds lights: "Add 4 colour (RGB) lights called Par, from address 1." */
function adding(page: Page): Locator {
  return page.locator('.rd-page[data-page="lights"] .rd-lx-add')
}

/** The kinds of light the sentence offers, with its kind word open. */
function kinds(page: Page): Locator {
  return wordEditor(page).locator('.rd-lx-kind')
}

/**
 * Opens the place a kind that is not in the list comes from, and gives back the input its
 * "GDTF" press opens the file dialog of. `kind` is the kind the sentence names now.
 */
async function openNewKind(page: Page, kind: string): Promise<Locator> {
  const editor = await openWord(word(adding(page), kind))
  await editor.getByRole('button', { name: 'A kind that is not here' }).click()
  await expect(adding(page).locator('.rd-lx-newkind')).toBeVisible()
  return adding(page).locator('input[aria-label="GDTF file"]')
}

test.beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'feat-ship-gdtf-e2e-'))
  ;({ app, page } = await launchApp())
  await goToPage(page, 'Lights')
})

test.afterEach(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

test('imports a GDTF file, adds a light of that kind, and its slider names a channel’s functions', async () => {
  const file = path.join(root, 'Suite Lights@Suite Spot 300.gdtf')
  await writeZip(file, [
    { name: 'models/3ds/Base.3ds', data: Buffer.alloc(4096, 3) },
    { name: 'description.xml', data: Buffer.from(DESCRIPTION) }
  ])
  await (await openNewKind(page, 'colour (RGB)')).setInputFiles(file)

  // The kind just read is the one about to be added, and what the file had to say stands beside it.
  await expect(adding(page).locator('.rd-lx-newkind')).toHaveCount(0)
  await expect(adding(page).locator('> .rd-say')).toHaveText(/^Add 4 Suite Lights Suite Spot 300 lights called Par, from address 1\b/)
  await expect(adding(page).locator('.rd-lx-add-note[role="status"]')).toHaveText(
    'Dim in Standard is 24-bit: its two most significant bytes are driven and the rest held at zero.'
  )
  // It is in the list of kinds from now on, as one of the show's own: it can be forgotten.
  await openWord(word(adding(page), 'Suite Lights Suite Spot 300'))
  const imported = kinds(page).filter({ hasText: 'Suite Lights Suite Spot 300' })
  await expect(imported).toHaveCount(1)
  await expect(imported.getByRole('button', { name: 'Forget Suite Lights Suite Spot 300' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)

  // One of them, six addresses wide.
  await typeWord(word(adding(page), '4'), 1)
  await typeWord(word(adding(page), 'Par'), 'Spot')
  await adding(page).locator('button.rd-btn-main', { hasText: /^Add$/ }).click()
  const lights = page.locator('.rd-page[data-page="lights"]')
  const spot = lights.locator('.rd-lx-light').filter({ has: page.locator('.rd-lx-name', { hasText: /^Spot$/ }) })
  await expect(spot).toHaveAttribute('aria-pressed', 'true')
  await lights.locator('.rd-lx-who').click()
  await expect(lights.locator('.rd-lx-fact .rd-say')).toHaveText(/^Spot is a Suite Lights Suite Spot 300 light at addresses 1 to 6\b/)

  // The slider reads what is going out, and says which of the channel's functions that is. Nothing
  // has set the shutter yet, so 0 is on the wire and the file calls that Closed. (The classic
  // fader read the channel's resting value from the file here, Open, while the wire carried 0.)
  const shutter = lights.locator('.rd-lx-channel').filter({ has: page.locator('span', { hasText: /^Shutter$/ }) })
  const slider = shutter.getByRole('slider', { name: 'Shutter' })
  const slide = (value: number): Promise<void> => slider.evaluate((input, next) => {
    const element = input as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, String(next))
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  await expect(shutter.locator('output')).toHaveText('Closed')
  await slide(0.2)
  await expect(shutter.locator('output')).toHaveText('Open')
  await slide(0.9)
  await expect(shutter.locator('output')).toHaveText('Strobe')
  // A channel with one function has nothing to name: it reads as how far it is.
  await expect(lights.locator('.rd-lx-channel').filter({ has: page.locator('span', { hasText: /^Pan$/ }) }).locator('output')).toHaveText(/^\d+%$/)
})

test('refuses a file that is not GDTF, and adds nothing', async () => {
  const file = path.join(root, 'not-a-fixture.gdtf')
  fs.writeFileSync(file, 'this is not a zip')
  await openWord(word(adding(page), 'colour (RGB)'))
  const before = await kinds(page).count()
  expect(before).toBeGreaterThan(0)

  await (await openNewKind(page, 'colour (RGB)')).setInputFiles(file)

  // Said where the file was chosen, and the sentence still names the kind it did.
  const newKind = adding(page).locator('.rd-lx-newkind')
  await expect(newKind.getByRole('alert')).toHaveText('not-a-fixture.gdtf: that file is not a zip archive, so it is not a GDTF file')
  await expect(adding(page).locator('.rd-say').first()).toHaveText(/^Add 4 colour \(RGB\) lights called Par\b/)
  await newKind.getByRole('button', { name: 'Close', exact: true }).click()
  await openWord(word(adding(page), 'colour (RGB)'))
  await expect(kinds(page)).toHaveCount(before)
})

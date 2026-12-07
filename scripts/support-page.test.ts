// The support page, held to the two sources it rests on: the one published address, and the
// window's own words for the problem report. Every label is read back out of the file that draws
// it — the file menu's item out of `FILE_MENU` in `src/shared/fileMenu.ts`, the one list the window
// and the menu bar both draw, the Settings page's link out of `ui/Settings.tsx`, the sheet's
// buttons out of `ui/FileSheets.tsx` — so the page cannot send
// anyone looking for a control that has moved. `scripts/report-address.test.ts` holds the same
// words to the same sources one by one; this one holds that the rendered page prints them.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// @ts-ignore — js file, no type declarations
import { REPORT_BUTTONS, REPORT_ITEM, REPORT_LINK, SUPPORT } from '../website/docs/support.mjs'
// @ts-ignore — js file, no type declarations
import { ORDER_EMAIL } from '../website/docs/contact.mjs'
// @ts-ignore — js file, no type declarations
import { NAV, renderPage } from '../website/build-docs.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file: string): string => fs.readFileSync(path.join(root, file), 'utf-8')

const page = SUPPORT.find((entry: { path: string }) => entry.path === 'support.html')
if (page === undefined) throw new Error('website/docs/support.mjs no longer declares support.html')
const rendered: string = renderPage(page)

describe('the support page', () => {
  it('is in the navigation', () => {
    expect(NAV.map(([href]: string[]) => href)).toContain('support.html')
  })

  it('publishes one address, and it is the declared one', () => {
    const addresses = new Set(rendered.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? [])
    expect([...addresses]).toEqual([ORDER_EMAIL])
  })

  it('sends a bug to the public tracker', () => {
    expect(rendered).toContain('https://github.com/Huckcity/cuerunner/issues')
  })

  it("names the report by the window's own words", () => {
    expect(read('src/shared/fileMenu.ts')).toContain(`{ action: 'report-problem', label: '${REPORT_ITEM}' }`)
    // The list's word is the window's only while the window draws it.
    expect(read('src/renderer/src/ui/Shell.tsx')).toContain('<span>{entry.label}</span>')
    expect(read('src/renderer/src/ui/Settings.tsx')).toContain(`>${REPORT_LINK}</button>`)
    const sheet = read('src/renderer/src/ui/FileSheets.tsx')
    for (const button of REPORT_BUTTONS) expect(sheet).toContain(`${button}</button>`)
    // And the page prints each of them: a word declared and not printed holds nothing.
    for (const word of [REPORT_LINK, ...REPORT_BUTTONS]) expect(rendered).toContain(`<strong>${word}</strong>`)
    expect(rendered).toContain(`<strong>File → ${REPORT_ITEM}</strong>`)
  })

  it('sells nothing', () => {
    const words = rendered.replace(/<[^>]+>/g, ' ')
    expect(words).not.toMatch(/\b(Cuerunner Pro|licen[cs]e key|refund|trial|renewal|invoice)\b/i)
  })
})

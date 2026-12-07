// A problem report is addressed from the app, and the support page names an address and the
// controls too. They are the same address and the same words, or a report goes to an inbox
// nobody reads and a reader is sent looking for a button that has moved.
//
// The item's word is the one `FILE_MENU` in `src/shared/fileMenu.ts` gives it: the window's file
// menu and the menu bar both draw that list, so there is one word to hold the page to. That the
// window does draw it is read out of `src/renderer/src/ui/Shell.tsx` as text, because a React
// component is not something this guard can import; so are the three buttons, out of the report
// sheet in `src/renderer/src/ui/FileSheets.tsx`, each found by the `data-action` the sheet gives
// it. The buttons are held both ways: the page names every button the sheet draws, and no other.
//
// What it cannot see: that pressing the item opens the sheet, and what a button does when it is
// pressed. `e2e/report-problem.spec.ts` presses them.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SUPPORT_ADDRESS } from '../src/shared/support'
import { FILE_MENU, type FileMenuEntry } from '../src/shared/fileMenu'
import { ORDER_EMAIL } from '../website/docs/contact.mjs'
import { REPORT_BUTTONS, REPORT_ITEM, REPORT_LINK } from '../website/docs/support.mjs'

/** The file the window's file menu is drawn in, from the shared list. */
const SHELL = 'src/renderer/src/ui/Shell.tsx'
/** The file the report sheet is drawn in. */
const SHEETS = 'src/renderer/src/ui/FileSheets.tsx'
/** The file the Settings page, and its own way in to the report, are in. */
const SETTINGS = 'src/renderer/src/ui/Settings.tsx'

/** The word the one list gives an item of the File menu, or undefined when the list has no such item. */
function menuLabel(menu: FileMenuEntry[], action: string): string | undefined {
  return menu.flatMap(entry => (entry !== 'separator' && entry.action === action ? [entry.label] : []))[0]
}

/**
 * Whether the window draws an item of its file menu in the list's own word. The list's word is
 * what an operator reads only while it does: a window that words the items itself is refused.
 */
function drawsTheList(shell: string): true {
  if (!/\bMENU\.map\([\s\S]*?<span>\{entry\.label\}<\/span>/.test(shell)) {
    throw new Error(`${SHELL} no longer draws its file menu's items as \`<span>{entry.label}</span>\`: the page's word for the item is held to the shared list, which is the window's word only while the window draws it`)
  }
  return true
}

/** The report sheet's buttons as it draws them: the words of each button carrying a `report-` action. */
function reportButtons(sheets: string): string[] {
  // A button's own attributes carry `>` (`onClick={() => …}`), so the tag is read to the end of
  // its line's markup rather than to the first `>`: the words are what sits against `</button>`.
  return [...sheets.matchAll(/<button\b[^\n]*?data-action="report-[\w-]+"[^\n]*?>(?:<Ico[^>]*\/>)?([^<>{}]+)<\/button>/g)].map(found => found[1].trim())
}

describe('the report the support page describes', () => {
  it('is addressed to the address the support page publishes', () => {
    expect(SUPPORT_ADDRESS).toBe(ORDER_EMAIL)
  })

  it('opens from the item of the file menu the page names, in the words the window draws', () => {
    // One list, one word: the window draws it, and so does the menu bar.
    expect(menuLabel(FILE_MENU, 'report-problem')).toBe(REPORT_ITEM)
    expect(drawsTheList(readFileSync(SHELL, 'utf8'))).toBe(true)
  })

  it('opens from the Settings page by the link the page names', () => {
    const settings = readFileSync(SETTINGS, 'utf8')
    expect(settings, `${SETTINGS} has no "${REPORT_LINK}" button that opens the report`).toMatch(
      new RegExp(`<button[^>]*onClick=\\{openReport\\}[^>]*>\\s*${REPORT_LINK}\\s*</button>`)
    )
  })

  it('is left by the three buttons the page names, as the sheet draws them', () => {
    const drawn = reportButtons(readFileSync(SHEETS, 'utf8'))
    expect(drawn).toHaveLength(3)
    expect([...drawn].sort()).toEqual([...(REPORT_BUTTONS as string[])].sort())
  })

  it('reads a renamed item and a renamed button as what they are', () => {
    // The readers are what hold the page: handed a source that says something else, they say so.
    expect(menuLabel([{ action: 'report-problem', label: 'Tell us…' }], 'report-problem')).toBe('Tell us…')
    expect(menuLabel(['separator', { action: 'save', label: 'Save' }], 'report-problem')).toBeUndefined()
    // A window that goes back to wording the items itself is one the list no longer speaks for.
    expect(drawsTheList('{MENU.map((entry, index) => <button><span>{entry.label}</span></button>)}')).toBe(true)
    expect(() => drawsTheList('{MENU.map((entry, index) => <button><span>{LABELS[entry.action] ?? entry.label}</span></button>)}')).toThrow("no longer draws its file menu's items")
    expect(reportButtons('<button className="rd-btn" data-action="report-copy" onClick={copy}><Ico name="copy" />Duplicate</button>')).toEqual(['Duplicate'])
  })
})

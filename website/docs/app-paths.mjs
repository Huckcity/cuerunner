// The window's own places, as the served pages name them.
//
// The site sends readers to places in the window: an item of the File menu, a row of the Settings
// page, a button on one of the rail's pages. It has done so in words the app does not use before
// (a "Redundancy" tab the app called "Backup machine", labels without their ellipsis), and nothing
// read any of it. So the paths are declared here, one entry per path a served page prints, and
// `scripts/app-words.test.ts` holds them to the window and to the pages: each entry's words must
// still be on its page, each word must be the window's own word for the thing it names, and a path
// or a keyboard row the tree prints that no entry covers fails by name.
//
// What a path is: the words a reader follows, joined by the arrow the site writes. It starts at a
// head the window shows, and every word after the head is the window's own, letter for letter:
//
//   File      the file menu, behind the mark at the top left of the bar (its tooltip is "File")
//   Settings  the Settings page, the gear at the foot of the rail
//   Order, Script, Mics, Packs, Lights, Screens
//             the rail's pages, by the rail's own labels
//   Activity  the pulse at the foot of the rail
//   Sound     the Sound sheet, opened from the meter in the transport
//
// The other shapes are a label a page prints on its own, with no head (none is declared today; the
// guard still reads the shape), and a row of the keyboard reference, whose two halves are the keys
// the application binds and what the page says they do (`Ctrl/⌘ + N → New show`).
//
// `names` is what each word after the head answers to, in the order the path walks them. The word a
// failure compares is read out of the app's own source, never typed here:
//
//   menu     an item of the File menu, by its action. The word is the one `src/shared/fileMenu.ts`
//            gives it, which the window and the operating system's menu bar both draw, and its
//            keys are the menu's accelerator.
//   row      a row of the Settings page, by its topic (`connections` in `ui/Settings.tsx`).
//   control  a button, a switch or a heading. It is named by the file under
//            `src/renderer/src/ui/` that draws it, and the printed word must be drawn there.
//   item     an item of the menu bar's other menus, by its id (`src/main/index.ts`): Undo, Redo,
//            The Show room, Wall of buttons, Panic. Only a keyboard row answers to one.
//
// `own: true` on a keyboard row says the words beside the keys are the page's own and not a label:
// the row then answers to the item by its keys, and the words are held to the page by this file.
//
// The operating system's menu bar has a File menu too. It is drawn from the same list in the same
// words, with two items the window's own menu leaves out because the rail holds them (The Mics
// page, The Settings page): a path walks File only to an item the window's menu has.

/** The same path printed on several pages: one entry each. */
const on = (pages, printed, names) => pages.map(page => ({ page, printed, names }))

/**
 * Every path to a place in the window the served tree prints: the page as the deploy serves it,
 * the path as the page prints it, and what each word after the head answers to.
 */
export const APP_PATHS = [
  // ── The File menu ──
  ...on(['guides/first-show.html', 'reference/getting-started.html'], 'File → Open the demo show', [{ menu: 'open-demo' }]),
  ...on(['guides/first-show.html', 'reference/getting-started.html'], 'File → New show', [{ menu: 'new' }]),
  ...on(['guides/showfile.html', 'reference/showfile.html'], 'File → History…', [{ menu: 'history' }]),
  ...on(['guides/showfile.html', 'reference/showfile.html'], 'File → Compare with another show…', [{ menu: 'compare' }]),
  ...on(['guides/showfile.html', 'reference/showfile.html'], 'File → Merge another show in…', [{ menu: 'merge' }]),
  ...on(
    ['guides/showfile.html', 'reference/showfile.html', 'reference/formats.html'],
    'File → Pack the show to hand over…',
    [{ menu: 'export-bundle' }]
  ),
  ...on(
    ['guides/showfile.html', 'reference/showfile.html', 'reference/formats.html'],
    'File → Open a packed show…',
    [{ menu: 'import-bundle' }]
  ),
  ...on(['guides/qlab.html', 'reference/formats.html'], 'File → Bring in a QLab show…', [{ menu: 'import-qlab' }]),
  // The topic page walks on into the sheet, to the button that picks the file.
  ...on(['reference/qlab.html'], 'File → Bring in a QLab show… → Choose a QLab file', [
    { menu: 'import-qlab' },
    { control: 'FileSheetsQLab.tsx' }
  ]),
  ...on(['support.html', 'reference/troubleshooting.html'], 'File → Report a problem…', [{ menu: 'report-problem' }]),
  ...on(['reference/running.html', 'reference/script-api.html'], 'File → Open the logs folder', [{ menu: 'open-logs' }]),

  // ── The Settings page: a row's name, which is also its sheet's title ──
  ...on(
    [
      'guides/console.html',
      'reference/console.html',
      'reference/control.html',
      'reference/cue-types.html',
      'reference/troubleshooting.html'
    ],
    'Settings → Remote control',
    [{ row: 'remote' }]
  ),
  ...on(['reference/cue-types.html', 'reference/troubleshooting.html'], 'Settings → MIDI', [{ row: 'midi' }]),
  // And on into the MIDI sheet, to its switch.
  ...on(['guides/console.html', 'reference/console.html'], 'Settings → MIDI → Listen to MIDI', [
    { row: 'midi' },
    { control: 'SettingsMidi.tsx' }
  ]),
  ...on(['guides/script.html', 'reference/script.html'], 'Settings → Tablet view', [{ row: 'tablet' }]),
  ...on(['guides/running.html', 'reference/running.html', 'redundancy.html'], 'Settings → Backup machine', [{ row: 'backup' }]),
  ...on(['reference/console.html', 'reference/control.html'], 'Settings → Timecode', [{ row: 'timecode' }]),
  // Updates is no switch in the list of other gear: it is the sheet the page's own row opens,
  // so the word is held to that sheet's title.
  ...on(['reference/running.html'], 'Settings → Updates', [{ control: 'SettingsUpdates.tsx' }]),

  // ── The rail's pages, and the Sound sheet: a button or a heading there ──
  ...on(
    [
      'guides/desk.html',
      'reference/desk.html',
      'reference/control.html',
      'reference/cue-types.html',
      'reference/formats.html',
      'reference/settings.html'
    ],
    'Mics → The desk',
    [{ control: 'MicsDesk.tsx' }]
  ),
  ...on(['guides/desk.html', 'reference/desk.html', 'reference/settings.html'], 'Mics → Cast', [{ control: 'Mics.tsx' }]),
  ...on(['reference/formats.html', 'reference/troubleshooting.html', 'reference/wireless.html'], 'Packs → Receivers', [
    { control: 'PacksReceivers.tsx' }
  ]),
  ...on(['reference/cue-types.html', 'reference/sound.html'], 'Sound → Another output', [{ control: 'Sound.tsx' }]),

  // ── The keyboard reference's rows: the keys the application binds, and what the page says they
  // do. A row is read for the item whose accelerator its keys cell prints. The File menu's rows
  // carry the window's word for the item; the rest say what happens in the page's own words. ──
  {
    page: 'reference/keyboard.html',
    printed: 'Ctrl/⌘ + Shift + P → Panic from the menu bar — the same silence, reached without the window',
    names: [{ item: 'playback-panic', own: true }]
  },
  {
    page: 'reference/keyboard.html',
    printed: 'F5 → The Show room — the show in large type, with nothing in it that can be changed; F5 again leaves it',
    names: [{ item: 'view-show-mode', own: true }]
  },
  {
    page: 'reference/keyboard.html',
    printed:
      'F6 → Turn the list on screen into a wall of buttons, each playing its cue; F6 again makes it a running order. The list itself is changed, as it is by its sentence This list is a wall of buttons, so the choice is saved with the show',
    names: [{ item: 'view-cart', own: true }]
  },
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + N → New show', names: [{ menu: 'new' }] },
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + O → Open…', names: [{ menu: 'open' }] },
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + S → Save', names: [{ menu: 'save' }] },
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + Shift + S → Save as…', names: [{ menu: 'save-as' }] },
  // The window's own menu leaves Settings out (it is the gear on the rail). The menu bar has the
  // item, in these words and on these keys.
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + , → The Settings page', names: [{ menu: 'settings' }] },
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + Z → Undo', names: [{ item: 'edit-undo' }] },
  { page: 'reference/keyboard.html', printed: 'Ctrl/⌘ + Shift + Z → Redo', names: [{ item: 'edit-redo' }] }
]

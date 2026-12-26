# Cuerunner's window

Cuerunner is show control for live performance: sound, lights, mics, screens and messages to
other gear, fired in order by one operator pressing GO. The window is one Electron window,
drawn by `src/renderer/src/ui/` (`Shell.tsx` opens it). This folder says how it looks, how it
reads and how a change to it is checked.

| Here | What it is |
| --- | --- |
| `README.md` | The rules. |
| `colors_and_type.css` | The two rooms and the type as a stylesheet to carry out of the repository. `scripts/theme.test.ts` fails when it differs from `ui/shell.css`. |
| `preview/rooms.html` | Every token in both rooms, with each contrast measured on the page. |
| `preview/language.html` | The parts below in the app's own markup and stylesheets, in both rooms. |

The previews link `src/renderer/src/ui/*.css` and the bundled faces in `node_modules`, so they
are opened from the repository and show whatever the app's stylesheets say today.

## The idea

An operator in the dark with a show running reads the window in a glance and presses one
thing. So the window says little, says it in plain sentences, and puts each thing in one place.

- **A show is presses.** The running order is one row for each press of GO
  (`ui/RunningOrder.tsx`, `ui/presses.ts`). A sound that plays on past its press is a coloured
  line down the margin to the press that takes it away.
- **A cue is a sentence, and its words are pressed.** "Play thunder.flac at 100%, once. Then
  wait for GO." The words that can change are the controls: press one and it opens under
  itself as a choice, a number or a field (`ui/words.tsx`: `Tok`, `Pick`, `Num`, `Text`).
  There is no label beside a field anywhere in the window.
- **Details are lines.** What a cue also does is more sentences in one box under the first
  (`Lines` and `Line` in `ui/cue/parts.tsx`), each with a small cross that takes it out again
  (`Drop`). What it could do and does not is offered at the foot by name (`Adder`); more
  than two offers fold behind one quiet line ("More it can do", "How else it is fired").
- **Drawn things sit on a dark Instrument.** A waveform, a routing grid, a curve, a picture
  to crop: what has to be seen to be understood is set into a dark box in either room
  (`Instrument` in `ui/cue/parts.tsx`), like a meter set into a desk.
- **A page opens with one sentence** that is its headline and its state at once (`Lead` in
  `ui/page.tsx`), then rows: a lamp, a sentence, what can be done (`Rows`, `Row`).
- **What needs room is a sheet.** It slides over the right of the window (`Sheet` in
  `ui/page.tsx`): a connection's set-up, History, Compare, a report, Sound. While one is up,
  Space and Escape are its own.
- **One Check lamp.** Everything that could spoil tonight is behind the lamp at the top right
  (`ui/checks.ts`): it reads "Check", "Ready" or "2 to check", and opens a list where each
  line has the press that fixes it. There are no other badges, chips or status bars.
- **One notice at a time**, bottom left above the transport (`ui/Notices*.tsx`).

## The rooms

Three rooms, chosen by the tabs in the middle of the bar. Going between light and dark, the
window goes to black for a third of a second and comes back as the other room.

| Room | Light | For | Drawn by |
| --- | --- | --- | --- |
| Build | light (dark by the moon in the bar) | making the show: every page, the cue panel | `Shell.tsx` and the pages |
| Rehearse | dark | running it with the cue panel one tab away | `ui/ShowView.tsx` |
| Show | dark | running it; nothing can be changed | `ui/ShowView.tsx` |

The Build room has a rail down the left: **Order, Script, Mics, Packs, Lights, Screens**, and
at its foot **Activity** and **Settings**. The bar holds the mark (the file menu is behind it),
the show's name, the rooms, undo and redo, and the Check lamp. The transport is along the foot
in every room: stand on the press before or after, Pause, GO, the Sound meter (which opens the
Sound sheet), the volume, Stop. In the dark rooms it is twice the height and GO and Stop name
their keys.

## Colour

Every colour is a `--rd-*` token given by `.rd-light` or `.rd-dark` in `ui/shell.css`. A
stylesheet never types a colour for words or a glyph, with the exceptions listed in
`scripts/theme.test.ts` ("writes in nothing else").

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `--rd-page` | `#ffffff` | `#05070e` | Where the work is: the running order, a page, a sentence's box. Also the words on a filled control. |
| `--rd-desk` | `#eceff4` | `#05070e` | Behind everything; the well the room tabs sit in. |
| `--rd-wash` | `#f4f6fa` | `#0c111f` | Panels beside the page: the rail, the cue panel, a hovered row, the desk in the dark rooms. |
| `--rd-lift` | `#ffffff` | `#141b30` | What stands above: buttons, menus, an open word. |
| `--rd-ink` | `#141a2b` | `#eef1fa` | What matters: names, numbers, sentences. |
| `--rd-soft` | `#4b5469` | `#a7b0c9` | What supports it: headings, quiet buttons, icons, a second sentence. |
| `--rd-faint` | `#606a81` | `#878fa7` | What can wait: a press's note, counts, placeholders, the plus and the cross. |
| `--rd-rule` | `#dde2eb` | `#1d2640` | Lines between things. Never words. |
| `--rd-blue` | `#2740d8` | `#86a2ff` | A word that can be pressed, the selection, focus. |
| `--rd-blue-wash` | `#e9edff` | `#131c3a` | Behind a pressable word; the selected row. |
| `--rd-ok` | `#13753f` | `#2bd46c` | Running, connected, ready. |
| `--rd-warn` | `#a35400` | `#ffb729` | Needs a look; a word still to be chosen. |
| `--rd-warn-wash` | `#fff3df` | `rgba(255, 183, 41, 0.12)` | Behind it. |
| `--rd-bad` | `#b3261e` | `#ff6f64` | Broken, failed, Stop, delete. |
| `--rd-standby` | `#a35400` | `#ffb729` | The press GO fires next; held and paused. |
| `--rd-standby-wash` | `#fff3df` | `rgba(255, 183, 41, 0.10)` | Behind it. |
| `--rd-t0` … `--rd-t3` | `#12a39b` `#8a63e6` `#e0508c` `#2f8fd8` | `#2ed3ca` `#a98bff` `#ff7fb0` `#5cc0ff` | Threads: which sound a line in the margin belongs to. Lines and dots only. |
| `--rd-shadow` | `0 10px 30px rgba(20, 26, 43, 0.16)` | `0 14px 40px rgba(0, 0, 0, 0.6)` | Under menus, open words and sheets. |
| `--rd-scroll`, `--rd-scroll-held` | `#c3cad8` `#a8b1c2` | `#27304d` `#35406a` | The scrollbar's thumb, and the thumb under the pointer. |
| `--cue-color-plain` | `#c3cad8` | `#2a3556` | The tab of a cue that has been given no colour. |

The eight colours an operator can give a cue (`--cue-color-*` in `:root`, from
`utils/cueColors.ts`) are the same in both rooms and are a tab beside the cue's number.

**Rules, each held by a test.**

- Words are written in three steps and no more: ink, soft, faint. Each step is at least 1.35
  times the contrast of the next, so the eye can tell them apart. Do not add a fourth grey.
- Ink, soft, faint, blue, warn, ok, bad and standby each clear 4.5:1 on every surface and
  every wash, in both rooms. A glyph is held to the same bar as a word: an icon here is a word.
- A filled control (a pressed button, a chip, a held key) is filled with ink or one of the
  colours that say something, and its words are `--rd-page`.
- A row tinted with a few per cent of `--rd-bad` or `--rd-ok` carries ink, soft and that
  colour. On a tint, what would be faint is written in soft.
- Nothing is made quiet by fading its letters below the bar. `opacity` under 1 on words is for
  what is switched off, and only for that (below).
- GO is the one saturated press in the window. It keeps its own green and its own ink
  (`.rd-go` in `ui/shell.css`); nothing else is given a gradient or a glow of that weight.
- A dark island gives itself the dark room by taking `rd-dark` on its own box (`Instrument`,
  the fade curve's inset). The stage on the Lights page and the page a crash leaves repeat the
  dark room's values by hand, and the test holds them equal.

**What is let off the 4.5:1 bar, and nothing else:** large type (24px and up, or 18.66px and
up in bold) needs 3:1; a disabled control; what the operator has taken out of tonight's show
(`data-disarmed` on a cue, `data-skipped` on its button on a wall, `data-out` on a list) and
what is switched off (`data-off`); GO's rim; the mark in an empty cue panel. The list is in
`unreadableText` in `e2e/helpers.ts`. Adding to it is a design decision; never add to it to make a test pass.

`scripts/theme.test.ts` holds the tokens (run it after touching any colour: it reads the
stylesheets, so a failure names the token and the surface). `e2e/legibility.spec.ts` walks the
drawn window in both rooms and fails on anything below the bar, with its colour, its ground
and the ratio.

## Type

Three faces, bundled with `@fontsource` (imported in `src/renderer/src/main.tsx`, Latin
subsets, only the weights used): a show machine has no network to fetch a font from.

| Token | Face | For |
| --- | --- | --- |
| `--rd-ui` | Atkinson Hyperlegible Next | Everything that is not below. |
| `--rd-clockface` | Atkinson Hyperlegible Mono | Clocks, running times, timecode, channel numbers, addresses: figures that must not jitter. |
| `--rd-script` | Courier Prime | The script: its page, and the lines said before a cue in the dark rooms. |

Figures in a column or a count take `font-variant-numeric: tabular-nums`.

| Size | Weight | Where |
| --- | --- | --- |
| 76px | 800 | The number of the press standing by, in the dark rooms. |
| 38px | 800 | Its name. |
| 25–32px | 700–800 | A page's opening sentence, a sheet's title, the empty show. |
| 21px | 800 | A press's number in the running order. |
| 16.5px, line 1.95 | 400, pressable words 700 | A cue's sentence. |
| 15px, line 1.9 | 400 | A line under it. |
| 15px | 700 | A press's name. |
| 14px, line 1.4 | 400 | The base size of the window. |
| 13.5px | 600 | Buttons. |
| 12.5–13px | 400–700 | Notes, counts, small headings (700, soft). |
| 11–11.5px | 600 | Rail labels, key caps, a ruler's figures. The one thing smaller is the channel number over each of the 512 levels heard on a lighting line (9.5px, `ui/lights.css`). |

Weights: 400 for sentences, 500 for a quiet choice, 600 for controls, 700 for names and
pressable words, 800 for numbers and headlines. Headlines tighten a little
(`letter-spacing: -0.012em` to `-0.03em`); nothing is set in capitals except GO.

## Shape and measure

- Corners: 12px for a box that holds sentences (a sentence, lines, an Instrument, a menu), 10px
  for the desk's keys, 8px for buttons, 6–7px for a word and small things, 999px for the
  lamp, the room tabs and the offers.
- Borders are 1px `--rd-rule`. A panel is told from the page by its surface before its border.
- Heights: bar 48px; rail 64px wide; a button 30px; the desk 60px with GO 42px, and in the
  dark rooms 112px with GO 76px.
- Widths: the cue panel `clamp(340px, 30vw, 420px)`; a sheet `min(520px, 92vw)`; a page's
  column 980px.
- Icons are drawn, never typed. Interface icons are `Ico` in `ui/icons.tsx` (16px box, 1.6
  stroke, `currentColor`); cue type icons are `CueIcon` in `utils/cueIcons.tsx` (16px, 1.5
  stroke). No emoji, no icon font.
- Motion is short and means something: the curtain between rooms (0.34s), a switch (0.12s),
  a dot that breathes while the app listens for a trigger. What moves on its own stops under
  `prefers-reduced-motion`.
- Focus is a 2px `--rd-blue` outline on whatever the keyboard is on.

## Words

- **Plain words.** Say it the way one operator would say it to another: "Skip this cue
  tonight", "Bring in a QLab show…", "Take this out". No jargon where a plain word exists; the
  protocol's own name (MIDI, OSC, sACN) where it is the plain word.
- **Low text.** If the window reads fine without a word, the word goes. Most parts of a page
  have no heading.
- **No hints.** No helper text under a control, no placeholder that explains, no tooltip
  that says more than the name of the thing. A sentence that needs explaining is rewritten.
  Longer explanation belongs in the reference on the site (`website/docs/reference.mjs`).
- **Nothing on screen twice.** A state is said in one place. The lamp beside a sentence is
  the same statement as the sentence, in colour, and never the only sign.
- **Things appear only when used.** A cue shows the facts it has. What it could have is one
  press away behind the plus or the quiet line, and is gone again once chosen or left.
- **Sentences, with their full stops.** Sentence case everywhere: "Open the demo show", "Save
  as…". A word still to be chosen reads as something to do, in warn.
- **Never the "X, not Y" punchline**, in the window or in anything written about it. Say
  what the thing is.
- Shortcuts are written for the keyboard the machine has (`utils/shortcuts.ts`): `Ctrl+Shift+S`
  on Windows and Linux, `⇧⌘S` on a Mac.

## Names

- Every class is `rd-…`. The shell's and the shared parts' are plain (`rd-press`, `rd-tok`,
  `rd-line`, `rd-row`, `rd-sheet`); a page's own carry its prefix: `rd-ac-` Activity, `rd-fs-`
  file sheets, `rd-ls-` lists and walls, `rd-lx-` Lights, `rd-mx-` Mics, `rd-nt-` notices,
  `rd-pk-` Packs, `rd-sc-` Script, `rd-sn-` Screens, `rd-so-` Sound, `rd-st-` Settings, and in
  the cue panel `rd-common-`, `rd-cc-` (control cues), `rd-pc-` (pictures), `rd-sends-`,
  `rd-csd-` (a sound's details), `rd-sw-` (the waveform), `rd-shape-` (fade curves).
- State is a `data-` attribute, never a second class: `data-on`, `data-sel`, `data-open`,
  `data-live`, `data-level` (`ok`, `look`, `broken`, `off`), `data-disarmed`.
- Colours are `--rd-*` from the two rooms. A stylesheet may name colours of its own for one
  instrument that looks the same in both rooms (`--rd-so-*` for the meter, `--rd-sn-*` for the
  line-up handles); the theme test holds those to 4.5:1 on their own ground.
- A stylesheet sits beside the component it dresses and is imported by it (`ui/page.css` by
  `ui/page.tsx`, `ui/cue/parts.css` by `ui/cue/parts.tsx`).

## Verifying a change

Look at it, then prove it. All of this runs with no window on the desk and no sound.

1. **Build a copy of your own.** `npx electron-vite build --outDir /tmp/<name>`. Leave `out/`
   alone.
2. **Tokens and types.** `npx vitest run scripts/theme.test.ts` and
   `npx tsc --noEmit -p tsconfig.web.json`.
3. **Look at the pages.** `scripts/shots/run-all.sh /tmp/<name> <shots dir> [names…]`
   drives the real app through one script per page under a null sink and writes PNGs and a
   `run.log` for each: `order`, `shell`, `several`, `cue-common`, `cue-sound`, `cue-picture`,
   `cue-control`, `cue-sends`, `demo-script`, `mics`, `show-mics`, `packs`, `lights`,
   `screens`, `lists`, `sound`, `settings`, `notices`, `filework`. With no names it runs every
   script in the folder. Read the PNGs. A step that
   failed is a line starting `!` in `run.log` and a `…-FAILED.png`. One script alone:
   `CUERUNNER_OUT=/tmp/<name> PULSE_SINK=<sink> SDL_AUDIODRIVER=dummy node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/shots/<page>.mjs <shots dir>`
   after `pactl load-module module-null-sink sink_name=<sink>` (unload it afterwards). Run from
   the repository root: the app looks for the audio engine in `native/audio/build/` under the
   working directory, and with no engine nothing plays.
4. **After any change to dragging or to keys, run the three sweeps** (same command, names
   `timeline`, `drags`, `keys`), and read their logs. A picture does not show a drag that
   something else took, or a key that reached the show.
   - `drags.mjs` and `keys.mjs` print one `ok` or `BAD` line for each thing they try. The last
     line is "every drag did what the hand asked" or "the keyboard did what was typed and
     nothing else" when all of it held, and `BAD: …` naming each failure when it did not. Any
     `BAD` is a failure, and so is a step that failed (a line starting `!`).
   - `timeline.mjs` prints what moved. Each press it opens must read
     `bar moved: true, running order unchanged: true` and `renaming opened by the drag: 0`,
     and the last line `dragging the row by its name moved the press: true`.
5. **Legibility in the drawn window.**
   `CUERUNNER_E2E_OUT=/tmp/<name> node scripts/run-e2e.js e2e/legibility.spec.ts`.
6. An operator-visible change also has its own e2e spec (driven through `e2e/window.ts`) and
   its page under `website/docs/`, as `AGENTS.md` says.

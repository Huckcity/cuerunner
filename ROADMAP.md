# Roadmap — the working list

Ten items from the desk, resolved into nine. Each entry says what was asked, the decisions that
bind it, where it lives in this tree and what holds it. Paths are under `src/renderer/src/`
unless they say otherwise; the window is `ui/`.

`ENGINE-REVIEW-2-AND-ROADMAP.md` is the other half of this: the year's shape, the engine,
the reasons. This is the tactical list beside it — nine entries, because the two Settings
complaints are one piece of work.

---

## Status

Seven of the nine are in the window. R3 is answered a different way, and R5 is in the store
with no control in the window that reaches it: each of those two says so in its entry.

| # | Item | Lives in | Held by |
|---|---|---|---|
| R1 | Durations exist as soon as a file does | `hooks/useMediaLengths.ts`, `utils/mediaLength.ts` | `utils/mediaLength.test.ts`, `e2e/media-durations.spec.ts` |
| R2 | Settings keeps its place, and a sheet owns the keyboard | `ui/Settings.tsx`, `Sheet` in `ui/page.tsx`, `hooks/useModal.ts`, `hooks/useCueEngine.ts` | `hooks/useCueEngine.test.tsx`, `ui/page.test.tsx`, `ui/keys.test.tsx`, `e2e/settings.spec.ts`, `e2e/go-press.spec.ts` |
| R3 | A field tells you it saved | `ui/words.tsx` (a value is a pressed word that reads back what was kept) | `ui/words.test.tsx` |
| R4 | Batch colour across a multi-selection | `store/index.ts` (`selectedIds`, `extendSelection`, `toggleSelected`), `ui/RunningOrder.tsx` (Shift and Ctrl/⌘ hold several rows), the colour row in `ui/CueSeveral.tsx` | `store/store.test.ts`, `ui/CuePanel.test.tsx` |
| R5 | Expand all / collapse all, top level only | `store/index.ts` (`collapsedGroupIds`, `expandTopLevel`, `collapseAll`) | `store/store.test.ts` |
| R6 | Block double triggers, by default | `engine/inputGuard.ts`, asked by `engine/CueEngine.ts`; the window in `ui/Settings.tsx`, the re-fire line in `ui/cue/common.tsx` | `engine/inputGuard.test.ts`, `engine/CueEngine.test.ts`, `e2e/trigger-guard.spec.ts` |
| R7 | Split an audio cue — a duplicate with ends you can move | `utils/cueSplit.ts`, `store.splitAudioCueAt`, `ui/cue/sound-wave.tsx` | `utils/cueSplit.test.ts`, `store/store.test.ts`, `e2e/cue-split.spec.ts` |
| R8 | Transients, to place slice boundaries | the engine's `onsets` verb, `ui/cue/sound-wave-file.ts`, `utils/sliceMarkers.ts` | section 20 of `native/audio/tests/offline.mjs`, `e2e/onsets.spec.ts` |
| R9 | Vamps and devamps | the engine's `release` verb, the `devamp` cue (`src/shared/cue.ts`), `ui/cue/sound.tsx` | section 19 of `native/audio/tests/offline.mjs`, `engine/CueEngine.test.ts`, `e2e/vamp.spec.ts` |

Two implementation notes worth carrying forward:

- **The firing window is measured from the firing that was allowed**, not from the attempts
  that were refused. A desk repeating every 100 ms would otherwise push the window out from
  under the next real message and the surface would never open again.
- **The devamp releases the engine's loop; it does not release everything.** A devamp with no
  target refuses with an error rather than guessing which cue was vamping, the same way a
  scene cue with no scene does.

---

## The review round — the desk's second pass

What the desk's second pass changed, and what holds each piece:

- **A cue's name survives a split.** The pair is the cue's own name, numbered — `Walk-in Music`,
  `Walk-in Music 2` — and never a name made from the cue's number. `utils/cueSplit.ts`,
  `store.splitAudioCueAt`, `e2e/cue-split.spec.ts`.
- **A device fault releases the show when it happens.** The engine panics what it holds the
  moment the device goes, but its per-voice `ended` lines follow the audio thread's
  acknowledgement — up to two seconds, during which every press would still read as playing and
  the next GO on one of them would be refused as a repeat of a cue that was making no sound. The
  release rides with the fault line. `CueEngine.handleEngineEvent`, held by
  `engine/CueEngine.test.ts` and `e2e/device-loss.spec.ts`.
- **A track can carry more than one vamp section.** A section is a cue, each with its own
  region and its own devamp. `e2e/vamp.spec.ts`.
- **The waveform zooms.** 1× to 32× (`ZOOM_LEVELS` in `ui/cue/sound-wave-file.ts`), by the two
  glasses under the drawing or Ctrl+wheel, and a sideways or Shift+wheel pans; while a cue plays,
  a window the playhead walks out of follows it back. `ui/cue/sound-wave.tsx`, `utils/waveform.ts` (the
  view), held by `ui/cue/sound-wave-file.test.tsx` and `e2e/waveform-view.spec.ts`.
- **The waveform cursor belongs to the cue it was placed on.** A time is a place in a file,
  so a cursor left on one track is not drawn on the next, and no split is offered on another
  track's cue at a time that happens to fall inside its region. `store.waveformCursor`
  (`{ cueId, ms }`).
- **Escape is the show's press.** It closes an open word or a menu and cancels a rename, and
  none of those reaches the show; it does not drop the selection. `ui/keys.ts`, `ui/words.tsx`,
  `ui/RunningOrder.tsx`, held by `ui/keys.test.tsx` and `e2e/cue-selection.spec.ts`.

---

The sequence was R1 through R7, then R9, then R8. R1 first because everything audio hangs off
measured durations. R2 and R3 are small, visible and independent. R4 and R5 make a long show
easier to operate before the audio work grows it. R6 is input hygiene, and its defaults should
land before a rig meets them. R7 builds the region editing every audio item after it wants; R9
follows immediately because that is the headline and it is those handles plus one engine verb;
R8 finishes by placing boundaries well once there are handles to snap them to.

---

## R1 · Durations exist as soon as a file does

**What you reported.** Audio cues carry no duration until you click them, and a group of
untouched audio cues shows no length on the timeline until each child has been measured.

**Why it is first.** Every other audio item hangs off it — the split point in R7, the slice
loop in R8 and the vamp section in R9 all need the file's length without anybody having
touched the cue.

**Where it is.** A loaded show measures its files before anything asks for a length:
`useMediaLengths` (called from `App.tsx`) probes each audio cue headers-only through
`audio:probe` and writes the answer back with `syncCueDuration`. The running order reads the
length on the press (`ui/presses.ts`, `ui/RunningOrder.tsx`) and on the bars of an open press's
timeline. A sound cue that has not been given a file reads `no file` on its press, and a file
that cannot be found is listed by the Check lamp (`ui/checks.ts`) with a **Find it** beside it.

This is the whole of the timeline complaint as well: a bar that does not represent its track's
length is a bar whose cue has no duration yet, and the two go away together. On slow or network
media the pass runs sequentially and fills in as it goes — the timeline is never more confident
than its inputs.

---

## R2 · Settings keeps its place, and a sheet owns the keyboard

**What you reported.** The panel jumps around as you switch tabs; clicking outside it closes it.

**Where it is.** Settings is a page of the Build room (`ui/Settings.tsx`), reached from the
gear at the foot of the rail or Ctrl/⌘+comma, so there is no box to move and no backdrop to
miss. What is set once and left — a connection's own set-up — opens as a sheet over the right of
the window (`Sheet` in `ui/page.tsx`), closed by its cross or by Escape.

**The transport stands down while a sheet is up.** A sheet counts itself into the store's
`modals` (`hooks/useModal.ts`), and the transport's bindings (`hooks/useCueEngine.ts`: Space is
GO, Escape is STOP, Shift+Escape is panic) do nothing while that count is above zero. So with a
sheet up Escape closes the sheet and does nothing else, and Space fires nothing behind it. The
rule belongs to every sheet, which is why it is one piece of state consulted by the bindings.
A word or a menu open on a page keeps the keys typed into it the same way (`ui/keys.ts`).

---

## R3 · A field tells you it saved

**What you asked for.** A subtle outer glow for a second or two, on blur, when the value
changed.

**What it is for.** Raw input boxes, and the question they leave open: a value typed and then
left, by clicking away or pressing Enter, gives no sign that anything took. Confirmation, not
novelty.

**Where it is.** The window has no glow. A setting is a word in a sentence (`ui/words.tsx`:
`Tok`, `Pick`, `Num`, `Text`): pressing the word opens its editor, Enter or leaving it keeps
the value, and the sentence then reads the value back in place. The cue's name and number in
the panel's head are kept on Enter or on leaving the field. Commit timing is unchanged for
choices: a pick answers at once.

---

## R4 · Batch colour across a multi-selection

**Today.** Colour already exists end to end: `CueBase.colorLabel: CueColor` (`shared/cue.ts`),
set from the colour row at the foot of the cue panel, drawn as the tab beside the number on
every row of the running order, saved in the workspace and defaulted where a cue is created
(`utils/cueDefaults.ts`). A load does not default it: a load repairs a damaged cue grouping,
completes the firing guard a file carries none of, and reads everything else as it stands — the
shape is declared and checked, and a file this build does not know is refused by name.

**Shape.** `selectedIds` with an anchor for shift-ranges (`extendSelection`, `toggleSelected`
in `store/index.ts`), and a change across the set is one undo step (`updateCues`).

**Where it is.** In the running order (`ui/RunningOrder.tsx`) Shift+click or Shift+arrow
extends the selection and Ctrl/⌘+click adds or removes a row. With several held, the cue panel
speaks of them together (`ui/CueSeveral.tsx`): its colour row writes to every held cue, and
Delete, Ctrl/⌘+D and Ctrl/⌘+Shift+A (arm) in the running order act on the whole set.

**The rule for GO, since single selection is load-bearing for playback.** GO advances from the
last-selected cue and the rest of the selection is inert: the selection is a bulk-edit tool, not
a second transport.

---

## R5 · Expand all / collapse all, top level only

**Decided.** Expand-all opens top-level groups and leaves nested groups as the operator left
them; collapse-all closes everything — collapsing has no partial reading. The state is
session-only and resets on load (`collapsedGroupIds`, `expandTopLevel`, `collapseAll` in
`store/index.ts`).

**Where it is.** The running order has no chevrons to fold: a group is one press, shown as one
row with a line for each thing it sets going, and selecting it opens its timeline under the row
(`ui/RunningOrder.tsx`). Nothing in `ui/` calls the two actions; the store's fold is still read
by the OSC remote when it steps the selection (`engine/oscRemote.ts`).

---

## R6 · Block double triggers, by default

You asked for both halves: the trigger and the re-fire.

**Shape.** Two guards, both defaulting to blocked:

- **Trigger debounce**, a property of the trigger surface and not of the cue. MIDI has an edge
  guard (fire on note-on, ignore repeats while held) plus a short bounce window; OSC is
  stateless per datagram so it has the window alone. **One window, not one per kind**: an
  operator who has just watched a doubled note truncate a cue reaches for one number. The edge
  guard is where the per-kind difference lives, and it is not a number.
- **Re-fire policy** on the cue: ignore while running (default) or restart (the opt-in). It
  applies to every cue type, not only audio, and to the operator's GO as much as to a remote
  trigger.

**The window is configurable, and covers everything — including GO.** One value in
milliseconds, applied at every surface, the operator's own keyboard included: a double-tap on
Space is exactly the accident this is for. It is a show-wide setting, so it is in the
workspace document beside `audioSettings` and `showSettings`
(`shared/workspace.ts`), as an optional section a load completes with the default when a
file carries none — `triggerGuard` — and the Settings page is where it is changed. None of the five
conditions for calling it done is relaxed: a duplicated OSC datagram fires once; a held MIDI
note fires once; a double-tap of Space fires once; a second GO on a running cue does nothing by
default, and still restarts a cue set to restart; the window can be changed, and survives a save
and a reload.

**Where it is.** `engine/inputGuard.ts` makes the decision and `CueEngine` holds it — the one
place every surface reaches, so `go()`, a trigger and the keyboard ask the same guard. The
window is the sentence "GO ignores a second press within 0.3s" under **Running the show** on the
Settings page (`ui/Settings.tsx`); press the time to change it. The re-fire policy is the line
"If it is fired again while it is running, it …" in the cue panel, offered as **If it is fired
again** (`ui/cue/common.tsx`).

---

## R7 · Split an audio cue — a duplicate with ends you can move

**What you clarified.** A boundary chosen at the moment of splitting is rarely where it should
be, so the split has to stay adjustable. What this really is: **duplicate the cue, then move the
boundary** — for a track with a silence in the middle while dialogue happens, or any case where
a track has to be broken up so a cue from the stage can proceed.

**Shape.**

1. **Make two cues here** — the button under the waveform, at the cursor: the first keeps its
   identity, its triggers, its routing and its level over `[start, at)`; the copy takes
   `[at, end)` and the tail fade, named so the pair reads as a pair. One undo restores one cue.
2. **The waveform is a region editor** — the two ends of the sound are held and dragged
   (`setRegionBoundary`). This is what makes the split correctable, and it is the same control
   R9's vamp section uses.
3. Both halves are ordinary audio cues, so nothing else has to know about them: a group or a
   timeline can hold them, each keeps its own fades, and the join is a butt splice that is
   gain-continuous only if nothing changed across it — the operator's business, not the model's.

**Where it is.** `ui/cue/sound-wave.tsx` is the sound cue's instrument in the cue panel: the
file drawn, a cursor placed by a press, the ends dragged, **Cut here** and **Make two cues
here** under the drawing. The split itself is `utils/cueSplit.ts` through
`store.splitAudioCueAt`. The capture harness (`CUERUNNER_TEST_AUDIO_CAPTURE`, `e2e/helpers.ts`)
can measure the halves.

---

## R8 · Transients, to place slice boundaries

**Shape.** Onset detection over the decoded PCM in the native engine, where the samples already
are and where a result can be cached per file the way peaks are. Running it over the peak
envelope in the renderer is cheaper and tempting; the envelope is a summary, so quiet attacks
get lost and the results would be a toy.

**Where it is.** The engine's `onsets` verb answers for the stretch of the file the waveform is
showing (`ui/cue/sound-wave-file.ts`); the drawing marks them (`utils/waveform.ts`) and a cut or
a dragged end lands on the nearest one (`snapToOnset` in `utils/sliceMarkers.ts`; Shift places
it freely). A sound cut into slices is sent to the engine as slices (`slices` in
`src/shared/audio.ts`), so a slice that loops is looped inside the engine and the cue is not
fired again.

---

## R9 · Vamps and devamps

**Shape.**

1. **Engine.** A release: a verb that rewrites a live voice's segment end to the end of the
   file and clears the loop.
2. **Cue model.** The vamp section on the audio cue (the same start and end the loop already
   uses), and a **Devamp** cue that targets a cue id — the `stop` and `fade` cues are the
   precedent for a cue whose job is to act on another cue.
3. **Behaviour.** A vamping cue reads as vamping, not as playing with a countdown; the devamp
   releases sample-accurately from wherever the loop is; STOP and panic still end it; a
   timeline or group run treats the vamp as "not finished yet".

**Where it is.** A sound set to loop until stopped, or a slice set to loop until released,
holds (`ui/cue/sound.tsx`); the panel then offers **Release it later**, which adds the devamp
cue aimed at it. The Add menu calls the cue **Release loop** (`TYPE_LABEL` in `ui/presses.ts`).

**Decided: Devamp is its own cue type.** Its own cue type rather than a command on an existing
family, because that is the model operators arrive with, and because `stop` and `fade` already
set the precedent for a cue whose job is to act on another cue: it targets an id, the way those
do.

---

## Decisions

Answers recorded so the next reader does not re-ask them:

- **Timeline.** The item was only ever about bars not representing a track's length until its
  duration is measured. R1 is the whole of it; there is no separate interaction work.
- **Sheets and the transport.** With a sheet up, no binding acts on cues — not Escape
  (STOP), not Space (GO), not Shift+Escape (panic). The sheet owns the keyboard.
- **The save tell.** A value typed and left has to show that it took. Commit timing does not
  change.
- **Debounce.** Covers everything, the operator's GO included, with the window set on the
  Settings page and stored in the workspace.
- **Split.** A duplication with ends that stay adjustable: boundaries are dragged on the
  waveform, not fixed at the moment of splitting. The split point is the waveform cursor.
- **Vamps.** Free, with Devamp as its own cue type.

Nothing here is waiting on an answer. What was left to the build was answered by the build:
`engine/inputGuard.ts` (the decision) held by `CueEngine` (the one place every surface reaches),
the store's `modals` counter for "a sheet is up", and `triggerGuard: { windowMs }` beside
`audioSettings` and `showSettings` in the workspace document, completed by the load with the
default when a file carries none.

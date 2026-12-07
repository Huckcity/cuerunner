# Capability catalog

The operator-facing contract behind SPEC.md's CAP-1 … CAP-9. Read with `SPEC.md` and `../../planning-artifacts/architecture/architecture-cuerunner-2026-09-17/ARCHITECTURE-SPINE.md`, which holds the invariants these surfaces must satisfy — where this catalogue says what exists, the spine says what must stay true about it.

## Cue model

Twenty-one cue types (`CUE_TYPES`, `src/shared/cue.ts`).

| Type | What it does |
| --- | --- |
| audio | Plays WAV/AIFF/FLAC/MP3/M4A/Ogg; other sample rates resampled live (pitch unchanged); Trim silence below −60 dBFS without rewriting the region; Rate 0.25×–4×; Fade in, and a Fade out the engine lands on the end of the region or last loop; Loop (vamp) released by a devamp cue; Routing Automatic/Matrix/Silent. |
| midi | Sends MIDI messages to a chosen port. |
| osc | Sends one or more OSC messages over UDP, in order, each to one of the show's named OSC patches or to a host and port of its own; a message whose patch was deleted is not sent and the run says so. |
| wait | Holds for a duration. |
| fade | Fades the level of every cue it names over time — a sound's volume and pan in the audio engine, a light's intensity in the lighting engine, a picture's opacity on its output (a video's sound by volume and pan), every cue inside a group it names — and can stop them when done. A show saved with one target reads it as a list of one and keeps that spelling until the targets are edited. |
| stop | Stops everything, or any set of cues it names — groups whole, groups first — at once or with a fade-out. A show saved with one target reads it as a list of one and keeps that spelling until the targets are edited. |
| group | Runs children as Sequence / All at once / Random / Timeline / Playlist; the last fires one child per GO. Duration is derived. |
| network | HTTP request from the main process (no CORS); holds until the server answers or the 5000 ms timeout. |
| script | JavaScript on its own worker thread; timeout default 60000 ms (0 = forever); `include()` and `shell()` (default 10000 ms, workspace folder); not sandboxed; 200-line log cap per run. It reads its includes through `script:readFile`. |
| scene | Recalls a scene: writes that scene's DCA membership to the desk, then the mic's mute, addressing nothing outside the controlled set — a channel the scene places is open, one it does not place is closed, and a mic that changes fader keeps playing and takes the new fader's position. With no scene chosen it refuses and says so rather than sending an empty set, which the desk would read as *close everything*. |
| devamp | Releases the engine's loop; with no target it refuses with an error rather than guessing. |
| msc | Sends MIDI Show Control. |
| light | Fades the lighting rig to a look over sACN or Art-Net: each level is a fixture's or a group's parameter, 0–1, resolved against the show's patch, over the cue's duration on its curve. What it does not name tracks — stays where earlier cues left it — and a later cue that sets the same parameter takes it (latest takes precedence); intensity may instead combine highest takes precedence. Effects (sine, triangle, square, saw; a group's spread makes a chase) keep moving after the fade. Stopping it freezes its fade and leaves the light on; a Stop cue with a fade-out releases it home; a Fade cue moves its intensity to a share of what it set. |
| mic | Mutes or unmutes one Sennheiser EW-DX radio mic at its receiver — mute and unmute, never a toggle, because a toggle run twice leaves the mic as the first run found it. The receiver is asked afterwards and a mute that did not happen is an error on the cue, never a mic left open in silence. With no mic chosen it does nothing and says so. |
| memo | A note in the stack: its name and notes, the first line of the note on the row. GO completes it at once, so a chain runs through it and it never holds the show. |
| midiFile | Plays a Standard MIDI File (formats 0/1/2, tempo map, SMPTE timing) to one MIDI port from main, on an absolute high-resolution clock; Rate 0.25×–4×, start/end region, loop count (−1 until stopped), per-channel filter/remap, transpose (channel 10 exempt unless asked); a start part-way chases program, bank, controllers, RPN/NRPN, pitch bend and pressure; stop releases every note it started and lifts the sustain pedal; panic adds All Notes Off. A file that is not MIDI, a region with nothing in it or a port that is not there refuses with a sentence. |
| control | Acts on the cues it names: start, stop, pause, resume, load (to a time into the cue, ready for an instant GO), reset, go to (moves the playhead), arm or disarm — QLab's Start/Stop/Pause/Resume/Load/Reset/GoTo/Arm/Disarm cues in one. Completes at once, never acts on itself, and with no target does nothing and says so. |
| timecode | Runs a SMPTE clock from a start time — MTC to a MIDI port, LTC from an engine output channel, ArtTimeCode to an address, in any mix — at 24, 25, 29.97 drop-frame, 29.97 non-drop or 30 fps, to an end time or until stopped; jam sync starts it from the incoming clock and carries it through a dropout. Pause, resume and locate from the cue panel. With no output chosen it refuses and says so. |
| video | Plays a video file on a video output: start/end trim, loop (finite or for ever), fade in and a fade out that lands on the end, hold last frame, pause/resume/seek, per-cue geometry (fit/fill/stretch/native, position, scale, rotation, crop) applied live, layer and level, crossfade from what is on the output. Its sound is an ordinary engine voice — level, pan, routing matrix, fades, meters — kept on the picture's clock by the output. |
| image | Shows a still on a video output for its duration (or until stopped), with fades, geometry, layer and level, and crossfade. |
| text | Draws text on a video output — font, size, colour, bold/italic, nine-point position — with fades, layer and level, for its duration or until stopped. |
| camera | Shows a live picture on a video output — a capture device on this machine (webcam, USB, HDMI capture) or a network stream (HTTP video, HLS, MJPEG) — with fades, layer, level, blend and geometry, until stopped; a device that is not connected is said across the output. |
| input | Live Input: plays channels of an input device through the engine as a voice — level, pan, routing matrix or output patch, fade in (any drawn shape) and a fade out on stop — until stopped or for its duration. The input runs on its own clock behind an adaptive drift resampler, so a separate interface works; the cue panel meters it and reads its latency. Pause, show-wide pause, Fade cues and PANIC reach it. With no channel chosen it refuses and says so. |

Common fields, with defaults: Number (text, not a position — inserting never renumbers), Name, Colour (8), Notes (the first line shows on the cue's row and under the press GO fires next), Pre-wait 0, Post-wait 0, Advance none/on start/on end, "If fired again" ignore/restart, Armed on, Triggers.

## Playback and transport

- GO (Space) fires the press that is standing by, then advances to the next armed cue; disarmed cues are skipped. Selection is a bulk-edit tool, not a second transport.
- An audio cue does not hold the show unless Advance is On end; a network cue holds until answer or timeout; a script holds until it finishes.
- STOP (Esc) stops sound, waits, sequences and scripts; a stopped cue runs no post-wait and does not auto-advance; a stopped group finishes nothing. Stopping a child does not stop the group (a sequence steps on; a timeline stops waiting; a playlist's pass stays put).
- PANIC (Shift+Esc, the Playback menu, OSC `/cuerunner/panic`, MIDI All Sound Off CC 120 = 0 on any listened port) stops with a 200 ms fade and releases stuck controls; there is deliberately no transport button for it. The sender is written to the log.
- The repeat guard (the Settings page, under **Running the show**; default 300 ms, 0 = off, show-wide) swallows a second GO from the space bar, a trigger or a console; the per-cue re-fire policy defaults to ignore (restart is opt-in).
- Triggers fire exactly as GO, including pre-wait and advance. OSC addresses match exactly — no wildcards — and a MIDI trigger matches port + channel + note (velocity ignored) or a CC (value ignored).

## Surfaces

- **Rooms** — Build, Rehearse and Show, chosen at the top of the window. Build is where a show is made: a rail of pages (Order, Script, Mics, Packs, Lights, Screens, with Activity and Settings at its foot). Rehearse and Show are the rooms a show is run from. The transport (GO, Stop, the press before and after, hold, the sound meter and volume) is under all three, and the Check lamp is at the top right of all three.
- **Rehearse and Show** — what GO fires next (number, name, the script lines that lead to it or else the first notes line, and what the press will do), what is sounding now (how long is left, and a way to take each one out), and anything asking for attention.
- **Running order** — the Order page: one row per press of GO, headings between them, a line down the margin for a sound that plays on to the press that takes it away, and a press that does several things opened as its own timeline whose bars slide in time. Shift or Ctrl holds several rows; duplicate, delete and arm are keys, colour is in the cue panel; undo last 50 edits, one stack for list, scenes, desk setup, cast and mic plot.
- **Cue panel** — beside the running order: the selected cue as a sentence whose words are pressed to change them, then what the sentence cannot hold, then what every cue has, and a line for the last run (when it ran, how long, what went wrong).
- **Waveform** — in a sound cue's panel: start/end trims draggable, split with movable boundaries, zoom 1×–32× (the two glasses under the drawing or Ctrl+wheel, cursor-anchored), wheel pan, and playhead follow while playing; the cursor belongs to its cue.
- **Activity** — what needs a look, what is connected (the listeners, the desk, devices discovered), and the session's history: each cue's lines and what arrived from outside (last 500 lines, unsaved, adjacent repeats joined). Alarms are at the top of the page and counted on the Check lamp.
- **Check lamp, notices and sheets** — the lamp opens the pre-show check: each thing looked at, how it stands and what to do about it. What the app says unasked is a notice, a card at the bottom left above the transport, one at a time. What a page's thing needs room for opens beside the page in a sheet; while one is up, Space and Escape are its own.
- **Mics** — grid of the show's mics × scenes (rows are the mics by input number and the groups of mics that go on together, columns the scenes); on a desk that is told which DCA a mic is on, the DCA is said beside the dot. A column's own **Send** is what moves the desk, the column the desk is on says **On now**, and **All off** closes every mic. The desk's port, channel, DCAs and keys are in the desk's sheet.
- **Script** — plain-text script file, numbered lines, presses pinned to lines by clicking the line, A−/A+; the page follows the show.
- **Tablet view** — the running order and the script in a browser; access code; cannot fire a cue, edit the show, or stop anything.
- **Packs** — a card for each radio pack with who wears it, its battery and signal, the worst at the front; **Copy** gives the pre-show check or the report (what each pack has been through, and every swap). It consumes one telemetry JSON document whose field names are the contract: `channels[]` with `id` required; `name`, `batteryPercent`, `batteryMinutes`, `rfDbm`, `audioLevel`, `muted`, `frequencyMhz` optional, and absent fields show nothing rather than zero.
- **Showfile** — from the File menu: history of the last 200 saves inside the file, Compare and three-way Merge, each answered in its own sheet; Bundle export/import.
- **Operational caps** — log 500 lines, undo 50, history 200 saves, Activity 300 arrived messages / 200 alarms, script 200 lines per run, bundle ≈ 4 GB, decoded cache 512 MB / 100 files.

## Formats, ports, protocols

- `.cuerunner` — JSON: cues and show setup, not the audio; deterministic bytes for the same show and folder; the shape is declared and checked on load — a file this build does not recognise is refused rather than guessed at, and only the grouping repair runs, reporting what it changed.
- `.cuerunnerx` — bundle: a zip of `show.cuerunner` + `media/`, fixed timestamps, checksummed import, ~4 GB media ceiling (the 64-bit zip extension is not written).
- Ports: OSC in 53000 (UDP); tablet view 53100 (read-only, access code); backup machine 53110 with partner gone after 3000 ms (bounds 1000–30000); desk MIDI over TCP 51325; the SQ's native control service 51326, whose session is kept alive by a datagram to UDP 51324 each second; device discovery browses `_netaudio-arc._udp.local` and `_netaudio-cmc._udp.local`, gone after 30 s.
- Desks: Allen & Heath SQ — DCA membership over its native control service, mutes over the desk link's MIDI — and Avantis, over the desk link's documented assignment and mute forms; ETC Eos over OSC (in and out); MSC both directions; desk buttons as GO/BACK.

## Platforms and requirements

- Windows 10+, macOS 13+, or 64-bit Linux (experimental AppImage; MIDI needs `libasound2-dev` at build time).
- Two or more cores (four comfortable, and what the project is tested on), 8 GB RAM, any disk, no GPU required.
- The decoded-audio cache is bounded (512 MB / 100 files); a file whose decoded form exceeds 32 MB streams from disk.
- Distribution: Windows NSIS, macOS DMG, Linux AppImage, released to the download host and GitHub Releases; nothing publishes on merge.

// The topics: one reference page per part of the app, holding everything there is to know about
// it. Each guide (guides.mjs) is the short walkthrough of the same job and links here for the
// detail, so a guide can stay short without anything being lost.
export const TOPICS = [
  {
    path: 'reference/getting-started.html',
    section: 'Reference',
    title: 'Installing and getting started',
    blurb: 'Installing, the demo show, the window, a first show of your own and saving it, in full.',
    body: `
    <section class="panel reveal">
      <h1>Installing and getting started</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/first-show.html">Your first show</a>.</p>
      <p class="doc-lede">
        Ten minutes, start to finish: install it, look at a show that already works, then
        build a small one of your own and save it.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>1. Install</h2>
      <div class="cards two-col">
        <article class="card download-card">
          <h3>Windows</h3>
          <a class="action action-ghost" href="https://pub.cuerunner.app/latest/Cuerunner-Setup.exe">Download .exe</a>
        </article>
        <article class="card download-card">
          <h3>macOS</h3>
          <a class="action action-ghost" href="https://pub.cuerunner.app/latest/Cuerunner.dmg">Download .dmg</a>
        </article>
      </div>
      <p>
        Cuerunner is distributed outside the app stores: the
        <a href="https://github.com/Huckcity/cuerunner/releases/latest">release notes</a> name
        whether a build is signed. Windows warns when an unsigned installer is run, and macOS
        warns about an unidentified developer at first launch. Downloads come from
        <code>pub.cuerunner.app</code>, and these links are the newest release's files. A Linux
        AppImage is published too, and is experimental, with a
        <a href="https://pub.cuerunner.app/latest/Cuerunner.deb">.deb</a> for Debian and Ubuntu
        beside it. Once installed, Cuerunner offers each new version itself — see
        <a href="running.html#updates">Updates</a>.
      </p>
      <p>
        <a href="https://pub.cuerunner.app/latest/SHA256SUMS">SHA256SUMS</a> carries the
        SHA-256 digest of each file the release serves, so a download can be checked against
        the release that describes it.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>2. Open the demo</h2>
      <p>
        <strong>File → Open the demo show</strong>: the File menu is behind the mark at the
        top left of the window, and the show's name beside it opens it too. It is a real
        show, a short play in two acts: house music, rain, thunder, a doorbell and a phone,
        the fades and stops that take them out again, two presses that set several sounds
        going on their own timeline, and the script it was written for, with each press
        pinned to its line. On the Mics page two scenes are already built, Act One and
        Wedding, four mics each. Nothing you do to it touches a file of yours — it opens
        unsaved, so Save as… makes it yours if you want to keep it.
      </p>
      <figure class="figure">
        <a href="../assets/guide/01-window.png">
          <img src="../assets/guide/01-window.png" alt="The Cuerunner window with the demo show loaded: the rail of pages on the left, the running order in the middle, the selected cue on the right and the transport along the bottom." />
        </a>
        <figcaption>The demo show, with its first cue playing.</figcaption>
      </figure>
      <p>Press <kbd>Space</kbd>. The first cue plays, and GO moves on to the next one.</p>
      <ol class="steps">
        <li><strong>The bar</strong> across the top holds the File menu, the show's name, the three rooms — <strong>Build</strong>, <strong>Rehearse</strong> and <strong>Show</strong> — undo and redo, and the <strong>Check</strong> lamp, which lists everything the app knows that could spoil tonight.</li>
        <li><strong>The rail</strong> down the left is the pages of the show: <strong>Order</strong>, <strong>Script</strong>, <strong>Mics</strong>, <strong>Packs</strong>, <strong>Lights</strong> and <strong>Screens</strong>, with Activity and Settings at its foot.</li>
        <li><strong>The running order</strong> is the show: one row for each press of GO. A sound that plays on past its press draws a line down the margin to the press that takes it away.</li>
        <li><strong>The cue panel</strong> on the right is the selected cue, said as a sentence. The coloured words are its settings: press one to change it.</li>
        <li><strong>The transport</strong> along the bottom is GO, with the cue it fires next written on it, the two arrows that move where the show stands, <strong>Pause</strong>, the meter and the volume, and <strong>Stop</strong>. <kbd>Shift</kbd> + <kbd>Esc</kbd> cuts everything dead, and so does Panic in the Playback menu.</li>
      </ol>
    </section>

    <section class="panel reveal delay-2">
      <h2>3. Make one of your own</h2>
      <ol class="steps">
        <li><strong>File → New show</strong>, then double-click the name in the bar and call it something. An empty show asks for one thing — <strong>Drop your sound files here</strong> — with <strong>Choose a file</strong>, <strong>Open the demo show</strong> and <strong>Bring in a QLab show</strong> under it, and <strong>Add</strong> above it for any other kind of cue.</li>
        <li><strong>Drag your audio files onto the window.</strong> One cue per file, named after the file, in the order you dropped them. Or press <strong>Add</strong> at the top of the running order, then <strong>Sound</strong>, and pick a file. The file's name in the cue's sentence is a word like any other: press it to choose a different file, and the cue takes that file's name unless you have named it yourself.</li>
        <li><strong>Select a cue</strong> and look at the cue panel. At its top, give it a number you will recognise in a running order. Under its sentence, write a note to yourself in <strong>Go when…</strong> — its first line shows under the cue's name in the running order, and beside the cue in the Show room when it is next, which is where you will actually read it.</li>
        <li><strong>Press GO</strong> to hear it. <strong>Stop</strong> stops everything.</li>
        <li><strong>Save</strong> with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd>. Cuerunner writes a <code>.cuerunner</code> file, which holds the cues and the show's setup but not the audio itself. A show you have not named yet takes the file's name; one you have keeps its own, whatever the file is called.</li>
      </ol>
      <div class="note">
        The show file points at your audio where it sits on disk. Moving a show to another
        machine means taking the sound with it — see
        <a href="../reference/formats.html">the show file</a> for how to keep the
        links intact.
      </div>
    </section>

    <section class="panel reveal delay-3">
      <h2>Next</h2>
      <p>
        <a href="./cue-list.html">Building a cue list</a> covers groups, waits, fades and
        the timing that makes a run of cues fire itself.
        <a href="./running.html">Running the show</a> is what to do on the night.
      </p>
    </section>
`
  },

  {
    path: 'reference/qlab.html',
    section: 'Reference',
    title: 'QLab import',
    blurb: 'How a QLab workspace comes across: from the file or a running QLab, what becomes what, slices, vamps and timing.',
    body: `
    <section class="panel reveal">
      <h1>QLab import</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/qlab.html">Coming from QLab</a>.</p>
      <p class="doc-lede">
        A QLab show comes across in one step: from the workspace file, or from QLab itself
        while it is running. The cues keep their numbers, names, colours, notes and timing,
        and a report says, cue by cue, what could not come across exactly.
      </p>
    </section>

    <section class="panel reveal delay-1" id="file">
      <h2>1. From the workspace file</h2>
      <p>
        <strong>File &rarr; Bring in a QLab show&hellip; &rarr; Choose a QLab file</strong>, and
        pick the <code>.qlab5</code>. A <code>.qlab4</code> and a
        <code>.cues</code> file work the same way. A workspace saved as a folder can be picked
        by the file inside it. So can one of QLab 5's own backups, a
        <code>.qlab5backup</code> from the <em>backups</em> folder beside the workspace, when
        the workspace itself is lost: its audio is found from the workspace's folder, as it
        would have been.
      </p>
      <p>
        The show opens as a <strong>new show with no file of its own</strong>. Nothing is
        written to the QLab workspace or beside it. <strong>Save as&hellip;</strong> keeps the new
        show where you choose, and closing without saving asks first, as it does for any
        show with unsaved changes. The audio device, MIDI port and other settings of this
        computer stay as they were: a QLab show's outputs name another machine's hardware.
      </p>
      <p>
        Audio plays from where QLab kept it. QLab records each file relative to the
        workspace, so copy the workspace together with its audio folder and every cue
        plays straight away.
      </p>
    </section>

    <section class="panel reveal delay-1" id="live">
      <h2>2. From a running QLab</h2>
      <p>
        For a show on a Mac you can reach over the network, a workspace whose last changes
        were never saved, or a QLab version whose files the import does not read. Cuerunner
        asks QLab for the show over QLab's own OSC interface, cue by cue.
      </p>
      <ol>
        <li>In QLab's workspace settings, let this computer in over OSC, with the
            workspace's passcode if it has one.</li>
        <li>In <strong>Bring in a QLab show&hellip;</strong>, the sentence under the file
            button reads <em>Or read it from a QLab that is running on this computer</em>.
            For a QLab on another machine, press <strong>this computer</strong> and type the
            Mac's address. The port is <code>53000</code>; the <strong>+</strong> after the
            address sets another.</li>
        <li><strong>Look for it</strong> lists the workspaces that QLab has open. Type the
            passcode beside the one you want if it asks for one, and press <strong>Bring it
            in</strong>.</li>
      </ol>
      <p>
        The file paths QLab reports are where the audio is on that Mac, so the report
        lists the files as missing. Copy the show's audio folder across and use
        <strong>Look in a folder</strong>, below.
      </p>
    </section>

    <section class="panel reveal delay-2" id="report">
      <h2>3. Read the report</h2>
      <p>
        The report opens as soon as the show does, as a sheet over the window. Its first
        line counts the cues that came across and how many are standing in, switched off.
        Under <strong>What became what</strong> it lists every QLab cue type in the show, how
        many cues of it there were, and what each became. Above that, by cue, each one a
        press away from its place in the running order:
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Heading</th><th>What it means</th></tr></thead>
          <tbody>
            <tr><td><strong>No match here</strong></td><td>The import has no cue of this kind yet: video, camera, text, light, live input, MIDI file, timecode, the start/pause/load/reset/go-to/target/arm/disarm cues, and AppleScript. Each is a wait cue, switched off so GO passes it by, under the QLab cue's own number and name, so the running order keeps its shape, and its notes say what it was and carry what it held — the script, the light command, the file, the cue it targeted. Nothing is dropped.</td></tr>
            <tr><td><strong>Close, with one thing to check</strong></td><td>Mapped, with one thing that could not be carried exactly: a level above unity, a fade of level and pan at once, a group whose children chain in a way no Cuerunner mode does, a network patch that does not say where it sends. The line says which.</td></tr>
            <tr><td>Cues that <strong>fire when they did in QLab, with the times written another way</strong></td><td>Counted in one line, with <strong>Which ones</strong> to list them. Each fires at the moment it fired in QLab. See <a href="#timing">timing</a>.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        A line near the top says whether every sound file the show plays is where QLab
        said. For the ones that are not, <strong>Look in a folder</strong> asks for a folder —
        the show's audio folder, a copy of it, a stick — and links every missing file it holds
        at once. It looks for each file by the path QLab knew it by, then by the last few
        folders of that path, then by its name, and never searches: two files with one name
        in different folders are never mistaken for each other. One file at a time is found
        as it is for any show: the <strong>Check</strong> lamp lists each missing file with
        <strong>Find it</strong> beside it.
      </p>
      <p>
        A show that went through Google Drive, a zip or a Windows copy often comes back with
        some characters in its file names replaced: <code>IT'S SURE A NICE VIEW HERE.mp3</code>
        arrives as <code>IT_S SURE A NICE VIEW HERE.mp3</code>. Where a file is not there
        under its own name, Look in a folder takes the one file in that folder whose name
        differs only by <code>' ’ : / ? " &lt; &gt; | *</code> becoming <code>_</code>, or by how
        an accent is encoded. When two files could both be it, it picks neither: the report
        names them, and you choose the file on that cue, by pressing the file's name in its
        sentence.
      </p>
    </section>

    <section class="panel reveal delay-2" id="mapping">
      <h2>What becomes what</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>QLab</th><th>Cuerunner</th></tr></thead>
          <tbody>
            <tr><td>Every cue</td><td>Number, name, colour (QLab's extra colours land in the nearest of the eight), notes, whether it is armed or skipped, pre-wait, continue mode, and QLab's own cue id.</td></tr>
            <tr><td>Audio</td><td>Sound: the file, start and end, loops (an infinite loop loops until a Release loop cue lets it go), rate, master level and the pan its first two outputs make. Its slices come across as slices, on the same music: each cut where QLab put its marker, each slice's play count, and a slice set to loop for ever is held in a loop until it is released. See <a href="#slices">slices</a>.</td></tr>
            <tr><td>Fade</td><td>Fade: its target, its length, level or pan, and <em>stop target when done</em>. The curve is an S-curve, QLab's own default.</td></tr>
            <tr><td>Stop</td><td>Stop, on the same target.</td></tr>
            <tr><td>Devamp</td><td>Release loop, on the same target. <em>Devamp currently looping slice</em> is what a Release loop cue does: the loop finishes the pass it is on and the music goes on into the next slice. <em>Devamp looping cue</em> is the same on a cue without slices; on one with slices the report says it moves on a slice. <em>Start next cue when target reaches the end of the current slice</em> has no Cuerunner equivalent and is reported; with <em>stop target</em> also ticked, the release stops its target as that loop ends.</td></tr>
            <tr><td>Group</td><td><em>Timeline</em> is a group that runs <strong>together, each at its own time</strong>, each child at its pre-wait. <em>Start random child</em> runs <strong>one at random each time</strong>. <em>Playlist</em> runs <strong>one after another</strong>. <em>Start first child and go to next cue</em> runs together, each at its own time, when its children auto-continue into each other, and one after another when they auto-follow. <em>Start first child and enter into group</em> runs <strong>one for each GO</strong>.</td></tr>
            <tr><td>Wait</td><td>Wait, of the same length.</td></tr>
            <tr><td>Memo</td><td>Heading, its name and notes kept.</td></tr>
            <tr><td>MIDI</td><td>MIDI for note on, note off, control change, program change and SysEx, on the port the workspace's patch names; Show control for MIDI Show Control's Go, Stop, Resume, Load and Reset.</td></tr>
            <tr><td>Network (QLab 4: OSC)</td><td>OSC, to the host and port of the workspace's network patch, its arguments typed as QLab types them.</td></tr>
            <tr><td>Cue list, second cue list, cart</td><td>Every QLab list is a list here, named above the running order with its own place for GO, and keeps QLab's id, so a remote that sent <code>/cue_id/{list}/go</code> to QLab sends it here. Its cues are the list's running order, not a group inside it. The first list that is not a cart is the main list. A cart is a wall of buttons, its buttons in the order the cart held them rather than at their grid places.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2" id="slices">
      <h2>Slices and vamps</h2>
      <p>
        A rehearsal track cut into slices in QLab plays the same here. QLab keeps a marker at
        the <em>end</em> of each slice with that slice's play count, and the piece after the
        last marker on its own; each count stays on the music it was set on. A slice set to
        loop for ever is held in a loop, whatever count it shows, and the Release loop cue
        aimed at the cue lets it finish its pass and moves on into the next slice. Select the cue and its cuts
        are on the waveform, each slice with its count, ready to check or move — see
        <a href="sound.html#slices-on-the-waveform">slices, on the waveform</a>.
      </p>
      <p>
        QLab workspaces also hold slices set to play <strong>0</strong> times, which QLab's
        own documentation does not describe. Cuerunner skips them: the music goes from the
        slice before straight into the slice after, to the sample, and a last slice of 0 ends
        the cue where it begins. That reading comes from the shows themselves — a bar of 0
        between two of 1, two copies of a cue that differ only by a last slice of 0 or 1, and a
        song whose releases land on the bars they are named for only if the 0 after its
        count-in is not played — not from a QLab specification, so the report says so: listen
        through each sliced cue before the show. A cue with no markers and a single slice of 0
        plays once.
      </p>
      <p>
        A cue carries up to 128 slices. One QLab cut into more plays its first 127 cuts and
        then straight through to the end, and the report says from where.
      </p>
    </section>

    <section class="panel reveal delay-3" id="timing">
      <h2>Timing</h2>
      <p>
        <em>Do not continue</em> ends the cue's sentence <strong>Then wait for GO</strong>,
        <em>auto-continue</em> <strong>Then start the next one too</strong> and
        <em>auto-follow</em> <strong>Then start the next one when this ends</strong>.
      </p>
      <p>
        QLab's auto-continue fires the next cue a post-wait after this one starts acting.
        Cuerunner starts the next one too the moment this one is fired, and reads no wait
        after it. So the next cue's delay is written to include this cue's delay and its
        post-wait, which puts it at the same moment, and the report counts it among the
        cues whose times are written another way. A group whose children auto-continue into
        each other becomes a group that runs together, each at its own time, with each child
        where the chain reached it.
      </p>
    </section>

    <section class="panel reveal delay-3">
      <h2>Next</h2>
      <p>
        <a href="./cue-list.html">Building a cue list</a> covers the cue types and groups
        the show now has. The <a href="../reference/formats.html#qlab">file formats
        reference</a> has what the import reads, its limits, and what each refusal means.
      </p>
      <div class="note">
        QLab is a trademark of Figure 53, LLC. Cuerunner is not affiliated with or endorsed
        by Figure 53. The import reads a show you already own, in the container format
        Apple's own frameworks write.
      </div>
    </section>
`
  },

  {
    path: 'reference/cue-list.html',
    section: 'Reference',
    title: 'The cue list',
    blurb: 'The running order, adding and ordering cues, numbers and names, every cue type, MIDI files, groups, and how a cue is timed.',
    body: `
    <section class="panel reveal">
      <h1>The cue list</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/cue-list.html">Building a cue list</a>.</p>
      <p class="doc-lede">
        A show is a list of cues in the order they happen. This is how to get one from a
        script to something you can run with one finger.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>The running order</h2>
      <p>
        The <strong>Order</strong> page shows the list the way it is run: one row for each
        press of GO. A press is the cue GO fires and everything that follows it without
        another press — the cues it hands on to, and the cues inside a group — so a row
        says what one finger does. A row with one thing in it says what that is; a row
        with several shows a mark for each, and opens into its own timeline when you stand
        on it. The count at the top right is the number of presses in the show, and the
        length of the sound in them end to end.
      </p>
      <figure class="figure">
        <a href="../assets/guide/02-cue-list.png">
          <img src="../assets/guide/02-cue-list.png" alt="The running order: numbered rows, each with its name, the first line of its note, what it does and how long it lasts, coloured lines down the margin joining each sound to the press that takes it away, and one press opened into its timeline." />
        </a>
        <figcaption>One row per press of GO. The lines down the margin are sounds still playing.</figcaption>
      </figure>
      <p>
        A sound that plays on past its own press draws a line down the margin, from the
        press that starts it to the press that fades or stops it, in a colour of its own:
        the dot beside a fade or a stop is the colour of the sound it takes away. A line
        that runs off the end of the show is a sound nothing stops, and the
        <strong>Check</strong> lamp lists it. A <strong>Heading</strong> is a line of its own
        between presses — Act One, Interval — and costs no GO; the first line of its note sits
        beside its name. A sound that has not been given its file reads <em>no file</em> where
        its waveform would be. A press that something besides GO can fire — a key, a clock
        time, timecode, MIDI, OSC or show control — carries a small mark beside its title,
        with the whole list a hover away.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Adding and ordering</h2>
      <p>
        <strong>Add</strong>, at the top of the running order, adds cues: <strong>Sound</strong>,
        <strong>Fade</strong>, <strong>Stop</strong>, <strong>Wait</strong>,
        <strong>Group</strong> and <strong>Heading</strong>, and the rest under
        <strong>More</strong>. A new cue lands after the one you are standing on, with a
        number between its neighbours — 14.5 between 14 and 15 — and with a group chosen it
        goes inside the group. Dragging a row moves the whole press; dropping audio files
        on the window (or choosing several from <strong>Add → Sound</strong>) adds a cue for each
        after the one you are standing on, and a <code>.mid</code> dropped the same way becomes a
        MIDI file cue. When several imported files share a repeated prefix, suffix or track
        numbers, a quiet note offers to strip them in one undoable edit — or press
        <strong>Review…</strong> to tweak each name first; the same offer appears as
        <strong>Tidy their names</strong> whenever several matching cues are held together.
      </p>
      <p>
        Three buttons at the top of the cue panel act on the cue you are standing on. The
        eye is <strong>Skip this cue tonight</strong>: the cue stays in the list, dimmed, and
        GO passes it by, which is how you take something out of a show without losing it;
        the same button puts it back. Beside it are <strong>Duplicate</strong>
        (<kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>D</kbd>) and <strong>Delete</strong>
        (<kbd>Delete</kbd>). The row of colours at the foot of the panel gives the cue's
        number a coloured tab in the running order. Undo is
        <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd>, or the arrow in the bar, and covers the
        last 50 edits.
      </p>
      <p>
        Several rows can be held at once. <kbd>Shift</kbd> and a press takes every row from
        the one you stand on to the one pressed, <kbd>Ctrl</kbd>/<kbd>⌘</kbd> and a press
        takes one more or lets it go, and <kbd>Shift</kbd> + <kbd>↑</kbd> or <kbd>↓</kbd> does
        it from the keys. The cue panel then speaks for all of them — <em>After each of
        them, wait for GO. They play at 80%, fading in over 0s and out over 2s.</em> — and a
        word changed there is written to every cue that has it, as one step to undo. Where
        they do not agree the word says so — <em>their own levels</em>, <em>their own
        times</em>, <em>do as each is set</em>. <strong>More they can do</strong> adds
        <strong>A wait before each</strong>, <strong>A wait after each</strong> and
        <strong>New numbers</strong>, which numbers them from a start you give in steps you
        give when you press <strong>Renumber</strong>. Under the sentence,
        <strong>Fade them out later</strong> and <strong>Stop them later</strong> add one
        cue aimed at all of them, <strong>Hear them</strong> plays them through, and the
        eye, Duplicate, Delete and the colours act on every one. Dragging one of them moves
        them all. Copy, cut and paste (<kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>C</kbd>,
        <kbd>X</kbd>, <kbd>V</kbd>) carry the held cues, a group with what is inside it, and
        paste lands after the cue you are standing on. A press on the empty floor under the
        rows lets go of everything.
      </p>
      <figure class="figure shot-narrow">
        <a href="../assets/guide/24-several.png">
          <img src="../assets/guide/24-several.png" alt="The cue panel with several cues held: one sentence speaking for all of them, buttons to fade, stop or hear them together, and the colour row under them." />
        </a>
        <figcaption>Several cues held at once: one sentence changes every cue in the set.</figcaption>
      </figure>
      <p>
        <kbd>↑</kbd> and <kbd>↓</kbd> move through the presses, and so do the two arrows
        beside GO. The row you stand on is the one GO fires.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Numbers and names</h2>
      <p>
        Numbers are yours: they are text, not positions, so <code>12.5</code> and
        <code>LX 12</code> are both fine and inserting a cue renumbers nothing. Names are
        what you read at speed, so name them for the moment in the show.
        Double-click a row, or press <kbd>Enter</kbd> on it, to rename it; the number and
        the name are also the two boxes at the top of the cue panel.
      </p>
      <p>
        Every cue has a <strong>note</strong>, under its sentence, where the box reads
        <strong>Go when…</strong>. Its first line appears under the cue's name in the
        running order, and beside the cue in the Show room when it is next, so a note is
        worth writing: "let it run under the scene change", "wait for the door". A cue
        pinned to a line of the script shows that line there instead.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>A cue is a sentence</h2>
      <p>
        The cue panel says the cue in one sentence — <em>Play rain.flac at 80%, looping,
        fading in over 4s. Then wait for GO.</em> — and the coloured words are its settings.
        Press a word to change it: a number opens a box to type in, a level a slider, a
        choice its list. <kbd>Esc</kbd> or a press anywhere else puts it away.
      </p>
      <p>
        A sentence holds only what the cue uses. The quiet <strong>+</strong> at its end
        offers the clauses it does not have yet, <strong>A delay first</strong> among them.
        What a cue can also do sits under the sentence as more sentences, each with a cross
        at its end that takes it out again; the ones it could have are offered at the foot,
        behind <strong>More it can do</strong> when there are more than two. Under those,
        <strong>How else it is fired</strong> holds what every cue has: a key, a time of
        day, a message from other gear, and what happens if it is fired again while it is
        running.
      </p>
      <p>
        After a cue has run, a line under its details says how the last run went:
        <em>Last played at 19:42:07, and took 0.31s</em>, or that it failed and why.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>The cue types</h2>
      <p>
        The <strong>Add</strong> menu holds them all, and the
        <a href="../reference/cue-types.html">reference</a> lists every field of each. In
        practice:
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>In the Add menu</th><th>What it is for</th></tr></thead>
          <tbody>
            <tr><td>Sound</td><td>Play a file. Level, pan, fades, loops, trims and routing.</td></tr>
            <tr><td>Fade</td><td>Ramp another cue's level, and optionally stop it at the end.</td></tr>
            <tr><td>Stop</td><td>Stop one cue, several, or everything, with or without a fade.</td></tr>
            <tr><td>Wait</td><td>Hold for a set time. The glue in a sequence.</td></tr>
            <tr><td>Group</td><td>Cues inside a cue: run them one after another, together on a timeline, one for each GO, or one at random.</td></tr>
            <tr><td>Heading</td><td>A line in the running order, with notes of its own. It fires nothing.</td></tr>
            <tr><td>Lights</td><td>Fade the lighting rig to a look, over sACN or Art-Net.</td></tr>
            <tr><td>ETC Eos</td><td>Fire a cue, press GO or Back, run a macro, set a submaster or send a command line over the show's ETC Eos connection.</td></tr>
            <tr><td>Mic / Mic scene</td><td>Mute one radio mic at its receiver, or move the sound desk to a scene you built.</td></tr>
            <tr><td>Video / Picture / Text / Camera</td><td>Put something on a screen.</td></tr>
            <tr><td>Live input</td><td>Open a microphone or a line input through the engine.</td></tr>
            <tr><td>Release loop</td><td>Let a looping cue out of its loop and play on.</td></tr>
            <tr><td>MIDI / OSC / Web request</td><td>Send a message to something else in the rig.</td></tr>
            <tr><td>MIDI file</td><td>Play a <code>.mid</code> to a synth, a click, or anything else on a MIDI port.</td></tr>
            <tr><td>Script</td><td>Run JavaScript, including a system command.</td></tr>
            <tr><td>Show control</td><td>MSC: GO, STOP and LOAD to a desk that speaks it.</td></tr>
            <tr><td>Timecode</td><td>Run a SMPTE clock — MTC, LTC and Art-Net — for the rest of the building to follow.</td></tr>
            <tr><td>Control</td><td>Act on other cues: start, stop, pause, cue up, jump to, skip or bring back.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2">
      <h2>Playing a MIDI file</h2>
      <p>
        A <strong>MIDI file</strong> cue (in the Add menu, under More) plays a Standard MIDI File
        to one port — the keys part of a backing track to a synth, a click to the band's in-ears,
        a sequence to a lighting desk that listens on MIDI. Press the file's name in the sentence
        to choose the file, and the line under it reads the file back: its format, its tempo, its
        length and the channels it uses, with its tracks listed by name behind the track count, so
        you know it is the file you meant. Pick the port in the sentence, and add
        <strong>A different speed</strong> if the band has moved the song's tempo; the cue's
        length follows, and it completes when the file does, so the cue after it can follow on by
        itself. <strong>Only part of the file</strong> plays from one time to another, and the
        sentence's <strong>once</strong> becomes a number of times or <strong>looping until
        stopped</strong>. <strong>Move or mute a channel</strong> sends one of the file's channels
        out as a different one — or not at all, to drop the part a player is covering live — and
        <strong>Another key</strong> transposes the notes for tonight, with the drums on channel
        10 left where they are. Start it part-way and every channel is set the way the file had
        it first, so the right sounds are on the right channels before the next note; stop it and
        every note it played is released, with the sustain pedal lifted.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>Groups</h2>
      <p>
        A group is a cue with cues inside it. Its sentence reads <em>Run the 3 things inside
        one after another</em>, and the last words are how it runs them:
      </p>
      <ul class="tight-list">
        <li><strong>one after another</strong> — its children in order, each after the one before.</li>
        <li><strong>together, each at its own time</strong> — each child after its own delay, counted from GO. With no delays that is everything at once: a bang, a blackout, three sends in one press.</li>
        <li><strong>one at random each time</strong> — one child, drawn at random, every child once before any repeats. Good for a stinger you do not want to be identical every night, or the same twice in a row.</li>
        <li><strong>one for each GO</strong> — one child per GO, starting again from the first after the last, so a walk-in playlist of thirty cues is thirty presses.</li>
      </ul>
      <figure class="figure">
        <a href="../assets/guide/07-timeline.png">
          <img src="../assets/guide/07-timeline.png" alt="A press opened in the running order: under its row, a ruler in seconds and one bar for each thing the press does, placed where it starts." />
        </a>
        <figcaption>A press that does two things: slide a bar sideways to change when it starts.</figcaption>
      </figure>
      <p>
        Stand on a press that does more than one thing and it opens: a ruler in seconds, and
        a bar for each thing at the moment it starts. Slide a bar sideways to change when it
        starts — its place on a group's timeline, or its own delay elsewhere; a slid bar snaps
        flush against GO and the start or end of other bars. A bar with a
        dashed edge starts when the one before it ends, and has no time of its own to move.
        Press a bar's name and the cue panel is that cue; with the press itself chosen, the
        panel reads as a paragraph, the group's sentence and then one for each thing inside,
        every word pressable where it stands. A group with one cue in it reads that cue on its
        row instead: with the group chosen, press that line to open the cue.
      </p>
      <p>
        While a press runs, a line crosses its bars at the moment it has reached. On a group
        run together, each at its own time, a press on the ruler is where the next GO starts
        it from: what comes before that moment is passed over. Pressed near the start or end of
        a bar it is that bar's edge; press the time it shows to start from the top again. GO
        uses it up, and choosing another press lets go of it.
      </p>
      <p>
        Stopping a cue inside a group is not the same as stopping the group: the group moves
        on from it. A group running one after another steps to the next child, one running
        together stops waiting for the one you took away, and one running one for each GO is
        left where it was, so the next GO fires the child after it.
      </p>
      <p>
        To put a cue in a group, stand on the group, or on a cue inside it, and add the cue
        there. To move one in, drag its row low onto the group's row: it goes in at the end.
        The cues inside a group are picked up by their names, on the open press or in the cue
        panel's paragraph: let go on another of them it goes in front of that one, and on the
        running order it leaves the group. Each move is one undo. A group's length is worked
        out from what is inside it.
      </p>
    </section>

    <section class="panel reveal delay-3">
      <h2>Timing: a delay, a wait after, and what follows</h2>
      <p>Three things decide how a cue behaves in time.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>In the cue panel</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td><strong>A delay first</strong>, from the sentence's <strong>+</strong></td><td>The sentence begins <em>After 2s,</em> and the cue waits that long after GO before it does anything.</td></tr>
            <tr><td><strong>Then wait for GO</strong>, the sentence's last words</td><td>Whether the next cue fires by itself: <strong>wait for GO</strong>, <strong>start the next one too</strong> (as soon as this one starts) or <strong>start the next one when this ends</strong>.</td></tr>
            <tr><td><strong>A wait after it</strong>, under How else it is fired</td><td><em>After it ends, wait 2s before the next one.</em> Offered where something is waiting for the cue to end: a cue that starts the next one when it ends, or one inside a group.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        <strong>Start the next one too</strong> chains cues that should happen together but
        stay separate cues, and <strong>start the next one when this ends</strong> is the one
        to reach for after a wait: a count-in that hands over to the music by itself is a wait
        that starts the next one when it ends. Cues chained either way are one press, so they
        are one row of the running order, with their timeline under it.
      </p>
      <div class="note">
        An audio cue does not hold the show. It starts, and GO moves on. That is why a
        sequence uses waits to time what comes next rather than waiting for the sound to
        finish — unless the sound starts the next one when it ends, which does wait for it.
      </div>
    </section>

    <section class="panel reveal delay-3">
      <h2>Next</h2>
      <p>
        <a href="./sound.html">Working with sound</a> goes into audio cues properly.
        <a href="./running.html">Running the show</a> is the night itself.
      </p>
    </section>
`
  },

  {
    path: 'reference/sound.html',
    section: 'Reference',
    title: 'Audio cues',
    blurb: 'The file and what plays of it, level, pan, fades, loops, slices and where the channels go.',
    body: `
    <section class="panel reveal">
      <h1>Audio cues</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/sound.html">Working with sound</a>.</p>
      <p class="doc-lede">
        Everything an audio cue can do, in the order you usually need it.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>The file, and what plays of it</h2>
      <figure class="figure shot-narrow">
        <a href="../assets/guide/03-inspector-audio.png">
          <img src="../assets/guide/03-inspector-audio.png" alt="The cue panel of a sound cue: its number and name, the sentence that says how it plays with each setting a coloured word, its note, its waveform, and under that the things it can also do." />
        </a>
        <figcaption>A sound cue: the sentence, the note and the waveform.</figcaption>
      </figure>
      <p>
        A sound cue's sentence starts with its file: <em>Play rain.flac at 80%</em>. Press the
        file's name to choose another. WAV, AIFF, FLAC, MP3, M4A and OGG all play. A file at a
        different sample rate to the device is resampled as it plays — pitch and tempo are
        unchanged.
      </p>
      <p>
        The waveform under the note is the file, and the handle at each end is where the cue
        starts and stops in it. Hold a handle and move it to start further in or end sooner;
        the panel then says <em>Starts 0:02.5 in and ends at 0:13.3</em>, and both times can be
        pressed and typed. <strong>Play only part of it</strong>, under the waveform, adds the
        same sentence. With no end set the cue plays to the end of the file.
        <kbd>+</kbd> and <kbd>−</kbd> look closer and further.
      </p>
      <p>
        <strong>Skip silence at its ends</strong> moves the start and end to the first and last
        sound in the file, so a cue fires on the sound rather than on whatever the editor left in
        front of it. Whether new cues do that from the start is on the Settings page, under
        Running the show: <strong>New sounds keep the silence at their start and end</strong>,
        and <strong>keep</strong> is the word to press.
      </p>
      <p>
        Press the waveform to put the cursor on a moment. <strong>Make two cues here</strong>
        splits the cue there, one up to the cursor and one from it on. While the cue is playing,
        a press on its waveform moves the music to that moment.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Level, pan and fades</h2>
      <p>
        The level is the percentage in the sentence; press it for a slider.
        <strong>Left or right</strong> adds where the sound sits between the speakers. The
        <strong>+</strong> at the end of the sentence adds <strong>A fade in</strong>, which
        ramps the cue up from silence when it starts, and <strong>A fade out at its end</strong>,
        which takes it down to silence before its own end — the end of its part of the file, or of
        its last loop — so a track that should not stop dead does not.
      </p>
      <p>
        To change a level while a cue is already playing, use a <strong>Fade</strong> cue
        pointed at it: <em>Fade House music to silence over 6s, then stop it.</em> The target, the
        level, the time and what happens after are all words to press, and a fade that stops its
        target is the usual way to take music out under dialogue. <strong>Fade it out
        later</strong>, at the foot of a sound cue's panel, adds that cue for you, already aimed.
      </p>
      <p>
        Every fade has a <strong>shape</strong>: the cue's fade in and fade out, a Fade cue, a
        Lights cue's fade. Press the fade's time and the shapes are under it — <strong>steady</strong>,
        <strong>gentle at both ends</strong>, <strong>quick at first</strong>, <strong>slow at
        first</strong>, <strong>equal power</strong> for a crossfade that does not dip — or
        <strong>a curve of your own</strong>, whose two handles you drag until it moves the way
        the moment wants. What is drawn is what plays.
      </p>
      <p>
        <strong>Loudness</strong> is the file's own gain, apart from the cue's level. Its button,
        <strong>Match the show at −23.0 LUFS</strong>, measures the file the way a broadcast meter does (EBU
        R128) and sets that gain so the cue plays at the show's loudness, its true peak kept under
        the ceiling; the line then reads <em>The file is turned down to 76%, which plays it at
        −23.0 LUFS</em>. The loudness the show aims for and the ceiling are in the Sound sheet,
        under <strong>The loudness sounds are matched to</strong>. With several sound cues
        held at once, <strong>Match their loudness</strong> does it for all of them in one step.
      </p>
      <p>
        <strong>Speed</strong> plays the file faster or slower, which moves its pitch with it.
      </p>
      <p>
        A <strong>Stop</strong> cue stops one sound, several, or everything, <strong>at once</strong> or
        <strong>fading over</strong> a time you set. <strong>A wait for the fade to finish</strong>
        holds the show until that fade is done, which matters when the next cue starts the moment
        this one ends. <strong>Stop it later</strong> on a sound cue's panel adds one aimed at it.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>Loops and holding</h2>
      <p>
        The sentence says how many times the cue plays. Press <strong>once</strong> for a number
        of times or <strong>looping until stopped</strong>; what repeats is the part of the file
        between its start and its end.
      </p>
      <p>
        A cue that loops until stopped holds for as long as the scene needs, and a
        <strong>Release loop</strong> cue lets it go: <em>Release Rain from its loop and let it
        play on</em>. The loop finishes the lap it is on and the file plays out to its end — the
        underscore that holds for a scene change of unknown length and then resolves properly.
        <strong>Release it later</strong>, on the looping cue's panel, adds that cue already
        aimed. Press <strong>let it play on</strong> to have it <strong>stop it as that loop
        ends</strong> instead. A looping video is released the same way, picture and sound
        together, and always plays on.
      </p>
      <p>
        A cue that loops and has nothing to stop, fade or release it is on the
        <strong>Check</strong> lamp's list, and its line in the margin of the running order runs
        off the end of the show.
      </p>
      <p>
        For music with more than one place to hold, cut the cue into <a href="#slices-on-the-waveform">slices</a>
        on its waveform.
      </p>
    </section>

    <section class="panel reveal delay-2" id="slices-on-the-waveform">
      <h2>Slices, on the waveform</h2>
      <figure class="figure shot-narrow">
        <a href="../assets/guide/20-slices.png">
          <img src="../assets/guide/20-slices.png" alt="The waveform of a sliced cue while it plays: a line and a grip at each cut, and over each slice how it plays — once, held, skipped. The held slice is lit, with the note that it is on its second pass and what will release it." />
        </a>
        <figcaption>A sliced cue, holding in its loop.</figcaption>
      </figure>
      <p>
        A slice is a piece of the cue's music between two <strong>cuts</strong>, and it plays a
        number of times, not at all, or round and round until it is released. Every cut is a
        line on the waveform with a grip on it, and every slice says how it plays in the strip
        along the top: <strong>once</strong>, <strong>twice</strong>, <strong>held</strong> over a
        tinted slice, and <strong>skipped</strong>, struck through over a hatched one. The cue
        plays the intro once, holds on the groove until it is released, plays the bridge twice
        and holds again — each change landing on its sample. The sentence counts them:
        <em>Play interval-music.flac at 70%, in 3 slices</em>.
      </p>
      <ul class="tight-list">
        <li><strong>Make a cut</strong> — press the waveform to put the cursor on the note and press <kbd>M</kbd> or <strong>Cut here</strong>, or double-click the waveform. While the cue plays, <kbd>M</kbd> cuts where the music is.</li>
        <li><strong>Move one</strong> — hold its grip and move it. It lands on a note near the pointer and then on the zero crossing beside it, so the cut does not click; hold <kbd>Shift</kbd> for a free hand. Cuts stop against each other rather than cross. With the grip chosen, <kbd>←</kbd> <kbd>→</kbd> nudge it 10 ms, 100 ms with <kbd>Shift</kbd> and 1 ms with <kbd>Alt</kbd>.</li>
        <li><strong>Take one out</strong> — <kbd>Delete</kbd> on a chosen grip, or the cross beside it. The slices either side join and keep the <em>earlier</em> one's count.</li>
        <li><strong>Say how a slice plays</strong> — press its word and choose once, twice, 3 or 4 times, <strong>more times</strong> for a larger count, <strong>held in a loop until it is released</strong>, or <strong>skipped</strong>. With the word chosen, <kbd>↑</kbd> <kbd>↓</kbd> step the count, a digit sets it (<kbd>0</kbd> skips) and <kbd>H</kbd> holds it.</li>
      </ul>
      <p>
        Each of those is one edit, and one <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd> takes it
        back — a whole move of a grip included. Look closer to place a cut on a note.
        <strong>Make it one piece again</strong>, where the sentence's slices are listed, takes
        every cut out.
      </p>
      <p>
        While the cue plays, the slice the music is in is lit, and a held one counts its passes
        and names the cue that will let it go — <em>Pass 2. Release the groove lets it go</em> —
        or says that nothing is set to release it yet. A Release loop cue set to <strong>stop it as that loop ends</strong> ends the cue
        there instead.
      </p>
      <p>
        A skipped slice is a cut bar, or the bar a recording repeats after a hold: the music goes
        from the slice before straight into the slice after, and a skipped last slice ends the
        cue where it begins. In a cue with slices, the words <em>in 3 slices</em> stand
        where the sentence's loop count was.
      </p>
      <p>
        None of these jumps leaves a gap — a loop going round, a skipped slice, a release, a
        Control cue's jump to a later slice — whether the file is a long one played from disk
        or a short one held in memory. Where the music either side of a jump does not meet, the
        jump is made over a 3&nbsp;ms crossfade, so a slice cut away from a zero crossing does
        not click; where it does meet, it is joined sample for sample. Each pass and each slice
        still starts on its own sample, so a release lands where it always did.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>Where the channels go</h2>
      <p>
        <strong>Where it comes out</strong>, under a sound cue's waveform, adds the sentence
        <em>Goes to the main output straight through</em>. Its last words are the three ways:
      </p>
      <ul class="tight-list">
        <li><strong>straight through</strong> — the file's channels play in order on the device. Stereo file, stereo out.</li>
        <li><strong>through the grid below</strong> — a grid of the file's channels against the device's, where you press the crossings you want and set each one's level. One channel can feed several outputs, and several can meet on one. This is how a mono effect reaches four zones, or a stereo file lands on outputs 7 and 8.</li>
        <li><strong>but is kept silent</strong> — the cue runs and takes its time, and sends nothing. Useful as a placeholder that keeps a sequence's timing honest.</li>
      </ul>
      <p>
        The meter beside Stop, at the foot of the window, opens the <strong>Sound</strong> sheet.
        Its first sentence is the device — <em>Sound comes out of Scarlett 18i20</em> — and the
        rate, the buffer and how many of its outputs are used are words in it. Each output has a
        level and a switch there, beside the show's <strong>Volume</strong>, and <strong>Play a
        test</strong> plays the first few seconds of the show's first sound without moving the
        show. <strong>Chasing a crackle or a delay?</strong> opens what the engine is actually
        doing: its rate, its buffer, how long sound takes to leave the device, and what has
        dropped out.
      </p>
      <p>
        Sound → Another output names a set of outputs — Mains, Foldback, Delays — so a cue says
        where it goes by name: press <strong>the main output</strong> in the cue's sentence and
        choose the name, and a grid then addresses that output's own channels. When the rig
        changes, change the named output, not every cue. Each named output has its level and its
        switch in the Sound sheet.
      </p>
      <p>
        A named output can play on another interface: press <strong>The main output</strong> in
        its line and choose the device — the band's in-ear rack beside the house system, a
        second USB interface for the delays. The engine plays every device the outputs name at
        once, opened when the show loads so the first cue on one starts at once, and holds each
        to the main device's clock, so a cue sent to two of them stays in phase all night rather
        than drifting apart. The volume, Pause, Stop, fades and live inputs reach them all. If
        one goes — unplugged, taken by another program — its cues stop, the rest of the show
        plays on, and its outputs play on the main device, marked <strong>On the main output for
        now</strong>, until <strong>Reconnect</strong> brings it back. A show opened on a machine
        that has not got one of its devices says the same of each output that fell back.
      </p>
      <p>
        <strong>Hear it</strong>, under the waveform, plays the cue on the show's listening
        output — headphones at the desk — without firing anything: the show does not move.
        <strong>Hear the whole file</strong> is beside it when the cue plays only part. Choose
        the listening output in the Sound sheet, in the sentence <strong>A cue heard on its
        own, away from the audience, plays through…</strong>, or answer <strong>Listen on</strong>
        the first time; it is one of the named outputs. A show with no named outputs has nowhere
        apart from the house to listen, so no cue offers it.
      </p>
      <p>
        A <strong>Live input</strong> cue plays a microphone or a line input through the engine
        with the same level, pan, routing, named outputs and fades as a file: <em>Open the usual
        input channels 1 and 2 at 100%</em>. Press the input and the channels to choose them; the
        meter under the note shows the level, the rate and how far behind the input sounds. It
        stays open until it is stopped, or the <strong>+</strong> gives it <strong>A length</strong>
        and it closes itself when that is up. A separate interface works: the engine follows its
        clock and keeps the buffer steady. If the input is unplugged, its cues stop and record
        <em>audio device lost</em>, an alarm names the input, and the rest of the show plays on.
        Plug it back in and fire the cue again: that opens it.
      </p>
      <p>
        On Windows, the Sound sheet's first sentence also says how the sound leaves the machine:
        through <strong>Windows audio</strong>, the platform's own mixer, or
        <strong>ASIO®</strong>, which drives an interface through its own driver instead.
        ASIO is the one for a rig whose interface has its own driver — a professional one, or a
        virtual one like Dante Virtual Soundcard — and for setting the buffer on the
        interface rather than letting Windows mix. While the show is open that driver is
        held by Cuerunner alone, and its own control panel owns the sample rate, the buffer
        and the channel count; Cuerunner reports what it was given, and the delay it shows
        is the driver's own. One driver at a time, and the whole
        interface's outputs, up to 32 channels. A machine with no ASIO driver says so
        when you choose it, and a driver that asks for a reset reopens the device — the
        show stops for that instant and the Sound sheet says why.
      </p>
      <p class="asio-mark"><img src="../assets/asio-compatible.svg" alt="ASIO Compatible" /> ASIO is a registered trademark of Steinberg Media Technologies GmbH.</p>
    </section>

    <section class="panel reveal delay-3">
      <h2>Next</h2>
      <p>
        <a href="./running.html">Running the show</a>, or the
        <a href="../reference/cue-types.html">field-by-field reference</a> for audio, fade,
        stop and devamp cues.
      </p>
    </section>
`
  },

  {
    path: 'reference/video.html',
    section: 'Reference',
    title: 'Video and outputs',
    blurb: 'Screens, video, picture, text and camera cues, layers, blend modes, placing, masks, corner pin, soft edges and clocks.',
    body: `
    <section class="panel reveal">
      <h1>Video and outputs</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/video.html">Video and outputs</a>.</p>
      <p class="doc-lede">
        Pictures go to <strong>screens</strong> — windows Cuerunner keeps open for the show,
        one per projector or TV — and four cue types put them there: <strong>Video</strong>,
        <strong>Picture</strong>, <strong>Text</strong> and <strong>Camera</strong>. All of it is free.
      </p>
    </section>

    <section class="panel reveal delay-1" id="outputs">
      <h2>Adding a screen</h2>
      <p>
        Open the <strong>Screens</strong> page from the rail and press <strong>Add a
        screen</strong>. A black window opens: that is the screen, and it stays open for as long
        as the show has it, so a cue that follows another lands on a picture that was never taken
        down — there is no black frame between cues. Each screen's card shows a live picture of
        what it is showing, so you can see the projector from the desk, and says under it which
        cues are up.
      </p>
      <p>
        A screen's sentence puts it somewhere: <em>Screen 1 shows in a window on this
        screen</em>, which you can drag and size, or on one of this computer's displays,
        <strong>filling it</strong>. Press the words to change them. A screen that fills a display
        never takes the keyboard, so GO stays with the running order.
        Where a screen goes is kept on <em>this computer</em>, not in the show file: the same
        show opens in rehearsal on a laptop and on the night on the venue's projectors, and
        each machine remembers its own places. The screen's name, its size, its clock and its
        lining up travel with the show.
      </p>
      <p>
        A display that is not connected when the show opens is not a failure: the screen opens
        as a window instead, with a red banner across it saying which display it was meant
        for, and its card says the same. It moves back as soon as the display is plugged in.
      </p>
      <p>
        <strong>Show names</strong> writes each screen's name across it for three seconds.
        <strong>Test picture</strong> puts a grid, the centre, the corners and colour bars over
        one screen, at its own resolution, for lining a projector up.
      </p>
    </section>

    <section class="panel reveal delay-1" id="video">
      <h2>A video cue</h2>
      <p>
        Add one from the <strong>Add</strong> menu, under More, and press the file's name in its
        sentence — <em>Play titles.webm on Screen 1 at 70% volume, once</em> — to choose the file.
        MP4 (H.264), WebM (VP8, VP9, AV1) and the other formats Chromium decodes all play. The
        picture sits under the note as it will sit on the screen, with the file's size and length.
        <strong>Only part of it</strong> plays from one time to another, the sentence's
        <strong>once</strong> becomes a number of times or <strong>looping until stopped</strong>
        (a Release loop cue lets it go), and <strong>Hold its last frame</strong> keeps the final
        frame up when it ends — the cue then runs until it is stopped, the way a held picture does.
      </p>
      <p>
        While it plays, the panel has <strong>Hold</strong> and a slider for where it is. A held
        video stands on the frame it is on, its sound taken away, and <strong>Carry on</strong>
        resumes from exactly there.
      </p>
      <h3>Its sound</h3>
      <p>
        A video's sound plays through the audio engine as an ordinary voice — the level in its
        sentence, and <strong>Sound to one side</strong>, <strong>How its sound fades</strong>
        and <strong>Where its sound goes</strong> under it, the same routing and meters an audio
        cue has — and the picture is silent. Both start on the engine's
        clock at the same instant, and the screen keeps the picture on that clock frame by
        frame: a small drift is closed by playing the picture a touch fast or slow, a large one
        by moving it. However long the video, picture and sound stay together. A Fade cue aimed
        at the video's <strong>sound</strong> fades the sound; a Stop cue with a fade takes
        both down together. <strong>Hear it</strong>, under the picture, plays the sound on the
        listening output without running the cue.
      </p>
      <p>
        A video with no sound track plays as a picture alone, and its cue ends with it. The
        sound of an MP4 or MOV plays everywhere; a WebM's or MKV's needs a decoder this machine
        has — on Windows that is the system's own, and where it has none the picture plays
        silent and the panel says the video has no sound of its own.
      </p>
    </section>

    <section class="panel reveal delay-2" id="pictures">
      <h2>Pictures and text</h2>
      <p>
        A <strong>Picture</strong> cue shows a still — PNG, JPEG, GIF, WebP, SVG and the rest.
        The <strong>+</strong> at the end of its sentence adds <strong>A time to stay up</strong>;
        without one it stays until it is stopped. A <strong>Text</strong> cue draws the words you
        type under its sentence, and the line below them is how: <em>Set in Georgia at size 72,
        yellow, bold italic, bottom left</em>, the last being one of nine places on the screen.
      </p>
    </section>

    <section class="panel reveal delay-2" id="camera">
      <h2>A live camera</h2>
      <p>
        A <strong>Camera</strong> cue shows a live picture on a screen until it is stopped,
        with the fades, layer, blend and placing every picture has. The first word of its
        sentence chooses the source. This computer's cameras are listed by name — a webcam, a USB
        camera, an HDMI capture card. The list comes from the screen windows, the one place
        Cuerunner opens a camera, so open a screen first. The show keeps the camera's
        <em>name</em>, so the venue machine finds the same
        model; each machine keeps its own pick of the exact device, so two cameras with one name
        are never confused. A camera that is stood on is opened ahead of its GO, so its picture
        is live the moment it is asked for.
      </p>
      <p>
        If the camera is not connected, the screen says so in a banner across it —
        <em>Camera Stage cam is not connected</em> — the screen's card says the same, and the
        cue keeps running: plug the camera in and the picture comes up by itself. A cable pulled
        mid-show does the same.
      </p>
      <p>
        <strong>A stream on the network</strong> takes an address: HTTP video, an HLS playlist
        (<code>.m3u8</code>), or MJPEG — what most IP cameras and phone camera apps serve. A login
        in the address (<code>http://user:password@camera/…</code>) is passed on. The stream is
        fetched by Cuerunner itself, only from the address a cue names. RTSP is not supported:
        use the camera's HTTP, MJPEG or HLS address.
      </p>
      <p>
        On a Mac, the first camera cue asks for camera access once; if it was refused, allow
        Cuerunner under Camera in the Mac's Privacy &amp; Security settings.
      </p>
    </section>

    <section class="panel reveal delay-2" id="layers">
      <h2>Layers, fades and crossfades</h2>
      <p>
        Every picture cue's sentence names its screen: press it to choose another.
        <strong>A layer</strong>, under the sentence, stacks the picture: higher
        is in front, and pictures on one layer stack in the order they were fired, the newest
        in front — so a title on layer 5 sits over every video on layer 1. Pictures layer;
        nothing is taken down because another went up, unless you ask for it.
      </p>
      <p>
        <strong>A fade in</strong>, from the sentence's <strong>+</strong>, starts on the
        picture's first frame on screen, not on the GO, so a file that takes a moment to open
        never jumps in half-faded. <strong>A fade out at its end</strong> lands on the picture's
        own end — the end of a video's last pass, or of a picture's or text's time up.
      </p>
      <p>
        Press <strong>fading in</strong> and choose <strong>dissolving in from what is up</strong>
        for a crossfade: the video or picture dissolves in from whatever is on its
        screen at or below its layer, over its fade-in. The dissolve is exact: half way
        through, the screen is half the old frame and half the new, so nothing dips through
        black and a letterboxed video's bars dissolve to black rather than to the picture it
        replaced. When it lands, what it replaced is taken down and its cue is stopped; a
        video it replaced takes its sound down over the same time. With nothing on the screen,
        a dissolve simply fades up. A title on a layer above stays exactly where it is.
      </p>
      <p>
        A <strong>Fade</strong> cue aimed at a picture changes how solid it is — <em>Fade Title
        to invisible over 3s, then take it away</em> — with the same curves a sound fade has.
        <strong>See-through</strong>, under a picture cue's sentence, is the level the picture
        rests at; changing it while the picture is up changes it at once.
      </p>
      <h3>Blend modes</h3>
      <p>
        <strong>A blend</strong> says how a picture is laid over what is behind it:
        <strong>laid straight over it</strong>, <strong>multiply</strong>, <strong>screen</strong>,
        <strong>overlay</strong>, <strong>darken</strong>, <strong>lighten</strong>,
        <strong>colour dodge</strong>, <strong>colour burn</strong>, <strong>hard light</strong>,
        <strong>soft light</strong>, <strong>difference</strong>, <strong>exclusion</strong>,
        <strong>add</strong> and <strong>subtract</strong>. Screen or add a flare or a smoke
        loop over a scene so its black disappears; multiply a gobo or a texture over it so its
        white does. How solid the picture is sets how much of the blend shows. Every mode draws the
        same on the GPU and on the 2D fallback.
      </p>
      <h3>The next GO</h3>
      <p>
        <strong>Come down on the next GO</strong> takes the picture down — over its own fade
        out — the next time GO is pressed, whatever that GO fires: a caption, a title card, a
        still between scenes. A cue that does not say follows the show, which says it once at the
        foot of the Screens page: <strong>Pictures stay up until their own cue takes them
        down</strong>, or <strong>the next GO</strong>, so a show of surtitles need not say it on
        every cue. A GO from a trigger or a desk counts the same as the button. It is the next
        GO <em>in the picture's own list</em>: a sound effect fired from a wall of buttons leaves
        the main list's captions up. A picture the GO's own dissolve is taking away is left
        to the dissolve.
      </p>
    </section>

    <section class="panel reveal delay-2" id="geometry">
      <h2>Where a picture sits</h2>
      <p>
        The line under a picture's sentence says where it sits: <em>It fits inside the
        screen</em>. Press <strong>fits inside</strong> and the picture fits (all of it, with
        bars), <strong>fills</strong> (the overspill cut off), <strong>is stretched</strong> to
        the screen's shape, or <strong>keeps its own size</strong>, dot for dot. Then take hold
        of the picture in the panel: drag it to move it, a corner to size it, the handle above it
        to turn it, and <strong>Crop</strong> to cut from each edge. The line follows —
        <em>at 68.3% size, 13.3% right and 11.3% up of the middle, turned 10°</em> — and each
        number can be pressed and typed. Every one of them applies while the picture is up.
      </p>
      <h3>Moving it</h3>
      <p>
        <strong>A move</strong> moves a picture over its own play. It adds a line —
        <em>By 4s it has moved gently to be at…</em> — with a time (from the picture's first
        frame), a size, a place, a turn and a crop, and how it gets there:
        <strong>steadily</strong>, <strong>starting slowly</strong>, <strong>slowing to a
        stop</strong>, <strong>gently</strong>, or <strong>in one jump</strong>.
        <strong>Another move</strong> adds the next. The buttons under the picture step through
        the start and each move, so you place the picture for that moment by hand.
        The picture starts where its own line puts it and stays where the last move left it. A
        held picture's moves hold with it.
      </p>
      <p>
        A <strong>Fade</strong> cue moves a picture that is up. Aimed at a picture it offers
        <strong>A slide</strong>, <strong>A change of size</strong>, <strong>A turn</strong> and
        <strong>A crop</strong>, each with its target; with no change in how solid the picture is,
        the sentence reads <em>Move Title over 3s</em>. It moves from wherever the picture is when
        the fade starts, over the fade's time and curve, and the picture stays where the fade left
        it. Something you then change by hand on the picture's own cue is yours again.
      </p>
    </section>

    <section class="panel reveal delay-2" id="mirrors">
      <h2>Mirrors and masks</h2>
      <p>
        <strong>Copy another screen</strong>, on a screen's card, makes it a mirror: it
        shows that screen's pictures exactly as that screen composes them — a confidence monitor
        at the desk, or a second projector stacked on the first for brightness. A mirror keeps
        its own display, clock and corners; a picture cue cannot be pointed at a mirror, only
        at the screen it copies.
      </p>
      <p>
        <strong>Cut the picture to a shape</strong> lays an image over a screen's pictures as a
        mask: <em>Its pictures show only where mask.png is white</em>. Press <strong>white</strong>
        for <strong>black</strong>, or for <strong>solid</strong> and <strong>see-through</strong>
        to read the image's transparency instead. Draw it on the test
        picture's grid to mask a set piece or a proscenium. The mask is stretched to the screen
        and pinned with the picture; the clock and test picture are drawn over it. A mirror with
        no mask of its own shows its source's. While the mask's file is still being read (as a
        screen opens, or after it recovers), the screen stays black rather than show what the mask
        hides. A mask that cannot be read is said on the screen's card and the pictures are drawn
        unmasked.
      </p>
    </section>

    <section class="panel reveal delay-3" id="projector">
      <h2>Corner pin and soft edges</h2>
      <p>
        A projector that is not square to its screen throws a keystoned picture.
        <strong>Line it up</strong>, on the screen's card, shows the picture with a handle at each
        corner and each edge. Drag a corner to where the picture should reach, and the whole
        frame — text and the clock included — is laid onto that shape in perspective. Pull an edge
        inward to fade the picture to black towards it, for two projectors whose pictures
        overlap; the curve those soft edges fade on bends the ramp for the projectors' gamma.
        The arrow keys move the handle you chose, and <strong>Start again</strong> puts everything
        back. All of it is part of the show, because it belongs to the venue's rig as the show was
        teched on it.
      </p>
      <p>
        A screen draws on the computer's GPU. On a machine whose graphics Chromium will not
        use it draws the same picture with its 2D fallback, and Line it up says that its picture
        is not pinned to the corners — that one thing needs the GPU.
      </p>
    </section>

    <section class="panel reveal delay-3" id="timers">
      <h2>Clocks</h2>
      <p>
        <strong>A clock over the picture</strong>, on a screen's card, draws one over it:
        <strong>the time</strong>, <strong>the show clock</strong> (from the first GO since the
        show was opened), or <strong>time left in the cue</strong> — the most recently started
        cue that has an end — in the corner you choose. At the foot of the page, <strong>A
        floating clock on this screen shows…</strong> opens a small window that stays on top of
        everything else on this computer, counting the same way — for the operator, not the
        audience.
      </p>
    </section>

    <section class="panel reveal delay-3" id="safety">
      <h2>When things go wrong</h2>
      <p>
        Stop takes every screen's pictures down with the sound, whichever surface raised it. A
        screen whose window crashes reloads in place and puts back every picture it had, where each
        would have been by then — the record is kept by the app, not by the window. A picture
        whose file is missing is listed by the <strong>Check</strong> lamp and said on its cue.
      </p>
    </section>
`
  },
  {
    path: 'reference/running.html',
    section: 'Reference',
    title: 'Running and updates',
    blurb: 'GO, Stop and panic in detail, the three rooms, lists and walls of buttons, the Activity page, the pre-show check and updates.',
    body: `
    <section class="panel reveal">
      <h1>Running and updates</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/running.html">Running the show</a>.</p>
      <p class="doc-lede">
        Three keys and one bar. This is what they do and what to check before the house
        opens.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>The transport</h2>
      <div class="cards three-col">
        <article class="card state-go">
          <h3>GO</h3>
          <p><kbd>Space</kbd>, or the button. Fires the press named on the button, then stands on the next one. A cue skipped tonight is passed by. After the last press the button reads <strong>End of the show</strong> and GO fires nothing: the show starts again when you stand on the press to start it from.</p>
        </article>
        <article class="card state-stop">
          <h3>Stop</h3>
          <p><kbd>Esc</kbd>, or the button. Stops everything that is running: sound, pictures, waits, sequences, scripts. Opening another show, or starting a new one, stops the one that was playing the same way. Doing either while cues are running, or closing Cuerunner, asks first, and <strong>Keep running</strong> is the answer <kbd>Enter</kbd> and <kbd>Esc</kbd> give.</p>
        </article>
        <article class="card state-panic">
          <h3>Panic</h3>
          <p><kbd>Shift</kbd> + <kbd>Esc</kbd>, which the Stop button's tip calls <em>cuts dead</em>. Everything stops over a fifth of a second instead of a hard cut, and anything stuck is released.</p>
        </article>
      </div>
      <p>
        Stop cuts, unless the show asks for a fade: on the Settings page, under Running the
        show, press the words in <strong>Stop cuts everything at once</strong> and it
        <strong>fades everything out over</strong> a time you set. A second Stop during that
        fade cuts what is left.
      </p>
      <p>
        Panic has no button on the transport on purpose: it is the one press you do not
        want a sleeve to find at the wrong moment. It is on the keyboard, and
        it can be fired from the rig — see <a href="./console.html">firing cues from a
        console</a>.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>What is playing and what is next</h2>
      <p>
        The transport along the foot of the window is on screen in every room. The GO button
        names what it will fire: the number and name of the press you are standing on. The two
        arrows at its left stand on the press before and the press after, as <kbd>↑</kbd> and
        <kbd>↓</kbd> do.
      </p>
      <p>
        The running order says the rest: a playing row is lit and counts down, the lines in the
        margin show which sounds are still going, and a press whose cue failed says so on its
        row.
      </p>
      <p>
        <strong>Pause</strong> (<kbd>P</kbd>, or the button beside the arrows) holds the whole show
        where it stands: every sound goes quiet over a few milliseconds and keeps its place in
        its file, a MIDI file lets go of its notes where it stands, and every wait, delay,
        fade and handover waits with it. The button reads
        <strong>Resume</strong> while it is held, and the show goes on from exactly where it
        stood. GO waits for the resume rather than firing over a held show; Stop and panic end
        the hold along with everything else. A video can be held on its own while the rest
        plays on, with <strong>Hold</strong> on its cue panel, and a MIDI file with
        <strong>Pause it</strong>.
      </p>
      <p>
        At the transport's right is what leaves the engine: a <strong>meter</strong> for the
        output's first two channels, read after the volume, and the <strong>volume</strong>
        slider, from silence to +6 dB, double-click for normal. Press the meter and the
        <strong>Sound</strong> sheet opens; once the output has reached full scale the meter is
        marked, and the sheet says so until you press <strong>Clear</strong>. The volume is this
        computer's, not the show's: the level a room wants belongs to the room, and an engine
        that restarts mid-show is given it again.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>The three rooms</h2>
      <p>
        The tabs in the middle of the bar are the window's three rooms. <strong>Build</strong>
        is where the show is made: the rail, the running order and the cue panel.
      </p>
      <p>
        <strong>Show</strong> (<kbd>F5</kbd>, or its tab) puts the show in large type on a dark
        ground for running it. The press GO fires next is the large one, with its number, its
        name, what it will do, and either the first line of its note or, when it is pinned to
        the script, the line it goes on with the two lines before it. What is done is set back
        above it, what is coming is below, and the time of day is in the bar. On the right is
        <strong>Playing</strong>: everything that is sounding, each with the time it has left,
        a <strong>Fade out</strong> that takes it down over three seconds and a
        <strong>Stop</strong> of its own, and under them the mic packs' batteries. Nothing in the
        room edits the show, so a hand that meant to press GO cannot drag or delete a cue. The
        transport keys work as always, and <kbd>F5</kbd> again goes back to Build.
      </p>
      <p>
        <strong>Rehearse</strong> is the same room with two things more. Press a row and you
        stand on it — "back to the top of the scene" is one press — and the right side has a
        second tab, <strong>Cue</strong>, with the cue panel of the press you are standing on,
        so a level or a fade can be changed between runs without leaving the room. A press on a
        playing sound's waveform there moves the music to that moment: the rehearsal "back to
        the second verse".
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Lists and walls of buttons</h2>
      <p>
        A list can be shown as a <strong>wall of buttons</strong> (<kbd>F6</kbd> in Build): one
        button per cue at the top of the list, a group as one button, and a press
        plays that cue wherever the show is standing: the doorbell, the phone, the crash, in
        whatever order the scene asks for them. The first ten answer the number keys
        <kbd>1</kbd>–<kbd>9</kbd> and <kbd>0</kbd> while the wall is in view. A playing button
        counts down and has its own stop, and the pencil on a button chooses it without playing
        it, so its cue panel can be changed.
      </p>
      <p>
        A show can hold several <strong>lists</strong>, named above the running order: the main
        sequence, a wall of effects, the pre-show loop. <strong>Another list</strong>, under
        More in the Add menu, adds the second; after that the <strong>+</strong> beside the
        names adds more. Press the name of the list in view and it opens as a sentence —
        <em>This list is a running order</em> — where you press <strong>running order</strong>
        to make it a <strong>wall of buttons</strong>, type a new name, add <strong>A
        colour</strong>, <strong>Leave it out tonight</strong>, or delete the list with its cues,
        after asking. Drag a name to move it among the others. Each list keeps its own
        place: GO, <kbd>Space</kbd> and the arrows act on the list in view, and a list you come
        back to is standing where you left it. Cues playing in another list play on, and its
        name shows a dot while they do. Drag rows or buttons onto a list's name to move them
        there. A list left out tonight fires nothing, by GO, trigger or the
        clock. Once a cue in the show fires from timecode, the list's sentence can also say
        whether its cues follow timecode or ignore it, and how many frames late or early the
        list sits on the clock. <kbd>Ctrl</kbd> + <kbd>Page Up</kbd> and <kbd>Page Down</kbd>
        walk through the lists. Every one of these changes is
        one <kbd>Ctrl</kbd>+<kbd>Z</kbd>.
      </p>
      <p>
        Each button on a wall has a key cap in its corner. Press it and then a key to give the
        button a key of its own: that key plays it wherever the show is standing, with the main
        list in view. Backspace takes the key away.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>When something is wrong</h2>
      <figure class="figure">
        <a href="../assets/guide/08-run-log.png">
          <img src="../assets/guide/08-run-log.png" alt="The Activity page: what is connected, and under it what happened, line by line with the time and what did it, a failed web request among them in red." />
        </a>
        <figcaption>The Activity page, with a failure in it.</figcaption>
      </figure>
      <p>
        The <strong>Check</strong> lamp at the right of the bar is the show's state in one
        word: a count of things to check, or, with nothing waiting, <strong>Check</strong> in
        the Build room and <strong>Ready</strong> in the other two. Press it for the list — the
        show, sound, mics, connections and the file, and any alarm still standing — with a
        button beside each thing that can be put right from there. A show that uses MIDI on a
        copy of Cuerunner that has none is on the list too. A cue that failed says so on its own row, in the
        running order and in the Show room — <em>Failed:</em> and the reason — until it is
        run again.
      </p>
      <p>
        The <strong>Activity</strong> page — the pulse at the foot of the rail — is the
        session's history: every cue fired, every message sent, and every failure with its
        reason. It holds the last 500 lines and is not saved with the show. Press
        <strong>everything</strong> in <strong>Showing everything</strong> to narrow it to
        <strong>problems</strong>, <strong>what the cues did</strong> or
        <strong>what came in</strong>, and <strong>Find</strong> searches it. With it on the page
        is what is connected — remote control, the sound desk, the mic packs, the tablet view —
        with <strong>Try again</strong> on anything that failed to start.
      </p>
      <p>
        Every line is also written, stamped, to <code>cuerunner.log</code> in the app's logs
        folder — beside the failures the app's own process reports, which reach the file even
        when the window has gone — so last night's show can be read this morning. The file
        rolls to <code>cuerunner.1.log</code> at 5 MB. File → Open the logs folder (the File
        menu is behind the mark at the top left), or the folder button on the Activity page,
        opens it.
      </p>
      <p>
        An audio event whose type the app does not recognise is named in the log with its
        count and does nothing else — it never reaches the show. An event of a known type
        carrying a field the app cannot look up still plays; the log names the field beside
        it. An engine built against a different set of events is a line you can see rather
        than a show that quietly does the wrong thing.
      </p>
      <p>
        If the sound device goes away mid-show — an interface unplugged, a driver that stops
        calling, another program taking exclusive access — the engine stops playing rather
        than pouring the show into a device that is no longer there. Every cue it was
        playing is released at that moment and records <em>audio device lost</em> as how its
        last run went, and what happened is on screen: the meter beside Stop turns to a
        warning, the Check lamp counts it, and the Activity page has the line. The
        show is not over — the cues it was playing were released, and the Sound sheet
        says what the engine made of the device.
      </p>
      <p>
        When the interface is back — plugged in again, the other program gone, the driver
        calling again — <strong>Try again</strong> in the Sound sheet reopens it, and so does
        <strong>Open the device again</strong> behind <strong>Chasing a crackle or a
        delay?</strong> there. Both send the settings the show already holds, so nothing has to
        be changed to make the engine try the device again. A device that is already playing is
        left alone; when one is reopened, the sheet's first sentence follows there and then —
        the device is named, the warning is gone — and the next GO plays through it.
        A reconnect the engine will not honour says so in the engine's own words, and the device
        that was playing is put back rather than quietly swapped for a lesser one.
      </p>
      <p>
        A cue that failed also says so in its own panel, under its details: when it ran, how
        long it took, and what went wrong. If a cue "does nothing", that
        is the first place to look, then the Activity page.
        <a href="../reference/troubleshooting.html">Troubleshooting</a> lists the usual
        causes.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>Before the house opens</h2>
      <ol class="steps">
        <li><strong>Open the show and press GO once</strong> on a cue you can afford to hear. It proves the file, the device and the routing in one press.</li>
        <li><strong>Press the Check lamp.</strong> It lists a cue that has lost its file, with <strong>Find it</strong> beside it; a sound that nothing stops; a fade or a stop aimed at nothing; the sound device; a mic pack that is low or silent; anything the show needs that is not connected; and whether the show is saved.</li>
        <li><strong>Check the device</strong> in the Sound sheet: the right output, and nothing dropped out.</li>
        <li><strong>Look down the list for skipped cues.</strong> A cue skipped tonight is dimmed and passed by without warning — that is the point of it, so it is worth a look.</li>
        <li><strong>Save.</strong> The dot beside the show's name means there are unsaved changes.</li>
        <li><strong>With a backup machine rigged</strong>, check the pair is in sync in Settings → Backup machine before the audience is in.</li>
      </ol>
      <div class="note">
        Keep the Activity page in view during a technical rehearsal. It is the difference
        between "the video did not fire" and "the video machine refused the request at
        19:42".
      </div>
    </section>

    <section class="panel reveal delay-2" id="updates">
      <h2>Updates</h2>
      <p>
        Cuerunner looks for a newer version twenty seconds after it starts and once a day after
        that, and only looks: when there is one, a notice above the transport says so, with
        <strong>What it changes</strong>. Nothing is downloaded until you press <strong>Get
        it</strong>, and nothing is installed until you press <strong>Restart now</strong> or
        quit the app.
      </p>
      <ol class="steps">
        <li><strong>Read the notes.</strong> <strong>What it changes</strong> lists every version between the one you are running and the new one.</li>
        <li><strong>Get it when the show is idle.</strong> A download asked for while a cue is running, paused or waiting is held with a sentence saying so, and a cue fired while a download is under way stops it. Nothing is fetched during a show.</li>
        <li><strong>Restart, or just quit.</strong> A downloaded update installs the next time Cuerunner quits, or now with <strong>Restart now</strong> — which asks you to save the show first, and is refused while anything is running.</li>
      </ol>
      <p>
        A download whose bytes do not match the checksum its release published, or whose
        signature is not the publisher's, is refused with a sentence and deleted; nothing is
        installed. A machine with no network says nothing at all. A copy installed from the
        <code>.deb</code> is told when there is a newer version and sent to the download page,
        because a package manager's install cannot replace itself.
      </p>
      <p>
        For show week, add <strong>Hours it must never look in</strong> in Settings → Updates: no
        update checks between the two times, by this computer's clock. With a show open in the
        Show room it does not look either, unless you change that there, and the notice waits for
        Build or Rehearse. The first launch after an update says what changed, once.
        Every setting is in the <a href="../reference/settings.html#updates">settings reference</a>.
      </p>
    </section>
`
  },

  {
    path: 'reference/console.html',
    section: 'Reference',
    title: 'Remote triggers',
    blurb: 'Listening for OSC and MIDI, cue triggers, remotes reading the show, panic from the rig, repeats and timecode.',
    body: `
    <section class="panel reveal">
      <h1>Remote triggers</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/console.html">Firing cues from a console</a>.</p>
      <p class="doc-lede">
        Somebody else presses GO: the lighting desk, a footswitch, a tablet, the stage
        manager's cue light panel. Cuerunner listens, and a cue can carry its own trigger.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>1. Let it listen</h2>
      <p>
        The Settings page is the gear at the foot of the rail. Settings → Remote control is on
        by default and listens for OSC on port 53000. Settings → MIDI → Listen to MIDI opens
        the inputs you choose, or all of them if you choose none.
      </p>
      <p>
        The OSC port is Cuerunner's alone. If QLab, another Cuerunner or a bridge already
        holds 53000, the Remote control row says the port is in use and the Activity page says
        it too: change the port, or close what holds it. Nothing is shared in silence, so a desk
        that is heard is heard by this show. On a machine with two networks, the address in
        <strong>Other gear sends OSC to…</strong> picks the one the show listens on, and
        <strong>OSC cues leave by…</strong>, under What the show sends, the one its OSC cues
        send from.
      </p>
      <p>
        The <strong>Activity</strong> page — the pulse at the foot of the rail — shows what is
        listening and what has arrived, so you can point the desk at Cuerunner and watch the
        messages land before writing a single trigger. Set its <strong>Showing</strong> word to
        <strong>what came in</strong> to see only those.
      </p>
      <figure class="figure">
        <a href="../assets/guide/12-show-monitor.png">
          <img src="../assets/guide/12-show-monitor.png" alt="The Activity page: what is connected, each with what it is doing, and under it the lines for the messages that have arrived." />
        </a>
        <figcaption>The Activity page: what is listening, and what it has heard.</figcaption>
      </figure>
    </section>

    <section class="panel reveal delay-1">
      <h2>2. Give a cue a trigger</h2>
      <figure class="figure shot-narrow">
        <a href="../assets/guide/14-triggers.png">
          <img src="../assets/guide/14-triggers.png" alt="A cue panel with three more ways of firing the cue written at its foot, under the waveform: a key, a time of day and an OSC message, each a sentence whose words can be pressed." />
        </a>
        <figcaption>A cue that also fires from a key, the clock and an OSC message.</figcaption>
      </figure>
      <p>
        Stand on the cue. At the foot of its panel are the other ways it can be fired:
      </p>
      <ul class="tight-list">
        <li><strong>A message from other gear</strong> — press it, then send the message from the desk or the controller, and the cue has a trigger for whatever arrived: <em>Also fires when the OSC message /eos/cue/12/fire arrives</em>. An OSC message's arguments are ignored; the address is the trigger. A MIDI trigger is a note, a controller or a program change on a channel, and a note fires whatever its velocity. A show control trigger is an MSC command from a desk, matched on every field it sent. The words <strong>or write it</strong>, in the same place, take any of them typed by hand.</li>
        <li><strong>A key to fire it</strong> — a key on this machine, pressed when it asks: the sound-effects board under one finger. A key the app already uses is refused, with what it does.</li>
        <li><strong>A time of day</strong> — the half-hour call at 19:00, the house-open loop at 19:15, every day or on the days you choose. Its second sentence is what a time the show was closed for does: <strong>it is skipped</strong>, or it fires late within a few minutes.</li>
      </ul>
      <p>
        Each trigger is a sentence under the cue's own, with a cross at its end that takes it
        away, and its words can be pressed and changed like any others.
      </p>
      <div class="note">
        A trigger fires the cue exactly as GO would, including its delay and what it starts
        next. A cue skipped tonight ignores its triggers, which makes the eye at the top of
        its panel a safe way to take a cue out of a show that a console is driving.
      </div>
    </section>

    <section class="panel reveal delay-2">
      <h2>Let a remote read the show</h2>
      <p>
        A tablet that runs the show can also show it. In Settings → Remote control, add
        <strong>Tell a remote where the show is</strong> and give it the tablet's address and
        port: the playhead, the running
        cues and their progress are pushed there, ten times a second by default. A remote can
        ask for itself instead — <code>/cuerunner/feedback/subscribe</code> — and a remote set
        up for QLab is answered the way QLab answers it, so its playhead and running-cue
        displays work unchanged. The addresses are in the
        <a href="../reference/control.html#feedback">reference</a>.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>3. Panic from the rig</h2>
      <p>
        Two messages panic the show whoever sends them, with no cue written for them: OSC
        <code>/cuerunner/panic</code>, and MIDI <strong>All Sound Off</strong> — controller
        120 at value 0, on any channel of any port being listened to. A desk with a spare
        key, a footswitch, another program on the network: all of them can stop the sound.
      </p>
      <p>
        It is handled where the engine is rather than in the window, so it works even if
        the interface is busy, and the log records who asked.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>Repeats</h2>
      <p>
        A footswitch that bounces, a desk that sends twice, a key held down: on the Settings
        page, under Running the show, <strong>GO ignores a second press within 0.3s</strong>.
        Press the time to change it; 0 takes every press.
      </p>
    </section>

    <section class="panel reveal delay-2" id="timecode">
      <h2>Following timecode</h2>
      <p>
        When the show is driven by a clock — the band's playback rig, a video server, the
        lighting desk's own timeline — Cuerunner can follow it. In Settings → Timecode, the
        sentence <strong>The clock arrives as…</strong> picks the wire it arrives on:
        <strong>MTC</strong> on a MIDI input, <strong>LTC</strong> on an audio input channel,
        or <strong>Art-Net</strong> from the lighting network. The sheet then shows
        the clock, and whether it is <strong>Locked</strong>, and so does the Activity page.
      </p>
      <p>
        Give a cue a timecode trigger from <strong>A message from other gear</strong>: write
        the frame, or play the clock to the moment and press <strong>Take the timecode as it is
        now</strong>. The cue fires as the
        clock runs through that frame, exactly as GO would. A clock that skips a few frames
        still fires what it skipped; one that jumps further has been located, and fires
        nothing it jumped over.
      </p>
      <p>
        Under <strong>How this show follows it</strong>, press <strong>does not follow</strong>
        in <strong>The cue list does not follow the clock</strong>, and the cue list goes where
        the clock goes. Locate the
        playback rig to the second chorus and the backing track starts at the second chorus;
        stop it and the cues it started hold, and pick up again where it starts.
        <strong>An offset</strong> moves the show against the clock, so a show written at
        10:00:00:00 runs against a clock that starts at 01:00:00:00. That part of the sheet is
        saved with the show; where the clock arrives stays with the computer.
      </p>
      <p>
        Following the clock also keeps the sound with it. The clock comes from another
        machine's crystal and the sound plays on the sound card's, and two crystals never
        quite agree: a hundred parts per million is half a second across a ninety-minute film.
        So while the clock is locked, each sound cue the clock started is checked against it
        twice a second and its speed nudged, by a tenth of a percent at most, which nobody
        hears, until it is back with the clock. If the clock slips further
        than that can close — more than two frames — the sound is put back where the clock
        says, and the Activity log says by how much. A sound you move yourself, pause or
        change the speed of is held from where you left it. Loops and slices are not held.
        A video the clock started is held the same way, its picture with its sound: both are
        nudged together and put back together, so the film stays on its soundtrack while the
        two stay on the clock. A video with no sound is held by its picture alone.
        While a sound is held, the clock on the Activity page says so under it, one line for
        each: <strong>Holding 1 · Film to the clock: 3 ms behind, playing 0.02% fast.</strong>
        For its first two seconds it reads <strong>measuring</strong>, while the sound's place
        against the clock is found, and <strong>on it</strong> once the two agree to the
        millisecond. The line goes when the cue stops or the clock does.
      </p>
      <p>
        A dropout is not a stop: a clock that stops arriving is carried on at its own rate
        for a second — the time in <strong>A clock that drops out is carried on for…</strong> —
        before it is called lost, and the loss is on the Check lamp's list. The rate is read from
        the stream, and measured where the stream cannot say — 29.97 against 30, which share a
        code.
      </p>
      <p>
        Going the other way, a <strong>Timecode</strong> cue runs a clock of its own from a
        start time, out of any mix of MTC, LTC and Art-Net. Set to start from <strong>the
        timecode coming in</strong>, it starts from the clock it is hearing and keeps to it, and
        carries on alone if that clock drops out — a clean clock regenerated for the rest of the
        building.
      </p>
    </section>

    <section class="panel reveal delay-3">
      <h2>Next</h2>
      <p>
        The <a href="../reference/control.html">control reference</a> lists every message
        Cuerunner answers to and every field a trigger can match.
      </p>
    </section>
`
  },

  {
    path: 'reference/desk.html',
    section: 'Reference',
    title: 'Scenes and the desk',
    blurb: 'Reaching the desk, the cast, building scenes on the Mics page, Mic scene cues and running scenes from the desk, in full.',
    pro: true,
    body: `
    <section class="panel reveal">
      <h1>Scenes and the desk</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/desk.html">Scenes and the desk</a>.</p>
      <p class="doc-lede">
        Which mics are on, scene by scene, as a grid you can read from the back of the
        room — and a cue that moves the desk to match.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>1. Tell Cuerunner about the desk</h2>
      <p>
        Open the <strong>Mics</strong> page from the rail. Its first sentence is the desk:
        <em>Mics are sent to an Allen &amp; Heath SQ over the network at 192.168.1.60</em>.
        Press the desk to choose what it is — a desk that takes OSC, an Allen &amp; Heath SQ or
        Avantis, a desk that takes MIDI notes, or no desk — then how it is reached, over the
        network or through a MIDI port, and its address. Mics → The desk opens the rest: the
        port and the MIDI channel it listens on. A desk reached over the network is dialled at
        that port — 51325 is what an SQ and an Avantis both serve their MIDI on. For an OSC or
        a note desk the sheet reads back exactly what Cuerunner will send — <em>Mic 1 goes on
        with /ch/1/mix/on 1 and off with /ch/1/mix/on 0</em> — so you can check it against the
        console's own documentation before anything is live.
      </p>
      <div class="note">
        An SQ is reached on a second port, and the two carry different facts. Its MIDI
        service — 51325, or a MIDI port — takes the channel mutes. Its <strong>own control
        service</strong> — TCP 51326 outbound, held open by Cuerunner with a keepalive
        datagram to the desk's UDP 51324 and a ping on the socket — takes the membership,
        and there is no other route that does: an SQ reached through a MIDI port is only told
        on and off, and the page shows no DCAs for it. None of that is a setting: 51326 is the
        desk's own port, and the cadence is Cuerunner's.
      </div>
      <figure class="figure shot-native">
        <a href="../assets/guide/19-show-settings.png">
          <img src="../assets/guide/19-show-settings.png" alt="The desk's sheet over the Mics page: the port and MIDI channel it listens on, how many DCAs mics are put on, whether a mic can be on more than one and which it follows, the offer of a DCA with another number on the desk, and the keys on the desk that send the next scene and the one before." />
        </a>
        <figcaption>The desk's sheet: its port, the DCAs the show uses, and the keys that step the scenes.</figcaption>
      </figure>
      <p>
        The <strong>mics</strong> are the rows of the page, named in the order they are
        plugged into the desk: the first row is input 1. Type a name in <strong>Name the next
        mic</strong> and press Enter for each; <strong>Mics take the first 12 inputs on the
        desk</strong>, at the foot, sets the count in one go. Taking a mic out moves the ones
        after it up one input, and taking inputs away takes what the scenes had them doing.
      </p>
      <p>
        On an SQ over the network, and on an Avantis, the desk is also told which
        <strong>DCA</strong> each mic is on. In the desk's sheet, under DCAs,
        <strong>Mics are put on 8 of its DCAs</strong> is how many the show drives: fewer takes
        the mics off the ones that go, and unpatches nobody. Which mic is on which DCA is not
        set up there: that is the scene's decision, taken in the grid, so a chorus can share
        one DCA in one number and be split across the desk in the next. A DCA is its
        <strong>number</strong> — the show's fourth is its fourth in every scene — and
        <strong>A DCA with another number on the desk</strong> is for a desk that counts
        differently from the show: <em>DCA 1 here is DCA 5 on the desk</em>. Two more sentences
        there are the rules the grid cannot state for itself. <strong>A mic can be on more than
        one DCA in a scene</strong>: press <strong>more than one DCA</strong> for
        <strong>one DCA</strong> and the grid keeps one per mic, and a mic a scene still has on
        two is sent to the lower one. <strong>A mic on several DCAs follows the highest
        one</strong>, on an SQ over the network: a desk adds every DCA a channel is on, so a
        second fader at -inf silences it; following the highest, the mic rides
        only the highest of its DCAs and moves as they cross — so a lead on their own fader
        and on the cast's stays where their own fader has them while the cast's comes up, and
        lands on the cast's when theirs is pulled below it.
        A show with more mics than the desk has inputs is told so at the foot of the page, with
        the number, and sent as it is.
      </p>
      <div class="note">
        Shapes the Mics page no longer writes are deleted rather than deprecated: a fader
        select on a channel, a name or an address override on a fader, a list of things in one
        place of a scene. A show saved with any of those is refused when it is opened, naming what
        the build does not know, rather than converted — the mics, the DCAs and the scenes are
        set up again on the Mics page.
      </div>
    </section>

    <section class="panel reveal delay-1">
      <h2>2. Enter the cast</h2>
      <p>
        Mics → Cast is the people: a name, the part they play, the mic they wear and any
        note you need. Type a name in <strong>Someone new, then Enter</strong>, and each person
        becomes a sentence — <em>Sam Okafor plays Tom and wears mic 2</em> — whose words you
        press. A performer is who they are for the whole show — the Packs page hands
        them packs and the report names them the next morning — so this is where they are set
        up and nothing else is. A mic with nobody's name typed on it is called by who wears it.
        The groups they go on in belong to the grid.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>3. Build the scenes</h2>
      <figure class="figure">
        <a href="../assets/guide/18-scenes.png">
          <img src="../assets/guide/18-scenes.png" alt="The Mics page: the mics down the side, the scenes across the top — the one on the desk marked On now, Send under the other — and in every cell a mark for whether that mic is on in that scene and the DCA it is on. A group of mics has a row of its own under them." />
        </a>
        <figcaption>The Mics page: mics down the side, scenes across the top.</figcaption>
      </figure>
      <p>
        <strong>Scene</strong>, the button after the last column, adds a scene, starting as a copy of the
        one before it. The mics run down the side and the scenes across the top, and each cell
        is one mic in one scene: press its mark to turn the mic on or off there. On a desk that
        is told DCAs, a mic that goes on takes the first free one, written beside the mark;
        press the DCA to move it to another, to swap places with whoever is there, or — where
        the show allows it — to put it on a second as well. A scene that already uses every DCA
        says so.
      </p>
      <p>
        Several mics on one DCA is what a <strong>group</strong> is for. <strong>A group of mics
        that go on together</strong>, at the foot of the page, adds a row for one: name it,
        press its count and choose the mics in it. Turned on in a scene it takes one DCA and
        opens every mic in it, and those mics' own cells show them on with the group. A group
        is membership rather than a copy, so changing who is in it changes every scene that has
        it on. A group holds mics, whether or not anybody is cast on them — a rack of playback
        channels is a group like any other.
      </p>
      <p>
        A scene answers for every mic, not only for the ones it has on: a mic it leaves off is
        closed when the scene is sent. <strong>All off</strong>, at the top of the page, is a
        scene like any other that way — it has nothing on, so it closes every mic the show
        drives. The scene columns are a fixed width, so a show of two scenes reads the same as
        a show of twenty: what does not fit across the window scrolls inside the grid.
      </p>
      <p>
        <strong>Send</strong>, under a scene's name, moves the desk to it now. The line at the
        top of the page says where the desk is — <em>Act One is on the desk: Anna, Tom, Ruth and
        Handheld</em> — and that scene's column is tinted and marked <strong>On now</strong>.
        Change a scene that is on the desk and its button reads <strong>Send again</strong>.
        The Rehearse and Show rooms say the same thing in one sentence, under what is playing —
        <em>Mics are on Act One.</em> — and the scene's name there is a word to press: choose another scene, or
        <strong>All mics off</strong>, to send it by hand, with <strong>Send again</strong>
        beside it when the scene has changed since it was sent.
      </p>
      <figure class="figure">
        <a href="../assets/guide/25-show-mics.png">
          <img src="../assets/guide/25-show-mics.png" alt="The Show room with a mic scene on the desk: the sentence Mics are on Act One under what is playing, whose scene name can be pressed to send another scene by hand." />
        </a>
        <figcaption>In the Show room: which scene is on the desk, and a word to send another.</figcaption>
      </figure>
      <p>
        Sending writes what has changed since the desk was last told, so Send is safe to
        press twice. What it cannot do is see the desk itself: a fader or a mute moved by hand
        is invisible here, and the record of what has been sent lives for as long as the show
        is open — reopening it is what starts the next send from the whole scene.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>4. Put a scene in the running order</h2>
      <p>
        The last row of the grid, <strong>In the show</strong>, lists the cues that send each
        scene. Its <strong>+</strong> adds one after the cue you are standing on in the running
        order; so does <strong>Mic scene</strong>, under More in the Add menu, whose sentence
        reads <em>Send the mic scene Act One to the desk</em>. GO now moves the desk as part of
        the show.
      </p>
      <p>
        A scene sends two facts and no others: the <strong>membership</strong> — the
        mics the scene has on each DCA, and the DCAs it takes them off — and then
        each mic’s <strong>mute</strong>. The order matters twice over. The membership comes
        first because it is what a mute is a state <em>of</em>: a mic the scene has just
        placed and opened is opened on the DCA it was put on. And a mic whose DCA changes
        keeps playing — it takes the new fader’s position and is never muted on the way
        there. Neither fact names a channel outside the show’s own set: the mics the page
        lists are the boundary, and a mute carries the mic’s own input
        number and never a DCA’s, because a DCA is a control group and closing one is not
        how a mic is silenced.
      </p>
      <p>
        What goes out is only what changes, diffed against what Cuerunner last sent, and each
        write is remembered as it lands. Mics an earlier scene already opened are left
        alone, so a scene never bumps a live channel and a Mic scene cue is safe to fire twice.
        Nothing here can see a fader or a mute somebody moved by hand at the desk: a scene
        sends only what has changed since Cuerunner last sent, so a mic it believes is
        already closed cannot be closed from here. Reopening the show forgets that record, and
        the next scene writes every mic it controls.
      </p>
      <p>
        The membership goes over whatever route the show’s desk takes it on: an SQ reached
        over the network has it written on its own control service, TCP 51326, and an
        Avantis takes it as NRPN <code>40</code> on the desk link. A desk with no such route
        — a note desk, an OSC desk, or an SQ reached through a MIDI port — is told on and off
        and nothing else.
      </p>
      <div class="note">
        A Mic scene cue with no scene chosen does nothing rather than closing every mic on the
        desk. That is deliberate: the dangerous reading of an empty scene is "close
        everything", and it is never what anyone meant.
      </div>
    </section>

    <section class="panel reveal delay-3">
      <h2>5. Run it from the desk’s own keys</h2>
      <p>
        A console only reports a key press when the key is assigned to something the console
        can name, so Cuerunner reads the two keys from two <strong>mute groups</strong> — or
        from two <strong>MIDI notes</strong>. They are one sentence in the desk's sheet, under
        Keys on the desk: <em>Mute group 3 sends the next scene and mute group 4 the one
        before</em>. Assign the groups to two spare keys at the desk and pressing them walks the
        show’s scenes, in the order the Mics page shows them.
      </p>
      <p>
        A group’s key toggles the group, so the desk’s indicator stays lit — which is what
        you want when the light itself is the cue that the show has moved. Where a press
        only ever means “next cue”, set a soft key to <strong>MIDI Note</strong> instead
        (<em>Setup → Surface → Soft Controls</em> on an SQ) and enter the number it
        transmits as the key's <strong>MIDI note</strong>. That key sends the note only while it
        is held, so the press steps the show once, the release does nothing, and nothing is
        left lit at the desk. An SQ’s soft keys transmit from 48 upward, one per key.
      </p>
      <div class="note">
        The notes are offered on an SQ, whose own desk traffic Cuerunner cannot mistake
        for a hand on a key. On an Avantis the mute groups <em>are</em> notes and its surface
        keys latch, so the group route is the one to use there. Both routes arrive on the
        desk link — port 51325 over the network, or a MIDI port — which is the same connection
        a scene sends the mutes down; the SQ’s own control service on 51326 carries the
        membership and nothing a key press produces.
      </div>
    </section>
`
  },

  {
    path: 'reference/wireless.html',
    section: 'Reference',
    title: 'Radio mics',
    blurb: 'Receivers, Sennheiser EW-DX, who wears which pack, the Packs page, the check, muting from cues and the report.',
    pro: true,
    body: `
    <section class="panel reveal">
      <h1>Radio mics</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/wireless.html">Watching the radio mics</a>.</p>
      <p class="doc-lede">
        Two questions, all night: who is wearing which pack, and which one is about to die.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>1. Point it at the rack</h2>
      <p>
        Open the <strong>Packs</strong> page from the rail. With no packs yet it offers three
        ways in: <strong>Look for receivers</strong>, <strong>Try with a pretend rack</strong>,
        and <strong>Add one by hand</strong>. What it reads from is a receiver, listed under
        Packs → Receivers: a <strong>Sennheiser EW-DX</strong> receiver, <strong>a web page of
        readings</strong> at an HTTP address, or <strong>a file of readings</strong> on disk
        that something else keeps up to date. An EW-DX receiver needs nothing in between; for
        anything else Cuerunner reads one simple JSON document, and anything that can produce it
        will do. <a href="../reference/formats.html#telemetry">The format is here</a>; it is
        about ten lines.
      </p>
      <p>
        The <strong>pretend rack</strong> is a simulated twelve-pack rack with a pack in
        trouble, one low and one that never reports. It is there to see what the page does
        without a receiver on the bench.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Sennheiser EW-DX</h2>
      <p>
        Cuerunner talks to the receiver over the network, so the receiver and the show
        computer have to be on the same one. In <strong>WSM</strong>, turn on third-party
        access for the receiver and set its password. Then press <strong>Look for
        receivers</strong>: each one on the network is listed as found, and <strong>Add</strong>
        makes it a receiver of the show and asks for its password. The password is kept on this
        computer, not in the show, so a copy of the show does not carry it. It is locked with
        the computer's own keychain; on Linux with no keyring it is kept as typed, and the
        receiver's sheet says so. A password this computer cannot unlock, such as one copied
        from another computer, counts as none: the receiver's light goes red, it says it needs
        its password, and its sheet asks for it again.
      </p>
      <p>
        It looks when you press <strong>Look for receivers</strong>, and
        never in the background. Nothing is added by itself, and a show with no receiver here
        has no pack warnings and sends nothing to the network. A receiver that does not
        appear can still be added by hand: <strong>Add one by hand</strong>, choose
        <strong>A Sennheiser EW-DX receiver</strong>, and type its address.
      </p>
      <p>
        Every channel of a receiver with a transmitter linked to it
        appears as a pack: name, battery, signal and frequency. A channel with nothing
        linked shows nothing, so a pack set to it counts as not heard from until it is
        switched on. Packs on AA cells report a percentage and no minutes remaining.
      </p>
      <p>
        The first time Cuerunner connects it remembers which receiver it is — the serial
        number printed on it — and the certificate it presented, and shows both when you press
        the receiver in the list. If the receiver's address changes, Cuerunner looks for that
        serial on the network, carries on from wherever the receiver is now, and says so there,
        with <strong>Use the new address</strong>; nothing needs re-entering, and until you
        press it the show still names the old address. If a
        <em>different</em> receiver turns up at the address, or the certificate changes,
        Cuerunner refuses to connect rather than trust it silently, and does not send it the
        password. Press <strong>Trust again</strong> when you have replaced the receiver.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>2. Say who wears what</h2>
      <p>
        This part is optional. A channel that is reporting appears on the page by itself,
        under the name its receiver gives it and marked <strong>Not in your list</strong>, so a
        receiver shows something the moment it is added. <strong>Add to the list</strong> on
        such a pack, or <strong>Add a pack</strong>, makes it one of the show's own. Press a
        pack and its sheet opens with one sentence — <em>Pack 4 is worn by Pedro and is heard on
        Pack 4</em> — where you press the words to name the pack, say who wears it and choose
        the receiver channel it is heard on. That is the rig as you know it, and it is
        what makes a pack that never reports a warning rather than an empty place.
      </p>
      <p>
        A <strong>swap</strong> mid-show is a change of who is on which pack, recorded
        where the report can see it: change who wears a pack and the swap is
        noted on the pack with the time.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>3. Read it during the show</h2>
      <figure class="figure">
        <a href="../assets/guide/13-wireless.png">
          <img src="../assets/guide/13-wireless.png" alt="The Packs page: a sentence at the top naming the packs that are not ready, then a tile for each pack with who wears it, its battery and its signal, the ones in trouble first and in red and amber." />
        </a>
        <figcaption>The packs in trouble come first.</figcaption>
      </figure>
      <p>
        The page sorts by trouble rather than by
        number: an urgent battery first, then a pack that has gone quiet, then a low one,
        with everything healthy below. Each tile carries who wears the pack, its name, battery
        and signal as bars, and what is wrong in words; press it for the numbers, the
        frequency, and whether the channel is muted at the receiver. In the Show room the
        packs' batteries are under what is playing.
      </p>
      <p>The wording is exact, because the difference matters at 19:55:</p>
      <ul class="tight-list">
        <li><strong>Not linked to a receiver yet</strong> — no channel chosen. It is waiting to be set up; nothing is wrong with it.</li>
        <li><strong>Not heard from. Is it switched on?</strong> — it has a channel, but has never reported. The rack may still be starting, or the pack is off.</li>
        <li><strong>Stopped reporting</strong> — reported before, and has now been quiet for longer than the limit. This one raises a warning.</li>
      </ul>
      <p>
        A Sennheiser EW-DX receiver also says what it itself complains of, and it is shown on
        the pack: <strong>encryption error — no audio</strong> is urgent — the pack is linked
        and nobody hears it — and <strong>RF overload</strong> and <strong>audio clipping</strong>
        are worth knowing. Each raises one warning when it appears, and clipping, which comes and
        goes by the second, at most once a minute.
      </p>
      <p>
        Warnings appear at the top of the page — urgent ones kept ahead of later warnings so
        nothing critical is pushed off — and on the <strong>Check</strong> lamp's list, which
        judges each pack against the show's own battery limits and names who wears it. The limits
        are the sentence
        under the tiles — <strong>A battery at 25% or less needs a look, and at 10% or less is
        not ready</strong> — with <strong>When a signal counts as weak</strong> and <strong>When
        a quiet pack counts as gone</strong> behind the <strong>+</strong> beside it.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>4. Before the doors: the check</h2>
      <p>
        The sentence at the top of the page answers one question: is every pack ready
        to be worn? It says so — <em>All 12 packs are ready</em> — or names the ones
        that are not, and the tiles under it have the ones that would fail first at the top,
        each with who wears it and why.
      </p>
      <ul class="tight-list">
        <li><strong>Not ready</strong> — not heard from, stopped reporting, a battery at the lower limit, or an urgent complaint from the receiver such as a key that does not match.</li>
        <li><strong>Needs a look</strong> — a battery at the upper limit, a weak signal, clipping, a pack muted at the receiver, or a pack with no channel chosen.</li>
        <li><strong>A charge that will not last</strong> — a pack that is fine now but started lower than a show costs it: <em>Battery 40%, and a show used 24% last time</em>.</li>
      </ul>
      <p>
        That last one comes from what each pack used in the shows before, which Cuerunner keeps on
        this computer. A stretch of continuous reporting is one session; a pack that goes quiet for
        twenty minutes was switched off, and a jump of ten points is fresh batteries, so either
        starts a new one. It reads the worst of the last three, asks for a quarter more than that,
        and keeps the lower limit spare. The gauge on AA cells is noisy, so a session shorter than
        twenty minutes, or one that used only a point or two, says nothing. A pack's sheet shows
        it as <strong>Last show</strong>, beside its lowest battery.
      </p>
      <p>
        It is live, so it turns green as you switch a pack on or change a battery, and
        <strong>Copy</strong>, then <strong>The check</strong>, puts it in a form you can paste to
        whoever is on the deck. It never
        stops a GO — Cuerunner does not hold playback for anything — it is the question you ask at
        the half, and the person who can see the stage decides.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>5. Muting from the running order</h2>
      <p>
        A <strong>Mic</strong> cue (in the Add menu, under More) mutes or unmutes one Sennheiser
        EW-DX mic at its receiver, so the pack that is offstage for the scene is closed by the
        show and not by a hand on a fader. Its sentence reads <em>Mute Pedro at its
        receiver</em>: press the mic to choose it from the packs the show knows — by
        who is wearing the pack, or by what the receiver calls the channel — and press
        <strong>Mute</strong> for <strong>Unmute</strong>.
      </p>
      <ul class="tight-list">
        <li><strong>There is no toggle.</strong> A toggle run twice leaves the mic as the first run found it, and a running order you can jump around in cannot know which that was.</li>
        <li><strong>It asks afterwards.</strong> The receiver is read back, and a mute that did not happen is an error on the cue — on the Activity page and on its row — never a mic left open in silence.</li>
        <li><strong>It mutes a channel.</strong> A pack that changes hands keeps its channel, so the cue keeps muting the same mic whoever wears it.</li>
        <li>With no mic chosen the cue does nothing and says so. Starting part-way into a timeline does not replay a mute that is already behind you.</li>
      </ul>
    </section>

    <section class="panel reveal delay-2">
      <h2>6. The report</h2>
      <figure class="figure shot-native">
        <a href="../assets/guide/17-report.png">
          <img src="../assets/guide/17-report.png" alt="A pack's sheet: who wears it and the channel it is heard on, its battery, signal and frequency, the lowest its battery reached and when, and under those the swap that was made, with its time." />
        </a>
        <figcaption>What the session left on one pack.</figcaption>
      </figure>
      <p>
        A pack's sheet keeps what the session recorded for it: the lowest
        battery it reached and when, how many times it dropped out, and the swaps that were
        made. <strong>Copy</strong>, then <strong>The report</strong>, puts the same for every
        pack on the clipboard as text. It is
        the thing to look at after a show that had a dropout, and the thing to hand over
        when somebody else takes the rig.
      </p>
      <p>
        On a pack that had trouble, each incident has its time and what was playing:
        <em>20:14 went quiet during cue 47 Walk-in</em>, or <em>between cues</em> when nothing
        was. A pack going quiet, its signal turning weak and a new complaint from the receiver
        are each noted, against the cue that was live at that moment. The report covers a
        channel that is not in your list as well, so a show that never named its packs can
        still ask what the night did to them. Like the rest of the session it starts over when
        Cuerunner does, so copy it before you quit.
      </p>
    </section>
`
  },

  {
    path: 'reference/lighting.html',
    section: 'Reference',
    title: 'Lighting',
    blurb: 'Adding lights, GDTF, groups, sACN and Art-Net, saving looks as cues, tracking, lights that keep moving and a desk beside the show.',
    pro: true,
    body: `
    <section class="panel reveal">
      <h1>Lighting</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/lighting.html">Lighting from the cue list</a>.</p>
      <p class="doc-lede">
        The lights in the same list as the sound, fired by the same GO: a 2D ETC Eos Magic
        Sheet driving sACN and Art-Net directly, or linked first-party to an ETC Eos console
        over TCP SLIP, TCP OSC 1.0 or UDP.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>1. Add the lights</h2>
      <figure class="figure">
        <a href="../assets/guide/21-lighting-patch.png">
          <img src="../assets/guide/21-lighting-patch.png" alt="The Lights page with the sentence that adds lights open above the rig: how many, of which kind, what they are called and the address they start from. Under it, six colour washes and two moving heads, each a lamp with its name; the two moving heads are chosen, and their brightness, pan, tilt and colour wheel are under the rig." />
        </a>
        <figcaption>Six washes and two moving heads, with the sentence that adds the next.</figcaption>
      </figure>
      <p>
        Open the <strong>Lights</strong> page from the rail and press <strong>Add
        lights</strong>. It is a sentence — <em>Add 4 colour (RGB) lights called Par, from
        address 1</em> — and each word is pressed to change it: how many, which kind and which of
        its modes, the name, and the address. <strong>Add</strong> puts them one after another
        in the first gap that fits, or from the address you give. The kinds that come with the
        app are plain (a dimmer), colour as RGB, dimmer + RGB, RGBW, RGBA and RGBAW + UV, and a
        basic moving head; anything else is <strong>A kind that is not here</strong>, at the
        foot of the list: name its channels in order and press <strong>Make it</strong>, or
        open its file — an <strong>Open Fixture Library</strong> definition, or a
        <strong>GDTF</strong> file, the format fixture makers publish their own fixtures in,
        on the GDTF Share and on their own sites.
      </p>
      <p>
        A GDTF file brings every DMX mode the fixture has, each channel at its own width,
        where each one rests, and the functions across a channel's travel: a shutter that is
        closed, open and then strobing says which as you move it. A 24-bit
        channel is driven on its top two bytes, and the import says so. A fixture whose mode
        is split over several DMX breaks — separately addressed parts — is refused with a
        sentence saying so: add each part as a light of its own kind. The
        <a href="../reference/formats.html#gdtf">formats reference</a> has the whole mapping.
      </p>
      <p>
        Two lights sharing an address, and one that runs off the end of its line, are
        said above the rig in amber before the show finds them, with a button that moves one
        to the next free address. Press a light and then <strong>Flash</strong> to find it in
        the rig. Press its name, under the rig, and the page says what it is and where it is
        addressed — <em>Centre is a colour (RGB) light at addresses 4 to 6 on line 1</em> — with
        what each of its addresses is being sent now.
      </p>
      <p>
        <strong>Groups</strong> are lights a cue drives as one. Press the lights, then
        <strong>Group</strong> in the row above them, and name it; after that the group's name
        chooses them all in one press, so "the wash to blue" is one move however many lights
        are in the wash.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>2. Send it somewhere</h2>
      <p>
        The page's first sentence says where the lights go — <em>10 lights, sent over
        sACN</em> — and pressing its last words opens <strong>How the lights are
        reached</strong>. A <strong>line</strong> there is one universe of up to 512 addresses.
        <strong>Send a line somewhere</strong> adds one: as sACN to everything listening or to
        one address, or as Art-Net to everything on the network or to one box.
        A console or viewer that lists sACN sources shows this computer and the universes it
        sends to everything listening; a line sent to one address is not listed.
        A line can go out both ways. sACN carries a priority, for a rig where a console sends
        too; <strong>Change every line at the same instant</strong> holds every line's frame
        until they can all change at once. The last sentence, <strong>All of this leaves the
        computer by…</strong>, pins the traffic to one network port —
        a machine fact, kept with the machine rather than the show. <strong>Look for boxes on
        the network</strong>, where an Art-Net line's address is typed, asks the Art-Net
        network who is there.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>3. Build a look and save it</h2>
      <figure class="figure">
        <a href="../assets/guide/22-lighting-faders.png">
          <img src="../assets/guide/22-lighting-faders.png" alt="The Lights page with a look held by hand: three washes in blue, three in warm amber and the moving heads up, the brightness slider and the row of colours under them, and below the rig the note that the lights are held like this, with Save as a cue and Let go." />
        </a>
        <figcaption>A look held by hand, ready for Save as a cue.</figcaption>
      </figure>
      <p>
        Press the lights you want to change — or a group, or <strong>All</strong> — and the
        row under the rig is theirs: a brightness slider, a row of colours, and a slider for
        each of their other channels, live over whatever the cues are doing. Set the look by
        eye. The page says how many lights are held like that, and <strong>Save as a
        cue</strong> makes a Lights cue of it after the cue you are standing on;
        <strong>Add to a cue</strong> puts it into one that is already in the show. Either way
        your hand lets go, so the next GO shows the cue rather than your hand on top of it.
        <strong>Let go</strong> drops what you were holding without saving it.
      </p>
      <p>
        To change a look that is already a cue, press <strong>this look of 6 lights</strong> in
        the cue's sentence: the Lights page opens on it, and saving puts it back into that cue.
        While that cue's look is open, selecting a light offers <strong>Take out of cue</strong>
        so earlier cues carry through for it again.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>4. Run it</h2>
      <p>
        A Lights cue reads <em>Fade the lights to this look of 6 lights over 3s</em>. The time
        is how long its look takes to arrive, and <strong>A shape for the fade</strong> gives
        it a curve. What the cue does not name stays where the cues before it left it —
        tracking — and a later cue that sets the same level takes it over. <strong>Keep
        brighter levels</strong> changes that for brightness: where another cue has a light
        brighter than this one does, the brighter level stays, and the light is as bright as
        the brightest of them. The line at the foot of the cue's details counts what it does —
        <em>This cue changes 6 levels and 6 carry on from earlier cues</em> — and each number
        opens the list, light by light.
      </p>
      <ul class="tight-list">
        <li><strong>Stop</strong> stops a fade where it has got to. The light stays on.</li>
        <li>A <strong>Stop</strong> cue with a fade releases a Lights cue: what it holds fades out.</li>
        <li>A <strong>Fade</strong> cue aimed at a Lights cue moves its brightness to a share of what it set — 50% is half.</li>
        <li><strong>A light that keeps moving</strong> keeps one channel moving after the fade — it swells and dips, ramps up and down, flashes, or builds and drops. On a group, <strong>one after another</strong> starts each light at its own point, which is a chase.</li>
      </ul>
    </section>

    <section class="panel reveal delay-3">
      <h2>5. Watch it, and the consoles beside it</h2>
      <p>
        A light's own line on the page shows every address it has as it goes out.
        <strong>Listen to a lighting desk</strong>, in How the lights are reached, hears another
        console's sACN or Art-Net: the eye beside it shows every address it is sending, and
        set to <strong>mixed in with this show</strong> it is merged into this show's output —
        whichever is brighter, the desk or this show, is what each light gets.
      </p>
      <p>
        If you don't know a desk's sACN universe, press the universe in its sentence and then
        <strong>Look for desks on the network</strong>. Cuerunner listens for ten seconds and
        names each desk it hears with the universes it is sending; press one to listen to it.
        Some desks, older ones among them, don't announce themselves, and their universe is
        typed in. The look uses the network port the lights leave by.
      </p>
      <p>
        If the network goes away, or a box's name can't be found, the lamp that checks the show
        says <strong>Lights</strong> and what could not be reached, with one alarm for the
        outage. Cuerunner keeps sending, and the lamp's line clears within a few seconds of the
        network coming back. The alarm stays in Activity until it is dismissed, so an outage
        nobody saw is still on record.
      </p>
      <div class="note">
        <strong>Blackout</strong> takes every address to zero until it is switched off again;
        <strong>Fade all out</strong> fades every light out over two seconds. A panic does what
        the show says in How the lights are reached, in the sentence <strong>If the show is cut
        dead, the lights stay as they are</strong>: stay
        (the default — a panic is a sound emergency, and a dark stage is a second one),
        fade out, or black out. The packets are held byte for byte to the sACN and
        Art-Net documents and to a listener on this machine in the test suite; no hardware
        node has been part of a run yet.
      </div>
    </section>

    <section class="panel reveal delay-3">
      <h2>6. Magic Sheets and first-party ETC Eos</h2>
      <p>
        The dark stage on the Lights page is a 2D Magic Sheet. Create multiple named sheets
        with <strong>Sheet</strong>, zoom in or out, and switch between <strong>Live</strong>
        (click to select, marquee-drag to select several, drag a light vertically to dim it,
        and press control tiles) and <strong>Arrange</strong> (drag lights and tiles on a
        20 px grid, hold Shift for free placement, auto-arrange by stage position or Eos
        channel, and place Stage bars, Labels, Group tiles, Colour palettes, Submaster faders,
        Cue buttons and Macro buttons).
      </p>
      <p>
        Open <strong>How the lights are reached</strong> and press <strong>Connect to an ETC
        Eos console</strong> to speak Eos OSC natively over TCP (OSC 1.1 SLIP on port 3032,
        Eos's default, or OSC 1.0 length-prefixed) or UDP (8000 / 8001). Once linked:
      </p>
      <ul class="tight-list">
        <li><strong>Sync Eos</strong> pulls live patch channels, groups, cue lists and cues, colour palettes, submasters and macros from the console. Press <strong>Import patched</strong> to create or update Magic Sheet lights with Eos channel numbers, gel labels, hanging positions and instrument symbols.</li>
        <li><strong>Import ETC Eos patch CSV</strong> inside Add lights reads an Eos CSV export offline before you arrive at the venue.</li>
        <li>Open a light's details under the stage to edit its Eos channel, stage position, gel or symbol, and press <strong>Send patch to Eos</strong> to push its DMX address and label back to the desk.</li>
        <li>The live Eos bar displays Active and Pending cues, GO / Back / Sneak, <strong>Record on Eos</strong>, and an interactive Eos command line.</li>
        <li>Add an <strong>ETC Eos</strong> cue to the running order to pick synced cues, macros or submasters directly, or add an <strong>ETC Eos</strong> trigger so any Cuerunner cue fires automatically when Eos runs a lighting cue.</li>
      </ul>
    </section>
`
  },

  {
    path: 'reference/script.html',
    section: 'Reference',
    title: 'The script page',
    blurb: 'Loading a script, pinning presses to lines, following along and the tablet view.',
    pro: true,
    body: `
    <section class="panel reveal">
      <h1>The script page</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/script.html">Following the script</a>.</p>
      <p class="doc-lede">
        The book, beside the show, with the presses pinned to the lines they go on.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>1. Load the script</h2>
      <p>
        Open the <strong>Script</strong> page from the rail, then <strong>Choose the
        script…</strong>. A plain text file is what it wants; the lines are numbered as they
        are read, and the file is left alone: Cuerunner keeps only the pins. The
        file's name at the top of the page is a word to press: <strong>Choose another…</strong>,
        <strong>Read it again</strong> after the file has been edited, or <strong>Take it
        away</strong>.
      </p>
      <figure class="figure">
        <a href="../assets/guide/15-script.png">
          <img src="../assets/guide/15-script.png" alt="The Script page: the numbered lines of a script with the presses pinned to them, each a label on its line, and beside it the list of presses with the line each is on." />
        </a>
        <figcaption>Each press pinned to the line it goes on.</figcaption>
      </figure>
    </section>

    <section class="panel reveal delay-1">
      <h2>2. Pin the presses</h2>
      <p>
        The presses of the running order are listed down the side. Choose one there — the
        page says <em>Click the line where 7 Phone answered goes</em> — and click the line.
        The press's number and name appear on that line, and the page now reads like a
        marked-up book. Clicking a label stands on that press, so the script becomes a way to
        move about the show; the cross on a label takes it off its line.
      </p>
      <p>
        <strong>A−</strong> and <strong>A+</strong> change the text size; the page remembers it.
        The pins are saved with the show. After a different script is chosen the page asks
        whether to <strong>Keep the pins</strong>, which were made for the last one, or
        <strong>Unpin everything</strong>.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>3. Follow along</h2>
      <p>
        As the show runs, the page keeps the line of the press you are standing on in view, so
        the book follows the show without a hand on it. Scroll away to read ahead and
        <strong>Follow</strong> appears; press it to go back to where the show is. In the Show
        and Rehearse rooms the line a press is pinned to is shown large on the press GO fires
        next, with the two lines before it.
      </p>
    </section>

    <section class="panel reveal delay-2">
      <h2>4. Put it on a tablet</h2>
      <p>
        Settings → Tablet view. Switch it on, and the sheet shows the address as a square to
        scan, with <strong>Copy the address</strong> beside it; open it in a browser on the same
        network. The address carries a code — <strong>New code</strong> makes another and turns
        away every tablet that has the old one. The tablet shows the running order and the
        script, and follows the show.
      </p>
      <div class="note">
        The tablet watches. It cannot fire a cue, edit the show, or stop anything — which
        is what makes it safe to hand to a stage manager or a DSM in the middle of a
        performance.
      </div>
    </section>
`
  },

  {
    path: 'reference/showfile.html',
    section: 'Reference',
    title: 'The show file',
    blurb: 'What the file remembers, history, comparing, merging two people\'s work and packing a show to hand over.',
    body: `
    <section class="panel reveal">
      <h1>The show file</h1>
      <p class="doc-note">The whole of it, for looking things up. The short walkthrough is <a href="../guides/showfile.html">Versions and handover</a>.</p>
      <p class="doc-lede">
        A show is worked on over weeks, by more than one person, and then handed to
        somebody else to run. These are the four things the file itself can tell you and
        do for you.
      </p>
    </section>

    <section class="panel reveal delay-1" id="history">
      <h2>1. What the file remembers</h2>
      <p>
        Every save that changes the show writes a line into the file: who saved it, when,
        and what moved — the cues added, removed, edited and moved, and the settings that
        changed. File → History… (the File menu is behind the mark at the top left of the
        window) reads those lines back, newest first and day by day; press a line for the
        detail of that save.
      </p>
      <p>
        A save that changes nothing writes the same bytes back and adds no line, which is
        what makes a showfile safe to keep in version control: a show opened, saved and
        closed without an edit is the same file. A save also checks the file it is about
        to replace: if what is on disk is not what this window opened or last wrote — a
        colleague saved the show on the share — it asks whether to overwrite that file or
        to leave it alone and keep the show unsaved, rather than replacing an edit it never
        saw. A measurement the app took since the file was written — a file's length, the
        audible region inside it — is the one thing that can still change the bytes: it is
        not an edit, so it adds no line, and a show whose media was scanned between two
        saves compares as unchanged. Show files are not converted, so no save records one, and
        a file this build does not know is refused. The shape is declared and checked, and an
        older file — one that leaves out a settings section this build writes — is refused by
        name as it opens. A file remembers its last two hundred changes and lets the oldest
        fall off.
      </p>
      <div class="note">
        The history lives in the <code>.cuerunner</code>, so it survives being copied, emailed
        or handed over. It is the show's own record of itself. From it you can compare this file with another and
        merge two people's work.
      </div>
    </section>

    <section class="panel reveal delay-1" id="compare">
      <h2>2. Comparing two versions</h2>
      <p>
        File → Compare with another show… takes another saved
        show — <strong>Choose a file</strong> — and says how it and the show on screen differ:
        the cues only one of them has, the cues changed with what changed in each, the cues
        that moved, and the settings that moved with them. Each row has the other file's
        value on the left and this show's on the right, and a press on a row stands on that
        cue. Pick last night's copy and it reads as "what changed since this was written" — the
        version from the rehearsal against the one you are holding.
      </p>
      <p>
        The comparison is about the show rather than about the machine: the audio file a
        cue plays is compared by the file's own name, so a show copied into another folder,
        or onto another machine, does not read as every cue having been edited.
      </p>
    </section>

    <section class="panel reveal delay-2" id="merge">
      <h2>3. Merging two people's work</h2>
      <p>
        File → Merge another show in… merges another person's
        copy of the show into yours, and asks for the version the two of you started from.
        That third file is not bookkeeping: with two files alone, "I changed this" and "you
        changed it" look the same, and a merge that cannot tell them apart throws one
        person's work away.
      </p>
      <p>
        A cue one side changed is taken. A cue both sides changed in different fields is
        put together. A cue both sides changed in the same field is a conflict: the merge
        keeps one side's value and names the conflict — the cue, both values, and whose was
        kept — rather than deciding quietly. The order is this show's, with the other
        side's cues placed among the neighbours they were added after, and groups stay
        together.
      </p>
      <p>
        What a merge will not pretend to do is said rather than guessed: the audio file a
        cue plays is this show's, because the other copy resolved its media on the other
        machine; a cue whose group went away comes back at the top level; and each of those
        is listed on the sheet, under <strong>Worth a look</strong>.
      </p>
      <div class="note">
        The merge writes a <strong>new</strong> file and leaves both inputs exactly as they
        were, so it is safe to try twice. The sheet it ends on says what the merged file took
        from each of you and reads <strong>The merged file keeps this show's version of
        each</strong>: press <strong>this show's</strong> and the same merge is run over the
        same files again with the other show's choices for the conflicts. <strong>Open the
        merged show</strong> opens the result.
      </div>
    </section>

    <section class="panel reveal delay-2" id="bundle">
      <h2>4. Handing a show over as one file</h2>
      <p>
        File → Pack the show to hand over… writes the show and
        every audio file it plays into one <code>.cuerunnerx</code>: a zip holding
        <code>show.cuerunner</code> and a <code>media/</code> folder, with the showfile pointing
        inside it. It opens in any file manager, and its bytes are a function of the show,
        so two exports of the same show are the same file. A file the show names that is
        not on this machine is reported rather than failing the export.
      </p>
      <p>
        File → Open a packed show… asks where the show should live, unpacks it
        there and opens it: the audio is in the folder beside the showfile, so every cue
        plays without anything to relink. If the folder already holds files by those names,
        the app asks before replacing them. A packed show whose contents do not match the
        checksums it carries is refused rather than half-unpacked.
      </p>
      <p>
        A packed show carries up to about 4 GB of media — the zip format's own limit without its
        64-bit extension, which this app does not write. A show bigger than that says so
        instead of being written as an archive that lies about its own contents; the
        <code>.cuerunner</code> itself has no such limit, and a show that size can still be
        moved by <a href="../reference/formats.html#workspace">copying its folder</a>.
      </p>
    </section>
`
  }
]

// The guides: short walkthroughs, read once, to get a job done.
//
// A guide is a handful of numbered steps — one to three sentences each, a picture where there is
// one — and stops. It does not explain every field, every edge case or every option: that is the
// topic page of the same name (topics.mjs), which every guide links to at its foot, and the
// tables in reference.mjs. When a guide grows a paragraph, the paragraph belongs on the topic
// page.

/** A screenshot from the guide's figures, which the renderer makes enlarge in place. */
const shot = (file, alt, caption) => `
        <figure class="figure">
          <a href="../assets/guide/${file}">
            <img src="../assets/guide/${file}" alt="${alt}" />
          </a>
          <figcaption>${caption}</figcaption>
        </figure>`

/** The foot of every guide: where the detail is, and what to read next. */
const more = (topic, topicTitle, next, nextTitle) => `
    <section class="guide-more reveal">
      <a class="card doc-card" href="../reference/${topic}.html">
        <span class="doc-card-meta">Every detail</span>
        <h3>${topicTitle}</h3>
        <p>The reference page has every option, field and edge case.</p>
      </a>
      <a class="card doc-card" href="./${next}.html">
        <span class="doc-card-meta">Next guide</span>
        <h3>${nextTitle}</h3>
      </a>
    </section>
`

/** The top of every guide: its title, one sentence, and how long it takes. */
const intro = (title, lede, time) => `
    <section class="guide-hero reveal">
      <h1>${title}</h1>
      <p class="doc-lede">${lede}</p>
      <p class="guide-time">${time}</p>
    </section>
`

export const GUIDES = [
  {
    path: 'guide.html',
    title: 'Guides',
    blurb: 'Short walkthroughs for running a show with Cuerunner: your first show, building a cue list, sound, lighting, mic scenes, radio mics and more.',
    body: `
    <section class="guide-hero reveal">
      <h1>Guides</h1>
      <p class="doc-lede">
        Short walkthroughs, a few minutes each. Read one, do the thing. When you want every
        option and detail, each guide links to its page in the
        <a href="./reference/index.html">reference</a>.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Start here</h2>
      <div class="cards three-col doc-cards">
        <a class="card doc-card" href="./guides/first-show.html">
          <span class="doc-card-meta">5 minutes</span>
          <h3>Your first show</h3>
          <p>Install it, drop in your sounds, press GO, save.</p>
        </a>
        <a class="card doc-card" href="./guides/cue-list.html">
          <span class="doc-card-meta">5 minutes</span>
          <h3>Building a cue list</h3>
          <p>Names, notes, groups, and cues that follow on by themselves.</p>
        </a>
        <a class="card doc-card" href="./guides/sound.html">
          <span class="doc-card-meta">5 minutes</span>
          <h3>Working with sound</h3>
          <p>Volume, fades, loops that hold until you are ready, and where it plays.</p>
        </a>
        <a class="card doc-card" href="./guides/running.html">
          <span class="doc-card-meta">3 minutes</span>
          <h3>Running the show</h3>
          <p>GO, stop, panic, and the checks before the house opens.</p>
        </a>
        <a class="card doc-card" href="./guides/qlab.html">
          <span class="doc-card-meta">3 minutes</span>
          <h3>Coming from QLab</h3>
          <p>Open a QLab show and check what came across.</p>
        </a>
        <a class="card doc-card" href="./guides/video.html">
          <span class="doc-card-meta">5 minutes</span>
          <h3>Video and projection</h3>
          <p>Pictures, video and text on a projector or second screen.</p>
        </a>
      </div>
    </section>

    <section class="panel reveal delay-2">
      <h2>Lights, mics and the rest of the rig</h2>
      <div class="cards three-col doc-cards">
        <a class="card doc-card" href="./guides/lighting.html">
          <h3>Lighting from the cue list</h3>
          <p>Patch your lights, set a look, record it into a cue.</p>
        </a>
        <a class="card doc-card" href="./guides/desk.html">
          <h3>Scenes and the desk</h3>
          <p>Who is on which fader, scene by scene, and the desk following along.</p>
        </a>
        <a class="card doc-card" href="./guides/wireless.html">
          <h3>Watching the radio mics</h3>
          <p>Battery and signal for every pack, and a warning before one dies.</p>
        </a>
        <a class="card doc-card" href="./guides/script.html">
          <h3>Following the script</h3>
          <p>Cues pinned to their lines, and the same view on a tablet.</p>
        </a>
        <a class="card doc-card" href="./guides/console.html">
          <h3>GO from a desk or footswitch</h3>
          <p>Let something else press GO, and see what it sends.</p>
        </a>
        <a class="card doc-card" href="./guides/showfile.html">
          <h3>Versions and handover</h3>
          <p>What changed, merging two people's work, and the show as one file.</p>
        </a>
        <a class="card doc-card" href="./redundancy.html">
          <h3>A backup machine</h3>
          <p>A second computer ready to take over mid-cue.</p>
        </a>
        <a class="card doc-card" href="./interop.html">
          <h3>Working with other programs</h3>
          <p>Video servers, lighting desks and buttons that fire a cue.</p>
        </a>
      </div>
    </section>
`
  },

  {
    path: 'guides/first-show.html',
    section: 'Guides',
    title: 'Your first show',
    blurb: 'Install Cuerunner, drop in your sound files, press GO and save the show.',
    body: `${intro('Your first show', 'From nothing to a show you can run, in six steps.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Install it</h2>
        <p>Download it and run the installer. It is free, with nothing to sign up for.</p>
        <p class="howto-actions">
          <a class="action action-ghost" href="https://pub.cuerunner.app/latest/Cuerunner-Setup.exe">Windows</a>
          <a class="action action-ghost" href="https://pub.cuerunner.app/latest/Cuerunner.dmg">Mac</a>
        </p>
        <p class="howto-small">Linux builds and checksums are in the <a href="../index.html#download">download section</a>; what changed in each version is in the <a href="https://github.com/Huckcity/cuerunner/releases/latest">release notes</a>.</p>
      </li>
      <li class="panel reveal">
        <h2>Look at the demo</h2>
        <p><strong>Cuerunner ▾ → Open Demo Workspace</strong> opens a show that already works. Press <kbd>Space</kbd> and listen.</p>${shot('01-window.png', 'The Cuerunner window with the demo show: what is playing and what is next across the top, the cue list, the selected cue’s settings on the right, and GO at the bottom.', 'Top: what is playing and what is next. Middle: the cue list. Right: the selected cue. Bottom: GO.')}
      </li>
      <li class="panel reveal">
        <h2>Start your own</h2>
        <p><strong>Cuerunner ▾ → New</strong>, then double-click the name in the toolbar to call it something.</p>
      </li>
      <li class="panel reveal">
        <h2>Drop in your sounds</h2>
        <p>Drag your sound files onto the list. Each file becomes a cue, in the order you dropped them. WAV, AIFF, FLAC, MP3, M4A and OGG all play.</p>
      </li>
      <li class="panel reveal">
        <h2>Press GO</h2>
        <p><kbd>Space</kbd> plays the next cue. <kbd>Esc</kbd> stops everything.</p>
      </li>
      <li class="panel reveal">
        <h2>Save</h2>
        <p><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd>. Keep your sound files with the show file: it points at them rather than holding them.</p>
      </li>
    </ol>
${more('getting-started', 'Installing and getting started', 'cue-list', 'Building a cue list')}`
  },

  {
    path: 'guides/qlab.html',
    section: 'Guides',
    title: 'Coming from QLab',
    blurb: 'Open a QLab workspace in Cuerunner and check what came across.',
    body: `${intro('Coming from QLab', 'Your QLab show opens in Cuerunner with its numbers, names, colours, notes and timing.', '3 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Copy the show across</h2>
        <p>Copy the QLab workspace together with its audio folder, so the cues find their sound.</p>
      </li>
      <li class="panel reveal">
        <h2>Open it</h2>
        <p><strong>Cuerunner ▾ → Import QLab Workspace…</strong>, then choose the <code>.qlab5</code>, <code>.qlab4</code> or <code>.cues</code> file. The QLab file is never changed.</p>
      </li>
      <li class="panel reveal">
        <h2>Read the report</h2>
        <p>A report opens with the show and lists, cue by cue, anything that could not come across exactly. Cue types Cuerunner does not have yet become disarmed placeholders, so the running order keeps its shape.</p>
        <p>If sound files are missing, <strong>Find in Folder…</strong> relinks them all from one folder.</p>
      </li>
      <li class="panel reveal">
        <h2>Listen through, then save</h2>
        <p>Run the show once, especially any cue with loops or slices, then save it as a Cuerunner show.</p>
      </li>
    </ol>
${more('qlab', 'QLab import', 'running', 'Running the show')}`
  },

  {
    path: 'guides/cue-list.html',
    section: 'Guides',
    title: 'Building a cue list',
    blurb: 'Add cues, name and number them, group them, and make cues follow on by themselves.',
    body: `${intro('Building a cue list', 'The list is your running order: one row per cue, top to bottom.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add cues</h2>
        <p>Drag sound files onto the list, or use the toolbar: <strong>Audio</strong>, <strong>Group</strong>, <strong>Fade</strong>, <strong>Wait</strong>, <strong>Stop</strong>, and more under <strong>More</strong>. Drag a row to move it.</p>${shot('02-cue-list.png', 'The cue list: numbered rows with names, durations, waits and advance, and a group opened to show the cues inside it.', 'The cue list, with a group opened.')}
      </li>
      <li class="panel reveal">
        <h2>Name and number them</h2>
        <p>Double-click a row to rename it — name it for the moment in the show, not the file. Numbers can be anything: <code>12.5</code> or <code>LX 12</code>.</p>
      </li>
      <li class="panel reveal">
        <h2>Write yourself a note</h2>
        <p>Each cue has notes on its <strong>Basics</strong> tab. The first line shows in the bar at the top when that cue is next: "wait for the door".</p>
      </li>
      <li class="panel reveal">
        <h2>Make cues follow on</h2>
        <p>On <strong>Basics</strong>, <strong>Advance</strong> fires the next cue by itself — <strong>On start</strong> to go together, <strong>On end</strong> to follow when this one finishes. <strong>Pre-wait</strong> delays a cue after GO.</p>
      </li>
      <li class="panel reveal">
        <h2>Group cues</h2>
        <p>A <strong>Group</strong> holds cues and fires them in order, all at once, at random, on a timeline, or one per GO.</p>${shot('07-timeline.png', 'A timeline group: each cue inside it drawn as a bar at the moment it fires.', 'A timeline group: drag a cue to change when it fires.')}
      </li>
      <li class="panel reveal">
        <h2>Take a cue out without deleting it</h2>
        <p>Right-click it and disarm it. GO skips it, and it is still there if the director changes their mind. <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd> undoes.</p>
      </li>
    </ol>
${more('cue-list', 'The cue list', 'sound', 'Working with sound')}`
  },

  {
    path: 'guides/sound.html',
    section: 'Guides',
    title: 'Working with sound',
    blurb: 'Set volume and fades, fade music out under a scene, loop until you are ready, and choose where the sound plays.',
    body: `${intro('Working with sound', 'The five things you do with an audio cue.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Set the volume and fades</h2>
        <p>Select the cue and open its <strong>Audio</strong> tab. Set <strong>Volume</strong>, and <strong>Fade in</strong> and <strong>Fade out</strong> in seconds.</p>${shot('03-inspector-audio.png', 'An audio cue’s Audio tab: the file, volume, pan, fades and output routing.', 'The Audio tab.')}
      </li>
      <li class="panel reveal">
        <h2>Fade music out under a scene</h2>
        <p>Add a <strong>Fade</strong> cue, point it at the music, set how long, and tick <strong>Stop when done</strong>.</p>
      </li>
      <li class="panel reveal">
        <h2>Loop until you are ready</h2>
        <p>For music that holds through a scene change, press <strong>Make this a vamp</strong>. A <strong>Devamp</strong> cue later lets it finish its loop and play out to the end.</p>${shot('20-slices.png', 'A sliced cue on the waveform: an intro played once, a held loop, a skipped bar and a bridge played twice.', 'For songs with several places to hold, cut the cue into slices on the waveform.')}
      </li>
      <li class="panel reveal">
        <h2>Play only part of a file</h2>
        <p>Drag the start and end on the waveform at the bottom, or press <strong>Trim silence</strong> to cut the quiet at either end.</p>
      </li>
      <li class="panel reveal">
        <h2>Choose where it plays</h2>
        <p>Pick your sound card or headphone socket in <strong>Settings → Audio</strong>. A cue plays on its channels in order; for a different speaker, change <strong>Output routing</strong> on the cue.</p>
      </li>
    </ol>
${more('sound', 'Audio cues', 'running', 'Running the show')}`
  },

  {
    path: 'guides/video.html',
    section: 'Guides',
    title: 'Video and projection',
    blurb: 'Put video, pictures and text on a projector or second screen.',
    body: `${intro('Video and projection', 'Pictures go to outputs — one window per projector or screen — and cues put them there.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add an output</h2>
        <p>Open the <strong>Outputs</strong> tab at the bottom and press <strong>+ Add output</strong>. Under <strong>Display</strong>, pick the projector and tick <strong>Fullscreen</strong>.</p>
      </li>
      <li class="panel reveal">
        <h2>Line it up</h2>
        <p><strong>Test pattern</strong> puts a grid on the screen for focusing the projector. If the picture is keystoned, the corner pin pulls each corner into place.</p>
      </li>
      <li class="panel reveal">
        <h2>Add a video cue</h2>
        <p>Toolbar → <strong>More</strong> → <strong>Video</strong>, then <strong>Browse</strong> for the file. MP4 and WebM play, and the sound comes out of the same speakers as your audio cues.</p>
      </li>
      <li class="panel reveal">
        <h2>Pictures and words</h2>
        <p>An <strong>Image</strong> cue shows a still, and a <strong>Text</strong> cue shows a title or a caption.</p>
      </li>
      <li class="panel reveal">
        <h2>Press GO</h2>
        <p>One picture follows another with no black flash between them. A fullscreen output never takes the keyboard, so <kbd>Space</kbd> still runs the show.</p>
      </li>
    </ol>
${more('video', 'Video and outputs', 'running', 'Running the show')}`
  },

  {
    path: 'guides/running.html',
    section: 'Guides',
    title: 'Running the show',
    blurb: 'GO, stop and panic, what the bar at the top tells you, and the checks before the house opens.',
    body: `${intro('Running the show', 'Three keys and one bar.', '3 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>The three keys</h2>
        <div class="key-row">
          <div class="key-card key-go"><span><kbd>Space</kbd></span><strong>GO</strong><span>Plays the next cue.</span></div>
          <div class="key-card key-stop"><span><kbd>Esc</kbd></span><strong>STOP</strong><span>Stops everything, at once.</span></div>
          <div class="key-card key-panic"><span><kbd>Shift</kbd> + <kbd>Esc</kbd></span><strong>PANIC</strong><span>Everything out with a short fade.</span></div>
        </div>
        <p><kbd>P</kbd> pauses the whole show and carries on from exactly where it was.</p>
      </li>
      <li class="panel reveal">
        <h2>Read the bar at the top</h2>
        <p>Left: what is playing and how long is left. Right, in big letters: what GO plays next, with your note on it.</p>
      </li>
      <li class="panel reveal">
        <h2>Before the house opens</h2>
        <ul class="ticks">
          <li>Press GO once on a cue you can afford to hear.</li>
          <li>Check <strong>Settings → Audio</strong> has the right output.</li>
          <li>Look for any cue that says <em>missing</em> where its length should be.</li>
          <li>Check nothing you need is disarmed.</li>
          <li>Save — a dot beside the show's name means unsaved changes.</li>
          <li>With a backup computer, check the pair are in step in <strong>Settings → Backup machine</strong>.</li>
        </ul>
      </li>
      <li class="panel reveal">
        <h2>When something goes wrong</h2>
        <p>The <strong>Log</strong> tab at the bottom lists every cue fired and every failure, with the reason.</p>${shot('08-run-log.png', 'The run log: every cue fired and every message sent, with a failure in red and its reason.', 'The run log, with a failure in red.')}
      </li>
    </ol>
${more('running', 'Running and updates', 'console', 'GO from a desk or footswitch')}`
  },

  {
    path: 'guides/console.html',
    section: 'Guides',
    title: 'GO from a desk or footswitch',
    blurb: 'Let a lighting desk, a sound desk, a footswitch or a key press GO.',
    body: `${intro('GO from a desk or footswitch', 'Let something else press GO: a lighting desk, a footswitch, a key on the keyboard.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Let it listen</h2>
        <p>Over the network: <strong>Settings → Network → OSC control</strong> is on, on port 53000. Over MIDI: tick the inputs in <strong>Settings → MIDI → Listen to MIDI</strong>.</p>
      </li>
      <li class="panel reveal">
        <h2>Watch what arrives</h2>
        <p>Open the <strong>Monitor</strong> tab at the bottom and press the button on the desk. You see each message land.</p>${shot('12-show-monitor.png', 'The monitor: what is listening, and the messages that have arrived.', 'The monitor.')}
      </li>
      <li class="panel reveal">
        <h2>Give a cue a trigger</h2>
        <p>Select the cue, open <strong>Triggers</strong>, press <strong>Learn</strong>, then press the button on the desk. That button now fires the cue.</p>${shot('14-triggers.png', 'A cue’s Triggers tab with an OSC trigger.', 'The Triggers tab.')}
      </li>
    </ol>
${more('console', 'Remote triggers', 'desk', 'Scenes and the desk')}`
  },

  {
    path: 'guides/desk.html',
    section: 'Guides',
    title: 'Scenes and the desk',
    blurb: 'Plan who is on which fader, scene by scene, and have the sound desk follow from the cue list.',
    body: `${intro('Scenes and the desk', 'A grid of who is on which fader in each scene — and a cue that moves the desk to match.', '10 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Connect the desk</h2>
        <p><strong>Cuerunner ▾ → Show Settings… → Channels</strong>. Choose how the desk is reached and type its address, then list the desk's channels and how many faders the show uses.</p>${shot('19-show-settings.png', 'Show Settings on the Channels tab: the desk connection, the named channels and the faders.', 'The desk, its channels and its faders.')}
      </li>
      <li class="panel reveal">
        <h2>Enter the cast</h2>
        <p>On the <strong>Cast</strong> tab beside it, add each performer and their channel.</p>
      </li>
      <li class="panel reveal">
        <h2>Build the scenes</h2>
        <p>Switch the window to <strong>Scenes</strong> and unlock the padlock. <strong>+</strong> adds a scene; press a box to put a performer or a group on that fader.</p>${shot('18-scenes.png', 'The Scenes view: faders down the side, scenes across the top, and the performers placed on each.', 'Two scenes, Act One and Wedding.')}
      </li>
      <li class="panel reveal">
        <h2>Put the scene in the cue list</h2>
        <p>Add a <strong>Scene</strong> cue (toolbar → <strong>More</strong>) and choose the scene. GO now moves the desk with the show.</p>
      </li>
    </ol>
${more('desk', 'Scenes and the desk', 'wireless', 'Watching the radio mics')}`
  },

  {
    path: 'guides/wireless.html',
    section: 'Guides',
    title: 'Watching the radio mics',
    blurb: 'See every radio mic pack’s battery and signal, get warned before one dies, and keep a report of the night.',
    body: `${intro('Watching the radio mics', 'Who is wearing which pack, and which one is about to die.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add your receivers</h2>
        <p><strong>Settings → Wireless → Add source</strong>. Sennheiser EW-DX receivers on the network are listed for you. No receivers yet? Add <strong>Demo</strong> to try it.</p>
      </li>
      <li class="panel reveal">
        <h2>Say who wears what</h2>
        <p>Optional: <strong>Show Settings → Mic plot</strong> gives each pack its performer, and raises an alarm when a pack that should be on is not.</p>${shot('16-plot.png', 'The mic plot: twelve packs, each with the performer wearing it.', 'The mic plot.')}
      </li>
      <li class="panel reveal">
        <h2>Watch it during the show</h2>
        <p>The <strong>Wireless</strong> tab at the bottom puts the pack in trouble at the top: battery, signal and who is wearing it.</p>${shot('13-wireless.png', 'The wireless panel: twelve packs with names, battery and signal bars, sorted with the pack in trouble at the top.', 'The pack in trouble at the top.')}
      </li>
      <li class="panel reveal">
        <h2>Check before the doors</h2>
        <p><strong>Check</strong> says in one line whether every pack is ready — or which are not, and why.</p>
      </li>
      <li class="panel reveal">
        <h2>Read the report afterwards</h2>
        <p><strong>Report</strong> shows each pack's lowest battery, worst signal and any swaps. Copy it before you quit.</p>
      </li>
    </ol>
${more('wireless', 'Radio mics', 'lighting', 'Lighting from the cue list')}`
  },

  {
    path: 'guides/lighting.html',
    section: 'Guides',
    title: 'Lighting from the cue list',
    blurb: 'Patch your lights, set a look on the faders, record it into a cue, and run lights and sound from one GO.',
    body: `${intro('Lighting from the cue list', 'Lights and sound in the same list, from the same GO. Cuerunner sends sACN or Art-Net to a DMX node on your network.', '10 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add your lights</h2>
        <p>Switch the window to <strong>Lighting</strong>, then <strong>Patch</strong>. Choose a type and how many, and press <strong>Patch</strong>. <strong>Identify</strong> flashes one so you can find it in the rig.</p>${shot('21-lighting-patch.png', 'The Lighting view on its Patch tab: four colour washes and two moving heads patched on universe 1.', 'Four washes and two moving heads.')}
      </li>
      <li class="panel reveal">
        <h2>Send it to the rig</h2>
        <p>On <strong>Network</strong>, press <strong>Add output</strong> and choose sACN or Art-Net.</p>
      </li>
      <li class="panel reveal">
        <h2>Set a look and record it</h2>
        <p>On <strong>Faders</strong>, set the lights by eye, then press <strong>New Light cue</strong>.</p>${shot('22-lighting-faders.png', 'The Lighting view on its Faders tab: the washes at a warm amber and the moving heads up, with New Light cue above them.', 'A look on the faders, ready to record.')}
      </li>
      <li class="panel reveal">
        <h2>Press GO</h2>
        <p>The Light cue fades to its look over its <strong>Fade</strong> time. Put it before a sound cue with <strong>Advance</strong> set to <strong>On start</strong>, and one GO does both.</p>
      </li>
      <li class="panel reveal">
        <h2>In an emergency</h2>
        <p><strong>Blackout</strong> takes every light out until it is pressed again. <strong>Release all</strong> fades every cue's lights home.</p>
      </li>
    </ol>
${more('lighting', 'Lighting', 'script', 'Following the script')}`
  },

  {
    path: 'guides/script.html',
    section: 'Guides',
    title: 'Following the script',
    blurb: 'Load the script beside the cue list, pin cues to their lines, and show it on a tablet.',
    body: `${intro('Following the script', 'The book beside the cue list, with each cue pinned to its line.', '3 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Load the script</h2>
        <p>Open the <strong>Script</strong> tab at the bottom and press <strong>Choose file…</strong>. A plain text file works best.</p>${shot('15-script.png', 'The script panel: the lines numbered down the page, with cue numbers pinned beside the lines they go on.', 'Cues pinned to their lines.')}
      </li>
      <li class="panel reveal">
        <h2>Pin the cues</h2>
        <p>Select a cue, then click the line it goes on. Its number appears beside the line.</p>
      </li>
      <li class="panel reveal">
        <h2>Run the show</h2>
        <p>The script keeps the line of the last cue in view, so the book follows the show by itself.</p>
      </li>
      <li class="panel reveal">
        <h2>Put it on a tablet</h2>
        <p><strong>Settings → Network → Tablet view</strong>: switch it on, set an access code and open the address it gives on the tablet. It watches only, and cannot fire anything.</p>
      </li>
    </ol>
${more('script', 'The script panel', 'showfile', 'Versions and handover')}`
  },

  {
    path: 'guides/showfile.html',
    section: 'Guides',
    title: 'Versions and handover',
    blurb: 'See what changed, compare and merge two copies of a show, and hand the show over as one file.',
    body: `${intro('Versions and handover', 'A show is worked on by more than one person and handed to someone else to run. The file helps with both.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>See what changed</h2>
        <p><strong>Cuerunner ▾ → Show History…</strong> lists every save: who, when, and which cues changed.</p>
      </li>
      <li class="panel reveal">
        <h2>Compare two versions</h2>
        <p><strong>Cuerunner ▾ → Compare Show…</strong> and pick last night's copy: it lists the cues added, removed, edited and moved since.</p>
      </li>
      <li class="panel reveal">
        <h2>Merge two people's work</h2>
        <p><strong>Cuerunner ▾ → Merge Show…</strong> takes the other person's copy and the version you both started from. Where you both changed the same thing, it says so.</p>
      </li>
      <li class="panel reveal">
        <h2>Hand it over as one file</h2>
        <p><strong>Cuerunner ▾ → Export Bundle…</strong> puts the show and every sound file into one file. On the other computer, <strong>Import Bundle…</strong> unpacks it and every cue plays.</p>
      </li>
    </ol>
${more('showfile', 'The show file', 'first-show', 'Your first show')}`
  }
]

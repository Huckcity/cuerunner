// The guides: short walkthroughs, read once, to get a job done.
//
// A guide is a handful of numbered steps — one to three sentences each, a picture where there is
// one — and stops. It does not explain every field, every edge case or every option: that is the
// topic page of the same name (topics.mjs), which every guide links to at its foot, and the
// tables in reference.mjs. When a guide grows a paragraph, the paragraph belongs on the topic
// page.

/**
 * A screenshot from the guide's figures, which the renderer makes enlarge in place. A picture of
 * one panel or one sheet is narrower than the column and says so with `shape` — `shot-narrow` for
 * a cue panel, `shot-native` for a sheet — so it is drawn at the size the app draws it.
 */
const shot = (file, alt, caption, shape = '') => `
        <figure class="figure${shape === '' ? '' : ` ${shape}`}">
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
          <p>Adding cues, names, notes, groups, and cues that follow on by themselves.</p>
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
          <p>Add your lights, set a look, save it as a cue.</p>
        </a>
        <a class="card doc-card" href="./guides/desk.html">
          <h3>Scenes and the desk</h3>
          <p>Which mics are on, scene by scene, and the desk following along.</p>
        </a>
        <a class="card doc-card" href="./guides/wireless.html">
          <h3>Watching the radio mics</h3>
          <p>Battery and signal for every pack, and a warning before one dies.</p>
        </a>
        <a class="card doc-card" href="./guides/script.html">
          <h3>Following the script</h3>
          <p>Each press pinned to its line, and the same view on a tablet.</p>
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
        <p>Press the mark at the top left of the window: that is the File menu. File → Open the demo show opens a show that already works. Press <kbd>Space</kbd> and listen.</p>${shot('01-window.png', 'The Cuerunner window with the demo show playing: the bar with the three rooms across the top, the rail of pages down the left, the running order in the middle, the cue you are standing on at the right, and GO at the bottom.', 'Left: the pages. Middle: the running order, one row per press of GO. Right: the cue you are standing on. Bottom: GO.')}
      </li>
      <li class="panel reveal">
        <h2>Start your own</h2>
        <p>File → New show, then double-click the show's name beside the mark to call it something.</p>
      </li>
      <li class="panel reveal">
        <h2>Drop in your sounds</h2>
        <p>Drag your sound files onto the window. Each file becomes a cue, in the order you dropped them. WAV, AIFF, FLAC, MP3, M4A and OGG all play.</p>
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
        <p>Press the mark at the top left for the File menu. File → Bring in a QLab show…, then <strong>Choose a QLab file</strong> and pick the <code>.qlab5</code>, <code>.qlab4</code> or <code>.cues</code> file. The QLab file is never changed.</p>
      </li>
      <li class="panel reveal">
        <h2>Read the report</h2>
        <p>A report opens with the show and lists, cue by cue, anything that could not come across exactly. Cue types the import has no match for stand in, switched off, so the running order keeps its shape.</p>
        <p>If sound files are missing, <strong>Look in a folder</strong> finds them all in one folder.</p>
      </li>
      <li class="panel reveal">
        <h2>Listen through, then save</h2>
        <p>Run the show once, especially any cue with loops or slices, then save it: it is a new show with no file until you do.</p>
      </li>
    </ol>
${more('qlab', 'QLab import', 'running', 'Running the show')}`
  },

  {
    path: 'guides/cue-list.html',
    section: 'Guides',
    title: 'Building a cue list',
    blurb: 'Add cues, name and number them, group them, and make cues follow on by themselves.',
    body: `${intro('Building a cue list', 'The list is your running order: one row for each press of GO, top to bottom.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add cues</h2>
        <p>Drag sound files onto the window, or press <strong>Add</strong> at the top of the running order: <strong>Sound</strong>, <strong>Fade</strong>, <strong>Stop</strong>, <strong>Wait</strong>, <strong>Group</strong>, <strong>Heading</strong>, and the rest under <strong>More</strong>. A new cue lands after the one you are standing on. Drag a row to move it.</p>${shot('02-cue-list.png', 'The running order: numbered rows, each with its name, the first line of its note and how long it lasts, coloured lines down the margin for the sounds that play on, and one press opened to show the two things it does.', 'The running order. The lines down the margin are sounds still playing.')}
      </li>
      <li class="panel reveal">
        <h2>Name and number them</h2>
        <p>Double-click a row to rename it, and name it for the moment in the show. The number is the box beside the name at the top of the cue panel, and can be anything: <code>12.5</code> or <code>LX 12</code>.</p>
      </li>
      <li class="panel reveal">
        <h2>Write yourself a note</h2>
        <p>Under the cue's sentence is a box that reads <strong>Go when…</strong>. What you type there is the cue's note, and its first line shows under the cue's name in the running order: "wait for the door".</p>
      </li>
      <li class="panel reveal">
        <h2>Make cues follow on</h2>
        <p>A cue's sentence ends <strong>Then wait for GO</strong>. Press those words and choose <strong>start the next one too</strong> to go together, or <strong>start the next one when this ends</strong> to follow on. The <strong>+</strong> at the end of the sentence adds <strong>A delay first</strong>.</p>
      </li>
      <li class="panel reveal">
        <h2>Group cues</h2>
        <p>A <strong>Group</strong> holds cues and runs them one after another, together with each at its own time, one for each GO, or one at random. With the group chosen, what you add goes inside it.</p>${shot('07-timeline.png', 'A press opened in the running order: a ruler in seconds, and a bar for each thing the press does at the moment it starts.', 'A press that does two things: slide a bar to change when it starts.')}
      </li>
      <li class="panel reveal">
        <h2>Take a cue out without deleting it</h2>
        <p>Press the eye at the top of the cue panel: <strong>Skip this cue tonight</strong>. GO passes it by, and it is still there if the director changes their mind. <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd> undoes.</p>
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
        <p>Stand on the cue. Its panel says it in one sentence — <em>Play rain.flac at 55%</em> — and the coloured words are its settings: press the level to change it. The <strong>+</strong> at the end of the sentence adds <strong>A fade in</strong> and <strong>A fade out at its end</strong>.</p>${shot('03-inspector-audio.png', 'A sound cue’s panel: the sentence that says how it plays, with the file, the level, the looping and the fade in as coloured words, the note under it and the waveform.', 'A sound cue. The coloured words are its settings.', 'shot-narrow')}
      </li>
      <li class="panel reveal">
        <h2>Fade music out under a scene</h2>
        <p>On the music's own panel, press <strong>Fade it out later</strong>. A Fade cue is added after it, already aimed: <em>Fade House music to silence over 6s, then stop it.</em> Press the time to change it, and drag the row to where the fade belongs.</p>
      </li>
      <li class="panel reveal">
        <h2>Loop until you are ready</h2>
        <p>For music that holds through a scene change, press <strong>once</strong> in its sentence and choose <strong>looping until stopped</strong>. Then <strong>Release it later</strong> adds the cue that lets it finish its loop and play out to the end.</p>${shot('20-slices.png', 'A sliced cue on its waveform while it plays: one slice played once, one held in a loop and lit, one skipped.', 'For songs with several places to hold, cut the cue into slices on the waveform.', 'shot-narrow')}
      </li>
      <li class="panel reveal">
        <h2>Play only part of a file</h2>
        <p>Hold the handle at either end of the waveform and move it, or press <strong>Skip silence at its ends</strong> to cut the quiet at either end.</p>
      </li>
      <li class="panel reveal">
        <h2>Choose where it plays</h2>
        <p>Press the meter beside Stop, at the foot of the window, for the <strong>Sound</strong> sheet, and choose your sound card or headphone socket in its first sentence. A cue plays on its channels in order; for a different speaker, add <strong>Where it comes out</strong> on the cue.</p>
      </li>
    </ol>
${more('sound', 'Audio cues', 'running', 'Running the show')}`
  },

  {
    path: 'guides/video.html',
    section: 'Guides',
    title: 'Video and projection',
    blurb: 'Put video, pictures and text on a projector or second screen.',
    body: `${intro('Video and projection', 'Pictures go to screens — one window per projector or TV — and cues put them there.', '5 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add a screen</h2>
        <p>Open the <strong>Screens</strong> page from the rail, press <strong>Add a screen</strong> and pick the projector. It fills that display.</p>
      </li>
      <li class="panel reveal">
        <h2>Line it up</h2>
        <p><strong>Test picture</strong> puts a grid on the screen for focusing the projector. If the picture is keystoned, <strong>Line it up</strong> lets you drag each corner into place.</p>
      </li>
      <li class="panel reveal">
        <h2>Add a video cue</h2>
        <p>On the Order page, press <strong>Add</strong>, then <strong>More</strong>, then <strong>Video</strong>, and press <strong>a video to choose</strong> in its sentence for the file. MP4 and WebM play, and the sound comes out of the same speakers as your audio cues.</p>
      </li>
      <li class="panel reveal">
        <h2>Pictures and words</h2>
        <p>A <strong>Picture</strong> cue shows a still, and a <strong>Text</strong> cue shows a title or a caption.</p>
      </li>
      <li class="panel reveal">
        <h2>Press GO</h2>
        <p>One picture follows another with no black flash between them. A screen that fills a display never takes the keyboard, so <kbd>Space</kbd> still runs the show.</p>
      </li>
    </ol>
${more('video', 'Video and outputs', 'running', 'Running the show')}`
  },

  {
    path: 'guides/running.html',
    section: 'Guides',
    title: 'Running the show',
    blurb: 'GO, stop and panic, the Show room, and the checks before the house opens.',
    body: `${intro('Running the show', 'Three keys and one room.', '3 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>The three keys</h2>
        <div class="key-row">
          <div class="key-card key-go"><span><kbd>Space</kbd></span><strong>GO</strong><span>Plays the next cue.</span></div>
          <div class="key-card key-stop"><span><kbd>Esc</kbd></span><strong>Stop</strong><span>Stops everything, at once.</span></div>
          <div class="key-card key-panic"><span><kbd>Shift</kbd> + <kbd>Esc</kbd></span><strong>Panic</strong><span>Everything out with a short fade.</span></div>
        </div>
        <p><kbd>P</kbd> pauses the whole show and carries on from exactly where it was.</p>
      </li>
      <li class="panel reveal">
        <h2>Go to the Show room</h2>
        <p>Press <strong>Show</strong> in the bar, or <kbd>F5</kbd>. In big letters: what GO plays next, with your note or its line of the script. On the right: what is playing and how long is left. Nothing in this room can change the show.</p>
      </li>
      <li class="panel reveal">
        <h2>Before the house opens</h2>
        <ul class="ticks">
          <li>Press GO once on a cue you can afford to hear.</li>
          <li>Press the <strong>Check</strong> lamp at the top right. It lists a cue that has lost its file, a sound nothing stops, and anything not connected.</li>
          <li>Press the meter beside Stop and check the Sound sheet names the right output.</li>
          <li>Check nothing you need is skipped: a skipped cue is dimmed in the list.</li>
          <li>Save — a dot beside the show's name means unsaved changes.</li>
          <li>With a backup computer, check the pair are in step in Settings → Backup machine.</li>
        </ul>
      </li>
      <li class="panel reveal">
        <h2>When something goes wrong</h2>
        <p>The <strong>Activity</strong> page — the pulse at the foot of the rail, in the Build room — lists every cue fired and every failure, with the reason.</p>${shot('08-run-log.png', 'The Activity page: every cue fired and every message sent, line by line, with a failure in red and its reason.', 'The Activity page, with a failure in red.')}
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
        <p>Settings is the gear at the foot of the rail. Over the network: Settings → Remote control is on, on port 53000. Over MIDI: switch on Settings → MIDI → Listen to MIDI and choose the inputs.</p>
      </li>
      <li class="panel reveal">
        <h2>Watch what arrives</h2>
        <p>Open the <strong>Activity</strong> page — the pulse above the gear — and press the button on the desk. You see each message land.</p>${shot('12-show-monitor.png', 'The Activity page: what is connected, and the messages that have arrived.', 'The Activity page.')}
      </li>
      <li class="panel reveal">
        <h2>Give a cue a trigger</h2>
        <p>Stand on the cue, press <strong>A message from other gear</strong> at the foot of its panel, then press the button on the desk. That button now fires the cue.</p>${shot('14-triggers.png', 'A cue panel with the other ways the cue fires written at its foot: a key, a time of day and an OSC message.', 'A cue that also fires from a key, the clock and an OSC message.', 'shot-narrow')}
      </li>
    </ol>
${more('console', 'Remote triggers', 'desk', 'Scenes and the desk')}`
  },

  {
    path: 'guides/desk.html',
    section: 'Guides',
    title: 'Scenes and the desk',
    blurb: 'Plan which mics are on, scene by scene, and have the sound desk follow from the cue list.',
    body: `${intro('Scenes and the desk', 'A grid of which mics are on in each scene — and a cue that moves the desk to match.', '10 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Connect the desk</h2>
        <p>Open the <strong>Mics</strong> page from the rail. Its first sentence is the desk: press the words to say which desk it is, how it is reached and its address. Mics → The desk has its port, and how many DCAs the show uses.</p>${shot('19-show-settings.png', 'The desk’s sheet over the Mics page: the port it listens on, how many DCAs mics are put on, and the keys on the desk that step the scenes.', 'The desk’s sheet.', 'shot-native')}
      </li>
      <li class="panel reveal">
        <h2>Name the mics and the cast</h2>
        <p>Name the mics down the side, in the order they are plugged into the desk. Mics → Cast adds each performer and the mic they wear.</p>
      </li>
      <li class="panel reveal">
        <h2>Build the scenes</h2>
        <p><strong>Scene</strong>, at the top right of the grid, adds a scene. Press a cell to turn that mic on in that scene. <strong>Send</strong>, under a scene's name, moves the desk to it now.</p>${shot('18-scenes.png', 'The Mics page: mics down the side, scenes across the top, and a mark in each cell for whether that mic is on in that scene.', 'Two scenes, Act One and Wedding.')}
      </li>
      <li class="panel reveal">
        <h2>Put the scene in the cue list</h2>
        <p>In the grid's last row, <strong>In the show</strong>, press <strong>+</strong> under the scene. A Mic scene cue is added after the cue you are standing on, and GO now moves the desk with the show.</p>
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
        <p>Open the <strong>Packs</strong> page from the rail and press <strong>Look for receivers</strong>. Sennheiser EW-DX receivers on the network are listed for you. No receivers yet? <strong>Try with a pretend rack</strong>.</p>
      </li>
      <li class="panel reveal">
        <h2>Say who wears what</h2>
        <p>Optional: press a pack and say who wears it. The page then calls the pack by that name, and warns you when a pack that should be on is not.</p>${shot('16-plot.png', 'A pack’s sheet, with the list of people open on the word that says who wears it: Nobody, each person and the pack they have, and a box for someone new.', 'A pack, and who wears it.', 'shot-native')}
      </li>
      <li class="panel reveal">
        <h2>Watch it during the show</h2>
        <p>The Packs page puts the pack in trouble first: battery, signal and who is wearing it. In the Show room, the batteries sit under what is playing.</p>${shot('13-wireless.png', 'The Packs page: twelve packs with who wears each, battery and signal, sorted with the packs in trouble first.', 'The packs in trouble first.')}
      </li>
      <li class="panel reveal">
        <h2>Check before the doors</h2>
        <p>The sentence at the top of the page says whether every pack is ready — or which are not. <strong>Copy</strong>, then <strong>The check</strong>, puts it on the clipboard for whoever is on the deck.</p>
      </li>
      <li class="panel reveal">
        <h2>Read the report afterwards</h2>
        <p><strong>Copy</strong>, then <strong>The report</strong>, has each pack's lowest battery, its dropouts and any swaps. Copy it before you quit.</p>
      </li>
    </ol>
${more('wireless', 'Radio mics', 'lighting', 'Lighting from the cue list')}`
  },

  {
    path: 'guides/lighting.html',
    section: 'Guides',
    title: 'Lighting from the cue list',
    blurb: 'Arrange your rig on an ETC Eos Magic Sheet, connect directly to ETC Eos or send sACN and Art-Net, and run lights and sound from one GO.',
    body: `${intro('Lighting from the cue list', 'Lights and sound in the same list, from the same GO — on a 2D Magic Sheet driving sACN, Art-Net, or a first-party ETC Eos console connection.', '10 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Add your lights or pull an ETC Eos patch</h2>
        <p>Open the <strong>Lights</strong> page from the rail and press <strong>Add lights</strong>. Press the words to say how many and which kind, then <strong>Add</strong> — or press <strong>Import ETC Eos patch CSV</strong> to load a venue patch offline. Press a light and then <strong>Flash</strong> to find it in the rig.</p>${shot('21-lighting-patch.png', 'The Lights page with the sentence that adds lights open above six colour washes and two moving heads.', 'Six washes and two moving heads on the Magic Sheet, and the sentence that adds more.')}
      </li>
      <li class="panel reveal">
        <h2>Connect sACN, Art-Net or ETC Eos</h2>
        <p>The page's first sentence says how the lights are reached. Press its last words to send sACN or Art-Net lines, or press <strong>Connect to an ETC Eos console</strong> to link over TCP (OSC 1.1 SLIP on port 3032, or OSC 1.0) or UDP. Once linked, press <strong>Sync Eos</strong> to pull the console's live patch, groups, colour palettes, submasters, macros and cues straight onto the Magic Sheet.</p>
      </li>
      <li class="panel reveal">
        <h2>Arrange your Magic Sheet and build a look</h2>
        <p>Switch to <strong>Arrange</strong> to drag lights into your stage layout, snap to the grid, auto-arrange by stage position or Eos channel, and add Stage bars, Group, Colour palette, Submaster, Cue or Macro tiles across multiple named sheets. Back in <strong>Live</strong>, click or drag lights up and down to dim them, pick colours, then press <strong>Save as a cue</strong> — or <strong>Record on Eos</strong>.</p>${shot('22-lighting-faders.png', 'The Lights page with a look held by hand: washes in blue and warm amber, the brightness slider and colours under them, and Save as a cue below.', 'A look held on the Magic Sheet, ready to save.')}
      </li>
      <li class="panel reveal">
        <h2>Press GO</h2>
        <p>A <strong>Lights</strong> cue fades your sACN or Art-Net rig over its cue time; an <strong>ETC Eos</strong> cue fires a synced Eos cue, steps GO or Back, runs a macro, moves a submaster or runs an Eos command line. Put it before a sound cue and change the end of its sentence to <strong>start the next one too</strong>, and one GO does both.</p>
      </li>
      <li class="panel reveal">
        <h2>In an emergency</h2>
        <p><strong>Blackout</strong> takes every light out until it is switched off again. <strong>Fade all out</strong> fades every light out over two seconds. With ETC Eos linked, <strong>Sneak</strong> and the live Eos command line sit right in the stage bar.</p>
      </li>
    </ol>
${more('lighting', 'Lighting', 'script', 'Following the script')}`
  },

  {
    path: 'guides/script.html',
    section: 'Guides',
    title: 'Following the script',
    blurb: 'Load the script beside the show, pin each press to its line, and show it on a tablet.',
    body: `${intro('Following the script', 'The book beside the show, with each press pinned to its line.', '3 minutes')}
    <ol class="howto">
      <li class="panel reveal">
        <h2>Load the script</h2>
        <p>Open the <strong>Script</strong> page from the rail and press <strong>Choose the script…</strong>. It wants a plain text file.</p>${shot('15-script.png', 'The Script page: the lines numbered down the page, with each press pinned to the line it goes on, and the list of presses beside it.', 'Each press pinned to its line.')}
      </li>
      <li class="panel reveal">
        <h2>Pin the presses</h2>
        <p>Choose a press in the list at the side, then click the line it goes on. Its number and name appear on the line.</p>
      </li>
      <li class="panel reveal">
        <h2>Run the show</h2>
        <p>The page keeps the line of the press you are standing on in view, so the book follows the show by itself. In the Show room, that line is written large on the press GO fires next.</p>
      </li>
      <li class="panel reveal">
        <h2>Put it on a tablet</h2>
        <p>Settings → Tablet view: switch it on, and scan the square it shows with the tablet, or open the address it gives. It watches only, and cannot fire anything.</p>
      </li>
    </ol>
${more('script', 'The script page', 'showfile', 'Versions and handover')}`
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
        <p>Press the mark at the top left of the window for the File menu. File → History… lists every save: who, when, and which cues changed.</p>
      </li>
      <li class="panel reveal">
        <h2>Compare two versions</h2>
        <p>File → Compare with another show… and pick last night's copy: it lists the cues added, removed, changed and moved since.</p>
      </li>
      <li class="panel reveal">
        <h2>Merge two people's work</h2>
        <p>File → Merge another show in… takes the other person's copy and the version you both started from. Where you both changed the same thing, it says so.</p>
      </li>
      <li class="panel reveal">
        <h2>Hand it over as one file</h2>
        <p>File → Pack the show to hand over… puts the show and every sound file into one file. On the other computer, File → Open a packed show… unpacks it and every cue plays.</p>
      </li>
    </ol>
${more('showfile', 'The show file', 'first-show', 'Your first show')}`
  }
]

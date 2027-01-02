// The reference: pages you look something up in.
//
// Tables, field by field, with defaults. No walkthroughs — a page here answers "what does
// this field do" and "what exactly does it send", and links back to the guide that shows
// it being used.
//
// The settings page documents the window sentence by sentence, so the two sides are declared
// rather than left to drift. `SETTINGS_SECTIONS` names what each section answers to: a part of
// the Settings page, one of its connections, a sheet or a page of the rail. `SETTINGS_SAYS` and
// `GEAR_SAYS` are the sentences the Settings page prints, and `DESK_MODELS`, `DESK_BUTTON` and
// `DESK_SAYS` are where the desk is set up on the Mics page. `scripts/reference-page.test.ts`
// reads every one of them back out of `src/renderer/src/ui/`, so a connection the window adds, a
// section answering to nothing, and a sentence whose words move all fail the build.
import { table } from './table.mjs'

/**
 * The settings page's sections, in the order the page prints them: the anchor, the heading, and
 * the one thing in the window the section answers to.
 *
 * - `part` is a part of the Settings page, by the title `ui/Settings.tsx` gives it.
 * - `topic` is one of the Settings page's own sheets, by its id in `TOPICS`. A connection to other
 *   gear also carries `says`, what its row says it is for while it is off (the connection's
 *   `what`), and `initial`, how a new show has it.
 * - `sheet` is a sheet that is opened from somewhere else, by the file that titles it.
 * - `view` is a page of the rail, by its id in `VIEWS` in `ui/Shell.tsx`.
 *
 * The guard holds the parts and the topics both ways and in the window's order, so a part or a
 * connection the window adds has no section and fails. Each heading is the window's own word for
 * the thing: the part's title, the connection's name, the sheet's title, the rail's label.
 */
export const SETTINGS_SECTIONS = [
  { anchor: 'running', name: 'Running the show', part: 'Running the show' },
  { anchor: 'gear', name: 'Other gear', part: 'Other gear' },
  { anchor: 'remote', name: 'Remote control', topic: 'remote', says: 'lets other gear on the network press GO', initial: 'On' },
  { anchor: 'midi', name: 'MIDI', topic: 'midi', says: 'lets a MIDI controller fire cues', initial: 'Off' },
  { anchor: 'tablet', name: 'Tablet view', topic: 'tablet', says: 'lets a tablet or phone follow the show', initial: 'Off' },
  { anchor: 'watch', name: 'Network watch', topic: 'network-watch', says: 'notices sound gear on the network coming and going', initial: 'Off' },
  { anchor: 'backup', name: 'Backup machine', topic: 'backup', says: 'keeps a second computer in step, ready to take over', initial: 'Off' },
  { anchor: 'timecode', name: 'Timecode', topic: 'timecode', says: 'fires cues from a clock sent by other gear', initial: 'Off' },
  { anchor: 'computer', name: 'This computer', part: 'This computer' },
  { anchor: 'updates', name: 'Updates', topic: 'updates' },
  { anchor: 'sound', name: 'Sound', sheet: 'Sound.tsx' },
  { anchor: 'screens', name: 'Screens', view: 'screens' },
  { anchor: 'mics', name: 'Mics', view: 'mics' },
  { anchor: 'packs', name: 'Packs', view: 'wireless' }
]

/**
 * The mark a declared sentence leaves where the window prints a word of its own: one it works
 * out, or one that is pressed to change it. Braces cannot be words in the window's source, so the
 * mark is never mistaken for them.
 */
export const GAP = '{}'

/**
 * A sentence of the window as this page prints it: `says` is the sentence as the source writes
 * it, with a gap for each word the window fills in, and `eg` is one example for each gap, in
 * order. An empty example is a gap the window leaves empty in the state shown.
 */
export function said(row) {
  const words = row.says.split(GAP)
  return `<strong>${words.map((word, index) => word + (row.eg[index] ?? '')).join('')}</strong>`
}

/**
 * The sentences of the Settings page's own rows, in the order `ui/Settings.tsx` writes them, each
 * under the part it is printed in. `initial` is how a new show has it. A row that is written two
 * ways (GO with a guard, and with none) is two entries. The connections under Other gear are not
 * here: their rows are one sentence in several states, which `GEAR_SAYS` lists.
 */
export const SETTINGS_SAYS = [
  {
    under: 'Running the show',
    says: 'GO ignores a second press within {}.',
    eg: ['0.3s'],
    initial: '0.3s',
    prose: `Press the time to change it, from 0 to 2 seconds. A second GO arriving this soon after the first is ignored, whether it came from the space bar, a trigger or a console: it catches a pedal that bounces or a hand that shakes. A key held down is one GO however long it is held. Saved with the show.`
  },
  {
    under: 'Running the show',
    says: 'GO {}, however close together.',
    eg: ['takes every press'],
    initial: '—',
    prose: `What the same row says with the time at 0, where nothing is ignored. Press the words to give it a time again.`
  },
  {
    under: 'Running the show',
    says: 'Stop {}{}.',
    eg: ['cuts everything at once', ''],
    initial: 'Cuts at once',
    prose: `What Stop does, from <kbd>Esc</kbd>, the button or a remote's <code>/stop</code>. Press the words for <strong>Fades everything out</strong> and the sentence gains a time, <strong>over 2s</strong>, pressed in its turn (0.1 to 10 seconds). With a fade, the show lets go at once and the sound fades; a second Stop during the fade cuts what is left. Saved with the show.`
  },
  {
    under: 'Running the show',
    says: 'New sounds {} the silence at their start and end.',
    eg: ['keep'],
    initial: 'Keep',
    prose: `<strong>Lose</strong> trims the silence off each sound added from then on. It is a default for new sounds and changes nothing already in the running order: those cues keep the trim they were made with. Saved with the show.`
  },
  {
    under: 'This computer',
    says: 'Sound comes out of {}.',
    eg: [`this computer's usual output`],
    initial: `This computer's usual output`,
    prose: `The device the show plays on. <strong>Change</strong> opens <a href="#sound">the Sound sheet</a>, where it is chosen.`
  },
  {
    under: 'This computer',
    says: 'This is CueRunner {}. {}',
    eg: ['<em>x.y.z</em>', 'It is up to date. Last checked today at 14:02.'],
    initial: '—',
    prose: `The version running, and where it stands with newer ones. <strong>Check</strong> looks for one now; when one is known the button reads <strong>See it</strong>. Both open <a href="#updates">Updates</a>, and so does pressing the sentence.`
  },
  {
    under: 'This computer',
    says: 'Something went wrong?',
    eg: [],
    initial: '—',
    prose: `<strong>Open the log folder</strong> shows the folder Cuerunner writes its logs to. <strong>Report it</strong> opens the <strong>Report a problem</strong> sheet.`
  }
]

/**
 * What a connection's row says, state by state: the fragments of `said` in `ui/Settings.tsx`, in
 * the order it writes them. The first gap is always the connection's name.
 */
export const GEAR_SAYS = [
  {
    says: '{} {}.',
    eg: ['Tablet view', 'lets a tablet or phone follow the show'],
    prose: `Off. The row says what the connection is for.`
  },
  {
    says: '{} is on, but {}.',
    eg: ['MIDI', 'this copy of CueRunner has no MIDI'],
    prose: `Switched on, and it cannot work on this computer. MIDI is the one row that says it.`
  },
  {
    says: '{} is on.',
    eg: ['Network watch'],
    prose: `Switched on, with nothing more to report.`
  },
  {
    says: '{} is not working.',
    eg: ['Remote control'],
    prose: `It could not start, and the reason is under the sentence. For Remote control that is most often a port another program holds.`
  },
  {
    says: '{} is having trouble.',
    eg: ['Timecode'],
    prose: `It is running with a fault, which is said under the sentence.`
  },
  {
    says: '{} is starting…',
    eg: ['Backup machine'],
    prose: `On its way up.`
  },
  {
    says: '{} is on{}.',
    eg: ['Tablet view', ', <em>what it reports</em>'],
    prose: `Running. After the comma comes the connection's own report, in its own words: the port it listens on, who is connected, how the clock stands.`
  }
]

/**
 * The desks the Mics page's opening sentence offers, by the label each has in the list that opens
 * when the desk's name is pressed: `MODELS` in `ui/MicsDesk.tsx`, in its order.
 */
export const DESK_MODELS = [
  {
    label: 'A desk that takes OSC',
    prose: `Any desk or program that takes OSC. Each mic is switched at an address, with 1 to turn it on and 0 to turn it off. A new show starts here, sending to this computer on port 8000.`
  },
  {
    label: 'Allen & Heath SQ',
    prose: `An SQ. Over the network it is told each mic's mute and its DCA; through a MIDI port it is only told on and off.`
  },
  {
    label: 'Allen & Heath Avantis',
    prose: `An Avantis, by either route: each mic's mute as a note, and its DCA as an NRPN on the same MIDI channel.`
  },
  {
    label: 'A desk that takes MIDI notes',
    prose: `Any other desk, by note: mic 1 is note 1, mic 2 is note 2 and so on. Note on turns a mic on and note off turns it off.`
  },
  {
    label: 'No desk',
    prose: `Nothing is sent, and the button for the desk's own sheet is not shown.`
  }
]

/** The button beside the Mics page's opening sentence that opens the desk's own sheet. */
export const DESK_BUTTON = 'The desk'

/**
 * Where the desk is set up, sentence by sentence, in the order `ui/MicsDesk.tsx` writes them.
 * `under` is where a sentence is printed: `page` is the Mics page's opening sentence, `sheet` is
 * the top of the sheet the button opens, and anything else is the part of that sheet it sits in,
 * by the part's own title. The window shows the ones that fit the desk chosen.
 */
export const DESK_SAYS = [
  {
    under: 'page',
    says: 'This show sends its mics to {}.',
    eg: ['no desk'],
    prose: `With no desk chosen. Press <strong>no desk</strong> to say which desk it is.`
  },
  {
    under: 'page',
    says: 'Mics are sent to {} at {}.',
    eg: ['a desk that takes OSC', 'this computer'],
    prose: `An OSC desk. The address is typed, a host name or an IP address; <strong>this computer</strong> is 127.0.0.1, which a new show starts with.`
  },
  {
    under: 'page',
    says: 'Mics are sent to {} {} at {}{}',
    eg: ['an Allen &amp; Heath SQ', 'over the network', '192.168.1.20', ', connected.'],
    prose: `A MIDI desk reached over the network, as MIDI over TCP. The sentence ends with how the link stands: <strong>connected</strong>, <strong>connecting</strong>, <strong>not connected</strong> or <strong>not answering</strong>, with the reason under it.`
  },
  {
    under: 'page',
    says: 'Mics are sent to {} {}, {}.',
    eg: ['an Allen &amp; Heath SQ', 'through a MIDI port', 'no port chosen yet'],
    prose: `A MIDI desk on one of this computer's MIDI ports. A desk just moved to a MIDI port takes the port MIDI cues are already sent on, the one under <a href="#midi">MIDI</a>.`
  },
  {
    under: 'sheet',
    says: 'It listens for OSC on port {}.',
    eg: ['8000'],
    prose: `The port an OSC desk's addresses are sent to.`
  },
  {
    under: 'sheet',
    says: 'A mic is switched at {}.',
    eg: ['/dca/{n}/on'],
    prose: `The OSC address, with <code>{n}</code> standing for the mic's number; without it the number goes on the end. The sheet reads the result back under the sentence: <strong>Mic 1 goes on with /dca/1/on 1 and off with /dca/1/on 0.</strong>`
  },
  {
    under: 'sheet',
    says: 'It listens on port {} and MIDI channel {}.',
    eg: ['51325', '1'],
    prose: `A desk reached over the network: its MIDI-over-TCP port, 51325 on an SQ and on an Avantis, and the channel the desk's own MIDI is set to, <em>Utility → General → MIDI</em> on an SQ.`
  },
  {
    under: 'sheet',
    says: 'It listens on MIDI channel {}.',
    eg: ['1'],
    prose: `A desk on a MIDI port: the channel alone, since the port is in the page's opening sentence.`
  },
  {
    under: 'DCAs',
    says: 'Mics are put on {} of its DCAs.',
    eg: ['12'],
    prose: `How many DCAs the show drives: 12 in a new show, and at most 12, or as many as the desk has where that is fewer. Fewer takes the mics off the ones that go, in every scene. A show with more than the desk has is told so under the sentence, with the DCAs that are never sent.`
  },
  {
    under: 'DCAs',
    says: 'A mic can be on {} in a scene.',
    eg: ['more than one DCA'],
    prose: `The rule the grid follows. With <strong>One DCA</strong>, putting a mic on a DCA takes it off that scene's others, and a mic a scene still has on two is sent to the lower one.`
  },
  {
    under: 'DCAs',
    says: 'A mic on several DCAs follows {}.',
    eg: ['all of them'],
    prose: `On an SQ over the network, while a mic can be on more than one DCA. An SQ adds every DCA a mic is on, so pulling any one of them down takes the mic down with it. <strong>The highest one</strong> keeps the mic on the highest of its DCAs alone, and Cuerunner moves it as the DCAs cross; a muted DCA counts as fully down.`
  },
  {
    under: 'DCAs',
    says: 'DCA {} here is {} on the desk.',
    eg: ['1', 'DCA 5'],
    prose: `One for each DCA the desk numbers differently, added with <strong>A DCA with another number on the desk</strong>: for a show whose first DCA is not the desk's first. The cross beside it sends the DCA under its own number again. Two of the show's DCAs given the same one on the desk are named under the list.`
  },
  {
    under: 'Keys on the desk',
    says: '{} sends the next scene and {} the one before.',
    eg: ['Mute group 1', 'mute group 2'],
    prose: `The two keys on the desk that step the scenes. Each is the mute group the key is given at the desk; with neither set, the sentence reads <strong>No key sends the next scene and no key the one before.</strong> On an SQ a key can be a MIDI note as well (0–127), for a soft key set to MIDI Note, which does not stay lit; an SQ's soft keys send 48 to 63. One mute group cannot be both keys, and nor can one note.`
  }
]

/** One declared section's opening tag and heading: the anchor and the name it is declared with. */
function sectionHead(anchor, delay) {
  const declared = SETTINGS_SECTIONS.find(section => section.anchor === anchor)
  return `<section class="panel reveal delay-${delay}" id="${anchor}">
      <h2>${declared.name}</h2>`
}

/** A table of the window's sentences: each as it is printed, how a new show has it, and what it sets. */
function saidTable(rows) {
  return table(['The window says', 'At first', 'What it sets'], rows.map(row => [said(row), row.initial, row.prose]))
}

export const REFERENCE = [
  {
    path: 'reference/index.html',
    title: 'Reference',
    blurb: 'Every cue type and field, every setting, the keyboard table, the OSC and MIDI messages Cuerunner answers to, the script helpers and the file formats.',
    body: `
    <section class="panel reveal">
      <h1>Reference</h1>
      <p class="doc-lede">
        Everything there is to know, for looking things up. For a short walkthrough of how to
        do a thing, start with the <a href="../guide.html">guides</a>.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>By topic</h2>
      <div class="cards three-col doc-cards">
        <a class="card doc-card" href="./getting-started.html"><h3>Installing and getting started</h3><p>Downloads, the demo show, the window and saving.</p></a>
        <a class="card doc-card" href="./cue-list.html"><h3>The cue list</h3><p>Ordering, numbering, groups, every cue type and timing.</p></a>
        <a class="card doc-card" href="./sound.html"><h3>Audio cues</h3><p>Levels, fades, loops, vamps, slices and outputs.</p></a>
        <a class="card doc-card" href="./video.html"><h3>Video and outputs</h3><p>Screens, layers, blend modes, geometry and corner pin.</p></a>
        <a class="card doc-card" href="./running.html"><h3>Running and updates</h3><p>GO, Stop, panic, the run log and the Check lamp.</p></a>
        <a class="card doc-card" href="./lighting.html"><h3>Lighting</h3><p>Patch, GDTF, sACN and Art-Net, looks, tracking, effects.</p></a>
        <a class="card doc-card" href="./desk.html"><h3>Scenes and the desk</h3><p>Desk connection, cast, scenes and scene cues.</p></a>
        <a class="card doc-card" href="./wireless.html"><h3>Radio mics</h3><p>Receivers, who wears which pack, the Packs page, the check and the report.</p></a>
        <a class="card doc-card" href="./console.html"><h3>Remote triggers</h3><p>OSC and MIDI in, cue triggers, panic from the rig, timecode.</p></a>
        <a class="card doc-card" href="./script.html"><h3>The Script page</h3><p>Loading a script, pinning cues, the tablet view.</p></a>
        <a class="card doc-card" href="./showfile.html"><h3>The show file</h3><p>History, comparing, merging and packed shows.</p></a>
        <a class="card doc-card" href="./qlab.html"><h3>QLab import</h3><p>What comes across from QLab, and how.</p></a>
      </div>
    </section>

    <section class="panel reveal delay-2">
      <h2>Tables and formats</h2>
      <div class="cards two-col doc-cards">
        <a class="card doc-card" href="./cue-types.html">
          <h3>Cue types</h3>
          <p>Every type, every field, and what each one defaults to.</p>
        </a>
        <a class="card doc-card" href="./settings.html">
          <h3>Settings</h3>
          <p>Every option on the Settings page, in the Sound sheet and on the Screens, Mics and Packs pages, and where each is saved.</p>
        </a>
        <a class="card doc-card" href="./keyboard.html">
          <h3>Keyboard</h3>
          <p>Every shortcut, and where it works.</p>
        </a>
        <a class="card doc-card" href="./control.html">
          <h3>OSC &amp; MIDI control</h3>
          <p>What Cuerunner listens for, what a trigger matches, and what a cue sends.</p>
        </a>
        <a class="card doc-card" href="./script-api.html">
          <h3>Script cue API</h3>
          <p><code>shell()</code>, <code>include()</code>, timeouts and what a script may touch.</p>
        </a>
        <a class="card doc-card" href="./formats.html">
          <h3>File formats</h3>
          <p>The <code>.cuerunner</code> workspace, media paths, QLab workspaces, and the wireless telemetry document.</p>
        </a>
        <a class="card doc-card" href="./troubleshooting.html">
          <h3>Troubleshooting</h3>
          <p>Symptom, cause, fix — and the known limitations.</p>
        </a>
      </div>
    </section>
`
  },

  {
    path: 'reference/cue-types.html',
    section: 'Reference',
    title: 'Cue types',
    blurb: 'Every Cuerunner cue type and every field it carries, with defaults.',
    body: `
    <section class="panel reveal">
      <h1>Cue types</h1>
      <p class="doc-lede">
        Every type carries the common parts below, and then its own.
      </p>
      <p>
        A cue is a sentence in the cue panel, beside the running order, and a word in it is
        pressed to change it. What a cue does not do yet is offered by the plus at the end of
        its sentence and, below its details, behind <strong>More it can do</strong> and
        <strong>How else it is fired</strong>; with only one or two things left to offer, the
        window lists them there by name. A cross beside an added sentence takes it out again.
        New cues come from the <strong>Add</strong> menu at the head of the running order,
        which calls the types by the names used on this page. The tables give each part a
        plain name; the words in bold are the window's own.
      </p>
    </section>

    <section class="panel reveal delay-1" id="common">
      <h2>Every cue</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Part</th><th>Default</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td>Number</td><td>next free</td><td>At the head of the cue panel. It is text and does not set the cue's place: <code>12.5</code> and <code>LX 12</code> are both valid, and inserting a cue renumbers nothing. A cue added part-way through the running order takes a number between its neighbours, <code>14.5</code> between 14 and 15. A duplicate is a new cue and takes the next free number, as does every cue inside a duplicated group.</td></tr>
            <tr><td>Name</td><td>the type</td><td>Beside the number. What you read at speed.</td></tr>
            <tr><td>Colour</td><td>none</td><td>The swatches at the foot of the cue panel: none, and seven colours. The colour is a tab beside the cue's number in the running order.</td></tr>
            <tr><td>Note</td><td>empty</td><td>The box under the sentence, which reads <strong>Go when…</strong> until something is typed in it. Its first line shows under the name on the cue's press in the running order and, in the Rehearse and Show rooms, under the press that is next, unless that press is tied to a line of the script, which shows in its place.</td></tr>
            <tr><td>Delay first</td><td>0 s</td><td><strong>A delay first</strong>, from the plus in the sentence, which then opens <strong>After 2s,</strong>. The cue waits this long after GO before it acts.</td></tr>
            <tr><td>Wait after</td><td>0 s</td><td><strong>A wait after it</strong>: <strong>After it ends, wait 2s before the next one.</strong> The cue waits this long after it finishes before handing over. It is offered where something follows the cue's end: a cue that starts the next one when it ends, or a cue inside a group that is not a timeline.</td></tr>
            <tr><td>What follows</td><td>wait for GO</td><td>The last words of the sentence: <strong>Then wait for GO</strong>, <strong>start the next one too</strong> (the next cue fires as soon as this one starts) or <strong>start the next one when this ends</strong>. A cue inside a group has <strong>Starting the next one</strong> in their place: <strong>Fired on its own, it does nothing more</strong>, or the same two choices.</td></tr>
            <tr><td>Fired again</td><td>left running</td><td><strong>If it is fired again</strong>: what a second GO does while the cue runs. It <strong>is left running</strong> or <strong>starts again</strong>.</td></tr>
            <tr><td>Skipped</td><td>in the show</td><td>The eye at the head of the cue panel: <strong>Skip this cue tonight</strong>, and then <strong>Put this cue back in the show</strong>. A skipped cue is passed over by GO and ignores its triggers.</td></tr>
            <tr><td>Other ways to fire it</td><td>none</td><td><strong>A key to fire it</strong>, <strong>A time of day</strong> and <strong>A message from other gear</strong> (OSC, MIDI, show control or a timecode). Each adds a sentence that begins <strong>Also fires when</strong> or <strong>Also fires at</strong>. See <a href="./control.html#triggers">control</a>.</td></tr>
            <tr><td>Last run</td><td>—</td><td>Once the cue has run, a line under its details says when, how long it took and, if it failed, why: <strong>Last played at 19:42:07, and took 1.2s.</strong></td></tr>
          </tbody>
        </table>
      </div>
      <p>
        The wait after, the second firing and the other ways to fire a cue are under
        <strong>How else it is fired</strong>. A heading is offered none of them.
      </p>
    </section>

    <section class="panel reveal delay-1" id="several">
      <h2>Several cues at once</h2>
      <p>
        In the running order, <kbd>Shift</kbd> with a click or an arrow key holds every press
        from the one stood on to the one reached, and <kbd>Ctrl</kbd>/<kbd>⌘</kbd> with a click
        takes one more or lets one go. With more than one held, the cue panel is headed
        <strong>3 cues</strong> and says one sentence about all of them. A word changed there is
        written to every held cue that has that fact, and is one step to undo.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>In the panel</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td><strong>After each of them, do as each is set.</strong></td><td>What follows each cue. While the cues differ the words read <strong>do as each is set</strong>; choosing <strong>wait for GO</strong>, <strong>start the next one too</strong> or <strong>start the next one when this ends</strong> gives them all the same.</td></tr>
            <tr><td><strong>They play at their own levels, fading in over their own times and out over their own times.</strong></td><td>There when sounds are among them, and written to the sounds only. A level or a time they all share is shown as that number.</td></tr>
            <tr><td><strong>More they can do</strong></td><td><strong>A wait before each</strong> and <strong>A wait after each</strong> add <strong>Each waits 2s before it starts.</strong> and <strong>Each waits 2s after it is done.</strong> <strong>New numbers</strong> adds <strong>Numbered from 1 in steps of 1.</strong> and its button, <strong>Renumber</strong>, which numbers the held cues in running order. A number another cue already has is refused, and the line says which.</td></tr>
            <tr><td><strong>Fade them out later</strong>, <strong>Stop them later</strong></td><td>Adds one Fade cue, or one Stop cue, aimed at every held cue that can be faded or stopped, after the last of them: one GO reaches them all.</td></tr>
            <tr><td><strong>Hear them</strong></td><td>Plays the held sounds one after another on the listening output. Nothing in the show moves. As on one cue, the first time it asks <strong>Listen on</strong> and names the show's outputs, and a show with no named output has no <strong>Hear them</strong>.</td></tr>
            <tr><td><strong>Match their loudness</strong></td><td>Measures each held sound and sets its trim for the show's target, as <strong>Match the show at −23 LUFS</strong> does for one. The Activity page's history says how many were matched, how many were held short of the target, and how many were left as they were.</td></tr>
            <tr><td>The eye, the two sheets and the bin</td><td>At the head of the panel: <strong>Skip these tonight</strong> (then <strong>Put these back in the show</strong>), <strong>Duplicate them</strong> and <strong>Delete them</strong>.</td></tr>
            <tr><td>The swatches</td><td>One colour for all of them.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        Held cues are copied, cut and pasted with the usual keys. A paste lands after the cue
        stood on, as one step to undo, and the copy is on the computer's clipboard too, so
        another Cuerunner window can paste it and a note or a mail takes it as plain lines.
      </p>
    </section>

    <section class="panel reveal delay-1" id="audio">
      <h2>Sound</h2>
      <p>
        An audio file played through the engine: <strong>Play thunder.flac at 100%, once.</strong>
        The show file calls the type <code>audio</code>.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Part</th><th>Default</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td>File</td><td>—</td><td>The first word after <strong>Play</strong>; pressed, it asks for the file. Sound files dropped on the running order make a cue each. WAV, AIFF, FLAC, MP3, M4A, OGG. A file at another sample rate is resampled as it plays; pitch and tempo are unchanged.</td></tr>
            <tr><td>Start and end</td><td>0 / end of file</td><td>The part of the file this cue plays: the two handles at the ends of the waveform, or <strong>Play only part of it</strong>, which writes it out as <strong>Starts 1:02.5 in and ends at 1:30.0.</strong></td></tr>
            <tr><td>Silence at the ends</td><td>off</td><td><strong>Skip silence at its ends</strong>. The cue starts at the first sound in the file and ends at the last, where silence is anything below −60 dBFS. It never rewrites the region you set: with the sentence taken out, the whole region plays again.</td></tr>
            <tr><td>Fade in</td><td>0 s</td><td><strong>A fade in</strong>, from the plus in the sentence: <strong>fading in over 2s</strong>. Ramps up from silence over this long when the cue starts. Pressing the time also gives the fade its shape: <strong>steady</strong> (linear, the usual one), <strong>gentle at both ends</strong> (S-curve), <strong>quick at first</strong> (logarithmic), <strong>slow at first</strong> (exponential), <strong>equal power</strong>, or <strong>a curve of your own</strong>, drawn by dragging its two handles. The engine plays exactly the curve drawn.</td></tr>
            <tr><td>Fade out</td><td>0 s</td><td><strong>A fade out at its end</strong>: <strong>fading out over 3s</strong>. Ramps down to silence over this long so that the ramp ends where the cue does: the end of its region, or of its last loop. The engine times it from the cue's planned end, and a seek or a rate change moves it with the end. A cue that loops until it is stopped has no end to land on, and the window does not offer it this fade; fade it with a fade or stop cue, which <strong>Fade it out later</strong> and <strong>Stop it later</strong> under its details make ready aimed at it. <strong>Stop</strong> still cuts at once. Its shape is chosen as the fade in's is, and is usually <strong>gentle at both ends</strong>.</td></tr>
            <tr><td>Volume</td><td>100%</td><td>The percentage in the sentence. The cue's own level, applied to every output.</td></tr>
            <tr><td>Pan</td><td>centre</td><td><strong>Left or right</strong>: <strong>Sits in the middle</strong>, or a share of the way to the left or the right. In the show file it is −1 to 1. Automatic routing spreads it across the pair.</td></tr>
            <tr><td>Rate</td><td>1.00×</td><td><strong>Speed</strong>: <strong>Plays at 1.25× speed, which makes it higher too.</strong> Playback speed, 0.25× to 4×.</td></tr>
            <tr><td>Loops</td><td>once</td><td>The word after the level: <strong>once</strong>, <strong>a number of times</strong> or <strong>looping until stopped</strong> — a vamp, released by a Release loop cue. In the show file the loop count is <code>0</code> for once, <code>n</code> for n more times and <code>-1</code> for ever.</td></tr>
            <tr><td>Routing</td><td>straight through</td><td><strong>Where it comes out</strong>: <strong>Goes to the main output straight through</strong> (automatic: channels in order), <strong>through the grid below</strong> (a matrix of crosspoints with gains, set on the grid <strong>Which channel goes to which output</strong>) or <strong>but is kept silent</strong> (runs, sends nothing).</td></tr>
            <tr><td>Named output</td><td>the main output</td><td>The same sentence says where the cue goes: <strong>the main output</strong>, or one of the show's named outputs, made in the Sound sheet (Sound → Another output). The routing then addresses that output's own channels, on the device it names, and its fader and its switch in the Sound sheet apply. A cue whose output is deleted plays on the device's channels.</td></tr>
            <tr><td>Loudness</td><td>not measured</td><td><strong>Loudness</strong>. Its button, <strong>Match the show at −23 LUFS</strong>, measures the file (EBU R128 integrated loudness and true peak) and sets how far the file is turned up or down, so that the cue plays at the show's target (−23 LUFS unless the Sound sheet says otherwise, under <strong>The loudness sounds are matched to</strong>), its true peak held under the ceiling (−1 dBTP) and the change inside its range, 0 to 200%. The reading stays on the cue: <strong>The file measures −19.4 LUFS, peaking at −2.1 dBTP.</strong></td></tr>
            <tr><td>Hearing it alone</td><td>—</td><td>On the waveform, <strong>Hear it</strong> plays the cue as the show would — region, loops, slices, level, fades — and <strong>Hear the whole file</strong>, there when the cue plays part of its file or skips silence, plays the file from its start to its end, both on the show's listening output only. Nothing in the show moves: no press lights and nothing advances. <strong>Stop listening</strong> ends it. The listening output is one of the show's named outputs. The first time, the waveform asks <strong>Listen on</strong> and names them; the Sound sheet keeps the answer, in <strong>A cue heard on its own, away from the audience, plays through</strong>. A show with no named output has nowhere apart to listen, and its waveforms carry no <strong>Hear it</strong>.</td></tr>
            <tr><td>Slices</td><td>none</td><td>Made on the waveform: <strong>Cut here</strong> at the cursor, a double-click, or <strong>Cut it into slices</strong> under the details. The cuts (markers, in the show file) divide the region into slices, up to 128, and each slice plays a number of times (up to 999), is <strong>skipped</strong> (a count of 0), or is <strong>held in a loop until it is released</strong>: a vamp that loops until a Release loop cue moves it on. Press the label on a slice to choose. A cut is a time in the file, kept to a thousandth of a millisecond; one outside the region is kept, drawn dimmed, and cuts nothing until the region reaches it again. A dragged cut snaps to a note within 32 px and 100 ms of the pointer, then to the nearest zero crossing within 4 ms; <kbd>Shift</kbd> drags free; cuts stay at least 1 ms apart and never cross. Taking a cut out joins the slices either side with the earlier one's count. Playback follows the slices to the sample: a skipped slice is jumped over from the end of the slice before, and a skipped last slice ends the cue where it begins. With slices the loop count is not used; with none the cue is its region and its loop count, as it always was. Once the cue is cut its sentence counts the slices (<strong>in 3 slices</strong>): press the count for the list of them and how each plays, where a slice finds its cut on the waveform and <strong>Make it one piece again</strong> takes every cut out. <strong>Make two cues here</strong> is a different thing: it divides the cue itself in two at the cursor. Keys: <a href="keyboard.html#slices">slices on the waveform</a>.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2" id="timing">
      <h2>Wait, Fade, Stop, Release loop and Control</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Type</th><th>What it carries</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Wait</strong></td>
              <td><strong>Wait 2s.</strong> The time is in seconds to the hundredth, and the cue holds for that long. End its sentence <strong>start the next one when this ends</strong> to fire the next cue afterwards. Its <strong>+</strong> offers <strong>A delay first</strong>, as any cue's does; inside a timeline group that delay is where the wait starts.</td>
            </tr>
            <tr>
              <td><strong>Fade</strong></td>
              <td><strong>Fade House music to silence over 6s, then stop it.</strong> The first word is what it fades: any number of sound, live input, video, picture, text, camera, Lights or group cues, all faded together on one time and curve; a group's fade reaches every cue inside it, however deep. The second is where it takes them. A sound goes to <strong>silence</strong> or a percentage of its volume, and <strong>A move left or right</strong> adds a pan beside the volume, both on the one time and curve; <strong>Leave the level alone</strong> makes it a pan alone, which reads <strong>Move … to the left</strong>. A picture goes to <strong>invisible</strong>, <strong>fully visible</strong> or a percentage between (its opacity), and <strong>A slide</strong>, <strong>A change of size</strong>, <strong>A turn</strong> and <strong>A crop</strong> move it, each to its own target, from wherever each picture is when the fade starts; <strong>Leave how visible it is alone</strong> makes it a move alone. A video has all of these, and the fade says which it means (<strong>the sound of</strong>, <strong>the picture of</strong>); a picture, text or camera has only the picture's. A Lights cue goes to <strong>dark</strong> or a percentage of its brightness. In the show file a volume or an opacity is 0 to 1 and a pan −1 left to 1 right. Then the time, and <strong>A curve</strong>: <strong>The fade is steady</strong> (linear), <strong>gentle at both ends</strong> (S-curve) or <strong>quick at first</strong> (logarithmic) are the fade's own curves, and <strong>slow at first</strong>, <strong>equal power</strong> and <strong>a curve of your own</strong> are shapes that play in place of the curve — on every target and every route: a sound, a light, a picture's opacity and its geometry alike. The sentence ends <strong>then stop it</strong>, which makes it a fade-out, or <strong>leave it playing</strong>. On a Lights cue the level is a share of the intensity the cue set: nought is out, 100% is where the cue put it, and stopping it when done releases the cue. A show saved when a fade named one cue opens with that cue as its one target, and is saved as it was until its targets are edited.</td>
            </tr>
            <tr>
              <td><strong>Stop</strong></td>
              <td><strong>Stop everything at once.</strong> The first word is <strong>everything</strong>, or any set of cues, a group stopped whole and before the rest. The second is <strong>at once</strong>, or <strong>fading over</strong> a time. <strong>A wait for the fade to finish</strong> adds <strong>and wait for the fade to finish</strong>, which holds the show until the fade has finished; without it the cue completes as soon as the target is told to stop. A Lights cue stopped without a fade-out stays on where its fade had got to; with one, what it holds fades home over the fade-out.</td>
            </tr>
            <tr>
              <td><strong>Release loop</strong></td>
              <td><strong>Release House music from its loop and let it play on.</strong> The show file calls the type <code>devamp</code>. Its target is a looping cue, chosen in the window from the show's sound and video cues. The target lets go of the lap it is on and plays out to the end of its file. A looping video lets go of its picture and its sound together, and always plays on: its sentence ends <strong>let it play on</strong>, with no choice to press. A sliced cue finishes the pass of the slice it is in and goes on into the next slice it plays, past any that is skipped. The last words are <strong>let it play on</strong>, or <strong>stop it as that loop ends</strong>, which ends a sliced cue at the end of the slice it is in and a plain loop at the end of its lap. A sound that holds in a loop with nothing to release it has <strong>Release it later</strong> under its details, which makes this cue aimed at it.</td>
            </tr>
            <tr>
              <td><strong>Control</strong></td>
              <td>A verb, and the cues it is done to: <strong>Start</strong> (each target where it is, as its own GO would; a skipped one, or one in a list left out tonight, is not started and the Activity page says so), <strong>Stop</strong> (at once, a group whole), <strong>Pause</strong> / <strong>Resume</strong> (each playing sound, video or MIDI file cue, and those inside a group), <strong>Cue up</strong> (readies each target to start <strong>from its beginning</strong>, or a number of seconds into itself, the next time it fires — its file decoded, a picture opened on its screen — or moves a playing sound, video or MIDI file cue there now; the show file calls it <code>load</code>), <strong>Reset</strong> (stops it, forgets where it was cued up to, puts a group that runs one for each GO back at its first cue and a random group's draw afresh), <strong>Jump to</strong> (the target becomes what is next in its own list — that list's next, whichever list is in front; nothing fires, and it takes one target) and <strong>Bring back</strong> / <strong>Skip</strong> (the eye's two states, set by a cue: an edit of the show, with an undo). Targets may be in any cue list. It completes at once, never acts on itself, and with no target does nothing and says so. QLab's Start, Pause, Load, Reset, GoTo, Arm and Disarm cues import as Control cues.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2" id="pictures">
      <h2>Video, Picture, Text and Camera</h2>
      <p>
        The picture cues; the show file calls a Picture an <code>image</code>. Each shows on
        one of the show's screens (see <a href="./settings.html#screens">Screens</a>) and
        carries the parts in the first table. Under its sentence a picture cue draws the
        screen with the picture on it, <strong>Where it sits on the screen</strong>, where the
        picture is dragged, sized and turned by hand. A video's sound has sentences of its
        own. How the picture cues behave together is in the
        <a href="../guides/video.html">video guide</a>.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Part of a picture</th><th>Default</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td>Screen</td><td>the first screen</td><td>The word after <strong>on</strong>. Which screen the picture goes to. A cue naming a screen the show no longer has reads <strong>a screen that is gone</strong>; it fails and says so. In a show with no screen the word is <strong>a screen to add</strong>, and it opens the Screens page.</td></tr>
            <tr><td>Layer</td><td>1</td><td><strong>A layer</strong>: <strong>It is on layer 1: higher layers are in front.</strong> Stacking order, −1000 to 1000. On one layer the later firing is in front.</td></tr>
            <tr><td>Opacity</td><td>100%</td><td><strong>See-through</strong>: <strong>It is 50% solid, so what is behind it shows through.</strong> The level the picture rests at. Applies at once while it is up; a fade cue moves it over time.</td></tr>
            <tr><td>Fade in</td><td>0 s</td><td><strong>A fade in</strong>, from the plus in the sentence: <strong>fading in over 2s</strong>. From the picture's first frame on screen to its opacity.</td></tr>
            <tr><td>Fade out</td><td>0 s</td><td><strong>A fade out at its end</strong>. Lands on the picture's own end: a video's last pass, a picture's or text's time up. With nothing to land on — a video looping until stopped, a picture held until stopped — it does nothing.</td></tr>
            <tr><td>Dissolve</td><td>off</td><td>Video, picture and camera: press <strong>fading in</strong> and choose <strong>dissolving in from what is up</strong>. Dissolves in from what is on the screen at or below this layer, over the fade in, as an exact mix of the two frames; what it replaced is taken down and its cue stopped when it lands. With nothing to dissolve from it fades up.</td></tr>
            <tr><td>Fit</td><td>fits inside</td><td>The sentence under the drawn screen: <strong>It fits inside the screen</strong> (all of it, with bars), <strong>fills</strong> (no bars, the overspill cut off), <strong>is stretched over</strong> (to the screen's shape) or <strong>keeps its own size on</strong> (one pixel per pixel). Text always keeps its own size.</td></tr>
            <tr><td>Place</td><td>0%, 0%</td><td><strong>A place</strong>, or drag the picture on the drawn screen. The picture's centre, right of and below the screen's centre, as a share of its width and height.</td></tr>
            <tr><td>Size</td><td>100%</td><td><strong>A size</strong>, or the corner handles. A multiple of the fitted size, 1% to 1000%.</td></tr>
            <tr><td>Turn</td><td>0°</td><td><strong>A turn</strong>, or the knob. Clockwise, about the picture's own centre.</td></tr>
            <tr><td>Crop</td><td>0%</td><td><strong>A crop</strong>, or <strong>Crop</strong> on the drawn screen. Video, picture and camera: cut from the top, right, bottom and left before the picture is fitted.</td></tr>
            <tr><td>Blend</td><td>none</td><td><strong>A blend</strong>: <strong>It is mixed with what is behind it by multiply.</strong> How the picture is laid over what is behind it: straight over it, or by multiply, screen, overlay, darken, lighten, colour dodge, colour burn, hard light, soft light, difference, exclusion, add or subtract, at the picture's opacity. The same on the GPU and the 2D fallback. Applies at once while it is up.</td></tr>
            <tr><td>Next GO</td><td>the show's choice</td><td><strong>The next GO takes it down</strong> — over its own fade out, whatever that GO fires — or <strong>leaves it up</strong>. Without the sentence the cue follows the show, which says on the Screens page <strong>Pictures stay up until their own cue takes them down</strong> unless it is set to <strong>the next GO</strong>; the cue's own addition is named for the other of the two, <strong>Come down on the next GO</strong> or <strong>Stay up past the next GO</strong>. A GO from a trigger or a desk counts, but only a GO in the picture's own cue list; a picture the GO's own dissolve is taking away is left to the dissolve.</td></tr>
            <tr><td>Moves</td><td>none</td><td><strong>A move</strong>, then <strong>Another move</strong>: up to 32 places the picture moves to over its own play (keyframes, in the show file). Each is a time from its first frame (pauses taken out), a place, size, turn and crop, and how it is reached: <strong>steadily</strong>, <strong>starting slowly</strong>, <strong>slowing to a stop</strong>, <strong>gently</strong> or <strong>in one jump</strong>. It starts from the cue's own placing at nought and stays at the last.</td></tr>
          </tbody>
        </table>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Type</th><th>What it carries</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>Video</strong></td>
              <td><strong>Play intro.mp4 on Main at 100% volume, once.</strong> The file (MP4, MOV, M4V, WebM, MKV, OGV — what Chromium decodes); its volume (100%); and <strong>once</strong>, a number of times through, or <strong>looping until stopped</strong> (in the show file a loop count of 0, n more times, or −1 until it is stopped or released). <strong>Only part of it</strong> gives <strong>It plays from 0:00.0 to its end</strong> (0 / end of file), and <strong>Hold its last frame</strong> gives <strong>Its last frame stays up until it is stopped</strong> (off; on, the cue runs until it is stopped). While it plays, <strong>Hold</strong> and <strong>Carry on</strong> pause and resume it, and a slider beside them moves it along its file. Its sound: <strong>Sound to one side</strong> (centre), <strong>How its sound fades</strong> and <strong>Where its sound goes</strong>, routed as a sound cue's is — the sound is an engine voice exactly as a sound cue's is. Its length is measured from the file, like a sound cue's.</td>
            </tr>
            <tr>
              <td><strong>Picture</strong></td>
              <td><strong>Show curtain.png on Main.</strong> The file (PNG, JPEG, GIF, WebP, BMP, SVG, AVIF) and <strong>A time to stay up</strong>, which adds <strong>for 5s</strong>; without it the picture is held until it is stopped.</td>
            </tr>
            <tr>
              <td><strong>Text</strong></td>
              <td><strong>Show the words … on Main.</strong> The words are typed in the sentence (one block, new lines kept). Under it, <strong>Set in IBM Plex Sans at size 96, white, regular, in the middle</strong>: the font (a font this computer does not have falls back), the size (in the screen's own pixels), the colour, <strong>regular</strong>, <strong>bold</strong>, <strong>italic</strong> or <strong>bold italic</strong>, and one of nine places on the screen. <strong>A time to stay up</strong> as a picture's.</td>
            </tr>
            <tr>
              <td><strong>Camera</strong></td>
              <td><strong>Show Stage camera on Main.</strong> The word after <strong>Show</strong> is a camera on this computer, by name (a capture device the screens can see — webcam, USB, HDMI capture; the show keeps its name, this computer its exact device), or <strong>a stream on the network</strong>, which reads <strong>the stream at</strong> and then its address (HTTP video, HLS <code>.m3u8</code> or MJPEG; a login in the address is passed on; RTSP is refused). The cameras are listed once a screen is open. It fills its screen and runs until it is stopped. A camera that is not connected is said across the screen and on the screen's card on the Screens page, and comes up when it is plugged in; with no camera chosen, or an RTSP address, the cue fails and says why.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2" id="group">
      <h2>Group</h2>
      <p>
        Cues inside a cue: <strong>Run the 3 things inside one after another.</strong> While a
        group is chosen in the running order, what <strong>Add</strong> makes goes inside it.
        The last words of its sentence decide what GO does with them:
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sentence ends</th><th>In the show file</th><th>What happens</th></tr></thead>
          <tbody>
            <tr><td><strong>one after another</strong></td><td><code>sequence</code></td><td>The cues inside in order, each after the one before. A new group starts this way.</td></tr>
            <tr><td><strong>together, each at its own time</strong></td><td><code>timeline</code></td><td>Each cue inside starts after its own delay, counted from GO. The delay is the <strong>After 2s,</strong> that opens the cue's sentence, or its bar dragged sideways on the timeline the press opens in the running order when it is chosen.</td></tr>
            <tr><td><strong>one for each GO</strong></td><td><code>playlist</code></td><td>Each GO runs the next cue inside. After the last it starts again from the first.</td></tr>
            <tr><td><strong>one at random each time</strong></td><td><code>random</code></td><td>One cue inside, drawn at random — every one once before any of them twice, and never the same one twice running across the seam between passes.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        A group's duration is worked out from the cues inside it. Stopping a group stops them
        too.
      </p>
    </section>

    <section class="panel reveal delay-2" id="light">
      <h2>Lights</h2>
      <p>
        A look for the lighting rig, faded in over sACN or Art-Net: <strong>Fade the lights to
        this look of 6 lights over 3s.</strong> The show file calls the type <code>light</code>.
        The rig itself is set up on the Lights page; see the
        <a href="../guides/lighting.html">lighting guide</a>.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Part</th><th>Default</th><th>What it does</th></tr></thead>
          <tbody>
            <tr><td>Fade</td><td>3 s</td><td>The time at the end of the sentence. How long the look takes to arrive. It is the cue's duration: the run ends, and a cue set to start the next one when it ends does so, when the fade does. Up to an hour.</td></tr>
            <tr><td>Curve</td><td>steady</td><td><strong>A shape for the fade</strong>: <strong>The fade is steady</strong> (linear), <strong>gentle at both ends</strong> (S-curve) or <strong>quick at first</strong> (logarithmic) — the curves a fade cue takes.</td></tr>
            <tr><td>Intensity</td><td>this cue's level takes over</td><td><strong>Keep brighter levels</strong>: <strong>Where another cue has a light brighter than this one does, the brighter level stays</strong>, or <strong>this cue's level takes over</strong>. Taking over is latest takes precedence: the cue takes every parameter it sets from whichever cue had it. The brighter level staying is highest takes precedence: the cue's intensity sits beside every other such cue's, and the light is the brightest of them and of the tracked level. Colour and position are latest takes precedence either way.</td></tr>
            <tr><td>Look</td><td>empty</td><td>The word <strong>this look of 6 lights</strong> (<strong>a look to set</strong>, while it is empty) opens the look on the Lights page, where it is seen and changed on the rig itself, and <strong>Update cue 12</strong> puts it back in the cue. Levels, 0–100%: a fixture's parameter, or a group's — reaching every member that has it. A later line for the same parameter wins. A fixture removed from the rig is shown as <strong>a light that is gone</strong> and sends nothing. What the look does not name tracks: it stays where earlier cues left it.</td></tr>
            <tr><td>Effects</td><td>none</td><td><strong>A light that keeps moving</strong>, then <strong>Another moving light</strong>. A parameter that keeps moving after the fade: it <strong>swells and dips</strong> (sine), <strong>ramps up and down</strong> (triangle), <strong>flashes</strong> (square) or <strong>builds and drops</strong> (saw), between a low and a high, 0.01–25 cycles a second. On a group the cycle is shared out across the members, from <strong>all together</strong> to <strong>one after another</strong>, which is a chase (a spread of 100%). A later cue that sets the parameter ends it.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        <strong>Stop</strong> stops the fade where it is and leaves the light on; a Stop cue
        with a fade-out releases it home; a panic does what the show says on the Lights page,
        in <strong>How the lights are reached</strong>: <strong>If the show is cut dead, the
        lights stay as they are</strong>, <strong>fade out</strong> or <strong>black out</strong>.
        Under the cue's sentence a line counts every parameter with a value at the cue:
        <strong>This cue changes 4 levels, sets 2 again that were already there, and 6 carry on
        from earlier cues.</strong> Press a number for the list behind it.
      </p>
    </section>

    <section class="panel reveal delay-3" id="messages">
      <h2>MIDI, OSC, Web request and Show control</h2>
      <p>
        With the other types the <strong>Add</strong> menu makes. Where the show file's name
        for a type differs from the window's, the row gives it.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Type</th><th>What it carries</th></tr></thead>
          <tbody>
            <tr>
              <td><strong>MIDI</strong></td>
              <td><strong>Send note 60 on channel 1 at 127 to the show's MIDI port.</strong> The last word is the port: one that is plugged in, one typed by name, or the show's own (Settings → MIDI); a port not plugged in on this computer is noted under the sentence. The first is the kind of message: <strong>Note on</strong>, <strong>Note off</strong>, <strong>Control change (CC)</strong>, <strong>Program change</strong>, or <strong>SysEx bytes</strong>, typed raw in hex. <strong>Another message</strong> adds to the list. <strong>Send it now</strong> sends them from the cue panel without running the cue.</td>
            </tr>
            <tr>
              <td><strong>OSC</strong></td>
              <td><strong>Send /cue/go with 1 to Sound desk.</strong> One message or several, sent in order on GO; <strong>Another message</strong> adds one, and its line begins <strong>Also</strong>. Each has an address, a place it goes — one of the show's <a href="./settings.html#remote">named places</a> (Settings → Remote control, under <strong>What the show sends</strong>) or an address of its own, typed as <code>192.168.1.20:8000</code> — and values, added by <strong>A value to send with it</strong> and typed as <strong>int</strong>, <strong>float</strong>, <strong>text</strong>, <strong>true</strong> or <strong>false</strong>: the type goes out as written. A message whose named place was deleted is not sent and the run says which; the rest still go. <strong>Send it now</strong> sends them from the cue panel without running the cue — the check that the console is listening — and says <strong>Sent</strong>, or <strong>Not sent</strong> and why.</td>
            </tr>
            <tr>
              <td><strong>Web request</strong></td>
              <td><strong>Send a GET to http://…, giving up after 5s.</strong> The show file calls the type <code>network</code>. The method (GET, POST or PUT), the web address, and how long it waits for an answer (5 s; <strong>How long to wait for an answer</strong> puts the time in the sentence). Under it, <strong>A header</strong> and <strong>A body</strong>; a GET carries no body. The cue finishes when the server answers or the time runs out. The result is on the cue's last-run line — <strong>with the answer 200 OK</strong> — and what the server sent is under it, in <strong>What came back</strong>.</td>
            </tr>
            <tr>
              <td><strong>Show control</strong></td>
              <td>MSC; <code>msc</code> in the show file. <strong>Tell the show's desk to GO its next cue.</strong> It is sent on the show's desk connection, the one the mics use (Mics → The desk), or on a MIDI port (noted under the sentence if not plugged in). Then the command (GO, STOP, RESUME, LOAD or RESET) and, where the command carries them, a cue number and <strong>A cue list on that desk</strong>. <strong>Address one desk</strong> gives the kind of gear the command is for (its format) and a device ID; 127 reaches everything. <strong>Send it now</strong> sends it without running the cue.</td>
            </tr>
            <tr>
              <td><strong>MIDI file</strong></td>
              <td><strong>Play overture.mid on the show's MIDI port, once.</strong> Plays a Standard MIDI File (<code>.mid</code>, <code>.midi</code>, <code>.smf</code>, <code>.kar</code>, or an <code>.rmi</code> wrapping one) to one MIDI port, or the show's own. Formats 0, 1 and 2; the file's tempo map is read whole, so a tempo change anywhere in it moves everything after it, and an SMPTE-timed file plays by its frames. It plays <strong>once</strong>, <strong>a number of times</strong> or <strong>looping until stopped</strong> (a loop count of 0 or −1 in the show file). Under the sentence: <strong>A different speed</strong>, 0.25×–4×; <strong>Only part of the file</strong>, a start and an end in the file's own seconds; <strong>Move or mute a channel</strong>, by which each of the file's sixteen channels <strong>goes out as written</strong>, on another channel, or <strong>is not sent</strong>; and <strong>Another key</strong>, a transposition in semitones (±48), which leaves channel 10 — General MIDI's drums — alone unless its last words are changed from <strong>stay where they are</strong> to <strong>move too</strong>. A line there says what the file is, and its count of tracks opens the list of them by name, with their message count, notes, SysEx and channels. The cue completes when its file does, so a cue that starts the next one when it ends works; looping until stopped holds the show until a Stop takes it. Started part-way — a timeline seek, a takeover — or at a start time, every channel is first put where the file had it there: program and bank, controllers, RPN and NRPN settings such as the pitch-bend range, pitch bend and pressure; notes already sounding are not struck again. Stopping releases every note the cue started and lifts the sustain pedal on every channel it played on; a panic also sends All Notes Off on those channels. While it runs, <strong>Pause it</strong> in the cue panel holds the file silent — its notes released, its pedal lifted — and <strong>Resume it</strong> plays on from the same place with every channel put back; the show's <strong>Pause</strong> and a Control cue's Pause and Resume hold it the same way, and a Control cue's <strong>Cue up</strong> moves a playing file there now, chased. A release the file writes for a note the cue did not strike — one struck before a start part-way, or one a hold already let go — is not sent. A file that is not MIDI, or is damaged, says why under the sentence (<strong>This file cannot be played:</strong> and the reason) and on the cue's last-run line; a port that is not plugged in is noted under the sentence and on the last-run line.</td>
            </tr>
            <tr>
              <td><strong>Script</strong></td>
              <td><strong>Run this cue's JavaScript for up to 60s.</strong> The script is written under the sentence, in <strong>The script</strong>. The limit is 60 s for a new cue; <strong>for as long as it takes</strong> (0 in the show file) waits for ever. See the <a href="./script-api.html">script API</a>.</td>
            </tr>
            <tr>
              <td><strong>Heading</strong></td>
              <td>A note in the running order — "hold for the bow", "LX 40 is called by the SM"; <code>memo</code> in the show file. Its words are its name and its note in the cue panel, and it is a line across the running order that reads its name and the first line of the note. GO completes it at once: a cue set to start the next one passes straight through it, so a heading between two cues never holds the show.</td>
            </tr>
            <tr>
              <td><strong>Mic</strong></td>
              <td><strong>Mute Pack 3 (Anna) at its receiver.</strong> The mic is the Sennheiser EW-DX channel to act on, chosen from the packs the show knows (named by the Packs page and who is wearing the pack, or by what the receiver calls it), and the first word is <strong>Mute</strong> or <strong>Unmute</strong>. There is no toggle, because a toggle run twice leaves the mic as the first run found it, and a cue list that can be jumped around in cannot know which that was. The receiver is asked afterwards: a mute that did not happen is an error on the cue, on the Activity page and on its press, so a mic is not left open unnoticed. With no mic chosen the cue does nothing and says so. In a show with no such mic the word is <strong>a mic to add</strong>, and it opens the Packs page.</td>
            </tr>
            <tr>
              <td><strong>Live input</strong></td>
              <td><strong>Open the usual input channels 1 and 2 at 100%.</strong> Plays a live input — a microphone, a line from the band — through the engine; <code>input</code> in the show file. The input (a capture device; <strong>the usual input</strong>, the computer's default, for a new cue), the channels (which of its inputs are the cue's channels), its volume, <strong>A fade in</strong> (50 ms, with a shape), <strong>A fade out when it is stopped</strong> (200 ms), and <strong>Left or right</strong> and <strong>Where it comes out</strong> as a sound cue's. It runs until stopped, or for <strong>A length</strong>, from the plus in the sentence (<strong>… at 100% for 30s.</strong>): when that is up it closes over its fade out, which then reads <strong>as it ends</strong>. Emptied to 0 s, it runs until stopped again. The input can be a different interface from the output: the engine resamples it to the output's clock and corrects the drift between the two, holding a small, steady buffer. <strong>Check its level</strong> opens the device ahead of the cue so GO is instant and the meters read; <strong>The level coming in</strong> shows each channel's level, the time through the engine and, on its tooltip, the clock correction. Pause, show-wide pause, Fade cues, Stop and a panic reach it. With no channel chosen it does nothing and says so. The <strong>Mic</strong> cue is a different thing: it mutes a radio mic at its receiver.</td>
            </tr>
            <tr>
              <td><strong>Timecode</strong></td>
              <td><strong>Send 25 fps timecode from 01:00:00:00.</strong> Runs a SMPTE clock. The rate — 24, 25, 29.97 drop-frame, 29.97 non-drop or 30 fps (25 for a new cue); where it starts — a time (01:00:00:00) or <strong>the timecode coming in</strong> (jam sync: the clock starts where the received one is, keeps to it, and carries on alone if it drops out); and <strong>A time to stop at</strong>, without which it runs until stopped — the cue's length is the difference. Under the sentence, its outputs, in any mix, all one clock: <strong>MTC</strong> to a MIDI port (the show's own if none is chosen) — a full-frame message on every start, jump and pause, then quarter frames; <strong>LTC</strong> written by the audio engine to an output channel (3 for a new cue) at a level in dBFS (−12) — give it a channel of its own; <strong>Art-Net</strong> ArtTimeCode once a frame to an address (255.255.255.255), or <code>host:port</code>. While it runs, <strong>The running clock</strong> shows where the clock is, with <strong>Pause</strong>/<strong>Resume</strong> and <strong>Jump</strong> to any frame. With no output added (<strong>It is not sent anywhere yet</strong>), or a start or end that is not a frame of the rate, the cue refuses and says why.</td>
            </tr>
            <tr>
              <td><strong>Mic scene</strong></td>
              <td><strong>Send the mic scene Act One to the desk.</strong> The scene is the one to recall, chosen from those on the Mics page; <code>scene</code> in the show file. Under the sentence the cue says which mics it turns on, and <strong>Send it now</strong> sends it without running the cue. It answers for the whole show rather than for its placements: a channel the scene leaves off every fader is closed by the recall. Two facts go out, in this order — the <strong>membership</strong> (the channels the scene places on each fader, and the faders it takes them off) and then each mic's <strong>mute</strong> — and no message names a channel outside the show's own set. A mute carries the channel's own number, never a fader's. The membership goes over the route the desk takes it on — an SQ's own control service on TCP 51326, an Avantis's NRPN <code>40</code> on the desk link — and a desk with no such route reports the gap while the mutes go anyway. With no scene chosen the cue does nothing.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
`
  },

  {
    path: 'reference/settings.html',
    section: 'Reference',
    title: 'Settings',
    blurb: 'Every setting in Cuerunner, what it does, and whether it is saved with the show or with the computer.',
    body: `
    <section class="panel reveal">
      <h1>Settings</h1>
      <p class="doc-lede">
        The gear at the foot of the rail in the Build room, or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> +
        <kbd>,</kbd>. The page is written in sentences: a word that can be changed is pressed,
        and each connection to other gear is a row with a switch and a sheet of its own. Sound
        has a sheet of its own as well, and screens, mics and packs are set on their own pages;
        this page covers all of them. Each section says what is saved with the show, in the
        <code>.cuerunner</code> file, and what stays on this computer.
        The window's own place stays on the machine too: it opens at the size and position
        you left it, maximised if it was, and on the primary display when the monitor it
        was on is no longer connected.
      </p>
      <p>
        A sentence in bold is the window's own, printed here as a new show has it wherever it
        can be. The window writes its own name CueRunner.
      </p>
    </section>

    ${sectionHead('running', 1)}
      <p>
        The first part of the Settings page: how GO and Stop behave, and what happens to the
        silence in a new sound.
      </p>
${saidTable(SETTINGS_SAYS.filter(row => row.under === 'Running the show'))}
    </section>

    ${sectionHead('gear', 1)}
      <p>
        Six connections to other gear. Each is a row with a light, <strong>Set up</strong> and a
        switch. Pressing the row or <strong>Set up</strong> opens the connection's own sheet,
        which starts with how the connection stands and the same switch; the sections below take
        the sheets one at a time. Switching on MIDI, Tablet view, Backup machine or Timecode
        opens its sheet as well, because each has something to choose first.
      </p>
${table(
  ['Off, the row says', 'At first', 'Its sheet'],
  SETTINGS_SECTIONS.filter(section => section.says !== undefined).map(section => [
    `<strong>${section.name} ${section.says}.</strong>`,
    section.initial,
    `<a href="#${section.anchor}">${section.name}</a>`
  ])
)}
      <p>Switched on, a row says how its connection stands:</p>
${table(['The row says', 'What it means'], GEAR_SAYS.map(row => [said(row), row.prose]))}
    </section>

    ${sectionHead('remote', 2)}
      <p>
        OSC in both directions: what other gear may tell the show, what the show tells a remote,
        and the places OSC cues are sent to. It is saved with the show, except the two choices
        of network, which are this computer's. <a href="control.html#remote">The remote</a> lists
        every address it answers.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>Other gear sends OSC to 192.168.1.20, port 53000.</strong></td><td>Any network, port 53000</td><td>Takes cues and commands from consoles, desks and tablets. The address is where this computer can be reached. Press it for <strong>Any network</strong> or one of this computer's networks alone; that choice is kept on this computer and does not travel with the show. A network that has gone is said in the sentence, and the port opens on every network until it is back. The port is Cuerunner's alone: one another program holds, QLab or a second Cuerunner, is refused and said under the row and once in the log (<code>EADDRINUSE</code>), rather than shared with it in silence. It is reported as a status and raises no alarm: a second show on the machine is not the stage going wrong.</td></tr>
            <tr><td><strong>A remote can run the show: GO, Stop and cues by number.</strong></td><td>Can</td><td>Answers the transport addresses: <code>/go</code>, <code>/stop</code>, <code>/cue/12/start</code> and the rest, in Cuerunner's namespace and QLab's. With <strong>Cannot run the show</strong> they are not answered.</td></tr>
            <tr><td><strong>It takes orders from anyone.</strong></td><td>Anyone</td><td>Addresses or IPv4 ranges (<code>10.0.0.5, 192.168.1.0/24</code>). Anyone else's datagrams are dropped before a trigger, the remote or the Activity page sees them, and each refused sender is named once in the log.</td></tr>
            <tr><td><strong>It tells 127.0.0.1, port 53001, where the show is, and how far each cue has got 10 times a second.</strong></td><td>Not there</td><td>Added with <strong>Tell a remote where the show is</strong>, and taken away with the cross beside it, <strong>Stop telling a remote</strong>. It sends the playhead, what is running and its progress to that address and port. The rate is 0 to 30 a second; at 0 the sentence reads <strong>never</strong> and progress is not sent. A remote can also ask for itself: <code>/cuerunner/feedback/subscribe</code>, or QLab's <code>/updates 1</code>. See <a href="control.html#feedback">feedback</a>.</td></tr>
            <tr><td><strong>OSC cues leave by any network.</strong></td><td>Any network</td><td>Under <strong>What the show sends</strong>. The network OSC cues are sent out of, kept on this computer like the one the show listens on.</td></tr>
            <tr><td><strong>Lighting desk is 10.0.0.20, port 8000.</strong></td><td>None</td><td>A place to send to: a name, an address and a port that an OSC cue's messages choose by name, so a show moved to another venue changes one address. <strong>A place to send to</strong> adds one, named Place 1 and so on, at 127.0.0.1, port 8000; a show holds up to 256. Removing one that cues send through asks first: <strong>Press the cross again to remove it.</strong></td></tr>
          </tbody>
        </table>
      </div>
    </section>

    ${sectionHead('midi', 2)}
      <p>MIDI in and out, saved with the show.</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>Listen to MIDI</strong>, the switch</td><td>Off</td><td>On, notes and controllers can fire cues, and what arrives is written on the Activity page.</td></tr>
            <tr><td><strong>It listens to every controller.</strong></td><td>Every controller</td><td>Press the words to tick the inputs to open. With none chosen, it listens to every one.</td></tr>
            <tr><td><strong>MIDI cues are sent on no port yet.</strong></td><td>No port</td><td>The port MIDI cues use. A cue that names its own port uses that one.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    ${sectionHead('tablet', 2)}
      <p>
        A view of the show for a tablet or phone on the same network, saved with the show. The
        sheet shows the address to open, as a square to scan and in full, with
        <strong>Copy the address</strong>. A tablet watches the running order and the script;
        nothing on it can fire a cue.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>The code in the address is <em>the code</em>.</strong></td><td>Made when it is first switched on</td><td>An access code is required: anyone without it is refused. <strong>New code</strong> makes another, and turns away every tablet that has the old address.</td></tr>
            <tr><td><strong>It is served on port 53100.</strong></td><td>53100</td><td>The port the view is served on, on the local network.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    ${sectionHead('watch', 2)}
      <p>
        Watches for gear that announces itself on the network, Dante endpoints among them. What
        it finds is listed on the Activity page, and a warning is raised when one drops off.
        Saved with the show.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>It looks for Dante gear that announces itself on the network.</strong></td><td><code>_netaudio-arc._udp.local</code>, <code>_netaudio-cmc._udp.local</code></td><td>What to browse for: the names gear announces itself by (mDNS service types), with commas between. The two a new show has read as <strong>Dante gear</strong>.</td></tr>
            <tr><td><strong>One that has said nothing for 30 seconds counts as gone, and you are warned.</strong></td><td>30 seconds</td><td>How long a device can go unseen before it counts as gone, from 5 seconds to an hour.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    ${sectionHead('backup', 3)}
      <p>
        A second computer running the same show, in step and ready to take over. All of it is
        kept on this computer and does not travel with the show; the other computer is set up
        the same way, as the other half. The <a href="../redundancy.html">walkthrough</a> has the
        whole thing.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>Off. This computer runs the show on its own.</strong></td><td>Off</td><td>The switch pairs this computer with another running the same show.</td></tr>
            <tr><td><strong>It is called <em>this computer's name</em> and is the live one.</strong></td><td>The machine's name, the live one</td><td>The name is what the pair calls this computer in its status and log lines. <strong>The live one</strong> runs the show; <strong>the standby</strong> follows the other one.</td></tr>
            <tr><td><strong>If the other one stops, it tells me, and waits to be told.</strong></td><td>Tells me</td><td>Or it <strong>takes the show over by itself</strong>.</td></tr>
            <tr><td><strong>The other one counts as stopped after 3s of silence.</strong></td><td>3s</td><td>Silence before the partner counts as gone, from 1 to 30 seconds.</td></tr>
            <tr><td><strong>This one listens on port 53110.</strong></td><td>53110</td><td>Under <strong>How the two find each other</strong>. The port this computer hears the other one on.</td></tr>
            <tr><td><strong>The other one is at wherever it calls from, port 53110.</strong></td><td>Wherever it calls from, 53110</td><td>The other computer's address, where one is typed, and its port.</td></tr>
            <tr><td><strong>Both use the code <em>the code</em>.</strong></td><td>Not set</td><td>The access code must match on both computers; without one, any machine that finds the port can claim the pair, and the sheet says so. <strong>Make a code</strong> and <strong>New code</strong> make one here, to be typed on the other computer.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        Once the two have found each other, <strong>Where the pair stands</strong> says which is
        running the show and which is standing by, and whether both have the same show open. The
        one standing by has <strong>Take the show over now</strong>; a standby that has taken
        the show has <strong>Give the show back</strong>.
      </p>
    </section>

    ${sectionHead('timecode', 3)}
      <p>
        Two halves. How the clock arrives (the MIDI input, the sound input and its channel, the
        network port) is kept on this computer: which port the clock is on is a fact about this
        rack. Everything under <strong>How this show follows it</strong> is saved in the show
        file, so the show follows its clock the same way on any machine that opens it; a show
        that leaves all of it as it starts carries nothing for it, and a change goes back with
        undo. The <a href="../guides/console.html#timecode">guide</a> shows it in use.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>The clock arrives as MTC on the first MIDI input there is.</strong></td><td>No clock: the row is off</td><td>Where the clock comes from. <strong>MTC, over MIDI</strong>, on a MIDI input: the first one there is if none is chosen, and a port MIDI input already has open is shared with it. <strong>LTC, as sound on an input</strong>, on a channel of a sound input, read by the audio engine: <strong>on the usual sound input, channel 1</strong>. <strong>Art-Net, over the network</strong>, ArtTimeCode on a UDP port: <strong>on port 6454</strong>.</td></tr>
            <tr><td><strong>It is read at the rate it declares.</strong></td><td>The rate it declares</td><td>Takes the rate MTC and ArtTimeCode declare, and measures the rest: 29.97 non-drop is told from 30 by timing the stream (a few seconds of it), and LTC's 24, 25 and 30 by its frame numbers. A fixed rate reads every label at that rate instead.</td></tr>
            <tr><td><strong>The cue list does not follow the clock.</strong></td><td>Does not follow</td><td><strong>Follows the clock</strong> is chase: the cue list goes where the clock goes. A locate starts each audio or wait cue whose trigger is behind the clock and whose length reaches past it, that far into itself, and stops what the clock started and has left behind. While the clock is locked, an audio or video cue the clock started is held to it: its speed is nudged by at most 0.1% to keep it with the clock, and one more than two frames out is put back where the clock is, with a line in the Activity log (<strong>Put back on the clock</strong>). A video's picture is nudged and put back with its sound. Under the clock, Activity says each sound it is holding, how far from the clock and how much faster or slower it is playing (<strong>Holding 1 · Film to the clock: 3 ms behind, playing 0.02% fast.</strong>). Looped and sliced cues are not held. While it does not follow, a locate only arms again what the clock is now before, and cues set to fire at a time on the clock still do.</td></tr>
            <tr><td><strong>When the clock stops, the cues hold, and pick up again when it comes back.</strong></td><td>Hold</td><td>Shown while the cue list follows the clock. What the cues the clock started do when it stops or is lost: they hold and are picked up again where the clock comes back, they <strong>stop</strong>, or they <strong>run on</strong>.</td></tr>
            <tr><td><strong>A clock that drops out is carried on for 1s.</strong></td><td>1s</td><td>Freewheel: how long a clock that stops arriving is carried on at its own rate before it counts as lost, from 0, <strong>no time at all</strong>, to 10 seconds. A cue on a frame inside the gap still fires.</td></tr>
            <tr><td><strong>A skip of up to 10 frames still fires what it skipped.</strong></td><td>10 frames</td><td>How far the clock may skip forward and still fire the triggers it skipped (0–300). A jump further than that is a locate.</td></tr>
            <tr><td><strong>00:00:00:00 is added to the clock before any cue reads it.</strong></td><td>Not there</td><td>Added with <strong>An offset</strong>. Written in 30 fps labels; a leading minus subtracts. How a show written at 10:00:00:00 runs against a clock that starts at 01:00:00:00.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        Under the first sentence the sheet reads the clock back as it is heard: its position,
        <strong>Locked</strong>, <strong>Freewheel</strong>, <strong>Stopped</strong>,
        <strong>Lost</strong> or <strong>Waiting</strong>, the rate and whether it was detected,
        and what the timecode cues are sending. The Activity page carries the same readout.
      </p>
    </section>

    ${sectionHead('computer', 3)}
      <p>
        The last part of the Settings page: the sound device, the version that is running, and
        where to turn when something has gone wrong.
      </p>
${table(['The window says', 'What it is'], SETTINGS_SAYS.filter(row => row.under === 'This computer').map(row => [said(row), row.prose]))}
    </section>

    ${sectionHead('updates', 3)}
      <p>
        Newer versions of Cuerunner, and when this computer may look for them. It is kept on
        this computer and it is free. A check only asks whether there is something newer;
        nothing is downloaded until you press <strong>Get it</strong>, nothing is installed until
        you press <strong>Restart now</strong> or quit, and neither happens while anything in the
        show is running. The <a href="../guides/running.html#updates">guide</a> walks it through.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>This is CueRunner <em>x.y.z</em>, installed with the Windows installer. It is up to date. Last checked today at 14:02.</strong></td><td>—</td><td>The version running and how it was installed: with the Windows installer, as the macOS app, the AppImage, from the .deb package or as another system package, or a development build. Then where it stands: up to date and when it last looked, a newer version, or why a check did not finish.</td></tr>
            <tr><td><strong>Check now</strong>, the button</td><td>—</td><td>Asks the update feed now, and the sentence above says what it found. Refused, with the reason, during the hours it must never look in, or with a show open in the Show room when it does not look there.</td></tr>
            <tr><td><strong>It looks for a newer version when it starts and once a day.</strong></td><td>When it starts and once a day</td><td>It looks twenty seconds after launch and then once a day. A look that cannot reach the server raises nothing: a show machine with no network is an ordinary machine. With <strong>Only when asked</strong>, <strong>Check now</strong> is the only look.</td></tr>
            <tr><td><strong>With a show open in the Show room, it does not look.</strong></td><td>Does not look</td><td>No checks while a show file is open in the Show room, unless this reads <strong>still looks</strong>.</td></tr>
            <tr><td><strong>It never looks between 18:00 and 23:30.</strong></td><td>Not there</td><td>Added with <strong>Hours it must never look in</strong>, and taken away with the cross beside it. No checks and no downloads between the two times, by this computer's clock. An end before the start runs past midnight.</td></tr>
          </tbody>
        </table>
      </div>
      <p>What an update offered on this machine can say, in the sheet and in a notice across the top of the window:</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>It says</th><th>What it means</th></tr></thead>
          <tbody>
            <tr><td><strong>CueRunner <em>x.y.z</em> is out.</strong></td><td>A newer release is published. The notice has <strong>Get it</strong>, which fetches it, <strong>Later</strong>, which puts the notice away until the next launch, and <strong>What it changes</strong>, which opens the sheet. There the button reads <strong>Get <em>x.y.z</em></strong>, and <strong>What it changes</strong> shows every version between this one and it. The notice is never drawn in the Show room.</td></tr>
            <tr><td><strong>Getting CueRunner <em>x.y.z</em>, 40%</strong></td><td>The download is under way.</td></tr>
            <tr><td><strong>Held: something in the show is running.</strong></td><td>A download or a restart was asked for while a cue was running, paused or waiting, or while sound or a MIDI file was playing. Nothing was fetched or installed; ask again once the show is idle. A cue started while a download is under way stops the download the same way.</td></tr>
            <tr><td><strong>Refused: the download did not match the checksum its release published…</strong></td><td>The bytes that arrived are not the bytes the release's feed names (SHA-512). They were deleted, and nothing was installed.</td></tr>
            <tr><td><strong>Refused: the update is not signed by the publisher…</strong></td><td>Windows checks that the new installer is signed by the publisher this copy was signed by, and macOS that the new app carries a valid signature. A download that fails either is deleted, and nothing was installed.</td></tr>
            <tr><td><strong>CueRunner <em>x.y.z</em> is waiting.</strong></td><td>A download that was held or refused. <strong>Get it again</strong> asks once more.</td></tr>
            <tr><td><strong>CueRunner <em>x.y.z</em> is ready. It goes in when CueRunner quits, or now if you restart.</strong></td><td>Downloaded and checked. It installs when Cuerunner quits, the one thing that happens without a press, or now with <strong>Restart now</strong>. With changes not yet saved the sheet answers <strong>Save the show first: restarting closes it.</strong> The installer runs silently and starts the new version.</td></tr>
            <tr><td><strong>Up to date, on Monterey</strong></td><td>Cuerunner 0.18.2 is the last version for Monterey: later versions need macOS 13 or later, and the Mac feed says so, so this Mac is not offered an update it could not open. It keeps working as it is. To move on, update macOS first.</td></tr>
            <tr><td><strong>This copy was installed from the .deb package, which cannot replace itself…</strong></td><td>A <code>.deb</code> belongs to the package manager that installed it: the app says when there is a newer version and <strong>Open the download page</strong> takes you to it. Install the new <code>.deb</code> over the old one; your settings stay.</td></tr>
            <tr><td><strong>CueRunner was updated to <em>x.y.z</em>.</strong></td><td>The first launch after an update. <strong>See what is new</strong> opens the notes of every version installed since this machine last ran Cuerunner, newest first: skip two releases and you read both. It is shown once.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        The feed is <code>pub.cuerunner.app/latest/</code> — <code>latest.yml</code> for Windows,
        <code>latest-mac.yml</code> for macOS (a Mac updates from a zip of the app rather than
        the dmg) and <code>latest-linux.yml</code> for the AppImage — and each one names the
        release's own files under <code>versions/</code>. The settings and the version this
        machine last ran are kept in <code>updates.json</code> in the app's data folder.
      </p>
    </section>

    ${sectionHead('sound', 3)}
      <p>
        The Sound sheet: press the meter beside Stop in the transport, or <strong>Change</strong>
        on the Settings page. What it sets is saved with the show, except <strong>Volume</strong>,
        which is this computer's. Its first sentence is the device, and each word of it is
        pressed; changing one stops what is playing.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The sheet says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>Sound comes out of this computer's usual output</strong></td><td>This computer's usual output</td><td>Where the show plays: the usual output, or a device by name. A show set up on a device this computer has not got says <strong>The one this show was set up on (not plugged in)</strong>.</td></tr>
            <tr><td><strong>through Windows audio</strong></td><td>Windows audio</td><td>On Windows: which audio system drives the show, Windows audio or ASIO®, which drives an interface through its own driver in place of the system mixer. Changing it goes back to the usual output.</td></tr>
            <tr><td><strong>at 48 kHz</strong></td><td>Let CueRunner choose</td><td>What the engine runs at: 48 kHz until another rate is chosen. Files at other rates are resampled. Where the device itself runs at another rate the sheet says so, since sound is then converted on its way out.</td></tr>
            <tr><td><strong>with the usual buffer</strong></td><td>Let CueRunner choose</td><td>How much sound is handed over at a time: 128, 256, 512, 1024 or 2048 samples, named from <strong>very small</strong> to <strong>very large</strong>. A small buffer answers GO sooner; a large one is the cure for crackles.</td></tr>
            <tr><td><strong>using all 8 of its outputs</strong></td><td>As the device is set up</td><td>On a device with more than two outputs: how many of them the show uses.</td></tr>
            <tr><td><strong>keeping other apps off it</strong></td><td>Not there</td><td>Added with the plus at the end of the sentence, <strong>Keep other apps off this device</strong>, where the audio system allows it. Kept to itself, a device gives steadier timing and every output it has, and other apps go quiet meanwhile. A device that refuses is said: <strong>failing to keep other apps off it</strong>.</td></tr>
            <tr><td><strong>Volume</strong></td><td>Normal</td><td>The level of everything, from −60 to +6 dB, with <strong>Back to normal</strong> once it has moved. Above it is a meter with a bar for each output; press a bar for that output's own level and to turn it off. An output's level runs from −60 to +12 dB, and a double-click puts it back to normal. Output levels are saved with the show.</td></tr>
            <tr><td><strong>Play a test</strong></td><td>—</td><td>Plays the first few seconds of the show's first sound, and leaves the show where it is.</td></tr>
            <tr><td><strong>Mains is outputs 1–2</strong></td><td>None</td><td>An output with a name: a set of the device's outputs that cues play through by name, such as Mains on 1–2 and Foldback on 5, 6. <strong>Another output</strong> adds one on the next free pair; each has its name, its outputs, a switch, a meter and a level. With <strong>of</strong> and a device's name it plays on another output device on this computer: the engine plays every device the show names at once, each opened when the show loads and kept open, each held to the main output's clock. One whose device this computer has not got, or one lost mid-show, plays on the main output's outputs of the same numbers, and says <strong>On the main output for now.</strong> The sheet says which outputs, and why, in a warning, the log records it, and the output keeps its device, so the show taken back to the machine it was made on plays as made. <strong>Reconnect</strong> or <strong>Look again</strong> beside the warning reopens a device that came back. Up to 16.</td></tr>
            <tr><td><strong>A cue heard on its own, away from the audience, plays through nothing yet.</strong></td><td>Nothing yet</td><td>The named output a cue is auditioned on: headphones at the desk, a booth monitor. With <strong>Nothing, so a cue cannot be heard on its own</strong>, audition is off and nothing is played into the house.</td></tr>
            <tr><td><strong>A sound matched to the show plays at −23 LUFS, with its peaks kept under −1 dB.</strong></td><td>−23 LUFS, −1 dB</td><td>Shown with <strong>The loudness sounds are matched to</strong>. The first is the integrated loudness (EBU R128) a matched cue's trim is set for: −23 is what broadcasters use, and −16 to −18 suits a show's music. The second is the true-peak ceiling: a matched cue is never set louder than its true peak allows under it.</td></tr>
          </tbody>
        </table>
      </div>
      <p class="asio-mark"><img src="../assets/asio-compatible.svg" alt="ASIO Compatible" /> ASIO is a registered trademark of Steinberg Media Technologies GmbH.</p>
      <p>
        <strong>Chasing a crackle or a delay?</strong> at the foot of the sheet opens what the
        engine is doing now: the audio system and the device, its rate, its outputs and how many
        samples it hands over at a time, how long sound takes to leave the device, what has
        dropped out, the sounds playing, and the memory kept ready for them. All of it is read
        from the engine and none of it is set there. Each extra device has a line of its own:
        its rate and outputs, how far behind the main output it sounds (what the engine holds to
        keep in step, plus the device's own delay), and how far its clock runs from the main one
        in parts per million. Two devices never share a clock, and a few hundred parts per
        million apart is ordinary: left alone, a cue sent to both would drift 18 ms apart a
        minute. The engine resamples each extra device to the main output's timeline and holds
        it there: the engine's own test fails if, over five minutes of a 300 ppm clock error,
        the two devices move more than a tenth of a millisecond either side of where the engine
        holds them. A cue on two devices stays in phase for the whole show, and a lost device
        ends only the cues on its outputs; everything else plays on.
      </p>
      <p>
        <strong>Open the device again</strong>, under that reading, sends the show's settings to
        the engine again, so a device that was unplugged is brought back; one that is working is
        left alone. When the sheet itself has something wrong to report, the way out is beside
        the warning: <strong>Try again</strong>, <strong>Use the usual settings</strong>,
        <strong>Use the usual output</strong>, or a larger buffer after dropouts.
      </p>
    </section>

    ${sectionHead('screens', 3)}
      <p>
        The Screens page of the rail. Each screen that pictures are shown on is a card, and the
        card's sentence says where it shows. What a screen is (its name, its size, what it
        copies, its mask, its clock, its corners and edges) is saved with the show; where it
        goes is kept on this computer, screen by screen, so a show opened on another machine
        keeps its screens and finds them places of that machine's own. <strong>Add a
        screen</strong> makes another, up to 16.
      </p>
      <p>
        While Cuerunner is open it asks the computer to keep its displays lit and itself awake,
        however long nobody touches it, so a still picture or a long quiet scene does not end
        with a projector going to sleep. Closing Cuerunner lets the computer sleep again.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The page says</th><th>Kept</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>Screen 1</strong>, the first word of the sentence</td><td>show</td><td>Screen 1, 2…</td><td>The screen's name: what the cues and the card call it, and what <strong>Show names</strong> draws.</td></tr>
            <tr><td><strong>shows in a window on this screen</strong></td><td>computer</td><td>A window on this screen</td><td>A window you can move and size, or one of this computer's displays: <strong>shows on Display 2</strong>. A display that is not connected leaves the screen in a window for now, and the card says which display it is waiting for.</td></tr>
            <tr><td><strong>, filling it</strong></td><td>computer</td><td>Filling it</td><td>On a display: the screen fills it, or sits <strong>in a window</strong> there. A screen that fills a display never takes the keyboard.</td></tr>
            <tr><td><strong>at 1920 × 1080</strong></td><td>show</td><td>1920 × 1080</td><td>In a window: the size it is drawn at, one of 1920 × 1080, 1280 × 720, 1024 × 768 and 3840 × 2160, or one typed, from 16 to 8192 each way. It is also the size used when its display cannot say; filling a display, the display's own pixels are used.</td></tr>
            <tr><td><strong>It copies Screen 1.</strong></td><td>show</td><td>Not there</td><td>Added with the plus, <strong>Copy another screen</strong>: a mirror, showing that screen's pictures as it draws them, at its size, for a confidence monitor or a stacked projector. It keeps its own display, clock and corners. A picture cue cannot name a copy, and a screen never copies a copy.</td></tr>
            <tr><td><strong>Its pictures show only where <em>the file</em> is white.</strong></td><td>show</td><td>Not there</td><td>Added with <strong>Cut the picture to a shape</strong>: a mask, an image laid over the screen's pictures and stretched to it. It is read by its brightness, where <strong>white</strong> shows or <strong>black</strong> does, or by its transparency, where <strong>solid</strong> shows or <strong>see-through</strong> does. Drawn before the corners are pinned, under the clock and the test picture. A copy with no mask of its own shows its source's. Until the file is read the screen's pictures stay black; a mask that cannot be read is said, and the screen is drawn without it. Its file is kept by its path, and is not carried when the show is packed to hand over.</td></tr>
            <tr><td><strong>It also shows the time, top right.</strong></td><td>show</td><td>Not there</td><td>Added with <strong>A clock over the picture</strong>: the time of day, the show clock (from the first GO), or the time left in the cue with an end that started last, and where on the screen it sits.</td></tr>
            <tr><td><strong>Test picture</strong></td><td>—</td><td>Off</td><td>Grid, centre, corners and colour bars over the screen, at its own resolution, until <strong>Hide the test picture</strong>.</td></tr>
            <tr><td><strong>Line it up</strong></td><td>show</td><td>Untouched</td><td>Drag a corner to where the picture should reach: each corner of the finished picture moves by a share of the screen, and the picture is laid on that shape in perspective, which needs the graphics card. Pull an edge inward to fade the picture out towards it over a share of the picture, for overlapping projectors; <strong>Soft edges fade on a curve of 1</strong> bends the ramp, from 0.1 to 5. <strong>Start again</strong> puts all of it back.</td></tr>
            <tr><td><strong>Show names</strong></td><td>—</td><td>—</td><td>Draws every screen's name across it for three seconds.</td></tr>
            <tr><td><strong>Pictures stay up until their own cue takes them down.</strong></td><td>show</td><td>Their own cue</td><td>With <strong>the next GO</strong>, every picture whose cue leaves it to the show is taken down on the next GO.</td></tr>
            <tr><td><strong>A floating clock on this screen shows nothing.</strong></td><td>computer</td><td>Nothing</td><td>A small always-on-top window counting the time of day, the show clock or the time left in the cue.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    ${sectionHead('mics', 3)}
      <p>
        The Mics page of the rail: the desk the mics are sent to, the mics themselves, and the
        scenes that turn them on and off. All of it is the show's own and travels in the file.
        The page opens with a sentence that says which desk the mics go to and how it is
        reached, and each word of it is pressed. The desk is one of these, from the list behind
        its name:
      </p>
${table(['Desk', 'What it is told'], DESK_MODELS.map(row => [`<strong>${row.label.replace(/&/g, '&amp;')}</strong>`, row.prose]))}
      <p>The opening sentence is written one of four ways, by the desk and the route to it:</p>
${table(['The page says', 'What it sets'], DESK_SAYS.filter(row => row.under === 'page').map(row => [said(row), row.prose]))}
      <p>
        What is set once and left is behind the button beside that sentence, Mics → ${DESK_BUTTON}.
        Its sheet carries the desk's name for an SQ or an Avantis, and starts with the port and
        the channel:
      </p>
${table(['The sheet says', 'What it sets'], DESK_SAYS.filter(row => row.under === 'sheet').map(row => [said(row), row.prose]))}
      <p>
        <strong>DCAs</strong> is there for a desk that is told each mic's DCA: an Avantis, and an
        SQ over the network.
      </p>
${table(['The sheet says', 'What it sets'], DESK_SAYS.filter(row => row.under === 'DCAs').map(row => [said(row), row.prose]))}
      <p>
        <strong>Keys on the desk</strong> is there for an SQ or an Avantis, once its address or
        its port is set. The desk's own keys are read from the same connection, so they are set
        up with it. An Avantis answers for its keys four MIDI channels above its own, so a desk
        set to MIDI channel 13 or higher leaves them past what MIDI has: the sheet says so in
        place of the sentence, the scenes are stepped from the window, and mics are still sent.
      </p>
${table(['The sheet says', 'What it sets'], DESK_SAYS.filter(row => row.under === 'Keys on the desk').map(row => [said(row), row.prose]))}
      <p>
        An SQ over the network is opened on its own control service as well as its MIDI one: TCP
        51326 outbound, kept alive with a datagram to the desk's UDP 51324, because the MIDI
        service carries the mutes and nothing else, and a mic's DCA has no route there. While a
        mic on several DCAs follows the highest one, Cuerunner reads the SQ's DCA masters on the
        MIDI service, 51325, asks where they stand when it first needs them, and moves the mic
        as one DCA overtakes another, between scenes as well as at them. Changes made at the
        desk to a mic's DCA are not seen, so a show using it leaves that to Cuerunner. A scene
        the desk does not take is said on the page, with which failure it was: nothing answered
        at that address, or the desk took the connection and reset it. The second is what a
        desk whose MIDI port another program is holding does, and there the address is right.
      </p>
      <p>The rest of the page is the mics and the scenes:</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>On the page</th><th>What it is</th></tr></thead>
          <tbody>
            <tr><td>The grid</td><td>Mics down the side, numbered as they are plugged into the desk, and scenes across the top. A mic is a name and a number; which DCA it is on is the scene's decision. Press a square to turn a mic on in a scene. On a desk that is told DCAs the square says which, <strong>DCA 3</strong>, and pressing it moves the mic, or puts it on another DCA as well where a mic can be on more than one.</td></tr>
            <tr><td><strong>Name the next mic</strong></td><td>Typed under the last mic, it names the next input in line.</td></tr>
            <tr><td><strong>+ Scene</strong></td><td>Adds a scene, which starts as a copy of the last. A scene's head has its name and <strong>Send</strong>, which sends it to the desk now; the scene the desk has reads <strong>On now</strong>, and one changed since reads <strong>Send again</strong>. <strong>All off</strong>, in the line above the grid, turns every mic off.</td></tr>
            <tr><td><strong>A group of mics that go on together</strong></td><td>A chorus, a band: a row of the grid that carries several mics as one.</td></tr>
            <tr><td><strong>In the show</strong></td><td>Under each scene, the numbers of the cues that send it. The plus adds a cue that sends the scene to the running order.</td></tr>
            <tr><td><strong>Mics take the first 12 inputs on the desk.</strong></td><td>How many inputs the show's mics take: 12 in a new show, and as many as 96, or as many as the desk has. Fewer takes the last ones away, and what the scenes had them doing. A show with more mics than an SQ or an Avantis has inputs is told so, with how many are past its end.</td></tr>
            <tr><td>Mics → Cast</td><td>Opens <strong>The cast</strong>: who is in the show, the part each plays, the mic each wears, and any note, one sentence each: <strong>Alex plays Hamlet and wears mic 3.</strong> The plus on a sentence adds <strong>The part they play</strong> or <strong>A note</strong>.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    ${sectionHead('packs', 3)}
      <p>
        The Packs page of the rail: battery and signal for every radio mic, and who is wearing
        it. The packs, the receivers they are read from and the levels below are saved with the
        show; a receiver's password stays on this computer.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The page says</th><th>At first</th><th>What it sets</th></tr></thead>
          <tbody>
            <tr><td><strong>Receivers</strong>, with <strong>Look for receivers</strong> and <strong>Add one by hand</strong></td><td>None</td><td>Where readings come from: <strong>A Sennheiser EW-DX receiver</strong>, <strong>A web page of readings</strong>, <strong>A file of readings</strong>, or <strong>A pretend rack</strong>, twelve packs that are not real, with a cast to wear them. Receivers on the network are found and offered, each with <strong>Add</strong>. An EW-DX receiver takes its address and its password, which is set in Sennheiser WSM, where third-party access is turned on. One whose address changes is found again by its serial, and its sheet offers <strong>Use the new address</strong>. The web page and the file read <a href="./formats.html#telemetry">the document format</a>.</td></tr>
            <tr><td><strong>Rack A is a Sennheiser EW-DX receiver at 192.168.1.50.</strong></td><td>—</td><td>A receiver's own sheet: its name, what it is and where. The plus adds <strong>How often it is asked</strong>, every 2 seconds to start with (0.5 to 60), and <strong>How long it is given to answer</strong>, 1.5 seconds to start with (0.2 to 30).</td></tr>
            <tr><td><strong>A battery at 25% or less needs a look, and at 10% or less is not ready.</strong></td><td>25%, 10%</td><td>The two battery levels, under the packs: the first warns, and the second raises an alarm.</td></tr>
            <tr><td><strong>A signal at −75 dBm or less counts as weak.</strong></td><td>−75 dBm, not shown</td><td>Added to that sentence with the plus, <strong>When a signal counts as weak</strong>: warns when a pack's signal is weaker than this. It is for receivers that give a level and no verdict of their own.</td></tr>
            <tr><td><strong>A pack that says nothing for 6 seconds counts as gone.</strong></td><td>6 seconds, not shown</td><td>Added with <strong>When a quiet pack counts as gone</strong>: how long a pack that has reported can go quiet before it counts as offline, from 2 seconds to 10 minutes.</td></tr>
            <tr><td><strong>Pack 1 is worn by nobody yet and is heard on no receiver yet.</strong></td><td>—</td><td>A pack's own sheet, opened from its square on the page: its label, who is wearing it, and the receiver channel it is heard on. Changing who wears a pack records a swap.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
`
  },

  {
    path: 'reference/keyboard.html',
    section: 'Reference',
    title: 'Keyboard',
    blurb: 'Every Cuerunner keyboard shortcut and where it works.',
    body: `
    <section class="panel reveal">
      <h1>Keyboard</h1>
      <p class="doc-lede">
        Shortcuts are written for the keyboard the app is running on: <kbd>Ctrl</kbd> on
        Windows and Linux, <kbd>⌘</kbd> on macOS.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Running</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Keys</th><th>Action</th><th>Where</th></tr></thead>
          <tbody>
            <tr><td><kbd>Space</kbd></td><td>GO — fire the press the show stands on, in the list on screen, and stand on the next press of that list. Standing on a heading, it fires the press under the heading. After the list's last press the transport reads <strong>End of the show</strong>, and GO fires nothing. Held down, it is one GO.</td><td>Anywhere except a text field. While a word, a menu or a sheet is open, the key belongs to that</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>Stop — stop the list on screen, at once or over the show's Stop fade; a second press during the fade cuts it, and holding the key is not a second press. Where no other list is running, that is everything</td><td>Anywhere except a text field. With a word, a menu or a sheet open, the press closes that and stops nothing</td></tr>
            <tr><td><kbd>P</kbd></td><td>Pause — hold the whole show where it stands; the button then reads <strong>Resume</strong>, and the same key lets the show go on. While it is held GO waits; Stop and panic end the hold</td><td>Anywhere except a text field, with no sheet open</td></tr>
            <tr><td><kbd>Shift</kbd> + <kbd>Esc</kbd></td><td>Panic — everything stops with a short fade. The window's words for it are <em>cuts dead</em></td><td>Anywhere except a text field, with no sheet open</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd></td><td>Panic from the menu bar — the same silence, reached without the window</td><td>Anywhere, including while the window is busy</td></tr>
            <tr><td><kbd>F5</kbd></td><td>The Show room — the show in large type, with nothing in it that can be changed; F5 again leaves it</td><td>Anywhere a sheet is not open</td></tr>
            <tr><td><kbd>F6</kbd></td><td>Turn the list on screen into a wall of buttons, each playing its cue; F6 again makes it a running order. The list itself is changed, as it is by its sentence <strong>This list is a wall of buttons</strong>, so the choice is saved with the show</td><td>The Build room, with no sheet open</td></tr>
            <tr><td><kbd>1</kbd> … <kbd>9</kbd>, <kbd>0</kbd></td><td>Play the first ten buttons of the wall</td><td>While a wall of buttons is on screen</td></tr>
            <tr><td>A button's own key</td><td>Play that button. A key is given in the Build room: press the key cap on the button, which reads <strong>Key</strong> until it has one, then the key. <kbd>Backspace</kbd> or <kbd>Delete</kbd> takes it away again, and a key the window already answers to is refused</td><td>Anywhere except a text field, whichever list is on screen</td></tr>
            <tr><td><kbd>Ctrl</kbd> + <kbd>Page Down</kbd> / <kbd>Page Up</kbd></td><td>The next or previous list</td><td>A show with more than one list, with no sheet open</td></tr>
            <tr><td><kbd>Alt</kbd> + <kbd>←</kbd> / <kbd>→</kbd></td><td>Move that list one place along the row of lists</td><td>A list's name with the keyboard on it, in the Build room</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-1">
      <h2>The show file</h2>
      <p>
        The first four are items of the File menu, behind the mark at the top left of the
        bar. The Settings page is also the gear at the foot of the rail.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Keys</th><th>Action</th></tr></thead>
          <tbody>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>N</kbd></td><td>New show</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>O</kbd></td><td>Open…</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd></td><td>Save</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd></td><td>Save as…</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>,</kbd></td><td>The Settings page</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2">
      <h2>Editing the list</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Keys</th><th>Action</th><th>Where</th></tr></thead>
          <tbody>
            <tr><td><kbd>↑</kbd> / <kbd>↓</kbd></td><td>Stand on the press before or after</td><td>The running order</td></tr>
            <tr><td><kbd>Shift</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd>, or <kbd>Shift</kbd> with a click</td><td>Hold every press from the one stood on to the one reached. <a href="./cue-types.html#several">Several cues held</a> are changed together in the cue panel</td><td>The running order</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> with a click</td><td>Hold one more press, or let one go</td><td>The running order</td></tr>
            <tr><td><kbd>Delete</kbd>, or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Backspace</kbd></td><td>Delete the selected cue, or every cue held. The selection moves to the cue that took its place, so GO stays where you were working.</td><td>The running order; a wall of buttons in the Build room</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>D</kbd></td><td>Duplicate the selected cue, or every cue held</td><td>The running order; a wall of buttons in the Build room</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>C</kbd> / <kbd>X</kbd> / <kbd>V</kbd></td><td>Copy or cut the selected cue, or every cue held, a group with what is in it; paste after the cue stood on</td><td>The running order, outside a text field</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd></td><td>Skip the selected cue tonight, or every cue held, and the same keys put them back</td><td>The running order</td></tr>
            <tr><td><kbd>Enter</kbd>, or a double-click</td><td>Rename the press stood on</td><td>The running order</td></tr>
            <tr><td><kbd>Enter</kbd> / <kbd>Esc</kbd></td><td>Keep or cancel a rename</td><td>Renaming a press</td></tr>
            <tr><td><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd>, <kbd>Enter</kbd></td><td>Move from button to button; <kbd>Enter</kbd> plays the one with the keyboard on it</td><td>A wall of buttons</td></tr>
            <tr><td><kbd>↑</kbd> / <kbd>↓</kbd>, <kbd>Home</kbd> / <kbd>End</kbd></td><td>Walk the choices of an open menu</td><td>The File menu and the <strong>Add</strong> menu</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>Close what is open — a word of a sentence, the File menu, the <strong>Add</strong> menu or a sheet — or cancel a rename; a bare press is the transport's</td><td>The whole window</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd></td><td>Undo</td><td>Anywhere except a text field</td></tr>
            <tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd></td><td>Redo</td><td>Anywhere except a text field</td></tr>
          </tbody>
        </table>
      </div>
      <div class="note">
        Undo is one stack for everything an edit destroys — the running order, the scenes, the
        desk setup, the cast, who wears which pack and how the show follows timecode — so an undo is
        never half a change. It
        keeps the last 50 edits. In a focused text field, the field's own undo applies
        instead. Undo and Redo are also the two arrows in the bar at the top of the Build room.
      </div>
    </section>

    <section class="panel reveal delay-2" id="slices">
      <h2>Slices on the waveform</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Keys</th><th>Action</th><th>Where</th></tr></thead>
          <tbody>
            <tr><td><kbd>M</kbd></td><td>Cut the sound at the cursor — or, while the cue plays, where the music is. The window calls the mark a cut, and the button for it is <strong>Cut here</strong>. A cue's own key on <kbd>M</kbd> still fires everywhere else</td><td>The waveform in a sound cue's panel, once it has the keyboard: press on it, or <kbd>Tab</kbd> to it</td></tr>
            <tr><td>Double-click</td><td>Cut at the note under the pointer</td><td>The waveform</td></tr>
            <tr><td><kbd>+</kbd> / <kbd>−</kbd></td><td>Look closer, or at more of the file</td><td>The waveform</td></tr>
            <tr><td><kbd>←</kbd> / <kbd>→</kbd></td><td>Move along the file; with <kbd>Shift</kbd>, half a window at a time</td><td>The waveform, when it shows part of the file</td></tr>
            <tr><td><kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd></td><td>Walk the slices and cuts from left to right</td><td>The row of slices under the waveform</td></tr>
            <tr><td><kbd>←</kbd> / <kbd>→</kbd></td><td>Nudge the cut 10 ms; with <kbd>Shift</kbd> 100 ms, with <kbd>Alt</kbd> 1 ms. Each press is one undo; a held key is one. The start and the end of the part that plays nudge the same way</td><td>A cut with the keyboard on it</td></tr>
            <tr><td><kbd>Delete</kbd> / <kbd>Backspace</kbd></td><td>Take the cut out; the slices either side join with the earlier one's count</td><td>A cut with the keyboard on it</td></tr>
            <tr><td><kbd>Enter</kbd></td><td>Choose how the slice plays: once, twice, 3 or 4 times, a typed number of times, held in a loop until it is released, or skipped</td><td>A slice with the keyboard on it</td></tr>
            <tr><td><kbd>↑</kbd> / <kbd>↓</kbd></td><td>One pass more or fewer: skipped, 1 … 999 times, then held in a loop</td><td>A slice with the keyboard on it</td></tr>
            <tr><td><kbd>0</kbd> … <kbd>9</kbd>, <kbd>H</kbd> or <kbd>V</kbd></td><td>Say how it plays: a digit is that many passes, <kbd>0</kbd> skips it, <kbd>H</kbd> or <kbd>V</kbd> holds it in a loop</td><td>A slice with the keyboard on it</td></tr>
          </tbody>
        </table>
      </div>
    </section>
`
  },

  {
    path: 'reference/control.html',
    section: 'Reference',
    title: 'OSC & MIDI control',
    blurb: 'What Cuerunner listens for, what a cue trigger matches, and what Cuerunner sends to a desk.',
    body: `
    <section class="panel reveal">
      <h1>OSC &amp; MIDI control</h1>
      <p class="doc-lede">
        For setting it up, see <a href="../guides/console.html">firing cues from a
        console</a>. This is the message-level detail.
      </p>
    </section>

    <section class="panel reveal delay-1" id="listening">
      <h2>What Cuerunner listens on</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Input</th><th>Default</th><th>Notes</th></tr></thead>
          <tbody>
            <tr><td>OSC</td><td>UDP port 53000</td><td>Every message is listed on the Activity page, where the history can be set to show <strong>what came in</strong>, and written to the run log with its sender and arguments.</td></tr>
            <tr><td>MIDI</td><td>the ports you tick</td><td>With none ticked, every input is opened. An interface that disappears mid-show is reported, because a cue sending down it would otherwise play nowhere in silence.</td></tr>
            <tr><td>Timecode</td><td>one source at a time, chosen in Settings → Timecode.</td><td>MTC quarter frames and full-frame locates (<code>F1 0n</code>, <code>F0 7F dd 01 01 hh mm ss ff F7</code>) on a MIDI input; LTC on an audio input channel; ArtTimeCode (OpCode 0x9700) on UDP 6454. Lock and loss are alarms on the Activity page and lines in the run log.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-1" id="panic">
      <h2>Panic from anywhere</h2>
      <p>Two messages stop the show whoever sends them, with no cue written for them:</p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Message</th><th>Effect</th></tr></thead>
          <tbody>
            <tr><td><code>/cuerunner/panic</code> (any arguments)</td><td>Panic: everything stops with a 200 ms fade.</td></tr>
            <tr><td>MIDI All Sound Off — controller 120, value 0, any channel, any listened port</td><td>The same.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        Both are acted on where the engine is rather than in the window, so the fade starts
        whether or not the interface is answering. The lights follow the show's own rule,
        the sentence <strong>If the show is cut dead, the lights stay as they are</strong> in
        the sheet <strong>How the lights are reached</strong> on the Lights page: they stay
        as they are unless the show says fade out or black out. A window that stops answering is not a panic for
        the lights — they run beside the engine, not in the window. The run log records the sender:
        <code>[main] panic (osc): /cuerunner/panic from 192.168.1.24:8000</code>.
      </p>
    </section>

    <section class="panel reveal delay-1" id="remote">
      <h2>The remote</h2>
      <p>
        The OSC port also answers the transport, so a tablet or a console can run the show
        without a cue written for each press. Two namespaces are answered: Cuerunner's own,
        under <code>/cuerunner</code>, and QLab's bare one — with or without the
        <code>/workspace/{id}</code> prefix QLab's remotes send — so a remote set up for QLab
        on port 53000 runs a Cuerunner show unchanged. Verbs are read without regard to case
        or underscores: <code>hardStop</code>, <code>hardstop</code> and <code>hard_stop</code>
        are one address.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Address</th><th>Effect</th></tr></thead>
          <tbody>
            <tr><td><code>/go</code></td><td>GO, exactly as <kbd>Space</kbd>: the selected cue of the list on screen fires and the selection moves on.</td></tr>
            <tr><td><code>/stop</code>, <code>/hardStop</code></td><td>Stop, as <kbd>Esc</kbd>: the list on screen is cut where it stands — everything, where no other list is running.</td></tr>
            <tr><td><code>/panic</code></td><td>Panic, answered where the engine is, as <code>/cuerunner/panic</code> is.</td></tr>
            <tr><td><code>/pause</code>, <code>/resume</code>, <code>/togglePause</code> (also <code>/pause_toggle</code>)</td><td>Hold the whole show, let it go on, or whichever it is not — as <kbd>P</kbd> does.</td></tr>
            <tr><td><code>/cue/{number}/pause</code>, <code>/resume</code>, <code>/togglePause</code></td><td>Hold one playing audio, video or MIDI file cue while the rest of the show goes on, and let it go.</td></tr>
            <tr><td><code>/select/next</code>, <code>/select/previous</code> (also <code>/playhead/…</code>)</td><td>Move the selection one cue along the list on screen. Nothing fires.</td></tr>
            <tr><td><code>/select/{number}</code>, <code>/cue/{number}/select</code></td><td>Stand on that cue. Nothing fires.</td></tr>
            <tr><td><code>/cue/{number}/go</code></td><td>Stand on that cue and press GO.</td></tr>
            <tr><td><code>/cue/{number}/start</code></td><td>Fire that cue where it is; the selection stays where the operator left it. A cue skipped tonight is not fired, and the log says so.</td></tr>
            <tr><td><code>/cue/{number}/stop</code></td><td>Stop that cue (and a group's children with it).</td></tr>
            <tr><td><code>/cue/{number}/seek</code> <em>seconds</em></td><td>Move a running audio cue to that many seconds into its region.</td></tr>
            <tr><td><code>/cue_id/{id}/…</code></td><td>The same verbs, for the cue with that id. QLab counts a cue list as a cue, and so does this: <code>/cue_id/{list id}/go</code> is GO on that list, <code>/stop</code> stops it and <code>/select</code> puts it on screen. A list imported from QLab keeps QLab's id.</td></tr>
            <tr><td><code>/list/{list}/go</code> (also <code>/cueList/…</code>, <code>/cueLists/…</code>; <code>/start</code>)</td><td>GO on that list's own place, without putting it on screen. The list is named by its id, its name (any case) or its place in the row of lists counting from 1.</td></tr>
            <tr><td><code>/list/{list}/stop</code></td><td>Stop what is running in that list, and nothing else.</td></tr>
            <tr><td><code>/list/{list}/select</code></td><td>Put that list on screen.</td></tr>
            <tr><td><code>/list/{list}/next</code>, <code>/previous</code></td><td>Move that list's place one cue, without putting it on screen. Nothing fires.</td></tr>
            <tr><td><code>/list/{list}/arm</code>, <code>/disarm</code></td><td>Put the list back in the show, or leave it out tonight: a list left out fires nothing, by GO, trigger or clock.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        <code>{number}</code> is the cue's number as the running order shows it, or
        <code>selected</code> / <code>playhead</code> for the cue the selection stands on.
        Every press is written to the run log with its sender — <code>GO from OSC /go from
        10.0.0.5:53001</code> — and a number the show does not have is an error line in
        place of a silence. The Settings page's sentence <strong>GO ignores a second press
        within 0.3s</strong> stands in front of the remote
        as it does in front of a trigger, so a desk that sends twice steps once. An address
        a cue's own trigger answers is left to that cue: a show that wired <code>/go</code>
        to one cue keeps it.
      </p>
      <p>
        All of this is set up in Settings → Remote control: the Settings page is the gear at
        the foot of the rail, and <strong>Remote control</strong> is a row on it with
        <strong>Set up</strong> beside it. To turn the remote off, press <em>can</em> in
        <strong>A remote can run the show: GO, Stop and cues by number.</strong> and choose
        <strong>Cannot run the show</strong>; triggers and
        <code>/cuerunner/panic</code> still answer. <strong>It takes orders from anyone</strong>,
        in the same sheet, takes addresses or ranges and closes the port
        to everyone not among them — triggers, remote and the Activity page alike.
      </p>
    </section>

    <section class="panel reveal delay-1" id="feedback">
      <h2>Feedback</h2>
      <p>
        The port answers questions as well as commands, from the state the window last
        published, and never fires anything for one. A remote written for QLab is answered
        the way QLab answers: on <code>/reply/</code> followed by the address it asked, with a
        JSON document — <code>{"workspace_id", "address", "status": "ok", "data"}</code> —
        sent back to the address and port it came from. <code>/cue/selected/…</code>,
        <code>/cue/playhead/…</code>, <code>/cue/{number}/…</code> and
        <code>/cue_id/{id}/…</code> answer <code>number</code>, <code>name</code>,
        <code>displayName</code>, <code>type</code>, <code>uniqueID</code>,
        <code>armed</code>, <code>colorName</code>, <code>notes</code>,
        <code>isRunning</code>, <code>isPaused</code>, <code>actionElapsed</code>,
        <code>duration</code> and <code>percentActionElapsed</code>;
        <code>/runningCues</code>, <code>/runningOrPausedCues</code>,
        <code>/selectedCues</code>, <code>/cueLists</code> (every list, each with its own cues),
        <code>/workspaces</code>,
        <code>/version</code> and <code>/thump</code> answer too. The same address with a
        value is QLab's setter, and is not answered: a remote does not edit the show. A list
        is a cue to QLab: <code>/cue_id/{list id}/playbackPosition</code> is that list's own
        playhead. <code>/updates 1</code> asks for QLab's pushes:
        <code>/update/workspace/{id}/cueList/{list id}/playbackPosition</code> when any list's
        playhead moves, and <code>/update/workspace/{id}/cue_id/{id}</code> when a cue starts, stops or
        is held.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Cuerunner's own</th><th>What it carries</th></tr></thead>
          <tbody>
            <tr><td><code>/cuerunner/playhead/number</code>, <code>/name</code>, <code>/id</code>, <code>/type</code></td><td>The cue GO fires next in the list on screen; empty strings at the end of it.</td></tr>
            <tr><td><code>/cuerunner/lists/count</code>; <code>/cuerunner/list/{place}/id</code>, <code>/name</code>, <code>/playhead/number</code>, <code>/playhead/name</code>, <code>/playhead/id</code>, <code>/running/count</code></td><td>Every list by its place in the row of lists, counting from 1 — the place <code>/list/{place}/go</code> names it by — with its own playhead and how many of its cues run. A list that goes is emptied once.</td></tr>
            <tr><td><code>/cuerunner/running/count</code>, <code>/active</code></td><td>How many cues run, and 1 or 0.</td></tr>
            <tr><td><code>/cuerunner/running/{0–7}/number</code>, <code>/name</code>, <code>/id</code>, <code>/state</code>, <code>/list</code></td><td>The running cues as slots, in show order, each with the name of the list it runs in. A slot that empties is written once as empty.</td></tr>
            <tr><td><code>/cuerunner/running/{0–7}/progress</code>, <code>/elapsed</code>, <code>/remaining</code>, <code>/duration</code></td><td>0–1 and seconds, at the feedback's rate; −1 where nobody can say (a loop for ever). A freed slot gets one zeroing pulse.</td></tr>
            <tr><td><code>/cuerunner/cues/count</code>, <code>/cuerunner/cues/options</code></td><td>The list, and a JSON list of <code>[number, "number — name"]</code> a dropdown takes as its values.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        These go to the address and port named in Settings → Remote control, once
        <strong>Tell a remote where the show is</strong> has been added there — the sentence
        also sets how many times a second progress is sent — and to every remote that sent
        <code>/cuerunner/feedback/subscribe</code> — to its own port, or to the port it gives
        as the argument — until it sends <code>/cuerunner/feedback/unsubscribe</code>; sixteen
        at most, the oldest dropped. <code>/cuerunner/feedback/request</code> sends everything
        now. A change is pushed at most twenty times a second however fast the show moves, and
        a playing cue's progress is carried on between the window's updates.
      </p>
    </section>

    <section class="panel reveal delay-2" id="triggers">
      <h2>What a trigger matches</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kind</th><th>Matched on</th><th>Ignored</th></tr></thead>
          <tbody>
            <tr><td>OSC</td><td>The address, exactly.</td><td>Arguments, except the 0 of a button being let go.</td></tr>
            <tr><td>MIDI note</td><td>Port, channel and note number.</td><td>Velocity — a note fires whatever it was played at.</td></tr>
            <tr><td>MIDI control change</td><td>Port, channel and controller number.</td><td>Value, except the 0 of a button being let go.</td></tr>
            <tr><td>MIDI program change</td><td>Port, channel and program number.</td><td>—</td></tr>
            <tr><td>Show control</td><td>Every field the console sent: command, format, device ID, and the cue and list where they are carried.</td><td>—</td></tr>
            <tr><td>Key</td><td>A key on this machine and its modifiers — <code>F7</code>, <code>Shift+Q</code>, typed or taken with <strong>Press the key now</strong> — while the window has the keyboard and no field or sheet does. A key the app already answers (Space, Esc, P, F5, F6, the arrows, the number row, the menus' shortcuts, full screen) is refused with what it does, named the way this keyboard labels it — <code>⌘S</code> on a Mac, <code>Ctrl+S</code> elsewhere — and so is a key a button on a wall already answers; a key another cue answers is said, and fires both.</td><td>A key held down: it is one press.</td></tr>
            <tr><td>Time of day</td><td>A time on this machine's clock (<code>19:30</code> or <code>19:30:15</code>) on the days chosen — none is every day. A time that went by while the show was closed or the machine asleep is <strong>skipped and said</strong> in the log, or <strong>fired late</strong> if it is no more than its grace behind (1–60 minutes); either way only the latest is counted.</td><td>—</td></tr>
            <tr><td>Timecode</td><td>The frame of the incoming clock, at the rate it is read at — typed as a label, as seconds from midnight (<code>3610s</code>), or taken from the running clock with <strong>Take the timecode as it is now</strong>: the cue fires as the clock runs through it, once per pass, and again after the clock goes back before it. A position that arrives late, held up on the network or by a busy sender, is not the clock going back, and does not fire the cue again. A skip of up to the tolerance still fires; a locate past it does not, unless chase is on.</td><td>Which wire the clock came in on.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        A trigger fires its cue exactly as GO would, pre-wait and advance included. A
        cue skipped tonight ignores its triggers. <strong>GO ignores a second press within
        0.3s</strong>, on the Settings page, applies to
        triggers as well as to the space bar. In the window a cue's triggers are in its
        panel, under <strong>How else it is fired</strong>.
      </p>
      <p>
        <strong>A button let go is not a second press.</strong> A tablet's button sends its
        address with <code>1</code> and then <code>0</code>, and a MIDI footswitch its
        controller with 127 and then 0. Once a control has sent a value, its 0 fires nothing,
        here and in <a href="#remote">the remote</a>, however long it was held. A sender that
        only ever sends 0 still fires. A latching footswitch, which sends 127 on one press and
        0 on the next, fires on every other press: set it to momentary.
      </p>
    </section>

    <section class="panel reveal delay-2" id="sending">
      <h2>What Cuerunner sends</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Cue</th><th>What goes out</th></tr></thead>
          <tbody>
            <tr><td>OSC cue</td><td>Each message's address and typed arguments, in order, to its patch's host and port or its own, by the network the sentence <strong>OSC cues leave by any network</strong> names, in Settings → Remote control.</td></tr>
            <tr><td>MIDI cue</td><td>Its list of messages, on the cue's port or the show's default output.</td></tr>
            <tr><td>MIDI File cue</td><td>The file's own messages — notes, controllers, programs, bends, pressure and SysEx; never its meta events — at the file's times, through the cue's channel map and transposition, on the cue's port or the show's default output. On a stop: a Note Off for every note it started and Sustain (CC 64) 0 on each channel it used; on PANIC, All Notes Off (CC 123) on those channels too.</td></tr>
            <tr><td>Show Control cue</td><td>An MSC message: command, equipment format, device ID (127 reaches everything), and cue and list where the command carries them.</td></tr>
            <tr><td>Light cue</td><td>Nothing of its own: it hands the lighting engine its look, and the engine sends every universe that has an output — on a change, and again every 800 ms unchanged, at up to 44 frames a second. sACN (E1.31) data packets carry the machine's source name and component identifier, the output's priority and, when the show synchronises, the sync universe, followed by a universe synchronisation packet. Every 10 seconds, and once more if the list changes in between, a universe discovery packet to 239.255.250.214 lists the multicast universes and the sync universe; a universe sent only to one address is not in it. <strong>Look for desks on the network</strong> joins that group for 11 seconds and reads the same packet from other sources, up to 64 of them, leaving out this machine's own. Art-Net 4 sends ArtDmx, then ArtSync when synchronised. Stopping the output sends sACN's stream-terminated packets three times, so a receiver lets go at once.</td></tr>
            <tr><td>Timecode cue</td><td>MTC: a full-frame message (device 7F) where the clock starts, pauses or is located, then four quarter frames a frame, each set of eight starting on an even frame. LTC: the 80-bit SMPTE word, biphase-mark, at the cue's level on its output channel, with the drop-frame flag set at 29.97 drop-frame. ArtTimeCode: one 19-byte datagram a frame. 29.97 non-drop has no code of its own in MTC or Art-Net and is sent as 30.</td></tr>
            <tr><td>Mic cue</td><td>One request to the receiver: <code>{ "mute": true }</code> or <code>false</code>, for one channel, and nothing else — no name, no gain, no level. Then a read of that channel to confirm it took. Muting a channel that is already muted is not an error; it is the state asked for.</td></tr>
            <tr><td>Scene cue</td><td>The scene's membership first — which channels it places on which faders, and the faders it takes them off — then each mic's mute, for the channels a recall moves and no others. Nothing outside the show's own channels is named: a mute carries the channel's own number, never a fader's, and a channel the scene leaves off every fader is closed. A mic that changes fader is never muted by the move: it keeps playing and takes the new fader's position. The membership goes over the desk's own route — an SQ's control service on TCP 51326, an Avantis's NRPN <code>40</code> on the desk link — and a desk with no membership route reports the gap while the mutes go anyway.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        The desk a scene cue drives is set up once on the Mics page, which calls the show's
        channels <em>mics</em> and the faders they are placed on <em>DCAs</em>. Its first line says
        which desk and how it is reached; the rest is in Mics → The desk, which also says
        what that desk can be told; and the line at the foot of the page, <strong>Mics take
        the first 16 inputs on the desk</strong>, says which of the desk's inputs a recall
        will touch. What goes out is the difference against what Cuerunner
        last sent, held for the session and never undone, and each write is remembered as it
        lands: there is no read-back of a recall's own writes, so a fader moved by hand at the
        desk is invisible here: recalling a scene again sends only what has changed since the
        last send, and that record lives for as long as the show is open. Reopening the show
        forgets it, and the next recall writes every channel the scene controls.
      </p>
    </section>
`
  },

  {
    path: 'reference/script-api.html',
    section: 'Reference',
    title: 'Script cue API',
    blurb: 'What a Cuerunner script cue can call: shell, include, timeouts, logging and the limits.',
    body: `
    <section class="panel reveal">
      <h1>Script cue API</h1>
      <p class="doc-lede">
        A script cue runs JavaScript on its own worker thread when the cue fires, and holds
        the show until it finishes.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>How it runs</h2>
      <ul class="tight-list">
        <li><code>await</code> works; the cue is not finished until the script is.</li>
        <li>A script that outlasts its <strong>timeout</strong> is stopped and reported as a failure. The default is 60000 ms; <code>0</code> waits for ever.</li>
        <li>STOP, panic, and a stop cue aimed at this one all end it.</li>
        <li>An empty script does nothing and completes at once.</li>
        <li>A script cannot reach the interface. It has the helpers below and nothing else.</li>
        <li><code>console.log()</code> and <code>console.error()</code> write to the run log. One run is capped at 200 lines before it is truncated.</li>
      </ul>
    </section>

    <section class="panel reveal delay-1">
      <h2>Trust</h2>
      <p>
        A show file is executable code and network-triggerable: a script cue runs a
        system command as you when it fires, and a network trigger (OSC, MIDI or show
        control) lets one packet on the show network fire any cue, scripts included. Only
        open <code>.cuerunner</code> files you trust, and only on a network you trust — the
        composition is the risk, not either half alone. Remote control listens on all interfaces
        by default.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2><code>shell(command, options?)</code></h2>
      <p>Runs a system command and resolves with its result.</p>
      <div class="code"><code>const r = await shell('echo dimmer 80%')
console.log(r.stdout.trim())</code></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Resolves</th><th>Options</th></tr></thead>
          <tbody>
            <tr>
              <td><code>{ stdout, stderr, code, signal }</code></td>
              <td><code>timeout</code> (ms, default 10000), <code>cwd</code>, <code>env</code></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>Commands start in the show file's folder.</p>
    </section>

    <section class="panel reveal delay-2">
      <h2><code>include('path/to/file.js')</code></h2>
      <p>
        Runs another JavaScript file and resolves with whatever that file returned, so a
        helper file can hand back values. Each file runs once per cue however many times it
        is included, and an include inside a file resolves relative to that file.
      </p>
      <div class="code"><code>const rig = await include('lib/rig.js')
await rig.blackout()</code></div>
    </section>

    <section class="panel reveal delay-2">
      <h2>Where the output goes</h2>
      <p>
        The run log. In a packaged build there is no developer console, so the
        Activity page — the pulse at the foot of the rail — is the place in the window to
        read what a script printed, in the history at the foot of the page. The log file
        keeps the same lines across sessions: File → Open the logs folder, in the File menu
        behind the mark at the top left of the bar. Running
        from source, the same lines also appear in the terminal as
        <code>[renderer] …</code>.
      </p>
    </section>
`
  },

  {
    path: 'reference/formats.html',
    section: 'Reference',
    title: 'File formats',
    blurb: 'The .cuerunner show file, the .cuerunnerx packed show, how media is referenced, and the wireless telemetry document Cuerunner reads.',
    body: `
    <section class="panel reveal">
      <h1>File formats</h1>
    </section>

    <section class="panel reveal delay-1" id="workspace">
      <h2>The show file</h2>
      <p>
        A show is one <code>.cuerunner</code> file: JSON, holding the cues in order, the show's
        setup — the desk, the cast, the scenes, the mic plot, the triggers, the lighting rig —
        and the window's own state such as which cue was selected. The rig is a
        <code>lighting</code> section — fixtures, the types they are, groups, each universe's
        outputs and the consoles heard — written only once a show has one, so a show with no
        lights saves the bytes it always did. Which network interface the lights leave by,
        and the sACN identity this machine sends as, are the machine's, in
        <code>dmx.json</code> in the user-data folder.
      </p>
      <p id="gdtf">
        <strong>A fixture type read from a GDTF file</strong> (DIN SPEC 15800; on the Lights
        page, <strong>Add lights</strong>, then the word for the kind of light,
        <strong>A kind that is not here</strong>, and <strong>GDTF</strong> after
        <em>Or open its file</em>) is copied into the show like any
        other type, so the show does not need the file again. Only the archive's
        <code>description.xml</code> is read — the models and wheel images beside it are
        not — up to 16 MB of XML, and a description that declares a document type is
        refused. Each <code>DMXMode</code> becomes a mode, as wide as its highest offset. Each
        <code>DMXChannel</code> with an offset becomes a parameter: its kind from the
        attribute of the function it starts on (<code>Dimmer</code>, <code>Pan</code>,
        <code>Tilt</code>, <code>ColorAdd_R</code> and the other emitters, colour wheels and
        macros as colour, everything else as other), its label from the attribute's pretty
        name — with the geometry after it where cells share an attribute — its coarse and
        fine slots from <code>Offset</code>, and where it rests from the default of its
        initial function (or, in a GDTF 1.0 file, the channel's own <code>Default</code>).
        A channel with more than one <code>ChannelFunction</code> keeps each one's name and
        the share of travel it starts at (<code>DMXFrom</code>), up to 64, and the sliders of
        a chosen light on the Lights page name the one a value is in. A 24- or 32-bit channel is driven on its two most significant
        bytes and the bytes below are held at zero. A virtual channel (no offset) is left out.
        Refused, with a sentence: a mode spread over more than one <code>DMXBreak</code>, a
        channel that overwrites another break, an offset past 512, two channels on one slot,
        a mode with no DMX channels, more than 32 modes or 128 parameters to a mode.
      </p>
      <p>
        A show with more than one cue list carries a <code>cueLists</code> section: each list's
        id, name, colour, whether it is a cart (a wall of buttons in the window), whether it
        is disarmed (<em>left out tonight</em>), how it follows the
        clock and its buttons' own keys, in the order of the row of lists. A cue at the top level of a list other than
        the main one names it with <code>listId</code>; a cue inside a group never does — it runs
        in its group's list. A show with only its main list under its own name writes no
        section and no <code>listId</code>, so a show saved before lists existed opens as one
        list and saves the bytes it always did. A cue naming a list the file does not have runs
        in the main list, and the note at the top of the window counts it among the repairs,
        the way it counts a grouping repair.
      </p>
      <p>
        <strong>It does not hold the audio.</strong> Each audio cue stores the path to its
        file. Moving a show to another machine means taking the sound with it and keeping
        the paths valid: the simplest arrangement is a folder with the <code>.cuerunner</code>
        file and the audio beside it, copied whole.
      </p>
      <p>
        Video and image cues store their files the same way, and move with the show the
        same way. The show's outputs are a <code>videoOutputs</code> list — name, size, timer,
        corner pin and soft edges, a mirror and a mask — written only when the show has one;
        where each output goes on a computer is kept on that computer, in
        <code>video-outputs.json</code> in the user-data folder. A show whose pictures go on the next
        GO carries a <code>pictures</code> section; a camera cue carries its camera's name, and
        each computer keeps the device it picked for that cue in <code>camera-devices.json</code>.
      </p>
      <p>
        A cue whose file has gone is named by the <strong>Check</strong> lamp at the right
        of the bar: its sheet says <em>has lost its file</em> for each one, with
        <strong>Find it</strong> beside it — point it at the file once
        and the rest of the cues in the same folder follow.
      </p>
      <p>
        If a file's cue grouping is damaged, it is repaired as the show opens rather than
        loaded as-is: a group's children are gathered into one block behind it, a cue whose
        group is not in the file keeps its place at the top level and fires with the show,
        and a loop of groups is broken so every cue in it returns to the top. A note at
        the top of the window says how many repairs were made — <em>This show needed 2
        repairs to open.</em> — and <strong>See what changed</strong> opens the sheet
        <strong>What was repaired</strong>, which names
        each one. The file on disk is unchanged until you save, which writes the repaired
        grouping.
      </p>
      <div class="note">
        Show files are not converted. The shape is declared and checked down to the fields, and
        a file this build does not know is refused — naming the file and the fact, with nothing
        on disk touched — rather than filled in. A settings section this build writes and the
        file leaves out is a refusal, and so is a field inside a section that this build does
        not write or that the file has not got. What a field carries is checked as well, but
        only for its JSON kind: a string where this build writes a number — or a number where it
        writes a list of strings, or an entry of such a list that is not what the list carries —
        is refused the same way, and <code>null</code> is read only where the show's own types
        allow it. A cue's own fields are read the same way, and the sentence names the cue: a
        MIDI cue's messages are a list, every message an object, a crosspoint's gain a number,
        and an OSC argument's value a number, a string or a boolean — a cue field carrying any
        other kind refuses, as does <code>null</code> where a cue's types allow none. What a cue
        carries that this build does not declare is kept rather than refused, because a cue on
        disk holds fields the runtime cue type does not: <code>media</code>, the route its file
        was found by. What a value <em>says</em> is the app's reading rather than the file's, so a
        name the code does not offer, a desk kind among them, is read as it stands. The one that
        catches a show saved before the scenes changed is inside the settings: the strips, the
        faders and the scenes are checked field by field, so a show whose channels carried a
        fader of their own, or whose scenes listed who was open rather than what rides what, is
        refused by name. Setting it up again takes minutes and no hand-editing, all of it on the
        Mics page: how many mics at its foot, the DCAs in Mics → The desk, and the placements in
        the grid of mics against scenes, which is where they live now. A file refused over a value
        is the other case, and not one to set up again: the sentence names the field and both
        kinds, and since nothing here guesses what the value was meant to be, the file is
        corrected where that value sits or opened in the build that wrote it. Saving does not
        convert one either: the show on screen is written as it stands, and a save over a file
        this build cannot read keeps the history it had and replaces the file all the same.
      </div>
    </section>

    <section class="panel reveal delay-1" id="bundle">
      <h2>The packed show</h2>
      <p>
        A <code>.cuerunnerx</code> is the show <em>and</em> its media as one file — the audio,
        video, image and MIDI files its cues play — a zip holding <code>show.cuerunner</code>
        and a <code>media/</code> folder, with the showfile pointing inside it. It opens in any file manager, and its bytes are a function of the show,
        so two exports of the same show are the same file. In the File menu, behind the mark
        at the top left of the bar, File → Pack the show to hand over… writes one and
        File → Open a packed show… reads one.
      </p>
      <p>
        It carries up to about 4 GB of media — the zip format's own limit without its
        64-bit extension, which Cuerunner does not write. A larger show is refused rather
        than written as an archive that misreports its own contents.
      </p>
      <p>
        The file also carries a checksum of everything in it, and an import whose contents
        do not match is refused rather than half-unpacked. See
        <a href="../guides/showfile.html#bundle">Versions and handover</a>.
      </p>
    </section>

    <section class="panel reveal delay-1" id="qlab">
      <h2>QLab workspaces</h2>
      <p>
        File → Bring in a QLab show…, in the File menu behind the mark at the top left of
        the bar, reads a <code>.qlab5</code> or
        <code>.qlab4</code> workspace, a QLab 5 workspace saved as a folder (the property list
        inside it), a QLab 5 backup (<code>.qlab5backup</code>, the same archive; in its
        <em>backups</em> folder its audio is looked for from the folder above, where the
        workspace was), and a <code>.cues</code> file of cues with no list around them. A
        workspace is an NSKeyedArchiver archive in a binary property list, with its cue lists
        stored as a second archive inside the first; both are Apple's container formats, read
        by Cuerunner's own reader. QLab 5 archives each cue list as a Group cue of mode 0 (a
        cart, mode 5) under a root group, and each becomes a cue list rather than a group.
        An audio cue's slices are its <code>AudioSlice</code> markers, each the end of a slice,
        and its <code>lastSlice</code>; a marker past 127 is not carried. A workspace past <strong>64 MB</strong> is refused before it is
        read, and so is one holding more than <strong>10,000</strong> cues.
      </p>
      <p>
        From a running QLab, the import connects over TCP to the address and port given
        (<code>53000</code> by default), SLIP-framed as QLab's OSC over TCP is, and sends
        <code>/workspaces</code>, <code>/workspace/{id}/connect</code> with the passcode,
        <code>/workspace/{id}/cueLists</code>, and <code>/workspace/{id}/cue_id/{id}/valuesForKeys</code>
        once for each cue — twice for an audio or devamp cue, whose slice markers and devamp
        settings are asked for on their own so a QLab that does not know them still gives the
        rest. One message is in flight at a time. The connection has 3 seconds
        to open and every reply 5 seconds to arrive; a reply larger than 16 MB, or a
        conversation past 64 MB, ends the import.
      </p>
      <p>
        The result is a new show with no file, checked by the same reading every
        <code>.cuerunner</code> file goes through. Audio paths are absolute: the QLab
        workspace's folder joined to the path QLab recorded relative to it, or QLab's last
        known absolute path where there is none. <strong>Look in a folder</strong>, in the
        report the import ends with, reads
        each folder it looks in to at most 10,000 entries, once, for a file whose name differs
        only by <code>' ’ : / ? " &lt; &gt; | * \\</code> written as <code>_</code> or by its
        Unicode form, and takes it only when exactly one does. The mapping is in
        <a href="../guides/qlab.html#mapping">Coming from QLab</a>.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>The import says</th><th>Because</th></tr></thead>
          <tbody>
            <tr><td>… is not a QLab workspace</td><td>The file is not a binary property list, which every QLab workspace is.</td></tr>
            <tr><td>… looks like a QLab workspace but cannot be read</td><td>It is a property list whose bytes contradict themselves, or not an archive; the rest of the sentence says which.</td></tr>
            <tr><td>… holds no QLab cue lists</td><td>An archive, but not of a QLab show.</td></tr>
            <tr><td>… is N MB, and a QLab workspace this import reads is at most 64 MB</td><td>The size limit, checked before the file is read.</td></tr>
            <tr><td>no QLab answered at …</td><td>Nothing is listening at that address and port, or QLab's OSC access does not let this computer in.</td></tr>
            <tr><td>… did not accept that passcode</td><td>The workspace's passcode is not the one typed.</td></tr>
            <tr><td>… stopped answering</td><td>A reply did not arrive within 5 seconds.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-1" id="telemetry">
      <h2>Wireless telemetry</h2>
      <p>
        Apart from Sennheiser EW-DX receivers, which Cuerunner reads directly, it does not
        speak any receiver's own protocol. A source — an HTTP address or a file on disk,
        which Packs → Receivers adds under <strong>Add one by hand</strong> as <strong>A web
        page of readings</strong> or <strong>A file of readings</strong> —
        returns this document:
      </p>
      <div class="code"><code>{
  "channels": [
    { "id": "ulxd-1", "name": "Pack 1", "batteryPercent": 42,
      "batteryMinutes": 95, "rfDbm": -62, "audioLevel": 71,
      "muted": false, "frequencyMhz": 606.5 }
  ]
}</code></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Field</th><th>Meaning</th></tr></thead>
          <tbody>
            <tr><td><code>id</code></td><td>Stable identifier for the channel. Required.</td></tr>
            <tr><td><code>name</code></td><td>What the receiver calls it.</td></tr>
            <tr><td><code>batteryPercent</code></td><td>0–100.</td></tr>
            <tr><td><code>batteryMinutes</code></td><td>Runtime left, if the receiver reports it.</td></tr>
            <tr><td><code>rfDbm</code></td><td>Signal strength, negative dBm.</td></tr>
            <tr><td><code>rfWeak</code></td><td>Whether the receiver itself calls the signal weak. When it is present it replaces the Packs page's own line, <strong>A signal at −75 dBm or less counts as weak.</strong>, for that channel, and it goes with <code>rfDbm</code>.</td></tr>
            <tr><td><code>audioLevel</code></td><td>0–100.</td></tr>
            <tr><td><code>muted</code></td><td>Whether the channel is muted.</td></tr>
            <tr><td><code>warnings</code></td><td>What the receiver itself says is wrong, as a list of <code>{ "text": "audio clipping", "critical": false }</code>. Each is announced once when it appears and kept in the pack's own sheet, opened by pressing its tile on the Packs page; <code>critical</code> marks one that makes the pack unusable until it is dealt with.</td></tr>
            <tr><td><code>frequencyMhz</code></td><td>The frequency it is on.</td></tr>
          </tbody>
        </table>
      </div>
      <p>
        The field names are the contract: a bridge written against a receiver's own API
        only has to emit them. Any field a channel does not report is left out, and the
        Packs page shows nothing for a reading that was never made rather than a zero.
      </p>
    </section>
`
  },

  {
    path: 'reference/troubleshooting.html',
    section: 'Reference',
    title: 'Troubleshooting',
    blurb: 'Symptoms, causes and fixes for Cuerunner, and the known limitations.',
    body: `
    <section class="panel reveal">
      <h1>Troubleshooting</h1>
      <p class="doc-lede">
        Start with the Activity page — the pulse at the foot of the rail — and the line in
        the cue's own panel that begins <em>Last ran at</em>. Between them they usually say
        it outright. A cue whose last run failed says <em>Failed</em> and the reason on its
        row in the running order and in the Show room, and the <strong>Check</strong> lamp
        at the right of the bar counts what needs a look before the show.
      </p>
    </section>

    <section class="panel reveal delay-1">
      <h2>Cues</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Symptom</th><th>Cause and fix</th></tr></thead>
          <tbody>
            <tr>
              <td>GO skips a cue</td>
              <td>It is skipped tonight: its row is dimmed and its name struck through. Open the cue and press the eye at the head of its panel, <strong>Put this cue back in the show</strong>. A whole list can be out as well: press its name, and where its sentence reads <em>It is left out tonight</em>, press those words to put it back.</td>
            </tr>
            <tr>
              <td>An audio cue fires and nothing plays</td>
              <td>The <strong>Check</strong> lamp says which. <em>has no sound file</em>: the cue has not been given one — open the cue and press the file's name in its sentence, <strong>Play …</strong>, to choose it. <em>has lost its file</em>: the file is not where the show says, and <strong>Find it</strong> points the cue at it. A file that is there and is not a format Cuerunner plays is said in the cue's panel: <em>This file cannot be played</em>, with the reason. After a GO the row says <em>Failed</em> and the reason, and the log carries the same reason.</td>
            </tr>
            <tr>
              <td>An audio cue is silent after moving files</td>
              <td>Its file has moved. The <strong>Check</strong> lamp at the right of the bar says the cue <em>has lost its file</em>; press <strong>Find it</strong> beside that line, and see <a href="./formats.html#workspace">the show file</a>.</td>
            </tr>
            <tr>
              <td>The running order differs from the file you saved</td>
              <td>The file's cue grouping was damaged — children scattered, a cue naming a group that is not in the file, or groups inside each other — and was repaired as the show opened. A note at the top of the window says how many repairs were made, and <strong>See what changed</strong> lists them. The file on disk is unchanged until you save, which writes the repaired grouping.</td>
            </tr>
            <tr>
              <td>Everything goes quiet at once and the rows say <em>Failed: audio device lost</em></td>
              <td>The sound device went away mid-show — unplugged, taken by another program in exclusive mode, or a driver that stopped calling. The engine released the cues it was playing and said so in a short line beside <strong>Pause</strong> on the transport, in an alarm on the Activity page and in the log. The Sound sheet — press the meter beside <strong>Stop</strong> — shows the device and what the engine says of it, and is where another interface is chosen. When the device is back, <strong>Try again</strong> there, or <strong>Open the device again</strong> under <em>Chasing a crackle or a delay?</em>, sends the show's settings again and the engine reopens it: the sheet updates at once, and the failure text clears. The alarm the loss raised is not the engine's to take down — it stands on the Activity page until it is dismissed there.</td>
            </tr>
            <tr>
              <td>A live input's row says <em>Failed: audio device lost</em> while everything else plays</td>
              <td>The microphone or interface it was taken from went away. Only the live inputs on it stopped, and the alarm on the Activity page names it. Plug it back in and fire the cue again: a live input is opened by its own GO, so nothing in the Sound sheet has to be pressed. Fired while the input is still away, the cue fails and says there is no input of that name. A cue on <strong>the usual input</strong> may move to another input on the computer instead of stopping, where the computer's sound system does that.</td>
            </tr>
            <tr>
              <td>The timecode clock says <em>LTC: no input named</em> … <em>trying again</em></td>
              <td>The sound input the LTC arrives on has gone, and the alarm on the Activity page names it. The rest of the show plays on. Cuerunner asks for the input again every two seconds, so plug it back in and nothing has to be pressed: the Activity page says the input is back, and the clock locks when the timecode is heard. On <strong>the usual sound input</strong>, the clock may move to another input on the computer instead, where the computer's sound system does that; choose the input by name to keep it from moving.</td>
            </tr>
            <tr>
              <td>The show plays out of the wrong outputs after it is opened on another machine</td>
              <td>The show names an output device this machine does not have. The engine refuses it and stays on the device it already had open, and the <strong>Check</strong> lamp says <em>The sound card refused</em> with the engine's reason. Press <strong>Open Sound</strong> beside that line, or the meter beside <strong>Stop</strong>, and choose this machine's device in the Sound sheet; <strong>Use the usual output</strong> there goes back to the computer's own. Where one of the show's named outputs is on a device that is absent, a note at the top of the window says it <em>is playing through</em> the main one <em>instead</em>, with the same <strong>Open Sound</strong>.</td>
            </tr>
            <tr>
              <td>A list of inputs or output devices comes up empty, or says <em>This computer's audio system failed while listing</em> them</td>
              <td>The computer's sound driver faulted or hung while it was asked what it has. Cuerunner asks in a process of its own, never in the engine that plays the show, so the show keeps playing and nothing restarts: only the list is missing. A live input's chooser says so in amber under <strong>the usual input</strong>, which can still be chosen. It has been seen on Linux machines without PipeWire or PulseAudio, where alsa-lib's own device probe can crash. A list that hangs is given up after 20 seconds.</td>
            </tr>
            <tr>
              <td>No audio cue plays, and the <strong>Check</strong> lamp says <em>The sound engine is not answering</em></td>
              <td>The engine process did not start, or has stopped. Waits and the cues that do not make sound still run. The Sound sheet — press the meter beside <strong>Stop</strong> — says the same, and <strong>Try again</strong> there starts it again; the history on the Activity page has the engine's own reason.</td>
            </tr>
            <tr>
              <td>A MIDI cue does nothing</td>
              <td>No port: the cue names none and the show has no default output, or the interface is gone. The default is the sentence <strong>MIDI cues are sent on …</strong> in Settings → MIDI, and the Activity page reports an interface that disappeared.</td>
            </tr>
            <tr>
              <td>A Stop or Fade cue does nothing</td>
              <td>A cue it was aimed at has been deleted. Its sentence names <em>a cue that is gone</em>, the <strong>Check</strong> lamp lists the cue as one that <em>stops nothing</em> or <em>fades nothing</em>, and a Stop or Fade cue fired like that says <em>Failed</em> with how many were gone. Press the words in the sentence and choose another.</td>
            </tr>
            <tr>
              <td>A show control cue does nothing</td>
              <td>The show's desk does not take MIDI — the cue's panel says so — or the device ID does not match the console. 127 reaches everything.</td>
            </tr>
            <tr>
              <td>A network cue fails with "Failed to fetch"</td>
              <td>Nothing answered at that address: wrong host or port, or the target is not running. The line in the cue's panel that begins <em>Last ran at</em> ends with the exact error.</td>
            </tr>
            <tr>
              <td>A network cue succeeds but the show stalls</td>
              <td>The cue holds the show until the server answers. Shorten how long it waits — add <strong>How long to wait for an answer</strong> to the cue, and its sentence gains <em>giving up after …</em> with the time to press — or put it in a group that runs the things inside <em>together, each at its own time</em>.</td>
            </tr>
            <tr>
              <td>A script cue never finishes</td>
              <td>Its timeout is 0, which waits for ever: the cue's sentence reads <em>for as long as it takes</em>. Press those words and set one, or check what the script is waiting on in the history on the Activity page.</td>
            </tr>
            <tr>
              <td>A video, image or text cue fails with <em>the show has no screen</em></td>
              <td>The show has no screen, or the cue names one that was removed (the message then reads <em>the screen this cue names is not in the show</em>). With none, the cue's sentence reads <em>a screen to add</em>: press it, and <strong>Add a screen</strong> on the Screens page. With one removed it reads <em>a screen that is gone</em>: press it and choose another.</td>
            </tr>
            <tr>
              <td>A screen's card on the Screens page carries a warning</td>
              <td><em>… is not connected, so it is in a window for now</em>: the display it was placed on is not connected, so it opened as a window. Plug the display in and it moves back; or choose another on its card. <em>Its window was closed.</em> has <strong>Open it again</strong> beside it. A warning naming a camera means that camera is not connected (or another program has it); <em>Its mask could not be read, so it is drawn without one.</em> means the mask's file could not be read.</td>
            </tr>
            <tr>
              <td>A display goes dark or the computer locks itself, though nobody touched it</td>
              <td>Cuerunner asks the computer to keep its displays lit for as long as it is open. A lock set by an organisation's policy, a closed lid, the power button and a projector's own sleep timer are out of its reach: turn those off for the show, in the system's settings or the projector's menu.</td>
            </tr>
            <tr>
              <td>The camera list says <em>Open a screen to see this computer’s cameras</em></td>
              <td>Only a screen's window may open a camera, so the list comes from one. Add or open a screen on the Screens page. On a Mac, allow Cuerunner under Camera in the Mac's Privacy &amp; Security settings.</td>
            </tr>
            <tr>
              <td>A camera cue fails with <em>RTSP streams are not supported</em></td>
              <td>Cuerunner reads HTTP video, HLS and MJPEG. Most IP cameras serve one of them too: use that address.</td>
            </tr>
            <tr>
              <td>A video plays with no sound</td>
              <td>The file has no sound track (the cue's panel says <em>This video has no sound of its own, so only its picture plays.</em>), or — a WebM or MKV on Windows — the computer has no decoder for its sound. The picture still plays; convert the file to MP4 for sound everywhere.</td>
            </tr>
            <tr>
              <td>A trigger does not fire the cue</td>
              <td>The input is off, the cue is skipped tonight, the address does not match exactly, or a second message arrived inside the time in <strong>GO ignores a second press within 0.3s</strong> on the Settings page. An input that is off is said under the trigger in the cue's panel — <em>OSC is not being listened for.</em> with <strong>Turn it on</strong>, <em>MIDI is not being listened for.</em> with <strong>Choose an input</strong> — and is switched on in Settings → Remote control, or for MIDI in Settings → MIDI. The history on the Activity page, set to show <strong>what came in</strong>, lists what actually arrived.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-1">
      <h2>The window</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Symptom</th><th>Cause and fix</th></tr></thead>
          <tbody>
            <tr>
              <td>A note at the top of the window says it <em>stopped at 21:14 and started again</em></td>
              <td>The window crashed and was started again. That closed the show: the saved file is untouched, and work not yet saved is offered back by a second note, <em>Unsaved work on “…” was kept</em>, with <strong>Bring it back</strong>. The engine is in another process, and as the window went it silenced what was playing, because nothing was left that could stop it. The note carries the reason in brackets, <strong>Report this</strong> on it opens the problem report, and the log has the rest.</td>
            </tr>
            <tr>
              <td>The window shows only <em>Cuerunner hit an error it could not recover from</em></td>
              <td>The window could not draw itself. The file on disk is untouched. <strong>Reload Cuerunner</strong> starts the window again, and work the autosave caught is offered back once it is up; anything since the last autosave is gone.</td>
            </tr>
            <tr>
              <td>Cuerunner quit unexpectedly on a Mac</td>
              <td>Open it again: it comes straight back to its window, where the window last was. macOS's "reopen windows?" alert, which would hold the launch until someone clicks it, is turned off for Cuerunner. The crash dump is listed in the problem report: File → Report a problem…, in the File menu behind the mark at the top left of the bar.</td>
            </tr>
            <tr>
              <td>The Packs page shows no readings</td>
              <td>No receiver, or the receiver is unreachable — Packs → Receivers lists each one and says how it stands. With none, the page reads <em>No packs yet</em> and offers <strong>Look for receivers</strong>; <em>No receivers answered.</em> means none is on the same network as this computer. <strong>Try with a pretend rack</strong> proves the page works.</td>
            </tr>
            <tr>
              <td>Where are the error messages?</td>
              <td>The history at the foot of the Activity page, which can be set to show <strong>problems</strong> only, and the line in the cue's panel that begins <em>Last ran at</em>. Alarms are listed at the top of the Activity page until they are dismissed. What stands in the way of the show is counted by the <strong>Check</strong> lamp at the right of the bar in every room, and the sound engine's own remarks are a short line beside <strong>Pause</strong>.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel reveal delay-2" id="limitations">
      <h2>Known limitations</h2>
      <ul class="tight-list">
        <li>Video plays what Chromium decodes (H.264, VP8, VP9, AV1 and the rest); ProRes and other professional codecs need converting first. On Windows a WebM's or MKV's sound needs the system's own decoder for it, and plays silent where there is none.</li>
        <li>One crossfade at a time per output: a second that starts while one is running lands the first at once. Blend modes other than normal are not offered.</li>
        <li>No cue-level audio effects beyond level, pan, rate and fades.</li>
        <li>ASIO® runs a single driver at a time and at most 32 channels: a rig that needs two interfaces on two ASIO drivers at once is not covered.</li>
        <li>Remote control hears OSC over UDP only.</li>
        <li>The channel ceiling a desk model states is the number the console publishes rather than a measurement: a show with more channels than the selected model takes is told so at the foot of the Mics page, with the number — <em>An SQ has 48 inputs, so the last 2 mics are past its end.</em> — and every channel is sent as it always was. Only the number in <strong>Mics take the first … inputs on the desk</strong> stops at the ceiling, and a show already larger than it keeps its own whole range there rather than being trimmed back to it.</li>
        <li>An SQ's membership is written over the desk's own control service — TCP 51326 outbound, with a keepalive datagram to the desk's UDP 51324 — a protocol Allen &amp; Heath publish nothing about, spoken here from frames measured off an SQ-6 on firmware 1.6.1. The desk's own answer to a membership has never been read, so nothing here says a desk has accepted one: what a recall leaves out is worked out against what Cuerunner last sent, not against the desk. The channel mutes ride the MIDI service beside it, on 51325. The session leaves by the desk's own door when the show stops, and one the desk loses without that goodbye leaves it mute until it is reset — said in the log, on the <strong>Sound desk</strong> line under <strong>Connected</strong> on the Activity page and in an alarm there, which is why a lost session is not dialled again in a loop.</li>
        <li>The built-in DMX engine handles 64 universes and 2048 fixtures with tracking, Magic Sheets, groups, effects, Open Fixture Library and GDTF import (a GDTF fixture split over several DMX breaks is refused rather than patched as one), and no pixel-matrix fixtures. First-party ETC Eos integration speaks Eos OSC over TCP SLIP, TCP OSC 1.0 and UDP for live patch sync, CSV patch import, Magic Sheet control tiles, Eos cues and triggers, and the command line; both the DMX packets and the Eos protocol are verified against local listeners and the Eos simulator peer in the test suite rather than against a physical rig in CI. What a Light cue's panel says <em>carries on from earlier cues</em> is read from the Light cues in list order and does not account for what a Stop or Fade cue does at show time.</li>
        <li>A redundant pair both send their lights when both have outputs: the standby's levels are not the live machine's, and receivers merging two sources at one priority take the higher of each slot. Give the standby no outputs, or a lower sACN priority.</li>
        <li>The tablet view is read-only by design.</li>
        <li>Cuerunner is distributed outside the app stores, and the release notes say whether a build is signed: Windows warns when an unsigned installer is run, and macOS warns about an unidentified developer at first launch — Gatekeeper refuses such an app on a machine that has not seen it. Each release publishes its digests twice: a <code>SHA256SUMS</code> beside the assets on its release page, naming the files that page carries, and <code>latest/SHA256SUMS</code> on the download host, naming the files the cards link.</li>
        <li>The Linux AppImage is experimental: MIDI needs ALSA development headers present when dependencies are installed.</li>
      </ul>
      <p class="asio-mark"><img src="../assets/asio-compatible.svg" alt="ASIO Compatible" /> ASIO is a registered trademark of Steinberg Media Technologies GmbH.</p>
    </section>
`
  }
]

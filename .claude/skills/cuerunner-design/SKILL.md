---
name: cuerunner-design
description: The design system of Cuerunner's window (show control for live performance, Electron + React). Use before changing anything an operator sees or presses in `src/renderer/src/ui/`, and when making a mock, a page or an asset that has to look and read like the app. Holds the two rooms and their `--rd-*` tokens, the type, the window's language (presses, sentences with pressed words, lines and offers, Instruments, sheets, the rail, the Check lamp), the copy rules, the naming, and how a change is verified.
user-invocable: true
---

Read `README.md` in this folder first: it is the authority on how the window looks, reads and is checked.

- Working on the app: the values are in `src/renderer/src/ui/shell.css` and the parts are in `src/renderer/src/ui/`. Use those, follow the rules in `README.md`, and finish with its "Verifying a change" section. A change that has not been looked at in a screenshot has not been checked.
- Making something outside the app (a mock, a slide, a page): copy `colors_and_type.css` out and build on it. `preview/rooms.html` and `preview/language.html` show the tokens and the parts in both rooms; they read the app's own stylesheets, so open them from the repository.
- Invoked with nothing else said: ask what is to be designed or changed, then work as the window's designer, in code or in static HTML as the job needs.

# Keys and the browser

The game runs in a browser tab, and the browser owns some key chords. A page
can only take a chord with `preventDefault()` on `keydown`, and browsers
refuse that for a few of them. This lists what the remake binds that touches a
browser shortcut. It is written from what browsers are known to do; it has not
been checked in every browser, so check a new binding yourself (see below).

## Cannot be taken (the browser keeps them)

| Chord                                | Browser                                        | Remake use                                                       | Effect                                                                              |
| ------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Ctrl+1..9                            | Switches to tab N                              | Battle: assign group N                                           | The tab switches instead of assigning the group (Ctrl+0 is zoom reset, preventable) |
| Ctrl+N, Ctrl+T, Ctrl+W, Ctrl+Shift+N | New window, new tab, close tab, private window | Battle: Ctrl+T selects catapults, Ctrl+N cannons (`SELECT_KEYS`) | A new tab or window opens instead of the selection                                  |
| Ctrl+Tab, Ctrl+PgUp/PgDn             | Switch tab                                     | -                                                                | Not bound; keep it so                                                               |

Open: the original has these chords, so the remake keeps them; an alternative
binding for the browser would be a difference to add to `DIFFERENCES.md`.

## Can be taken with `preventDefault()`

F1 (help), F5 (reload), F3 (find next), Ctrl+F, Ctrl+H (history), Ctrl+S,
Ctrl+P, Ctrl+L, Ctrl+A, Ctrl+V, Ctrl+F2..F8, Ctrl+arrows, Ctrl+Backspace, Tab,
Space, PgUp/PgDn, Home/End, F12 (the remake takes it in a production build; a
dev build leaves it to the developer tools).

Some are prompts of the browser itself (F7 caret browsing in Firefox and
Edge, F6 address bar, F10 menu bar, F11 full screen) and may act whatever the
page does.

## When you add a key binding

1. Look the chord up here and in the browser's own shortcut list (Chrome,
   Firefox, Safari/Edge where they differ).
2. If it can be taken, `preventDefault()` it only while the game acts on it,
   and test it in a real browser, not only in jsdom.
3. If it cannot be taken, say so in this file and in `DIFFERENCES.md`, and
   pick an additional binding where the original's key is lost.

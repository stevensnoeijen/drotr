# Keys and the browser

The game runs in a browser tab, and the browser owns some key chords. A page
can only take a chord with `preventDefault()` on `keydown`, and browsers
refuse that for a few of them. This lists what the remake binds that touches a
browser shortcut. It is written from what browsers are known to do; it has not
been checked in every browser, so check a new binding yourself (see below).

## Checked in Chrome

Real key presses (X11 XTEST into a headed Google Chrome, a page that calls
`preventDefault()` on every `keydown`), not synthetic events. Only Chrome on
Linux was checked; Firefox, Safari and other systems are not.

**The page never sees these; the browser acts on them:**

| Chord    | Browser    | Remake use                     | Effect                      |
| -------- | ---------- | ------------------------------ | --------------------------- |
| Ctrl+T   | New tab    | Battle: select catapults       | A tab opens (seen)          |
| Ctrl+N   | New window | Battle: select cannons         | A window opens (seen)       |
| Ctrl+W   | Close tab  | - (not bound)                  | Tab closed (seen)           |
| Ctrl+F4  | Close tab  | Battle: save camera position 4 | Tab closes (seen)           |
| Ctrl+Tab | Next tab   | -                              | Not delivered; keep unbound |

Ctrl+Shift+N (private window) also took the window away from the test; the
other browser-reserved chords (Ctrl+Shift+T/W) are assumed the same.

**Delivered and `preventDefault()` held, so the game can use them:** F1, F3,
F5, F6, F7, F9, F10, F11, H, Ctrl+H, Ctrl+A, Ctrl+S, Ctrl+V, Ctrl+F,
Ctrl+P, Ctrl+L, Ctrl+K, Ctrl+J, Ctrl+0..9, Ctrl+F2, Ctrl+F3, Ctrl+Left,
Ctrl+Backspace, Tab, Space, PgUp/PgDn, Home/End, Esc. Ctrl+1..9 reached the
page in a window with two tabs and did not switch tab. The reaching of a key
does not prove the browser's own action is suppressed for each of these; an
action that happens outside the page (Ctrl+S's save dialog, F11 full screen)
was not looked at.

Not checked: Ctrl+F5..F8 (the test window closed on Ctrl+F4 first),
Ctrl+Shift chords, Alt chords, and any other browser.

Open: the original has the Ctrl+T, Ctrl+N and Ctrl+F4 chords, so the remake
keeps them; an alternative binding would be a difference to add to
`DIFFERENCES.md`.

## When you add a key binding

1. Look the chord up here and in the browser's own shortcut list (Chrome,
   Firefox, Safari/Edge where they differ).
2. If it can be taken, `preventDefault()` it only while the game acts on it,
   and test it in a real browser, not only in jsdom.
3. If it cannot be taken, say so in this file and in `DIFFERENCES.md`, and
   pick an additional binding where the original's key is lost.

## Mouse chords

Shift + right-click (battle: queue an order) is not a browser shortcut, and
Chrome delivers it to the page like a plain right-click. Firefox always opens
its context menu on Shift + right-click, whatever the page does; the order is
still given, since it comes from `pointerdown`, but the menu shows on top. Not
checked in a real browser yet.

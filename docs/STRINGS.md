# Game strings and translations

The game's text (event messages, council tooltips, help screens, credits,
battle labels, the soldiers' barks) comes from the original CD, not from the
source. `npm run strings` extracts it from `DRACULA.EXE`, for every language
edition there is a CD of, and the game shows it through
[i18next](https://www.i18next.com/) in the language the player picks.

| File                             | What it is                                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `scripts/extract-strings/`       | the extractor                                                                                                  |
| `assets/strings/<lang>.raw.json` | every string of one edition's executable, with where it is and its group (provenance, and for diffing two CDs) |
| `src/game/i18n/<lang>.json`      | the runtime catalog: the strings the game uses, under stable keys that are the same in every language          |
| `src/game/i18n/index.ts`         | the i18next setup, `t()`, `?lang=`                                                                             |

Both JSON files are generated and committed. Don't edit them by hand; change
the extractor (or its spec and overrides, below) and run it again.

## Where the text is

All in-game text is NUL-terminated 8-bit text (Windows-1252 in the English
and Dutch editions) in the `.data` section of `DRACULA.EXE`. Nothing is
compressed. The `.rsrc` section holds only the icon in both editions.
`README.TXT` and the voice-overs in `AUDIO/` are separate files and out of
scope.

Messages that name a county or a number are stored as fragments the game
splices together at runtime: each message has its own drawing code that puts
every fragment, name and number at a fixed place on the scroll (see
[`CAMPAIGN_RULES.md`](./CAMPAIGN_RULES.md#event-messages-fun_00433de7-fun_004333ae-fun_0042713f)).
A county is spliced in from a list of all twelve
names stored right where the name goes ("The storehouses of", Braila, Brasov,
..., Ostrov, "have been ravaged by fire."), so those lists repeat dozens of
times. The county names in those texts differ from the map file names: TIRGO
is "Tirgoviste", CUERTA "Cuerta" (and "Cuerta de Arges" in the council's map
tooltip).

## How the extractor works

1. **Find the strings** (`exe-strings.ts`). The PE section table gives
   `.data`; no file offsets are hard-coded, because they shift between
   builds. Scanning `.data` for printable runs also finds integers and
   pointers that happen to look like text, so a run counts only when
   something points at its first byte: an instruction that passes the address
   as an immediate (`push imm32`, `mov reg, imm32`, `mov [mem], imm32`), or a
   pointer table in `.data` (the credits and the help screens). Each string
   keeps its file offset, VA and what points at it. `.rsrc` string tables
   (`RT_STRING`) are read too (`resource-strings.ts`).
2. **Line up a translation with English** (`align.ts`). Both editions are
   built from the same source, so their strings come in the same order.
   Strings that are the same in both (file names, cheat codes, debug lines,
   county names) are anchors; strings repeated in exactly the same places
   (message titles like "Disaster!" / "Een ramp!") pin the rest; between
   anchors, stretches with as many strings on both sides pair up one to one.
   Where a translator split a line in two, the stretch stays unpaired.
3. **Group** (`groups.ts`): `runtime`, `ai-debug`, `easter-egg`, `cheats`,
   `credits`, `help-battle`, `help-council`, `paths`, `system`, `events`,
   `council`, `battle`, `barks`, `other`. English is grouped by the string each
   stretch starts with, another edition through its alignment; paths, help
   screens (lines between `---=== ... ===---` headings) and credits are
   recognised by their shape in any edition.
4. **Build the catalog** (`catalog.ts`). Every key the game reads is defined
   once in `catalog-spec.ts`, as a template over the English fragments:

   ```ts
   'events.storehouseFire': {
     title: 'Disaster!',
     text: "The storehouses of|{{county}}\nhave been ravaged by fire.\nWe've lost|{{count}}|sacks of our\ngrain!",
   },
   ```

   `|` separates fragments on one line (joined with a space, or none before
   punctuation), a line break starts a new line of the message scroll, and
   `{{name}}` is a value the game fills in (`county`, `county2`, `county3`,
   `count`, `gold`, `building`). Every fragment must be in the executable,
   within one message's stretch, or the extractor fails. This template
   becomes `"The storehouses of {{county}}\nhave been ravaged by fire.\nWe've
lost {{count}} sacks of our\ngrain!"`.

   For another edition, each fragment is replaced by its aligned counterpart,
   keeping the lines and values. That is only done when it is safe: every
   fragment is paired, and every value is a county whose name list sits right
   between the same fragments in that edition. A number can move within a
   translated sentence ("we've lost 7 sacks" / "we hebben 7 zakken"), so a
   template with a number is never derived. Those keys, and messages the
   translator split differently, come from the edition's **overrides**
   (`overrides/<lang>.ts`), written in the same template language over that
   edition's own fragments, which the extractor also checks are in its
   executable. An override of `null` marks text the edition doesn't have; the
   game then shows the English text for that key.

   The county names (`counties.*`), help screens (`help.battle.*`,
   `help.council.*`) and credits (`credits.text`) need no spec: they're found
   by their shape.

### Catalog keys

| Keys                               | Text                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `counties.<map id>`                | county names as the messages spell them                                                                          |
| `buildings.*`                      | bridge, tower, fortification, stronghold                                                                         |
| `events.<name>.title` / `.text`    | all 41 campaign messages in the executable, including the ones the remake doesn't fire yet                       |
| `council.*`                        | council titles, tab, training, constructions, information, administration, map and resource tooltips             |
| `battle.orders.*`, `battle.mind.*` | battle panel orders and mind states                                                                              |
| `barks.*`                          | what soldiers shout                                                                                              |
| `help.battle.*`, `help.council.*`  | the F1 help screens, one string per section, with the table's blank lines (those before the next heading end it) |
| `credits.text`                     | the credits lines                                                                                                |

## Running it

```sh
npm run strings                 # English CD plus every .cd-<lang>/ next to it
npm run strings -- --lang nl    # only the Dutch edition (English is still read)
npm run strings -- --lang de --cd /media/cdrom --encoding windows-1252
```

- The English CD is `.cd-en/` (or `.cd/`), or `DRACULA_CD_DIR`. It's always
  needed: every other edition is lined up against it.
- Another edition is `.cd-<ISO 639-1 code>/` (see [`ASSETS.md`](./ASSETS.md)),
  or any folder given with `--cd`. Its language is the folder's code, or
  `--lang`. Only real folders are found automatically; for a symlinked CD
  folder, pass `--lang`.
- `--encoding` takes any [TextDecoder label](https://encoding.spec.whatwg.org/#names-and-labels):
  `windows-1252` (the default, Western Europe), `windows-1250` (Central
  Europe, e.g. a Czech or Romanian edition), `windows-1251` (Cyrillic).

The extractor prints, per edition, how many keys came from the spec, from
overrides and by shape, and which keys have no text. A golden test
(`scripts/extract-strings/golden.spec.ts`) re-extracts every CD present and
fails when the committed files differ from it. It's skipped without the CDs,
so it only runs locally where they are (CI has no CDs).

## In the game

- `src/game/i18n/index.ts` initialises i18next with English bundled, so `t()`
  works as soon as it's imported, also outside React (the campaign logic and
  the Pixi battle). Other catalogs are lazy-loaded with
  `i18next-resources-to-backend` when their language is chosen.
- The language comes from `?lang=<code>` on the page URL, otherwise from the
  player's last pick on the main menu (the "English | Nederlands" switch under
  the menu art, which is remembered), otherwise English.
- The same pick chooses the localized assets that `npm run assets` builds per
  CD (see [`ASSETS.md`](./ASSETS.md)): the art with text in it (menu labels,
  panels), the voices and the intro. Switching the language reloads the art
  and drops the cached voices; an asset a language has no copy of stays
  English.
- `fallbackLng` is `en`, so a key a catalog lacks shows its English text.
- `CustomTypeOptions` (`src/game/i18n/i18next.d.ts`) types `t()` by the
  English catalog, so an unknown key fails `npm run typecheck`.
- Numbers are passed as `count` where it makes sense, so a hand-made catalog
  can add i18next plural forms (`text_one`, `text_other`); the original has
  none ("1 men died").

Messages are turned into text when they happen and are saved that way, so
switching the language doesn't re-translate the messages already in the
council's queue or in a save game.

Text the remake wrote itself (move orders, the information panel's summary,
battle results, the remake's own dialogs) isn't in the executable and stays
English. The battle panel's order and mind-state labels are in the catalog
(`battle.*`) but the panel doesn't read them yet.

## Adding a language

**From another CD.** Copy the disc to `.cd-<code>/`, run `npm run assets`
for its art and voices (see [`ASSETS.md`](./ASSETS.md)), and run
`npm run strings -- --lang <code>` (with `--encoding` if it isn't Western
European). The report lists the keys the alignment couldn't fill in. For each
one you want, add a template to `scripts/extract-strings/overrides/<code>.ts`
over that edition's fragments (look them up in
`assets/strings/<code>.raw.json`, in the `events` and `council` groups next to
the English ones they line up with, the `en` field), register it in
`OVERRIDES` in `cli.ts`, and run the extractor again. Then extend the golden
test so CI keeps it in step.

**By hand.** Copy `src/game/i18n/en.json` to `src/game/i18n/<code>.json` and
translate the values, keeping the keys and the `{{values}}`. Keys you leave
out fall back to English.

Either way, that's all: every catalog in `src/game/i18n/` is picked up by
`import.meta.glob`, appears in the main menu's language switch under its own
name, and can be chosen with `?lang=<code>`.

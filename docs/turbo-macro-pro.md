# Turbo Macro Pro bookshelf reference

The fixed manual ID **`turbo-macro-pro`** covers the native C64 editor and
assembler, with shared TMPx syntax and explicit native-version limits.
It is independent of the program disk; adding a book does not load or
change anything on the running C64.

## Publisher sources

The [STYLE documentation contents][contents] links these four sections:

1. [Native C64 overview][overview]: versions, entry/re-entry, and memory.
2. [Native editor reference][editor]: commands, source files, assembly,
   execution, search, and block editing.
3. [Portability considerations][portability]: native TMP restrictions.
4. [Shared TMP/TMPx syntax][syntax]: expressions, directives, and macros.

The local book puts portability before shared syntax. TMPx is a host-side
cross-assembler with a syntax superset; its command-line tools are not
resident capabilities. Native TMP v1.x has 40-character source lines and
15-character labels, does not recognize TMPx bastext tokens, and lacks
several directives described in the shared section. Do not assume REU,
dual-machine, or DTV/PTV features are present on a plain C64.

## Local asset and conversion

Install the curated UTF-8 text at:

```text
assets/bookshelf/turbo-macro-pro.txt
```

With `--manual-dir DIR`, use `DIR/turbo-macro-pro.txt`. The shelf reads only
this fixed filename, not HTML or URLs. A missing file appears unavailable;
normal regular-file, size, search, and excerpt limits still apply.

The local installation retains only the curated text, with source links
and conversion caveats in its preface. Temporary HTML snapshots, conversion
script, and Python cache were removed after verification; no duplicate
runtime manual tree is needed. The conversion used BeautifulSoup/lxml,
excluded navigation, reflowed prose and table rows, and preserved all 48
preformatted blocks without altering their whitespace.

The publisher uses a custom C64 font for some keys. These substitutions
were verified against the Unicode cmap in the actual font served by the
editor page:

| Publisher code point | Readable replacement |
| --- | --- |
| U+EE00 | `@` |
| U+EE1C | `[POUND SIGN]` |
| U+EE1E | `[UP ARROW]` |
| U+EE1F | `[LEFT ARROW]` |

`[LEFT ARROW]` is the command-prefix key immediately left of `1`, not
cursor-left. Commands use that prefix followed by another key, rather than
requiring a simultaneous chord. The dedicated up-arrow symbol is distinct
from cursor-up, and the pound sign is British currency, not `#`.

The conversion retains apparent publisher inconsistencies, with a curator
warning rather than speculative corrections: the F6 editor row names
CRSR-D while describing the RAM submenu, and the `.binary` section shows
`.include` examples. Consult the program and native portability limits.

The documentation remains publisher material, not covered by this
project's MIT license. It is not bundled or rehosted by the project; review
applicable rights before redistribution or broadcast. No fonts or other
publisher assets are needed at runtime beyond the local text reference.

Reload/restart the resident to pick up the new fixed manual ID. No emulator
restart is needed. A custom story prompt does not need modification.

[contents]: https://turbo.style64.org/docs/table-of-contents
[overview]: https://turbo.style64.org/docs/turbo-macro-pro-overview
[editor]: https://turbo.style64.org/docs/turbo-macro-pro-editor
[portability]: https://turbo.style64.org/docs/portability-considerations-re-syntax
[syntax]: https://turbo.style64.org/docs/turbo-macro-pro-tmpx-syntax

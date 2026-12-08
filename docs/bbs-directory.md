# Commodore BBS bookshelf directory

The fixed bookshelf ID **`bbs-directory`** exposes a local UTF-8 snapshot
of [C64 BBS List](https://www.c64bbslist.com/), credited by the source to
Microtown BBS. It is a reference directory, not a live network checker.
No BBS connections were made to create it.

## Installed snapshot

The December 8, 2026 UTC snapshot contains all four embedded sheet tabs:

| Category | Entries | Sheet gid |
| --- | ---: | --- |
| C64/128 PETSCII BBS list | 69 | 440815239 |
| Non-C64 based PETSCII BBS list | 7 | 2094247960 |
| Amiga BBS list | 14 | 1876072725 |
| Login or connection issues | 16 | 1430063173 |

The 106 entries include an unnamed Amiga listing and issue entries with
missing addresses. They are retained, not silently discarded. The Amiga
tab explicitly says it is incomplete and is not currently being verified.

The website embeds the public Google spreadsheet with ID:

```text
1XxfQqUmxNPmz7wQftwk5Wv0Dbiq1Pq6gQhDzupTpPiE
```

The local book retains source row numbers, sysops, software, addresses,
verification/status text, equipment, and other nonempty notes. Unlabelled
extra columns retain their spreadsheet letters. Entries use short labelled
paragraphs rather than a wide table, making bounded excerpts readable.
Whitespace is normalized and long notes wrapped; source spelling, apparent
address typos, multiple-port notation, missing fields, and warnings are not
silently corrected. Dates without a year remain exactly that: no inferred
year and no claim that a system answers now.

## Location and use

The operator-provisioned asset is:

```text
assets/bookshelf/bbs-directory.txt
```

With `--manual-dir DIR`, install it as `DIR/bbs-directory.txt`. The asset
is Git-ignored and not distributed with the application. This registration
does not download the site automatically or add network tools to the model.

Use the existing bookshelf tools:

1. `list_manuals` to check availability and provenance.
2. `search_manual` with `manual_id: "bbs-directory"` and a BBS name,
   hostname, software name, or status phrase.
3. `read_manual` with the returned line number for surrounding details.

Normal limits apply: 2 MiB per book; up to ten search hits; up to 120 lines
or 12,000 characters per read. Missing files are reported unavailable.
Reload the resident while idle to pick up a new book ID or updated local
text; no C64 reset or restart is needed.

A listing is not permission to dial, create accounts, post, or upload.
Follow the current task's authorization and the live terminal prompts.
A listed address without a port is unspecified, not an invitation to guess.
Amiga entries may require ANSI/ASCII rather than PETSCII. The directory
contains no account credentials; keep those in private configuration.

## Updating and rights

This is a manually curated snapshot, not an automatic refresh service.
For an update, open the source page, follow its embedded spreadsheet, and
extract all four tabs' rendered table cells. Keep categories and status
warnings separate, retain all nonempty fields and source row numbers, and
record a fresh UTC snapshot timestamp and provenance in the text preface.
Review the new text before replacing the local asset, then reload the
resident to clear its bookshelf cache. The existing `fetch-manuals.sh`
script installs only the two Project 64 guides, not this directory.

The listing remains third-party reference material, not covered by this
project's MIT license. Public access is not a redistribution grant. Review
applicable rights before packaging, redistribution, or public broadcast;
no Google scripts, images, fonts, or other website assets are needed at
runtime.

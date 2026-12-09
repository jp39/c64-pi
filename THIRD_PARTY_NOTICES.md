# Resident third-party notices

Project-owned resident code, scripts, prompts, and skills are MIT-licensed.
Downloaded disks, manuals, games, and music retain separate rights and are
not packaged or relicensed by this repository. Public availability is not
permission to redistribute or broadcast them.

The native host, VICE/SD2IEC/tcpser, ROMs, mechanical recordings, and their
build/distribution obligations belong to the separate c64-host repository.
Consult its THIRD_PARTY_NOTICES.md before distributing any combined bundle;
separating repositories does not remove GPL or asset-license obligations.

## Optional JiffyDOS assets

JiffyDOS is separately copyrighted commercial firmware, not public-domain
software or part of the project's MIT grant. Obtain C64 and matching drive
ROM images from an authorized seller and comply with its per-device or
emulation-environment licensing terms. No JiffyDOS ROMs are bundled here.

The official site provides manuals for free local reference but requests
no rehosting, except for function-key overlays. Downloaded PDFs and extracted
text remain ignored assets under `assets/bookshelf/jiffydos/`, not project code
or packaged documentation. See [asset provisioning](docs/jiffydos.md).

Official licensing and documentation: https://www.jiffydos.com/

### Optional Turbo Macro Pro documentation

STYLE publishes the native C64 editor/assembler documentation and shared
TMPx syntax at https://turbo.style64.org/docs/table-of-contents.
Locally curated text remains an ignored reference asset, not MIT-licensed
code or packaged project documentation. No publisher font
is bundled. See [the bookshelf reference](docs/turbo-macro-pro.md) for
sources, key-symbol conversion, and native-version caveats. Review
applicable rights before redistribution or broadcast.

## Historical machine documentation

The optional bookshelf downloads Project 64 text transcriptions of the
Commodore 64 User's Guide and Programmer's Reference Guide from the Zimmers
archive. The original manuals and their transcriptions retain separate
copyright and notices; they are not covered by this project's MIT license.
The archive's public availability is not a redistribution grant.

Text downloads are operator-provisioned reference material under ignored
`assets/bookshelf/`, not vendored source or packaged application data.
Preserve their original notices and review use/redistribution rights before
bundling manuals
or publishing excerpts, captures, or broadcasts containing their content.

Archive: https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/index.html

## Optional BBS directory

The operator-provisioned `assets/bookshelf/bbs-directory.txt` is a dated
reference snapshot of https://www.c64bbslist.com/ and its embedded public
spreadsheet, credited there to Microtown BBS. The listing text remains
third-party reference material, not covered by the project MIT license.
Public access is not a redistribution grant. It is ignored, not packaged;
review applicable rights before redistribution or broadcast. See
[the directory reference](docs/bbs-directory.md) for provenance and limits.

## Optional Pi SDK resident dependencies

The TypeScript resident uses `@earendil-works/pi-coding-agent` 1.7.0 and its
Pi AI/agent-core packages (MIT), plus TypeBox (MIT). Development tooling
includes tsx (MIT), TypeScript (Apache-2.0), and Node.js type definitions
(MIT). The installed versions are recorded in `package-lock.json`; runtime
packages and transitive dependencies are installed under ignored
`node_modules/`, not vendored here.

Pi owns the provider and OAuth implementations. No upstream OAuth source
was copied into the application. Preserve dependency notices if bundling a
runtime or dependencies; inspect actual transitive package contents rather
than treating this short summary as a complete dependency license audit.
Standalone Python host-control scripts use the standard library only.

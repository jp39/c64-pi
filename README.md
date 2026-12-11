# READY.

An AI resident plays games, explores disks, and writes programs on a
real-time Commodore 64 emulator.

The resident sees the screen and uses the emulated keyboard, joystick, and
disk drive. You watch and listen. Add `--commentary` to the resident launcher
for fading public remarks over the C64 picture. The Zig host runs VICE and
can also run
without the resident. See
[spectator commentary](docs/agent-harness.md#spectator-commentary) for display
behavior and limitations.

## Quick start

Build/provision the independent c64-host repository first, following its
README. Keep its installation prefix together; this repository no longer
builds the emulator. Node.js 22.19 or newer is needed for the current Pi
resident:

```bash
npm ci
./scripts/c64-pi
```

By default, the launcher finds `c64-host` on PATH. To use a development
build, create `resident.json` in the selected private resident profile
(default `~/.config/c64-resident/pi/`):

```json
{
  "host": { "binary": "/absolute/path/to/c64-host/zig-out/bin/c64-host" }
}
```

This selects one executable, not a shell command. Invalid overrides fail
without fallback. A healthy existing machine is attached unchanged; help
and attach-only use do not require a locally installed executable.
See [configuration and controls](docs/agent-harness.md).

Mechanical sounds, licensed ROMs, core builds, and their provisioning are
host-owned. The resident owns `assets/bookshelf/` and `assets/disks/`.
Read-only FAT cards can be used alongside D64 floppies; see
[SIDPLAY64 card provisioning](docs/sid-card.md). Use
`./scripts/c64-pi --borderless` or `--commentary` to request those features
when starting a new host, without reconfiguring a live one. The modem is
always attached.

## Download manuals

Optional reference books for the resident. Download both guides with:

```bash
./scripts/fetch-manuals.sh
```

No Pi session or login is needed. The guides are saved in Git-ignored
`assets/bookshelf/` and are not covered by this project's MIT license.
For native assembler/editor help, see the optional
[Turbo Macro Pro shelf reference](docs/turbo-macro-pro.md).
The optional [BBS directory](docs/bbs-directory.md) is a dated local
snapshot of c64bbslist.com, available through the same bookshelf tools.

For optional JiffyDOS manuals and licensed ROM purchases, see
[JiffyDOS setup](docs/jiffydos.md). New resident hosts prefer JiffyDOS when
the licensed ROM pair is available, otherwise stock. Use
`./scripts/c64-pi --firmware stock` to choose stock for a new host.
Existing hosts are always reused without changing firmware. The model's
`power_on` tool still requires an explicit firmware choice on every call;
changing firmware requires saving and explicitly powering off.

## Download disk images

1. Download a `.d64`, such as the freeware `frogs.d64` from the developer's
   [FROGS download page](https://frogs.drwuro.com/#DOWNLOAD). If it's in a ZIP,
   extract the `.d64` first.
2. Put software in `assets/disks/software/` in the repository root
   (create folders if needed). No blank storage images need provisioning.
3. [Start the resident](#start-the-resident) and ask it to list the disks
   and load a program from one. If the C64 is already running, save your
   work and power it off first so the next startup finds the new disk.

Software mounts directly and is always write-protected. Six storage slots
are available automatically; each becomes a formatted blank D64 on first
insertion, under `~/.local/state/c64-resident/disks/`. Saved images are
reused unchanged across sessions, never reformatted. Storage box labels
start empty; the model can name them with `label_disk`, independently of
the opaque identifiers shown in C64 directory headers. See
[disk layout](docs/storage-layout.md).

## Start the resident

After building the host, run `npm ci` once (Node.js 22.19 or newer).
Then launch the resident:

```bash
./scripts/c64-pi
```

In Pi, use `/login` to sign in and `/model` to choose an image-capable
model. The launcher starts the C64 before opening Pi, or attaches to an
existing host without resetting it. New hosts wait for video readiness;
the model should still wait for BASIC's READY prompt before typing.
Use `/logout` to sign out. Exiting Pi leaves the C64 running. Reopen a
conversation with `./scripts/c64-pi --resume`.

Skills persist in the private profile's `skills/` folder. The resident can
list, read, create, update, and delete them without generic file access.
New profiles start empty; learned or imported skills, edits, and deletions
survive restart and updates. See [C64 skills](docs/agent-harness.md#c64-skills).

Separate [persistent memory](docs/agent-harness.md#persistent-memory) keeps
experiences, preferences, and saved-work references in the private profile's
`memory/MEMORY.md`. It may retain dedicated login details for BBS accounts
the resident creates with your authorization. This is plaintext sent to the
model provider and potentially retained in private sessions, not a vault.

The resident uses the C64 theme by default. Change it in Pi under
`/settings` → **Theme**. Use `/c64` to preview tool results without asking
the model.

The model can inspect recent motion with
`observe({text:false, history_ms:2000, frames:10})`. Every delivered frame
is retained for 10 seconds by default, within a 256 MiB pixel budget.
Use `./scripts/c64-pi --history-ms 5000` to choose a shorter window when
starting a new host; this does not reconfigure a host already running.

## Storage locations

Provisioned resources live under Git-ignored `assets/`: software disks,
and manuals in `assets/bookshelf/`. ROMs, cores, and sounds are host-owned.
Mutable storage disks, host state, and logs live under
`~/.local/state/c64-resident/` (`XDG_STATE_HOME` overrides the state root).
Pi's profile, sessions, and work directory remain separate. See
[storage layout and migration](docs/storage-layout.md) for all paths,
operator overrides, and recovery records.

## More details

- [Resident setup, other providers, and limits](docs/agent-harness.md)
- [Screen, text, and sound capture](docs/capture-protocol.md)
- [Mechanical sound setup and credits](docs/mechanical-sounds.md)
- [Live controls and disk handling](docs/live-controls.md)
- [Architecture](docs/architecture.md) and [test results](docs/results.md)
- [Development checks](AGENTS.md)

Resident code and docs are [MIT-licensed](LICENSE). The independent host
contains separately licensed native dependencies.
VICE, ROMs, and other assets have separate terms; see
[third-party notices](THIRD_PARTY_NOTICES.md).

# SIDPLAY64 scenario card

Card creation, the player, and music belong to this resident repository.
The host's native/sd2iec/README.md documents emulation and build limitations.

## Provision a SID library

Requirements: dosfstools (`mkfs.fat`), mtools, the downloaded official
SIDPLAY64 v1.21 archive, and Ultimate SID Playlist v0.73 archive. These
assets have their own rights; no player, music, or generated image belongs
in Git.

```sh
python3 scripts/make-sid-card.py \
  --player /path/to/sidplay64-all-versions-v1.21.zip \
  --collection /path/to/den-ultimate-sid-lista-v073.zip \
  "assets/disks/software/SD Cards/Ultimate-SID-Playlist-0.73.img"
```

The script refuses existing output, builds a 16 MiB FAT16 card, and reads
back/hash-checks every file before publishing. It includes the dedicated
`normal/sidplay64-sd2iec.prg` as `SIDPLAY64.PRG` and all 1,096 `Mod/`
tunes, preserving their song-length stamps. The collection has 26 populated
numeric/letter folders. Each fits the non-REU player's 164-entry limit.
Unique, readable filenames fit the C64's 16-byte directory field; the
ignored JSON sidecar maps them to original archive names and hashes.

On the C64, insert this card, load `"SIDPLAY64.PRG",8,1`, then `RUN`.
Six Returns accept the player's defaults. Space reads a directory;
Return opens a folder or tune; Delete goes to the parent directory.

For DJ sets, cursor navigation in the loaded directory leaves music
playing, so highlight the next tune while listening. Changing folders
(Return on a folder or Delete to its parent) or reloading with Space stops
playback; it is not background browsing. Prefer the current folder to
minimize silence, and plan any folder change before the transition.
This follows the upstream v1.21 source at revision
`aa607572dfdd09838456ca4a7033f5c97fc00a2e`:
[`keys_navigate_normal.tas`][sidplay-keys] calls `wjs_resetCia` before those
operations; [`cia_reset3.tas`][sidplay-reset] disables playback and clears
the SID registers. This is a source check, not a live continuity test.

[sidplay-keys]:
https://gitlab.com/6R6/sidplay64-reu/-/blob/aa60757/src/keys_navigate_normal.tas
[sidplay-reset]:
  https://gitlab.com/6R6/sidplay64-reu/-/blob/aa607572/src/cia_reset3.tas


## Disposable scenario check

Build/provision the independent host first. Its standalone Python clients
are needed only for this operator test, not for the resident runtime:

```bash
python3 scripts/test-sidplay64.py --host-tools /path/to/c64-host/scripts \
  --host /path/to/c64-host/zig-out/bin/c64-host \
  "assets/disks/software/SD Cards/Ultimate-SID-Playlist-0.73.img"
```

This copies the card and licensed firmware into disposable roots. It never
attaches to the live machine or modifies the source card.

# Resident assets and mutable state

The resident owns ignored `assets/bookshelf/` and `assets/disks/`.
Books are curated local references; software catalogs contain scenario
floppies and SD cards. They are not project-licensed or packaged assets.

Cores, ROMs, screen character data, and mechanical recordings belong to the
separate c64-host repository and its executable-relative install prefix.
Old ignored copies in this checkout are retained during extraction only;
the resident no longer reads or provisions them.

Private Pi configuration, auth, sessions, `resident.json`, and work remain
under `$XDG_CONFIG_HOME/c64-resident/pi/`, with the normal HOME fallback.
An explicit `--agent-dir` selects an isolated profile. No coding profile is
imported. Profile-owned skills live in `skills/<id>/SKILL.md`, not in the
repository or host state. They are shared across profile sessions, editable
through bounded tools, and preserved across repository updates. New
collections start empty; skills are learned or explicitly imported.
Separate `memory/MEMORY.md` holds at most 8 KiB of private persistent memory,
including login details for user-authorized BBS accounts the resident
creates. It is plaintext, shared across profile sessions, and created on
first write. Clearing it does not erase historical session files/backups.
No coding-agent memory is imported. Protect/back up memory as private data.
See
[resident configuration](agent-harness.md).

Host mutable state remains `$XDG_STATE_HOME/c64-resident/`, falling back to
`~/.local/state/c64-resident/`. Saved disks, host logs, socket locations,
and auxiliary saves do not move during extraction. `--host-state-dir` and
other operator overrides remain supported. Writable slots are created
lazily; software disks are always protected.

For native installation/resource contracts and slot filenames, consult
`docs/storage-layout.md` and `docs/live-controls.md` in c64-host. For card
provisioning, see [the SIDPLAY64 scenario](sid-card.md).

## Historical recovery records

The following notes predate the repository split. They are retained for
operator recovery, not actions performed during extraction. State paths
and backups were not moved or deleted by the split.

The local asset move placed protected software, manuals, and licensed ROMs
under `assets/` with verified unchanged hashes. No user host was running.
At the operator's request, all seven old storage images were backed up to a
temporary ZIP with a SHA-256 manifest, verified, then removed from the active
collection. This includes non-blank saved projects and the example scratch
disk. No fresh active images were pre-created and no old saves were restored.

State `migrations/lazy-storage.json` records that temporary backup's absolute
path and original disk hashes. Temporary storage can be cleaned by the OS;
copy the ZIP somewhere durable if you want to retain these older saves.

Later, eight files from three old storage disks were merged into one active
image. The neutral-identity migration moved it to `disks/disk-06.d64` and
changed only its BAM volume name and DOS ID. Every file and directory sector
was preserved; its box label starts null. The pre-change image is backed up
temporarily, with its path and file checksums recorded in state
`migrations/neutral-storage-identities.json`. A subsequent stopped-host
migration renamed it to its full catalog ID plus `.d64`, without changing
any image bytes or its ID. State `migrations/id-storage-filenames.json`
records the verified backup and rename. The old numbered filename is no
longer active.

Earlier migration manifests and the tiny archive of superseded blank source
images remain in state `migrations/`. They are historical recovery material,
not current catalog manifests or ordinary working copies. Old stopped-host
output in `legacy-captures/` was removed at the operator's request.

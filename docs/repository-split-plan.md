# Host/resident separation record

## Result and ownership

The native host has been extracted to the sibling `../c64-host` repository
with 34 relevant historical commits. This checkout remains the Pi resident
and has not been renamed. Its original history through the baseline below
is preserved. The new host has no publishing remote. Host adaptations are committed independently; the
resident wiring and this record are committed together. Nothing has been
published.

The original resident baseline is `d75fbef`; the filtered host base is
`b75a521`. The host history is a filtered projection of that baseline,
produced in an independent temporary clone, not by rewriting this
repository. Historical dependency and copyright notices are retained.

Compatible host revision:
`df8e8c453eee75cb55440cede0f1da2250fe3395`.
The paired resident revision is the commit adding this separation record.

| Owner | Contents |
| --- | --- |
| Resident | `agent/`, Node packages, prompts, scenarios, curated skills |
| Resident | `assets/bookshelf/`, `assets/disks/`, their provisioning |
| Host | `src/`, `native/`, `patches/`, Zig build and tool bootstrap |
| Host | Cores, ROM/system data, screen charset, mechanical sounds |
| Host | Standalone Python clients, protocol docs, native integration tests |
| Both | Independent README, license/notices, checks, development rules |

Mechanical recordings are machine presentation, not scenario content.
Their fetching script, tests, credits, and playback now belong to the host.
The host also owns system/ROM provisioning and core output provenance.
Scenario SID-card creation stays here; its optional operator test accepts
explicit host executable and Python-client locations.

Ignored `assets/system`, `assets/cores`, and `assets/sounds` were copied to
the host, not removed from here. These old resident copies, `.tools/`,
`vendor/`, and `zig-out/` are retained as inert local leftovers. The resident
no longer uses them. Cleanup is a separate operator decision, not a reason
to delete private ROMs or mapped binaries during extraction.

## Host selection

By default, the resident finds `c64-host` on the operator's PATH. Empty and
relative PATH components are ignored. An optional `resident.json` beside
the chosen private profile's settings selects an absolute executable:

```json
{
  "host": { "binary": "/absolute/path/to/c64-host/zig-out/bin/c64-host" }
}
```

This is framework-neutral resident configuration, not Pi settings.
The file is bounded, validated, and cannot be a symlink. No shell command,
argument list, relative override, or environment expansion is interpreted.
A selected invalid executable fails without trying another binary.
Symlinks resolve to the actual executable to keep resources paired.

Help and attaching to a healthy existing host do not require a local
executable. The live process/socket is checked rather than trusting a
cached flag. Executable configuration never replaces a running machine.
The profile remains in resume commands; model power tools still accept no
executable, host path, PID, or shell command.

No existing private profile was modified during extraction. To switch the
operator's resident, add the host to PATH or write the above configuration
explicitly. Do not restart or stop a live machine merely to apply the split.

## Native installation contract

The host build's default prefix is `zig-out/`:

| Prefix-relative path | Purpose |
| --- | --- |
| `bin/c64-host` | Native executable |
| `lib/c64-host/` | VICE and paired SD2IEC libraries, provenance |
| `libexec/c64-host/tcpser` | Optional owned modem dependency |
| `share/c64-host/system/vice/` | Licensed ROMs and screen charset |
| `share/c64-host/sounds/` | Recordings with attribution/provenance |

Resources resolve from the executable, not caller cwd or a resident source
checkout. The resident normally supplies only its software catalog and
mutable-state paths. It derives available firmware from the host install
contract; explicit `--system-dir` and `--text-charset` operator overrides
remain available for tests and special setups.

Native `--core`, `--sound-dir`, and `--keyboard-sound` overrides remain
operator options, not model tools. The SD2IEC library stays beside the
selected VICE core. The host build can publish its core pair to an explicit
output directory. No dependency is downloaded during host startup.

The Unix capture/control protocol and its version remain unchanged.
The authoritative documentation and standalone Python clients are now in
c64-host. Short pointers in this repository retain navigation from older
documentation links without duplicating normative protocol specifications.
No submodule, shared package, generated SDK, or generic RPC layer was added.

## State and validation

The historical XDG `c64-resident` state-root name is unchanged. No saved
disk, catalog ID, live socket, or profile was migrated. Tests select fresh
software and writable roots, sockets, logs, and system directories.
No public BBS or inference provider is contacted by the checks.

Validation during extraction includes:

- Independent host Zig unit tests and ReleaseSafe build.
- Host source formatting/width checks and sound-provisioning tests.
- Disposable native screen-text, mechanical-sound, and modem scenarios.
- Standalone boot from an unrelated cwd with no resource flags: installed
  core, JiffyDOS, screen text, and power sounds; no cwd asset tree created.
- Resident TypeScript check and executable-config/launcher/path tests.
- Scripted-inference native acceptance and host power/session reuse.
- Full resident unit suite: 76/77 passed. The unchanged SIDPLAY64 skill test
  expects its old heading while the baseline skill has a newer heading;
  this unrelated pre-existing mismatch is not repaired by the extraction.

Review verified that all 77 removed native files are byte-identical in the
filtered host baseline. Executable-symlink resolution has targeted coverage;
the host install also preserves tcpser's license/provenance sidecars.

The pinned native core and dependency build inputs were copied locally;
this was not a fresh network download/rebuild of every third-party source.
A clean-machine provisioning/release check remains appropriate before a
published release. No runtime assets, downloaded dependencies, or credentials
were committed.

## Next boundary

Choose publishing repository names/remotes before publishing; do not assume
a GitHub host URL that does not exist yet. Preserve the compatible revision
pair above when reproducing this extraction checkpoint.

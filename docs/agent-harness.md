# READY. — The garage resident

The resident is a small TypeScript application built on the Pi SDK, not a
second hand-written agent framework. Pi owns model/provider adapters, OAuth,
conversation history, tool orchestration, and compaction. Our adapter owns
only C64 controls, the bookshelf, the character, and session boundaries.
The real-time Zig host remains a separate process and keeps running during
inference, authentication, disconnects, and agent restarts. See the
[SDK ownership and compatibility boundary](pi-sdk-boundary.md).

## Install and start

Requirements: Node.js 22.19 or newer, npm, and the
[built native host](../README.md#quick-start). From the repository root,
run `npm ci` once, then launch the resident:

```bash
./scripts/c64-pi
```

In Pi, use `/login` to sign in and `/model` to choose a model that supports
images and function tools. Then enter a task or select a scenario such as
`/explore` or `/compose`.

Before opening Pi, the launcher checks the C64 at the XDG state socket,
normally `~/.local/state/c64-resident/host.sock`.
A responsive host is reused without resetting RAM, disks, firmware, or
history, including older hosts whose firmware is unknown. If off, the
launcher starts the configured `c64-host` and waits for a video frame before
inference can begin. This is video readiness, not a boot-complete signal;
the model should observe and wait for READY before entering BASIC commands.

New hosts prefer JiffyDOS when the licensed ROM pair is available; otherwise
stock is selected before launch. Use `--firmware stock` or
`--firmware jiffydos` to require a profile for a new host. Explicit JiffyDOS
without the required ROMs is an error. The launcher reports the actual
firmware and whether it started or attached. No failed launch is retried or
switched to another firmware. `--help`, `--list-models`, and `--export` do
not start a host.

Once powered on, the C64 runs separately from Pi. Ctrl+C, a turn/time
budget, or resident exit does not stop it. A later resident session can
reuse the same machine without resetting RAM or disks. To shut it down,
ask the model to power it off, close the C64 window, or send SIGTERM to
the host. Startup logs and the PID file for launcher/model-started hosts are in
the XDG state `hosts/host-*/` directory. See
[storage layout](storage-layout.md) for all paths and operator overrides.

Use `--attach` to require a responsive existing host; off/unknown state
fails before Pi starts. It can still use or power off that configured host,
but cannot power it back on. Use `--socket PATH` to select
a computer, and `--disks DIR` or `--mute` to configure a newly started
host. The default software root is `assets/disks/software/`; every image
there mounts read-only. Six fixed storage disks live under XDG state and
are formatted lazily on first insertion. `--storage-disks DIR` overrides
that separate writable root; existing saves are never replaced.
`--disk-state` was removed. See
[disk layout and migration](live-controls.md#disk-collection-and-persistence).
Startup options do not reconfigure a running C64.
Put disk images in the source collection before starting the host: its
catalog is scanned at startup, not hot-reloaded. The launcher never deletes
an existing socket path, including a stale socket or symlink. If it cannot
connect, inspect that path and any running process before removing it.

Manual host startup remains available:

```bash
mkdir -p assets/disks/software
host_state="${XDG_STATE_HOME:-$HOME/.local/state}/c64-resident"
mkdir -p "$host_state"
c64-host --socket "$host_state/host.sock"
# In another terminal:
./scripts/c64-pi --attach
```

Pi's `/model` picker shows catalog metadata, not verified account access.
Use `/logout` to sign out.

You can also pass `--model openai/MODEL_ID` to the launcher. `--task TEXT`
(or a trailing prompt) starts with one task.
Use `--continue` or `--resume` to revisit an evening's conversation.
A new conversation does not reset the computer. Playing and exploring
count as activities in their own right.

Pi's `openai` provider supports ChatGPT-plan OAuth; this is not a request
for a separately billed API key. Provider eligibility and quotas still
apply. Pi handles browser sign-in, credential storage, and token refresh.
Signing in does not run inference or control the C64.

## Host executable configuration

The default is `c64-host` on PATH. An optional `resident.json` in the chosen
private profile can select an absolute executable:

```json
{ "host": { "binary": "/absolute/path/to/c64-host/zig-out/bin/c64-host" } }
```

This is not Pi settings or a model tool argument. No shell expansion,
arguments, relative overrides, or fallback after an invalid override are
supported. Empty/relative PATH components are ignored. Symlinks resolve to
the actual executable so its installation resources stay paired with it.
The host owns its cores, ROMs, charset, and sounds. Disks and books stay in
this resident repository. Explicit `--system-dir` and `--text-charset`
operator overrides remain supported; defaults use the host installation.

## Completely separate from your coding Pi

Default resident directory:

```text
$XDG_CONFIG_HOME/c64-resident/pi/
# Or ~/.config/c64-resident/pi/ when XDG_CONFIG_HOME is unset.
```

It contains its own:

- `resident.json`: operator-owned host executable configuration, below.
- `auth.json`: Pi-managed credentials; no copying from your coding agent.
- `models.json`: optional Pi-compatible provider/model configuration.
- `models-store.json`: this resident's model catalog cache.
- `settings.json`: optional resident defaults, including `defaultProvider`,
  `defaultModel`, `defaultThinkingLevel`, and compaction settings.
- `SYSTEM.md`: optional replacement character prompt.
- `SYSTEM_APPEND.md`: optional private instructions appended to that prompt.
- `skills/`: private, editable C64 skills, shared across this profile.
- `memory/MEMORY.md`: private persistent memory, created on first write.
- `sessions/`: private Pi conversation files.
- `work/`: a neutral working directory, not the source-code repository.

`--agent-dir DIR` selects another independent resident, including separate
credentials and conversations. The adapter does not use the inherited
`PI_CODING_AGENT_DIR` to choose its config. It refuses the normal
`~/.pi/agent` directory to protect your coding setup. Directories need
owner-only permissions. Inherited provider keys are stripped from the Pi
child; configure this profile's authentication or explicitly select a token
with `--token-env` for a compatible endpoint. This is not an OS sandbox.

A different directory is only part of the separation. `scripts/c64-pi`
starts Pi with `--no-approve --no-context-files --no-extensions --no-mcp
--no-skills --no-prompt-templates --no-themes --no-builtin-tools`, one
explicit `--extension`, the C64 `--tools` allowlist, and an explicit
`--session-dir`. The bundled `agent/scenarios/` templates are explicitly
loaded via `--prompt-template`; prompt discovery stays off. Only the
bundled `agent/themes/c64.json` is loaded via `--theme`; theme discovery
stays off. `agent/launch.ts` strips inherited
provider keys and `PI_*`/`C64_*` runtime variables before starting Pi.
`settings.json` pins no resource packages, no automatic retries, and no
cache warming.

A final `context_with_system` projection supplies exactly the character
prompt (with selected additions), profile skill catalog, private memory,
and fixed C64 declarations, removing Pi's appended coding/working-directory context.
Session start rejects a cwd or
persistent session outside the profile and scans resumed history for
non-C64 tool calls. `/new` and
`/resume` re-run these checks. Stock Pi operator features such as `!` remain
available to the human; they are not model tools.

This is configuration/capability isolation, not an OS sandbox.

## Your character

Default prompt: **`agent/prompts/garage.md`**. It starts with an '80s kid
whose dad brought home a Commodore 64 and set it up in the garage. It is
about atmosphere and personality: curiosity, inventiveness, and a little
mischief, not an assignment for the evening. The user chooses the activity
through an ordinary request or an opt-in scenario.

Prompt selection, in order:

1. `--system-prompt FILE`.
2. The resident directory's `SYSTEM.md`, if present.
3. The packaged garage story.

A custom file replaces the story completely. The final prompt order is:

1. The selected character story.
2. Bundled [standing operating guidance](../agent/prompts/operating.md),
   including work preservation, screen verification, disk timing, and
   occasional public remarks, and use of the always-attached modem.
   These rules also apply to custom stories; they do not choose a session
   activity.
3. `SYSTEM_APPEND.md` from the resident config directory, if present.
4. The profile skill catalog and skill-management guidance.
5. Private persistent memory and its handling rules.

No working-directory files are discovered. Existing authorized BBS logins
can use the private append; newly created authorized BBS accounts can use
[persistent memory](#persistent-memory). Never put logins in bundled files.

Each file must be nonempty UTF-8 and at most 64 KiB. A missing append file
is fine; an invalid or unreadable selected file stops startup rather than
silently omitting instructions. Selected files reload at session start and
`/reload`. Editing prompt files does not grant new capabilities; tool
restrictions remain enforced in code.

```bash
./scripts/c64-pi --model openai/MODEL_ID \
  --system-prompt /path/to/my-story.md \
  --task 'Make a little space game worth showing a friend.'
```

### Opt-in scenarios

The bundled Markdown files in `agent/scenarios/` are stock Pi prompt
templates. Type a command in the editor; its description appears in
completion. The template expands into an ordinary user message, not a
system instruction. No scenario is selected automatically, and a plain
user request needs no scenario. Later requests can change the activity.

| Command | Activity |
|---|---|
| `/explore [interest]` | Explore disks and give a game or application a try. |
| `/puzzle [game or preference]` | Learn a puzzle game and work to solve it. |
| `/compose [musical idea]` | Compose and save a chiptune with SID-Wizard. |
| `/dj [mood, theme, or requests]` | Play and curate a SID music set. |
| `/program-game [idea]` | Program, playtest, and save a small game. |
| `/make-demo [idea]` | Create and refine a small audiovisual demo. |
| `/bbs [board or interest]` | Explore an operator-approved online BBS. |
| `/autonomous [interests or constraints]` | Keep choosing varied activities without questions. |

Arguments are optional and can contain multiple words. For example:

```text
/compose a mysterious three-voice waltz
/program-game a tiny lunar lander
```

You can also select a scenario at startup:

```bash
./scripts/c64-pi --task '/puzzle'
./scripts/c64-pi --task '/bbs'
./scripts/c64-pi --task '/autonomous'
```

`/bbs` uses the always-attached modem.
A board suggestion is not authorization to dial it, and selecting the
scenario does not authorize account creation, posting, or uploads.

`/autonomous` asks the model to choose and perform random activities
continuously until interrupted or redirected, without asking questions or
waiting for a new assignment. Its activity examples are self-contained;
it does not invoke other slash commands or load other template files.
Invoking it grants advance authorization
for ordinary C64/BBS activities: choosing board addresses, creating
accounts, logging in, posting, downloading, uploading its work, and changing
its own creations. It resolves missing details from available references
or makes its own incidental choices rather than asking. This does not
permit inventing existing credentials or facts about the user. Credential
secrecy, unrelated saved work, uncertain-action stops, and configured
budgets remain protected; later instructions can narrow the grant. Omit
its optional argument to let it choose freely. Normal inference costs continue
while it runs; interrupt it when finished. This is a prompt, not a watchdog:
it cannot force the model to keep making tool calls or restart a run after
completion, an error, a budget stop, or an interruption.

When existing software or controls are insufficient, the model is also
encouraged to program, test, save, and reuse small C64-native BASIC or
machine-code utilities, then return to its original objective. This does
not add host-side tools or permit changing the resident's restrictions.
It is instructed to proactively create/update skills for verified reusable
procedures and save useful facts, experiences, and saved-work references in
memory without waiting for a request. It checks existing entries to avoid
duplicates, preserves unrelated memories, uses revision-checked writes,
and keeps BBS credentials out of skills. This uses the main model's normal
tool calls, not background extraction or Git commits.

Only the bundled scenario directory is loaded. Templates from the coding
profile, resident profile, or working directory are not discovered.
`/reload` refreshes the bundled templates as well as the selected prompt
files. Scenarios do not change the available tools or bypass standing
safety rules. Explicit advance consent in a scenario counts as user
authorization for actions within its stated scope.

### Private Microtown login details

Keep BBS credentials out of all skills and all versioned files.
Use the private `SYSTEM_APPEND.md` in your resident config directory to
supply the Microtown account to the model. This is separate from Pi's
provider auth; never add provider/API credentials to a prompt.

Create an owner-only append file without overwriting an existing one
(adjust the directory for `XDG_CONFIG_HOME` or `--agent-dir`):

```bash
(
  umask 077
  set -C
  profile="$HOME/.config/c64-resident/pi"
  mkdir -p "$profile"
  chmod 700 "$profile"
  printf '%s\n' '# Private instructions' > "$profile/SYSTEM_APPEND.md"
)
```

Edit that file locally to add a Microtown-only login section containing
username, account number, and password. State that the credentials are for
microtownbbs.com:6400 only and must not be repeated in public commentary.
Do not copy the character story into it. Keep owner-only permissions
(`chmod 600 FILE`); do not print its contents or put credentials in
command-line arguments.

Launch normally with your usual options; no extra prompt flag is needed.
For a running resident, use `/reload` while idle to pick up changes.
No host restart or C64 reset is needed.

The credentials are still sent to the model provider and may appear in
private conversation history, compaction summaries, and login tool calls.
Keep sessions and backups private; avoid `--verbose` and do not publish raw
transcripts. Removing the private prompt later does not erase older
conversation history. BBS login also travels over an unencrypted connection;
use a dedicated password, never one reused for a sensitive account.

The broader premise and future episode ideas are preserved in
[the concept document](concept.md).

## Tools and host boundary

The character gets exactly these tools:

- `power_status`: live power state, active firmware (or unknown), and
  available profiles. Firmware is null when off.
- `power_on`: required `firmware: "stock" | "jiffydos"` on every call, with
  no tool default. This is separate from the launcher's startup preference.
  Model selection reuses a matching host, but rejects a different/unknown
  active firmware. It never restarts the machine or falls back to stock.
- `power_off`: cleanly stop the configured host; no arguments and a no-op
  when already off. Save unsaved work first. Older hosts without graceful
  power-off must be stopped by the operator.
- `observe`: current television text or picture, epoch, and timestamp.
  Text includes recognized Unicode ROM symbols, 40 cells per row; see
  [symbol mapping and compatibility](text-symbols.md).
  With `text:false`, optional `history_ms` (1–30000) and `frames` (1–16)
  together return chronological images sampled across recent history.
  Default retention is 10000 ms; `--history-ms` configures a newly started
  host. Partial coverage is explicit. Short windows reveal fast animation.
- `type`: up to 4096 ASCII characters, entered in sequential native batches
  of at most 256 characters. Waits for typing, not LOAD/SAVE completion.
  BASIC source lines must fit the C64's 80-character editor. Progress is
  reported between batches. Cancellation/uncertainty stops further batches;
  never replay a partly entered program without inspecting the screen.
- `keys`: independent down/up, finite duration, keyboard-only release-all.
- `joystick`: finite controls on physical port 1 or 2; `[]` neutralizes.
- `list_disks`: IDs and disk-box labels, not files inside disks. Storage
  labels start null; C64 directory headers use opaque disk identifiers.
- `label_disk`: set/change/clear a storage box label (up to 64 printable
  ASCII characters; empty clears). Labels persist separately from images,
  without changing disk identity, contents, insertion, or held input.
- `set_sid_mode`: set the physical MIRROR/DUAL switch. Both SIDs stay
  installed; MIRROR sends normal writes and aliases to both, DUAL addresses
  SID 2 independently at $D420. SID 1 is left, SID 2 right. Switching during
  playback is allowed, but stopping first is advised. No registers are
  copied and no input is released. Status reports the mode/address; see
  [SID routing](live-controls.md#mirror--dual-sid-switch).
- `select_drive`: replace device-8 equipment with the 1541 or SD2IEC,
  without resetting RAM. Switch while I/O is idle, preferably at BASIC.
- `insert_disk` / `eject_disk`: insert catalog media matching the selected
  equipment (D64 for 1541, IMG for SD2IEC), or eject its media. Both drives
  remember their own media. Software/cards are always read-only;
  `readonly:true` can also protect a storage floppy. See the
  [scenario card guide](sid-card.md) for SID-card provisioning.
- `reset`: C64 recovery, preserving disk/eject intent but losing RAM.
- `status`: keyboard/joystick/typing, selected drive/media, and SID switch
  state, including `sd2iec_available`, `sid_mode`, and `sid2_address`, not
  CPU/RAM inspection.
- `wait`: let the machine keep running for up to five seconds.
- `list_manuals`, `search_manual`, `read_manual`: the curated bookshelf.
- `list_skills`: skill IDs, descriptions, and current revisions.
- `read_skill`: a complete skill document and its revision, by skill ID.
- `skill_manage`: create, update, or delete a profile skill.
- `memory_read`: private memory text and its current revision.
- `memory_manage`: revision-checked replacement or clearing of memory.

Power, bookshelf, skill, and memory tools work when the C64 is off. An
occupied socket that doesn't answer is `unknown`, not `off`; the resident
won't
remove the socket or start a competing host.

No shell, evaluator, general RPC, arbitrary file reader/writer, URL fetch,
web search, or general credential-store tool is registered. Parameters reject additional
fields and constrain ranges. The native host independently validates every
request and owns input expiry. All tools execute sequentially, at most 32
calls per assistant response across all tools. Every tool description states
this limit. An oversized batch is rejected in full before execution, with
recoverable tool errors asking the model for smaller batches and new call
IDs. The resident never truncates, splits, or replays the batch itself.
Non-C64 tools, repeated call IDs, transport failures, and uncertain mutations
still stop the task; an oversized batch cannot bypass those checks.

Disk contents must be discovered through the C64. Normal keyboard-entered
C64 programs can use the computer's own BASIC and hardware; there is no
privileged host-side memory shortcut.

The current Pi SDK message interface supports text/images, not audio input.
The resident is therefore **screen-only**:
no fake `listen` tool or discarded audio attachment. Host audio playback,
PCM capture, and the standalone audio client remain available to humans.
Audio input can be added when a supported SDK message/provider path exists.

This is capability restriction, not a comprehensive OS sandbox. No sandbox
project is introduced in this milestone; keep the core/software trustworthy
and operator-controlled.

## Read text on the C64 screen

Text recognition is available by default with the standard local build.
It uses the character ROM from the VICE checkout. If your core was built
elsewhere, pass `--text-charset /path/to/chargen` to the host or resident
launcher when starting a new host. The flag doesn't change a running host.

The resident must choose `observe({text: true})` for a text grid or
`observe({text: false})` for a screenshot. There is no automatic capture at
task start. See the [screen text protocol](capture-protocol.md#experimental-screen-text)
for limitations and fallback behavior.

## Preview tool results

In the Pi TUI, run `/c64` to pick a preview, or enter one directly:

```text
/c64 observe text
/c64 observe image
/c64 list_disks
/c64 status
```

Run `/c64 observe` for just the screen format picker. These commands
take a fresh, read-only sample using the same results the model gets.
They don't call the model or add to the conversation. If a task is running,
let it finish or press Esc to interrupt it, then rerun the preview. Use
Up/Down or Page Up/Down to scroll and Esc to close.

The image preview always saves a PNG in a private temporary directory and
shows its path. Pi displays it inline on terminals where it detects image
support; otherwise, open the PNG in an image viewer. The saved file remains
after the preview closes, subject to your system's temporary-file cleanup.

If the running host doesn't support screen text, save your work and close
the C64 window before relaunching with the rebuilt binary. Exiting Pi alone
leaves the old host running.

## Books beside the computer

The original **Commodore 64 User's Guide** and **Programmer's Reference
Guide** are available as Project 64 text transcriptions in the Zimmers
archive. From the repository root, run `./scripts/fetch-manuals.sh` to
install both guides into `assets/bookshelf/` without starting Pi. The script
limits downloads to 2 MiB per book and does not overwrite existing files.
For a different shelf, pass the same directory to the script and to
`./scripts/c64-pi --manual-dir DIR`.

The optional **SID-Wizard C64 User Manual** uses the fixed ID
`sid-wizard`. Copy `SID-Wizard-C64-UserManual.txt` from the operator's
`SID-Wizard-1.97-sources-examples` package to
`assets/bookshelf/sid-wizard.txt` (or `DIR/sid-wizard.txt` with
`--manual-dir DIR`). Preserve the original text and author credit. Its
heading says 1.9; this is the short revised C64 text manual, not a PDF
transcription. It remains ignored reference material under its own terms,
not project MIT content. Restart the resident to pick up the new manual
ID; no emulator restart is needed.

The optional [Commodore BBS Directory](bbs-directory.md), fixed ID
`bbs-directory`, is a dated snapshot of c64bbslist.com and its four sheet
categories. It includes addresses, source verification dates, and connection
warnings, not live availability checks or credentials. Read it with the
same `list_manuals`, `search_manual`, and `read_manual` tools.

`assets/bookshelf/*.txt` is the active bookshelf, not a per-session copy.
Pi's isolated `work/` directory does not contain another copy. Manual files
under OS temporary `c64-pi-*/manuals/` are synthetic integration-test fixtures,
alongside disposable test disks, and may be removed after the tests finish.
JiffyDOS PDFs under `assets/bookshelf/jiffydos/` are optional original reference
and installation documents; the resident reads only the shelf-root text.

These historical texts are **not MIT-licensed** or bundled with the
application. Review archive notices
and applicable rights before use, redistribution, or broadcast.

The model can list titles/IDs/provenance, search literal phrases (ten
matching snippets at a time), and read up to 120 transcription lines or
12,000 characters per call. Line numbers are not printed page numbers.
Some diagrams, symbols, and listings are incomplete in the text editions.
Book IDs are fixed, symlinks/device files are rejected, and text is cached
for the session. The optional `jiffydos` manual is v6.01 extracted text;
see [JiffyDOS setup](jiffydos.md) for ROM and shelf installation. The
optional [Turbo Macro Pro reference](turbo-macro-pro.md), fixed ID
`turbo-macro-pro`, combines native editor instructions and shared TMPx
syntax with portability warnings and normalized C64 key names. Missing
books are reported unavailable. The model cannot download books, choose
filenames, or access other host files.

Sources:

- [User's Guide text](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/c64-manual.txt)
- [User's Guide scan](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/C64_Users_Guide.pdf)
- [Programmer's Reference text](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/c64-programmers-reference-guide.txt)
- [Archive and copyright notice](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/index.html)

## C64 skills

Every skill lives in the private profile's `skills/<skill-id>/SKILL.md`.
All are learned or explicitly imported knowledge, and all are editable.
New profiles start with an empty collection; the repository contains no
skill documents and installs none automatically. Existing collections,
including empty ones, remain untouched at startup. Skills, edits, and
deletions survive restart and repository updates. Removing the entire
`skills/` directory leaves an empty collection on next startup; it does
not recover deleted documents. Back up private skills like other user data.
Private skills are not automatically published.

The prompt includes IDs and descriptions, refreshed at the next agent run.
`list_skills` sees current metadata immediately. `read_skill` reads fresh
full text as an ordinary tool result, so the agent can reread after
compaction. No full skill bodies are injected into the system prompt.

`skill_manage` accepts one of:

- `{action:"create", skill_id, text}`: add a new document.
- `{action:"update", skill_id, text, revision}`: replace the whole document.
- `{action:"delete", skill_id, revision}`: remove it.

`text` is complete Markdown with YAML frontmatter containing `name`
matching the ID and a one-line `description` of 1-256 UTF-8 bytes.
A nonempty body is required. Read before editing; pass the returned
SHA-256 revision to update/delete. A stale revision refuses the change
rather than overwriting another session's or operator's edits.

IDs are 1-64 lowercase letters/digits, with single separating hyphens.
The collection holds at most 64 skills, each at most 32 KiB and 1000 lines.
Reads reject symlinks, hard links, non-regular files, invalid UTF-8, and
display controls. Writes use private files, atomic publication, directory
syncs, and a cross-process lock. Busy operations fail without retrying.
A crash can leave `<profile>/.skills-lock/`: stop profile users, inspect
`skills/` and any hidden temporary directories, then remove only that
empty stale lock directory. A failed write may already have published;
list/read before deciding what to do next.

These tools work while the C64 is off. Changes are shared across profile
sessions and are not rolled back by resume, branching, or compaction.
There is no background learning or inference service. Save verified
procedures, never credentials, transcripts, or private reasoning.

This is not Pi's general skill discovery: `--no-skills` remains enabled.
The model supplies IDs and document text, never paths, URLs, extra files,
or executable scripts. Skills are fallible knowledge, not permission to
change tools, use host files, or bypass standing safety guidance.
A running resident needs an idle `/reload` or restart to load this feature;
neither resets the C64.

## Persistent memory

Memory is separate from skills: skills describe how to do things; memory
retains concise experiences, preferences, and references to saved work.
It lives at `<profile>/memory/MEMORY.md`, at most **8 KiB of UTF-8**.
It starts empty, with no imported content or file created until a write.
The main model can save worthwhile verified memories during normal work.
There is no background extractor, extra model call, transcript index,
daily journal, embedding service, or cross-profile sharing.

The full bounded text is included as JSON reference data after the skill
catalog through the resident's final prompt boundary. It is not authority,
permission, or proof of the current machine state. Memory refreshes at
session start and the next agent run; `memory_read` reads current storage
immediately. A custom story does not bypass these handling rules.

Tools work while the C64 is off:

- `memory_read({})` returns `{text, revision}`. Missing memory is empty.
- `memory_manage({action:"replace", text, revision})` replaces the whole
  document. Empty text is allowed.
- `memory_manage({action:"clear", revision})` writes an empty document.

Read before editing and use its SHA-256 revision. Stale replacements and
clears fail instead of overwriting newer edits. Keep the document concise;
oversized writes fail, and oversized/unsafe existing files stop inference
rather than injecting truncated or silently missing memory. Reads reject
symlinks, hard links, nonregular files, invalid UTF-8, and display controls.
New directories/files are owner-only. Writes use a profile lock, synced
staging file, atomic replacement, and directory syncs. A busy lock fails
without retries; stop profile users and inspect storage before removing an
empty stale `<profile>/.memory-lock/`. Hidden `.memory-write-*` files can
remain after a crash: inspect them, never assume a failed write rolled back.

### BBS credentials and privacy

After a board confirms user-authorized account creation, the resident is
instructed to save its hostname/port, username/account number, and dedicated
password here for later logins to that board. If saving fails, it must warn
without echoing credentials or claiming they were retained. Account creation requires user authorization; explicit advance approval,
such as `/autonomous`, counts. This does not authorize importing unrelated
secrets. Keep credentials out
of skills, disk labels, public replies, and spectator commentary. Never
store provider/API credentials, other secrets, transcripts, or reasoning.
Use a dedicated BBS password, never one reused for a sensitive account;
the BBS connection is unencrypted.

**This is plaintext memory, not an encrypted vault.** Its contents,
including saved BBS credentials, are sent to the configured model provider
as part of the prompt and can enter private Pi session files. Memory-tool
arguments/results are hidden even in verbose/expanded TUI views, but
ordinary `type` traces, BBS screen observations, model replies, and
provider-exposed thinking can still disclose login details. Do not treat
the terminal or verbose output as safe for public broadcasting.

Memory is shared across this profile's sessions, including ephemeral runs;
resume, branching, and compaction do not roll changes back. Operators may
edit the Markdown directly (coordinate with running writers) or remove
the file to empty memory. Clearing changes active storage immediately and
the injected text on the next agent run; it does not redact the already
running prompt, old tool results, private session files, or backups. The
model is told not to reconstruct forgotten memories from history unless
asked. Back up/protect this file like other private account data.

## Other models and compatible APIs

Use Pi's native providers through `--provider`, with their supported auth,
or configure compatible models in the resident's `models.json`. See Pi's
installed `docs/models.md` and `docs/models-configuration.md`. Keep a
provider's context/input limits accurate and enable image input metadata.

For a quick compatible endpoint without a configuration file:

```bash
read -rs -p 'API token: ' C64_API_TOKEN; export C64_API_TOKEN; echo
./scripts/c64-pi --base-url https://example.com/v1 \
  --token-env C64_API_TOKEN --model MODEL_ID
```

`--api responses` selects Responses rather than the default Chat Completions.
These flags register a separate, runtime-only `c64-compatible` provider and
API key, never redirect the native OpenAI OAuth provider or borrow its
credentials. HTTPS is required except for loopback HTTP. URL-embedded
credentials, queries, and fragments are rejected. No literal-token CLI flag
is provided. Loopback servers may omit a token.

The quick endpoint uses provisional metadata: 128K context, 4096 output
limit, text/image input, and unknown pricing represented as zero. This does
not mean inference is free. Use `models.json` for accurate per-model limits,
pricing, and compatibility. Quick endpoint flags describe one supplied
model, not a generic remote model-discovery implementation.

## Live activity and provider thinking

The resident defaults to the C64 theme, with BASIC-style blue panels and
lavender borders. Existing theme choices are preserved. Change **Theme**
in `/settings`, or use `--use-theme system` to follow the terminal palette
for one run.

The terminal is stock Pi's TUI. Streaming assistant text and provider-
exposed thinking are visible by default; `--no-thinking` hides thinking.
Not every model exposes it, and this cannot reveal hidden internal reasoning
or decrypt stored reasoning state. Treat the terminal as operator output,
not a default public broadcast feed.

C64 tool rows normally collapse to errors and status. `--verbose` shows
calls and text results, except memory-tool bodies, which always stay hidden.
JSON results are pretty-printed by Pi; terminal controls are filtered by
the extension's renderer. Ordinary typing and BBS observations can contain
passwords; the renderer is not a general secret detector.
Images stay inline/omitted according to Pi rather than being dumped as
base64. Errors always include a bounded, privacy-filtered explanation.
Startup prints the selected system-prompt path so overrides are visible.

`--thinking LEVEL` uses Pi's model-specific levels. `Ctrl+P` cycles/opens
Pi's model controls. For example:

```bash
./scripts/c64-pi --model openai/gpt-6.1-terra \
  --thinking low --seconds 600 --max-turns 60
```

Lower thinking effort can reduce reasoning work/latency; it does not promise
a fixed token count or subscription-quota saving.

## Spectator commentary

Commentary is off by default. Enable it with:

```bash
./scripts/c64-pi --commentary
```

The launcher passes `--commentary` to a newly started host and preserves it
in resume commands. Attaching never changes an existing host: it must
already have been started with `--commentary`. Save work before restarting
a host to change this startup option. A standalone host also needs its
usual `--socket PATH` for incoming captions.

Public replies appear over the lower part of the C64 picture, in a rounded
translucent card with a subtle border. The heading identifies the model
that produced the reply. Body text uses an installed monospace font at
17 window pixels for a restrained terminal look. The background is 72%
opaque; text stays crisp. There is no permanent sidebar or window resize.

Each current reply replaces the preceding one. The extension retains its
first 8192 UTF-8 bytes, with an ellipsis if truncated, rather than dropping
the beginning. Longer replies advance through pages of up to four measured,
word-wrapped lines, starting at page one. Each page gets six seconds; new
stream snapshots preserve the reading position. The final page holds until
six seconds after its appearance or the last update, whichever is later,
then fades over three seconds. Identical stream-end events do not refresh
the fade; a new reply can display the same text again. There is no heartbeat.

MD4C parses Markdown; Pango handles styled wrapping, shaping, and font
fallback, and draws through Cairo. Supported presentation includes bold,
italic, strikethrough, inline/fenced code, headings, lists, and quotes.
Links and images show their labels only; nothing is fetched. Raw HTML is
literal text, not interpreted markup. Tables are not enabled. XML/numeric
entities are decoded; other named HTML entities remain literal. Incomplete
streamed markup may remain literal until its closing delimiter arrives.

Install the Cairo, PangoCairo, and MD4C runtimes and a monospace font:
`libcairo.so.2`, `libpangocairo-1.0.so.0`, and `libmd4c.so.0`. No development
headers, GTK window, ROM font, or bundled font asset are required. The
default host loads none of these optional rendering libraries. UTF-8 glyph
coverage depends on installed fonts. Very small windows hide the card
instead of covering the picture.

The standing operating guidance encourages brief remarks at discoveries
and changes of plan, not narration of every input. It applies to custom
characters too; the persona supplies their voice. The overlay never shows
thinking, tool arguments/results, provider payloads, or operator prompts.
Pi's thinking settings still affect only the operator terminal.

This is SDL presentation only. Host screenshots, visual history, and
screen-text observations remain C64-only; OBS window capture includes the
overlay. Updates are coalesced with one display request in flight. New
sessions clear old commentary rather than replaying saved conversations.
Display failures warn once and disable forwarding without stopping the
machine or retrying. Check host build/startup flags, then reload Pi to
reconnect. Normal settlement flushes the latest reply after releasing
native input. Captions disappear naturally even if the resident exits.

Validation includes the flag's default-off behavior, launcher/resume
propagation, UTF-8 bounds, wrapping, fading, and print-mode final replies.
In the host repository, run
`python3 scripts/test-screen-text.py --commentary` for the disposable
real-core protocol/capture check with the optional Cairo renderer.

## Sessions, budgets, and stopping

Conversation history lives in the resident's private `sessions/` directory.
From the repository root, use `./scripts/c64-pi --resume` for the picker,
`./scripts/c64-pi --continue` for the latest conversation, or
`./scripts/c64-pi --session ID` for a specific session. On quit, a saved
session prints a launcher command with its ID and any custom profile or
C64 paths. Run it from the repository root. If you used a custom provider
endpoint, supply those options again; the hint doesn't print them.

Inside Pi, `/new`, `/resume`, `/fork`, `/tree`, and `/compact` are stock
behavior. `--ephemeral` uses an in-memory session. Starting, resuming, or
exiting a session doesn't reset the C64.

Private Pi session files can contain task text, tool arguments, screenshots,
model messages/reasoning, and summaries. They are **not public broadcast
logs**. Protect them like other private conversations. API credentials are
kept in the separate Pi credential store, never supplied to model tools or
messages. Public assistant text is printed normally. The operator TUI also
shows provider-exposed thinking by default, and tool-result text only with
`--verbose`, as described above. Memory-tool bodies remain hidden, but
login typing, BBS observations, and model-generated text can still contain
credentials. Raw provider bodies, encrypted reasoning state, and raw error
responses are not intentionally streamed to the terminal.

Both per-task budgets default to unlimited. Omitting `--max-turns` or
`--seconds`, or using `infinite`, disables that limit. To cap a task use
`--max-turns N` (1..1000) and/or `--seconds N` (1..86400); limits are
independent and reset for each submitted task. No deadline timer exists for
unlimited time.

Unlimited budgets do not force another prompt after the model finishes a
task; Pi returns to its editor and waits for you. Escape interrupts a task;
Ctrl+C/D exit behavior is Pi's normal editor behavior. Unattended operation
can consume unbounded quota/cost, so set limits when needed. Upstream
provider request timeouts remain 90 seconds. Pi handles context compaction,
which can consume additional quota.

A budget or Escape leaves Pi itself running for the next task and
neutralizes C64 input. The extension does not write a machine-readable
result record for each task; Pi's session transcript is authoritative.
Uncertain native commands abort the current task and report the command ID;
inspect it before repeating. They require operator attention before another
task is sent.

Definite host rejections become tool errors. Uncertain mutations or host
transport failures abort the resident immediately instead of allowing an
automatic model retry. The command ID is printed for operator inspection
with `command_status`; receipt history is bounded, not durable exactly-once
execution. There is no automatic inference retry, and repeated tool-call
IDs are rejected, including IDs in resumed history.

Ctrl+C/SIGTERM aborts the resident, then attempts keyboard and joystick
neutralization without waiting for native application. It never resets or
kills the C64 host. Finite native input deadlines remain the backup. A core
hung inside a native call cannot be recovered through this interface.
Avoid competing controllers.

## Verification

See [verification](results.md) for check commands, suite coverage, and
known limits. Tests use disposable state and scripted loopback inference,
not paid inference or account credentials. Real-core resident tests need
the full native build and `c1541` from standalone VICE on PATH.

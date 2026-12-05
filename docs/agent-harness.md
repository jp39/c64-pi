# The garage resident: Pi SDK

The resident is a small TypeScript application built on the Pi SDK, not a
second hand-written agent framework. Pi owns model/provider adapters, OAuth,
conversation history, tool orchestration, and compaction. Our adapter owns
only C64 controls, the bookshelf, the character, and session boundaries.
The real-time Zig host remains a separate process and keeps running during
inference, authentication, disconnects, and agent restarts. See the
[SDK ownership audit and single compatibility gap](pi-sdk-boundary.md).

## Install and start

Requirements: Node.js 22.19 or newer, npm, and the separately built native
host. Run these commands from the repository root:

```bash
npm ci
npm run check
npm test
```

Sign in, choose a model, and start the resident:

```bash
npm run agent -- login --provider openai
npm run agent -- models --provider openai
./scripts/c64-pi --model openai/MODEL_ID --thinking medium
```

`run` connects to the existing C64 at `state/host.sock` or automatically
starts the built `zig-out/bin/c64-host`, waits for a real video frame, and
then begins inference. No second terminal is needed. Login, model listing,
and manual provisioning never start the computer.

The C64 is a separate, persistent process: Ctrl+C, a turn/time budget, or
resident exit does not stop it. A later run reconnects without resetting
RAM or disks. Close the C64 window to shut it down, or send SIGTERM to the
PID printed at startup. Startup logs and a PID file are in a unique ignored
`captures/host-*/` directory. A failed/incomplete launch is stopped; an
already-running host is never killed by the launcher.

Use `--attach` for connect-only mode, `--socket PATH` to select a computer,
and `--disks DIR`, `--disk-state DIR`, or `--mute` to configure a newly
started host. Defaults are `disks/` and `state/disks/`; missing source/socket
directories are created. Startup options do not reconfigure a running C64.
Put disk images in the source collection before starting the host: its
catalog is scanned at startup, not hot-reloaded. The launcher never deletes
an existing socket path, including a stale socket or symlink. If it cannot
connect, inspect that path and any running process before removing it.

Manual host startup remains available:

```bash
mkdir -p disks state
./zig-out/bin/c64-host --socket state/host.sock --disks disks
# In another terminal, with an image-capable model:
./scripts/c64-pi --model openai/MODEL_ID --attach
```

For OpenAI OAuth, `models` now fetches the signed-in account's visible
choices from the public account catalog using Pi-resolved credentials, then
filters to models Pi describes as image-capable. Pi 1.7.0's general OpenAI
catalog is not an entitlement list. Other providers' listings are explicitly
labeled as SDK catalog metadata, not verified account access. This lookup
only happens for `models`, not before every run.

Use a model ID from that account list. The model must support images and
function tools. `./scripts/c64-pi` opens stock Pi; enter a task, let the
run settle, then enter the next task in the same conversation. `--task TEXT`
(also accepted as a trailing prompt) starts with one task. By default Pi's
session history continues that evening's thread; a new session starts by
browsing the disk box. Playing and exploring count as activities in their
own right. Pi's `openai` provider
supports ChatGPT-plan OAuth; this is not a request for a separately billed
API key. Provider eligibility and quotas still apply. Login delegates to
Pi's supported OAuth implementation, supplies this app's name and a stable
installation ID, and never prints/stores the returned credential itself.
Pi's credential store handles persistence and refresh.

`login` is interactive: open the displayed browser URL and complete the
provider's flow. Selection/manual-code prompts are handled in the terminal.
Secret/manual-code input is not echoed; retained ID-token hints are removed
from printed sign-in links. Login does not run inference or control the C64.

## Completely separate from your coding Pi

Default resident directory:

```text
$XDG_CONFIG_HOME/c64-resident/pi/
# Or ~/.config/c64-resident/pi/ when XDG_CONFIG_HOME is unset.
```

It contains its own:

- `auth.json`: Pi-managed credentials; no copying from your coding agent.
- `models.json`: optional Pi-compatible provider/model configuration.
- `models-store.json`: this resident's model catalog cache.
- `settings.json`: optional resident defaults, including `defaultProvider`,
  `defaultModel`, `defaultThinkingLevel`, and compaction settings.
- `SYSTEM.md`: optional replacement character prompt.
- `device-id`: stable installation identity for supported OAuth flows.
- `sessions/`: private Pi conversation files.
- `work/`: a neutral working directory, not the source-code repository.

`--agent-dir DIR` selects another independent resident, including separate
credentials and conversations. The adapter does not use the inherited
`PI_CODING_AGENT_DIR` to choose its config. It refuses the normal
`~/.pi/agent` directory to protect your coding setup. Directories need
owner-only permissions. Provider environment variables remain available as
normal; separate config is not an environment-variable or OS sandbox.

A different directory is only part of the separation. `scripts/c64-pi`
starts Pi with `--no-approve --no-context-files --no-extensions --no-mcp
--no-skills --no-prompt-templates --no-themes --no-builtin-tools`, one
explicit `--extension`, the C64 `--tools` allowlist, and an explicit
`--session-dir`. `agent/launch.ts` strips inherited provider keys and
`PI_*`/`C64_*` runtime variables before starting Pi. `settings.json` pins
no resource packages, no automatic retries, and no cache warming.

A final `context_with_system` projection supplies exactly the character
prompt and fixed C64 declarations, removing Pi's appended coding/working-
directory context. Session start rejects a cwd or persistent session outside
the profile and scans resumed history for non-C64 tool calls. `/new` and
`/resume` re-run these checks. Stock Pi operator features such as `!` remain
available to the human; they are not model tools.

This is configuration/capability isolation, not an OS sandbox.

## Your character

Default prompt: **`agent/prompts/garage.md`**. It starts with an '80s kid
whose dad brought home a Commodore 64 and set it up in the garage. It is
about curiosity, play, learning by doing, and making something worth
showing a friend, not completing a benchmark or operating an emulator.

Prompt selection, in order:

1. `--system-prompt FILE`.
2. The resident directory's `SYSTEM.md`, if present.
3. The packaged garage story.

A custom file replaces the story completely. Files must be nonempty UTF-8,
at most 64 KiB, and are loaded at session start and `/reload`. Editing the
story does not grant new capabilities; tool restrictions are enforced in
code.

```bash
./scripts/c64-pi --model openai/MODEL_ID \
  --system-prompt /path/to/my-story.md \
  --task 'Make a little space game worth showing a friend.'
```

The broader premise and future episode ideas are preserved in
[the concept document](concept.md).

## Tools and host boundary

The character gets exactly these tools:

- `observe`: current television picture, epoch, and capture timestamp.
- `type`: up to 4096 ASCII characters, entered in sequential native batches
  of at most 256 characters. Waits for typing, not LOAD/SAVE completion.
  BASIC source lines must fit the C64's 80-character editor. Progress is
  reported between batches. Cancellation/uncertainty stops further batches;
  never replay a partly entered program without inspecting the screen.
- `keys`: independent down/up, finite duration, keyboard-only release-all.
- `joystick`: finite controls on physical port 1 or 2; `[]` neutralizes.
- `list_disks`: IDs and disk labels, not files inside disks.
- `insert_disk` / `eject_disk`: persistent working disks by catalog ID.
- `reset`: C64 recovery, preserving disk/eject intent but losing RAM.
- `status`: keyboard/joystick/typing/disk state, not CPU/RAM inspection.
- `wait`: let the machine keep running for up to five seconds.
- `list_manuals`, `search_manual`, `read_manual`: the curated bookshelf.

No shell, evaluator, general RPC, arbitrary file reader/writer, URL fetch,
web search, or credential tool is registered. Parameters reject additional
fields and constrain ranges. The native host independently validates every
request and owns input expiry. All tools execute sequentially, at most eight
calls per assistant response. Disk contents must be discovered through the
C64. Normal keyboard-entered C64 programs can use the computer's own BASIC
and hardware; there is no privileged host-side memory shortcut.

The current Pi SDK message interface supports text/images, not the earlier
optional Chat API audio input. The resident is therefore **screen-only**:
no fake `listen` tool or discarded audio attachment. Host audio playback,
PCM capture, and the standalone audio client remain available to humans.
Audio input can be added when a supported SDK message/provider path exists.

This is capability restriction, not a comprehensive OS sandbox. No sandbox
project is introduced in this milestone; keep the core/software trustworthy
and operator-controlled.

## Books beside the computer

The original **Commodore 64 User's Guide** and **Programmer's Reference
Guide** are available as Project 64 text transcriptions in the Zimmers
archive. Provision them outside the agent loop:

```bash
npm run agent -- manuals fetch users-guide
npm run agent -- manuals fetch programmers-reference
npm run agent -- manuals list
```

Existing local books under ignored `state/manuals/` continue to work.
`--manual-dir DIR` changes the shelf for `run` and `manuals`. Downloaded
bytes are preserved, bounded to 2 MiB per book, and published without
overwriting an existing file. These historical texts are **not MIT-licensed**
and are not committed or included in the application. Review archive notices
and applicable rights before use, redistribution, or broadcast.

The model can list titles/IDs/provenance, search literal phrases (ten
matching snippets at a time), and read up to 120 transcription lines or
12,000 characters per call. Line numbers are not printed page numbers.
Some diagrams, symbols, and listings are incomplete in the text editions.
Book IDs are fixed, symlinks/device files are rejected, and text is cached
for the session. Missing books are reported unavailable. The model cannot
download books, choose filenames, or access other host files.

Sources:

- [User's Guide text](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/c64-manual.txt)
- [User's Guide scan](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/C64_Users_Guide.pdf)
- [Programmer's Reference text](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/c64-programmers-reference-guide.txt)
- [Archive and copyright notice](https://www.zimmers.net/anonftp/pub/cbm/c64/manuals/index.html)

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
pricing, and compatibility. `models` uses the selected provider's SDK
catalog, except for the documented OpenAI OAuth account lookup. Quick
endpoint flags describe one supplied model, not a generic remote model-
discovery implementation.

## Live activity and provider thinking

The terminal is stock Pi's TUI. Streaming assistant text and provider-
exposed thinking are visible by default; `--no-thinking` hides thinking.
Not every model exposes it, and this cannot reveal hidden internal reasoning
or decrypt stored reasoning state. Treat the terminal as operator output,
not a default public broadcast feed.

C64 tool rows normally collapse to errors and status. `--verbose` shows each
call and its text result. JSON results are pretty-printed by Pi; credential-
shaped text and terminal controls are filtered by the extension's renderer.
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

## Sessions, budgets, and stopping

Conversation history lives in the resident's private `sessions/` directory.
`--continue` resumes the latest conversation, `--resume` opens Pi's session
picker, and `--session ID` opens a full/partial ID. Inside Pi, `/new`,
`/resume`, `/fork`, `/tree`, and `/compact` are stock behavior. `--ephemeral`
uses an in-memory session. The C64 is not reset when a session starts,
resumes, or exits. A screen capture is attached at the start of each task;
only the latest view is kept in model context.

Private Pi session files can contain task text, tool arguments, screenshots,
model messages/reasoning, and summaries. They are **not public broadcast
logs**. Protect them like other private conversations. API credentials are
kept in the separate Pi credential store, never supplied to model tools or
messages. Public assistant text is printed normally. Operator stderr also
shows provider-exposed thinking by default, and tool-result text only with
`--verbose`, as described above. Raw provider bodies, encrypted
reasoning, credentials, and raw error responses are never intentionally
streamed to the terminal.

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

```bash
npm run check
npm test
npm run test:host
./scripts/check-style.sh
./scripts/zig build test
```

Unit/local-inference tests cover prompt replacement, no context/resource
leaks, restricted tools, private session resume, budgets, uncertainty,
manuals, Unix framing, malformed responses, bounded account listings, and
SDK HTTP 400/429 diagnostics without retries or raw response dumps. The real-core acceptance
uses Pi's actual Chat Completions adapter with a scripted loopback API:
manual consultation, observation, disk selection, BASIC entry/run/save,
reset, reload, run, and fresh pixels. It checks rendered output, continuing
frames while inference is delayed, preserved originals, and host survival
when the agent exits. An additional real-core test exercises automatic CLI
startup, video readiness, process survival, and reconnect without reset.
These tests use no paid inference or account credentials.

Separately from fixtures, the operator completed account sign-in and a live
account-specific model listing succeeded. A real request for `gpt-4.1-mini`
was rejected as unsupported (`model_not_found`); the CLI now preserves that
diagnostic. The operator has also received streamed model text; sustained
real-provider resident operation is still being validated.

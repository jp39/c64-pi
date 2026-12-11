# Pi SDK integration boundary

Audited against the installed, pinned Pi SDK **1.7.0**. The resident is an
application of Pi, not a second model/provider framework.

The [separation record](repository-split-plan.md) describes the independent
host installation.

## Ownership

| Concern | Owner |
| --- | --- |
| OAuth protocol, callback server, token storage/refresh | Pi `ModelRuntime` |
| Provider auth resolution and compatible endpoints | Pi `ModelRuntime` |
| Request serialization, SSE, image messages, model calls | Pi providers |
| Conversation storage, resume, context compaction | Pi sessions |
| Model/tool conversation loop and tool execution | Pi agent/session |
| Character, books/skills, private memory, C64 tools | Resident application |
| Native startup, socket framing, input expiry/receipts | C64 adapter/host |
| Private config and explicit resource/tool selection | Resident application |
| Turn/time budget and uncertain-action stop | Resident safety policy |
| Credential/body filtering for resident diagnostics | `agent/diagnostics.ts` |

`scripts/c64-pi` starts stock Pi with its normal editor, task lifecycle,
session picker/resume, model controls, and compaction. It does not implement
a second conversation UI or model loop. `agent/c64-extension.ts` registers
the C64 tools, enforces the prompt/tool boundary, and preserves uncertain
command stops. `agent/launch.ts` supplies the isolated profile, host
configuration, and restrictions. Dedicated power tools start and stop the
host. The model explicitly chooses text or an image when it looks at the
screen.

The extension is a narrow Pi adapter. A final `context_with_system`
projection keeps Pi's appended coding/working-directory context out of the
character prompt, profile skill catalog, and bounded private memory.
Tool declarations include only the fixed C64 bookshelf, bounded skill and
memory tools, and controls. Session start
rejects a working directory or persistent session outside the resident
profile and scans resumed history for non-C64 calls.

Pi's built-in `/login`, `/logout`, and `/model` handle authentication and
model selection. No coding-agent tokens are copied and no SDK internals
are changed on disk. A narrow runtime import adapter rewrites only the
interactive quit hint so it prints `scripts/c64-pi --session ...`, preserving
the profile/machine options instead of suggesting a bare coding-Pi command.
`agent/pi-exit-hint.mjs` checks the pinned call site and fails explicitly if
it changes. This is the one SDK compatibility shim, not a provider/auth patch.
Manual downloads happen outside Pi via
`scripts/fetch-manuals.sh`; the resident only reads the local shelf.

## Errors: preserve SDK information, not our own interpretation

Pi reports inference failures with its original diagnostics. The resident
does not substitute generic login or host advice for unrelated errors.

`agent/diagnostics.ts` is one output privacy filter. It retains SDK wording,
status, and public error message/code, omits the rest of JSON/HTML response
bodies, masks recognizable credentials, and limits terminal control/text.
It does not classify failures, choose recovery models, retry, or change SDK
provider behavior. Private SDK conversation files remain private data, not
public logs; filtering terminal errors is not a session-file sanitizer.

Configuration/host/login errors also retain their own useful messages. An
uncertain native command remains a distinct stop condition with a command
ID, because replaying a physical action is a C64 safety issue, not a model
provider policy.

## Rendering and safety

Stock Pi renders streaming text, thinking, tool calls/results, turns, and
compaction. Thinking is visible by default (`--no-thinking` hides it). C64
tool rows collapse to errors/status unless `--verbose` also shows calls and
result text. This uses Pi's own rendering events and model thinking levels;
it is not a new reasoning parser or access to hidden/encrypted state.

With `--commentary`, the extension forwards normalized public reply text
to the host's fading spectator overlay. It is off by default and does not
forward thinking or raw provider events.
A bounded, coalescing bridge uses a dedicated display-only socket operation,
not a model tool. Native input release precedes final display flushing;
display failure warns once without aborting the resident or replaying an
uncertain native command. See
[spectator commentary](agent-harness.md#spectator-commentary).

The extension keeps the original safety policies: bounded tool batches,
no duplicate call IDs (including resumed history), an image-capable model,
operator time/turn limits, and an immediate stop after an uncertain native
mutation. C64/bookshelf/profile-skill/private-memory tools are the only
model tools. Memory is fallible data, not permissions or current machine
state; its tools never accept paths. Memory bodies are hidden from tool
rendering even when verbose/expanded. Authorized newly created BBS logins
may live in plaintext memory and reach the provider/private sessions;
this is not a credential vault or a guarantee against model disclosure. `!`
remains an operator-facing stock Pi feature, not a model capability.

See [verification](results.md) for automated coverage and manually checked
interactive behavior. Tests use disposable state and scripted loopback
inference, not the operator's C64 or real account credentials.

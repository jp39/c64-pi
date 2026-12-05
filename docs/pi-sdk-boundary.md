# Pi SDK integration boundary

Audited against the installed, pinned Pi SDK **1.7.0**. The resident is an
application of Pi, not a second model/provider framework.

## Ownership

| Concern | Owner |
| --- | --- |
| OAuth protocol, callback server, token storage/refresh | Pi `ModelRuntime` |
| Provider auth resolution and compatible endpoints | Pi `ModelRuntime` |
| Request serialization, SSE, image messages, model calls | Pi providers |
| Conversation storage, resume, context compaction | Pi sessions |
| Model/tool conversation loop and tool execution | Pi agent/session |
| Character file, curated books, screen/control tools | Resident application |
| Native startup, socket framing, input expiry/receipts | C64 adapter/host |
| Private config and explicit resource/tool selection | Resident application |
| Turn/time budget and uncertain-action stop | Resident safety policy |
| Credential/body filtering at terminal output | One CLI privacy boundary |

`scripts/c64-pi` starts stock Pi with its normal editor, task lifecycle,
session picker/resume, model controls, and compaction. It does not implement
a second conversation UI or model loop. `agent/c64-extension.ts` registers
the C64 tools, captures a screen per task, enforces the prompt/tool boundary,
and preserves uncertain-command stops; `agent/launch.ts` starts/reuses the
host and supplies the isolated profile and restrictions.

The extension is a narrow Pi adapter. A final `context_with_system`
projection keeps Pi's appended coding/working-directory context out of the
character prompt. Tool declarations include only the fixed C64 bookshelf and
controls. Session start rejects a working directory or persistent session
outside the resident profile and scans resumed history for non-C64 calls.

The small login UI passes Pi's notifications/prompts between the terminal
and `runtime.login()`. Installation-ID persistence identifies this app; Pi
constructs the OAuth host URI and owns all protocol and credential work.
No coding-agent tokens are copied and no SDK internals are patched.

## One known compatibility gap: ChatGPT account model listing

Pi 1.7.0's OpenAI provider uses a static model catalog. Inspection found:

- `Provider.getModels()` returns known catalog metadata.
- `Models.getAvailable()` checks provider auth configuration and applies
  provider-defined filters; it does not promise per-account entitlement.
- The OpenAI provider has no `refreshModels` implementation. Its OAuth filter
  excludes classifier models, but does not query ChatGPT account choices.

Calling `runtime.refresh()` therefore cannot turn this particular provider's
static list into the account catalog. Previously the CLI mislabeled that
list as usable account choices, causing a rejected model recommendation.

`agent/catalog.ts` is the only compatibility workaround. On an explicit
`models --provider openai` command using OAuth, it makes one bounded,
read-only GET to the documented public `/v1/models` endpoint. Authentication
is still resolved/refreshed through Pi's `runtime.getAuth()`. It keeps
visible entries in server order and the CLI intersects them with Pi's
image-capable model metadata. It never follows redirects, falls back to
static choices, implements auth/refresh, or runs probe inference.

This lookup is **not** performed before every run. Model requests and their
rejections remain Pi's responsibility. The provider remains authoritative:
a catalog entry is not a permanent guarantee against later quota/access
changes. Other providers use SDK listing and are labeled as catalog entries,
not verified account entitlements.

Upstream follow-up: OpenAI account-aware listing belongs in Pi's provider
`refreshModels`/availability implementation. Once Pi offers that contract,
replace this workaround with the SDK call. No upstream change/issue has
been submitted and no dependency update is assumed in this audit.

Reference: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference

## Errors: preserve SDK information, not our own interpretation

Removed the provider-code explanation table and separate login-error mapper.
Removed the catch-all instruction to check configuration/login/host for
unrelated failures. An inference failure now carries Pi's `errorMessage` to
the CLI rather than replacing it with a generic exception.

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

## Verification

Stock Pi renders streaming text, thinking, tool calls/results, turns, and
compaction. Thinking is visible by default (`--no-thinking` hides it). C64
tool rows collapse to errors/status unless `--verbose` also shows calls and
result text. This uses Pi's own rendering events and model thinking levels;
it is not a new reasoning parser or access to hidden/encrypted state.

The extension keeps the original safety policies: bounded tool batches,
no duplicate call IDs (including resumed history), an image-capable model,
operator time/turn limits, and an immediate stop after an uncertain native
mutation. C64/bookshelf tools are the only model tools. `!` remains an
operator-facing stock Pi feature, not a model capability.

Local tests exercise Pi's real provider adapter, including HTTP 400 and 429
responses. They assert SDK diagnostics without raw response fields and one
request. Other coverage checks account-catalog bounds/no fallback, prompt and
bookshelf bounds, tool schemas, and native typing batches. A stock-Pi
interactive smoke (outside the committed tests) verifies task-to-task
continuation, `/new`, `/resume`, abort, `/reload`, isolation from inherited
keys/context, and unchanged tools. Real-core tests cover native startup.

Real-core regression uses temporary disks/state and scripted loopback
inference, not the operator's C64 or downloaded software shelf. It checks
BASIC save/reset/reload and automatic native startup/reconnect. No real
inference or account credentials are needed for those regression tests.

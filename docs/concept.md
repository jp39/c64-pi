# READY. — An LLM living inside a Commodore 64

## Premise

Build a harness in which an LLM can interact only with a C64 emulator through tools. Let it play games, explore software, write BASIC, make graphics and music, and develop its own projects. Watch what happens, record highlights, and potentially stream it for entertainment and revenue.

The appeal: a powerful model trapped inside a tiny computer. Not just a benchmark for playing games, but an open-ended digital life with constraints, discoveries, mistakes, and persistent creations.

Original prompt idea: “Have fun, play games, act like a 1970's programmer.” The C64 launched in 1982, so “an ’80s bedroom programmer” is the historically fitting version—unless the time displacement is intentional.

Possible opening prompt:

> This is your computer. Make something you’re proud of.

## The boundary is the concept

The model sees the screen and operates the machine. No shell, internet, host filesystem access, emulator memory inspection, or shortcut APIs for reading C64 files.

The harness may manage emulator state, recovery, disk images, and broadcasting behind the scenes, but those conveniences should not become back doors for the model.

Candidate tools (illustrative, not a settled API):

- `look()` → screenshot.
- `type(text)` → type using emulated keyboard input, not memory injection.
- `press(keys)` → special keys and combinations.
- `joystick(direction, fire, duration_ms)` → timed joystick input with automatic release.
- Short timed input sequences → plan a few movements ahead without a game-specific helper bot.
- The machine continues running between tool calls; observations do not advance or pause time.
- `list_disks()` → labels of available physical disks, not their contents.
- `insert_disk(disk_id)` → put a disk in the drive.
- `eject_disk()` → remove it.

## A disk box beside the machine

Give it a small curated collection of disks. This provides something “external” to interact with without escaping the premise: it can reach for another disk, but must use the C64 to discover what is on it.

Example labels:

- GAMES 1
- MUSIC TOOLS
- BASIC EXAMPLES
- JULIAN'S STUFF — DO NOT ERASE
- Blank disk A
- Blank disk B

`list_disks()` exposes handwritten-style labels only. To inspect a directory, the model must type the real commands:

```basic
LOAD "$",8
LIST
```

A label is an invitation to explore, not an API-provided catalog of files and descriptions.

### Disk behavior and possibilities

- Start with read-only originals and writable blank disks, so the model can save programs without destroying the supplied collection.
- Later, consider writable copies of supplied disks.
- Persist writable disks across sessions. Its own work can gradually become the bulk of the collection.
- Support genuine disk changes when software requests another disk or side.
- Occasionally introduce a new disk with an intriguing label, such as FOUND AT A GARAGE SALE or SPACE GAME — UNFINISHED.
- Put notes, instructions, or challenges inside BASIC programs. To read a message, the model must load and run it on the machine.
- Show disk insertion/ejection on the broadcast, perhaps with a drive sound or a small disk animation.

Initial collection: a couple of approachable games, a graphics or music tool, a few BASIC examples, and two blanks. Enough choice for discovery without endless browsing. Select software that can legally be distributed or used in the intended setup.

## Time and emulator execution

Decision: run the C64 continuously at normal speed, including while the model thinks. Smooth, real-time video and audio are more important than shielding the model from missed reactions. Slow reactions and poor game performance are acceptable parts of the experiment.

An input scheduler applies timed actions and releases buttons independently of inference latency. Support short planned input sequences; explicitly define replacement versus queueing behavior. Screenshots should be copied from already-produced frames without materially interrupting emulation.

Keep the emulation loop independent of the model/tool server, preferably in a separate process. Measure observation-to-action latency and include observation timestamps so stale frames are identifiable.

Faster-than-real-time generation and buffered playback are deferred: they add complexity and cannot alone compensate for inference that takes longer than the generated gameplay.

VICE is the initial emulation engine. Evaluate its libretro core for direct video/audio, physical keyboard input, joystick control, and disk management. Standalone VICE with host input/capture is the fallback. Monitor commands stop emulation, making the debugger a poor primary interface for smooth real-time interaction.

## Watching and streaming

- Make the C64 screen the main attraction.
- Provide a short public commentary channel: intentions, observations, and progress summaries—not private chain-of-thought.
- Display a current project or goal so viewers understand what is happening.
- Show action captions and disk-handling events.
- Explore fast-forward, edited highlights, and recorded episodes before investing in a live stream.

Main risk: pacing. Typing, repeated mistakes, debugging, and inference latency might be charming in moderation but dull in long stretches.

## Episode formats

- **Bedroom coder:** make something worth showing a friend.
- **Arcade afternoon:** explore a disk of games.
- **Demo night:** create a visual effect with sound.
- **Persistent resident:** the same machine and disks, evolving over weeks.

Possible narrative: today it plays a space game; tomorrow it tries writing one; a week later it has a disk labeled MY BETTER SPACE GAME.

## Smallest useful prototype

1. One C64 emulator, initially at `READY.`.
2. Screenshot observation and keyboard input; add joystick support for games.
3. A small labeled disk collection with insertion/ejection tools.
4. Persistent writable disks.
5. A modest token budget and timed inputs while emulation runs continuously.
6. Record the screen, tool actions, and brief public commentary.
7. Watch a few sessions and evaluate whether exploration, creation, and pacing are compelling before building streaming infrastructure.

## Open implementation questions

- Does the VICE libretro core provide reliable full keyboard input, joystick control, disk swaps, and persistent writes?
- What is the simplest reliable approach to continuous video/audio output and nonblocking screenshots?
- How should sessions end, resume, and recover from crashes without undermining the constraints?
- What context should carry across sessions besides the disks and machine state?
- Which initial games and creative tools are accessible enough for the model and interesting to watch?
- How much orientation should the initial prompt provide versus leaving the model to discover things?

These are project notes and candidate designs, not implementation commitments.

---
name: sidplay64
description: >-
  Play and curate SID music in SIDPLAY64 v1.21. Use for DJ sets,
  player setup, SD2IEC browsing, subtunes, timers, automatic playback,
  and recovery. Includes native C64 controls and low-silence transitions.
license: MIT
---

# SIDPLAY64 listening and DJ workflow

This guide targets v1.21, especially the non-REU SD2IEC build on this host.
Inspect the live screen before acting; preserve existing work and playback.
Other builds or tunes can behave differently. Try text observations first
for setup, browsing, and playback titles. Border raster effects do not
prevent text recognition. Use screenshots when recognition fails, needed
cells are unreadable, or cursor highlighting and other visual details
matter; do not switch to screenshots merely because playback starts.

## Choose media and load the right player

1. Check status and the disk box. If the player is already running, use it
   rather than reloading it. Do not reset another application casually.
2. If an SD card is available, select the SD2IEC drive and insert its
   catalog ID. Inspect the root directory for the player and music folders.
   The provisioned Ultimate SID Playlist card has the non-REU SD2IEC
   player, 1,096 tunes, and 26 populated numeric/letter folders. Do not
   assume this fixture is present or that its IDs or order are stable.
3. Otherwise use the 1541 and a suitable music disk. Prefer Classic SID
   Favourites when available. Choose the player from the visible directory.
   Use the normal player for floppies and the SD2IEC build for cards, not
   a REU, SIDFX, or Ultimate-specific build without matching equipment.
4. From BASIC, load the confirmed program with `LOAD "name",8,1`, wait for
   READY without an error, then `RUN`. On the provisioned card its name is
   `SIDPLAY64.PRG`; verify rather than assuming it on other media.

Wait for drive activity to finish before changing media or equipment.
Card insertion/ejection restarts its directory at root. A drive or media
change may require a directory reload or restarting the player. The host's
SD2IEC supports standard IEC and JiffyDOS; nested disk-image use is not
validated here even though upstream SIDPLAY64 offers image browsing.
Keep software assets unchanged; a conversational set list needs no save.

## Answer setup questions deliberately

- **Device:** normally 8. F1/F2 change the device; Return accepts it.
- **Second SID:** answer no for ordinary single-SID music and use host
  mirror mode. For two-SID music, use `set_sid_mode` with mode `dual` and
  configure the player for SID 2 at $D420 (54304 decimal), matching the
  host. Follow the visible address-entry prompt. A tune needing a different
  fixed address is unsuitable unless relocation is supported. Three-SID
  tunes need hardware not installed here. Prefer stop, switch, restart;
  changing host mode during a tune can click or leave voices inconsistent.
- **Skip SIDs with $0000 play address:** choose yes for a more dependable
  automatic set. Such PSIDs and RSIDs can take over the machine and stop
  the player's controls or sequencing. BASIC tunes can do so too.
- **Disable song lengths for modded SIDs:** choose no to retain injected
  durations. The provisioned collection includes these stamps. This does
  not mean every SID file has a known duration or will play correctly.
- **Keyboard or joystick:** prefer keyboard (`K`) for the controls below.
- **Colors:** 0–9 select a skin; advance to the directory afterward.

Six Returns accept upstream defaults, but only do this at a known fresh
setup when those defaults are wanted. Inspect prompts instead of sending
six Returns into an unknown screen. Space can request the directory.

## Keyboard controls

These are native C64 controls, not desktop music-player shortcuts.

| C64 key | Action |
| --- | --- |
| Cursor Up / Down | Move the selection, without loading it. |
| Cursor Left | Jump upward through the list. |
| Cursor Right | Jump downward; non-REU can jump to the bottom. |
| Return | Load selected SID, open folder, or open supported image. |
| INST/DEL | Go to parent folder on browsing-capable builds. |
| Space | Load/reload the current directory. |
| F1 | Restart the loaded song. |
| F7 | Pause/continue the song. |
| + / - | Select another subtune within the loaded SID, if available. |
| , / . | Adjust the automatic next/random timer. |
| M | Cycle Manual, Next, Random; inspect the displayed M/N/R. |
| X | Load next/random SID according to the active sequencing mode. |
| Left-arrow symbol | Fast forward during playback. |
| S | Toggle screen output, not playback. |
| Commodore (C=) | Exit an RSID or PSID with $0000 play address. |
| Restore | Force exit and reload directory; not ordinary navigation. |
| Run/Stop + Restore | Attempt recovery from a takeover tune. |
| CLR/HOME held | Read more entries at the non-REU directory limit. |

Only a subset of controls works before a tune is loaded or while reading
its directory. Do not interpret that alone as a hung player. Directory
entries marked DIR are folders; a SID need not have a `.SID` extension.
The ordinary non-REU browser holds 164 entries. On supported IEC builds,
hold CLR/HOME while reading to continue into another chunk. The provisioned
card's folders fit the limit; there is normally no need to do this there.
Do not assume the REU version's much larger directory capacity.

### Send the host's actual key mappings

Use finite taps, for example
`keys({down:["f7"],duration_ms:70})`, with a release gap before repeating.
Use `return`, `delete`, `space`, `up`, `down`, `left`, `right`, `home`,
`f1`, `f7`, `commodore`, `runstop`, and `restore` directly. `ctrl` is not
Commodore. Observe the first few actions before batching; long holds repeat.

Printable `keys` inputs use the libretro positional map, not the literal
C64 character layout. For **C64 plus**, send `keys` with `down:["-"]`;
for **C64 minus**, use `down:["="]`. Comma and period use `","` and `"."`.
The **left-arrow symbol** is the backtick key, not cursor `left`.
Alternatively, `type` translates literal `+` and `-` to their C64 keys;
do not append a newline for these shortcuts. Use `type` for BASIC commands
and filenames, not multi-key chords. After an uncertain command, inspect
its outcome rather than silently replaying it.

## Keep the music going while choosing the next track

Keep silent intervals to the minimum without cutting tunes short. A DJ
set is full-length listening, not a series of previews. Unless the user
requests otherwise, let the current tune or chosen subtune reach its
reliable displayed song length. If the length is unknown, allow at least
three minutes of actual playback. A known shorter tune or confirmed
playback failure can justify an earlier transition. The displayed TIMER
is a sequencing threshold, not always a verified song length; retained
injected lengths can supply per-song durations.

Check the player's elapsed CLOCK against the intended transition time.
The host runs in real time; one 5000 ms wait advances only five seconds,
not minutes. Repeat bounded wait calls and observe the clock periodically
until it is time to transition. Do not treat a short observation, audio
sample, or completed introduction as a completed song. If interrupted or
out of task budget, leave playback running instead of rushing the set.

Choose the successor while the current tune is still playing. Moving the
cursor within the **already loaded directory** leaves playback running.
Highlight the next track ahead of time, but do not press Return until the
current tune has had its playback time. Highlighting is not a queue,
preload, or crossfade.

**Changing folders does interrupt playback in the v1.21 non-REU build.**
Return on a folder, Delete to its parent, and Space to reload all reset
playback and clear SID registers before directory I/O. Do not use them to
search other folders while expecting the current tune to continue. Prefer
a run of tracks in the current folder. If another folder is needed, plan
the destination while listening, then navigate and load promptly at the
transition rather than exploring in silence. Loading the next SID also
takes time; do not promise gapless playback.

Use Manual mode for a deliberately curated set and inspect its M indicator.
Do not pause with F7, restart with F1, or use Restore just to decide what
to play next. Subtune changes are musical transitions, not file browsing.

## Subtunes, timing, and automatic sets

A SID file can contain multiple subtunes, such as a title theme, level
music, or effects. Check the displayed current/total song numbers. Use
native + / - to explore them; do not confuse subtunes with the next file
in the directory. Changing subtunes cuts off the current music and resets
its clock: apply the same playback-duration rule as for a new file, rather
than cycling through subtunes after a few seconds. Some tunes mishandle
subtune changes; a successful first subtune does not prove that every one
is safe.

For automatic playback, use M until the display shows N (next file) or R
(random file). Inspect the timer and adjust with comma/period as needed.
The next/random action occurs when the clock reaches the timer value;
injected lengths can supply per-song durations if enabled at startup.
Check what the screen actually shows rather than assuming a fixed duration,
timer step, or sequencing across folders. X requests an immediate next or
random load in those modes. Return to M for manual curation.

Automatic playback is not a guarantee of an uninterrupted set: disk loads
leave gaps, and RSIDs, $0000-play PSIDs, BASIC tunes, or incompatible files
can prevent further sequencing. Watch at least one transition before
leaving an automatic sequence unattended. Do not claim to queue a custom
playlist if all you have done is select Next or Random.

## Recover proportionately

- A red border or format/memory error can mean a file is unsuitable, not
  that the host failed. Observe the message; choose a different tune if
  the selector still works. Old SID headers, bad relocation information,
  and tunes needing unavailable memory/loaders can fail.
- Grey borders and unresponsive ordinary keys often indicate an RSID,
  $0000-play PSID, or BASIC tune using its own execution/interrupts. These
  can intentionally bypass SIDPLAY64's normal controls. Observe first.
- Try a finite Commodore-key press to return. For BASIC tunes, this may
  work only after the tune finishes. If that fails, Run/Stop + Restore is
  the documented recovery attempt; it stops music and may disrupt state.
- Restore alone reloads the directory and disables most playback controls
  until another tune is loaded. It is not a harmless refresh.
- If recovery fails, report it before resetting and reloading. Reset loses
  RAM state; protect unrelated work. Do not loop through blind retries.
- If the screen is blank but music continues, S may have hidden it. Try
  restoring the display before concluding that the machine has crashed.

Verify playback with audio capture, not just an advancing clock or raster
animation. Capture again after meaningful changes. Attribute titles and
composers only when identified by the player or other available evidence.
Keep introductions brief and never claim to hear uncaptured music.

## Basis and limits

This is an original MIT workflow summary, not a bundled upstream manual
or player. Controls and setup were checked against the official v1.21
`sidplay64-readme.txt` and the project's wiki. Folder interruption was
checked in upstream source revision
`aa607572dfdd09838456ca4a7033f5c97fc00a2e`: the non-REU navigation code
calls `wjs_resetCia` before folder changes/reloads; `cia_reset3.tas` clears
playback state and SID registers. This is source evidence, not a live
continuity test for every tune, device, or build.

Maintainer references (not model browsing tools or permission to download):

- Official controls: https://sourceforge.net/p/sidplay64/wiki/Home/
- Upstream source: https://gitlab.com/6R6/sidplay64-reu

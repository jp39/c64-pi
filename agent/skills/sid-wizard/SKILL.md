---
name: sid-wizard
description: >-
  Compose, arrange, rehearse, and save three-voice C64 music in SID-Wizard
  1.9. Use when asked to create SID music or operate SID-Wizard. Covers
  native C64 shortcuts, note entry, instruments, pattern reuse, orderlists,
  looping, efficient physical input, and save/reload verification.
license: MIT
---

# SID-Wizard music creation

Use this as operational knowledge, not as evidence of the current machine
state. Observe before acting. Preserve existing music and saved disks.
These instructions target SID-Wizard 1.9, its normal SW keyboard layout,
and the single-SID native C64 version, not the standalone PC/TUI port.

## Start with a playable phrase

1. Inspect the current screen and disk box. If SID-Wizard is already open,
   keep it running. Otherwise load it from its catalog software disk using
   the visible directory. Do not assume a disk ID or program filename.
2. NORMAL is a suitable general-purpose player. Smaller player variants
   omit synthesis/effect features; do not assume every effect is supported.
3. Open F8 > Instant Help if the layout or a shortcut is uncertain. Check
   the configured keyboard layout; SDI and DMC mappings differ markedly.
4. Identify a writable work disk before saving. Software disks are
   protected. Select disks by catalog ID, never by a host path. Wait for
   drive activity to finish before changing disks.
5. Get one instrument and a short phrase working, play it, change a note,
   and save a first checkpoint. Do not spend the whole session building
   six instruments before establishing a playable, saveable phrase.
6. Add bass and a third voice, then make an introduction, contrast, and
   return. Save complete milestones under distinct short names. Experiment
   on a new version rather than overwriting the only known-good master.

## Physical-input rules for this resident

Shortcut names below mean **C64 keys**, not PC keyboard positions:

- Ctrl = `ctrl`; C= / CBM = `commodore`; Shift = `shift`.
- Return = `return`; STOP / Esc = `runstop`; DEL = `delete`.
- F1 through F8 have direct `f1` through `f8` aliases. Use them instead of
  constructing shifted function-key combinations unnecessarily.
- Native C64 TAB is the Ctrl key. For manual instructions saying TAB,
  use `ctrl`; Shift+TAB is `shift` + `ctrl`. Do not send a `tab` alias.
- Do not translate the manual's VICE PC mappings a second time. In
  particular, the host PC's Control often maps to C= in VICE, but the
  resident's `ctrl` alias is the actual C64 Ctrl key.
- Example: `keys({down:["ctrl","c"],duration_ms:70})` is C64 Ctrl+C.
  `keys({down:["f6"],duration_ms:70})` opens the orderlist.

Use short finite taps, release gaps where needed, and observe the result
of the first few inputs. The session often used 50–100 ms taps and short
waits; these are starting points, not guaranteed timing constants. Long
holds can repeat and corrupt notes, table values, or menu selections.
Use `type` for filenames and ordinary text, not for musical chords or
shortcuts. Respect the tools' per-response batch limit (currently 32).
After an uncertain mutation, inspect; do not silently replay it.

Prefer text observations for readable tracker fields. Use an image when
cursor position, selection color, or unreadable glyphs matter. Do not
infer a cursor's location from text alone if colors carry that information.

## Navigate and audition

| C64 key | Normal-layout action |
| --- | --- |
| F1 | Play tune from beginning |
| F2 | Play from orderlist marks |
| F3 | Play selected patterns |
| F4 / STOP | Stop/continue toggle |
| F5 | Pattern editor |
| F6 | Orderlist |
| F7 | Instrument editor |
| F8 | Menu, including load/save and Instant Help |
| Ctrl+F5 / Ctrl+K | Chord table |
| Ctrl+F7 | Tempo-program table |
| Shift+F1..F4 | Playback actions with follow-play |
| /, Shift+/ | Page down, page up |

Do not import PC-port F9/reset shortcuts into native C64 use. Context
matters: F1 in a file dialog rereads the directory, not starts playback.
F4 is a toggle, not an idempotent stop command.

## Enter notes and patterns efficiently

Space toggles edit mode in the observed normal layout. Confirm that a
single test note appears before entering a phrase. Pattern columns are:

`note / instrument-or-small-effect / effect / effect-value`

All numeric editor values are hexadecimal. Each voice references a
pattern; patterns can be reused across order positions and voices.
Editing a reused pattern changes every occurrence. Copy into a genuinely
unused pattern before making an independent variation.

### Normal SW piano layout

At the selected base octave:

| Note | C | C# | D | D# | E | F | F# | G | G# | A | A# | B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Key | z | s | x | d | c | v | g | b | h | n | j | m |

Comma and period continue with C and D of the next octave, with L for C#.
The upper row starts Q=C, 2=C#, W=D, 3=D#, E=E, R=F, 5=F#, T=G,
6=G#, Y=A, 7=A#, U=B, I=C, 9=C#, O=D, 0=D#, P=E.
Check the octave indicator rather than assuming a starting octave.

### High-value pattern shortcuts

| C64 key | Action |
| --- | --- |
| Ctrl (TAB), Shift+Ctrl | Next / previous track |
| Ctrl+1..8 | Select octave |
| Shift+A / Shift+Z | Increase / decrease auto-advance step |
| Shift+H / Shift+J | Increase / decrease highlight step |
| Shift+I | Toggle automatic instrument entry |
| Return / Shift+Return | Insert note-on / note-off |
| A or 1 in relevant column | Empty current column entry |
| DEL / Shift+DEL | Delete / insert; can change pattern length |
| Ctrl+C / Ctrl+V | Copy / paste |
| Shift+C | Set end of copy selection |
| Ctrl+Z or Ctrl+U | One-step undo |
| Ctrl+X | Cut/copy operation; verify selection first |
| Shift+Q / Shift+W | Transpose from cursor up / down |
| Ctrl+Q / Ctrl+W | Transpose octave up / down |
| Shift+V / Shift+P | Vibrato / portamento in note column |
| Shift+plus / Shift+minus | Select pattern on current track |
| Shift+Space or C=+Space | Play pattern from cursor |
| Shift+1..9 | Track mute controls; check status before full playback |

Set auto-advance to match intended note spacing before bulk entry. Verify
several rows, instrument numbers, and the final row after a batch. For
sustained phrases use note-off deliberately; an empty row is not a rest
that necessarily silences the preceding note.

## Orderlists and arrangement

F6 selects the orderlist. Return opens the pattern at the cursor;
Shift+Return opens patterns at that position. Ctrl+E finds the first empty
pattern. Ctrl+C / Ctrl+V copy/paste at the cursor; Shift+C ends selection.
Shift+Space sets all playback marks; Ctrl+Space sets the current track's
mark. F2 then auditions from those marks.

Useful values:

- `01..7F`: pattern numbers (actual available count depends on version).
- `80..8F`: downward transposition; `90..9F`: upward transposition,
  with `90` restoring original key.
- `A0..AF`: main volume; `B0..EF`: single-track tempo.
- `F0..FD`: section separator / NOP with ID.
- **`FE` (shown as -E): stop. It does NOT loop.**
- **`FF` (shown as -F), followed by `00`: jump to order position 00.**

For a synchronized full-song loop, check `FF 00` on all three orderlists.
The target is an order position, not a pattern number. Do not start an
orderlist with FE/FF or place effects immediately before these commands.
Observe playback past the final section and confirm all voices return
together. One successful start does not verify the ending or loop.

## Instruments without getting lost in tables

F7 opens instruments; plus/minus select one. Shift+N names it. Native TAB
(`ctrl`) moves among subtables. Use direct jumps rather than counting a
long chain of cursor presses:

- Shift+S: main settings.
- Shift+W: waveform/arpeggio table.
- Shift+P: pulse-width table.
- Ctrl+P / Ctrl+F: toggle pulse-width / filter reset.
- Ctrl+C, select destination instrument, Ctrl+V: copy an instrument.
  Confirm the destination before pasting.
- Return toggles applicable parameters; Shift+Space sets note-off table
  position. Ctrl+Z/U provides only one-step undo, not unlimited history.

Main settings include ADSR, hard restart, vibrato, table execution speed,
default chord, and octave shift. Check field labels after navigating;
a cursor error can change table speed instead of the envelope.

### Synthesis essentials

- ADSR consists of attack/decay and sustain/release bytes. Large sustain
  can turn a percussion hit into a held tone. Check the actual bytes of
  every copied instrument; naming it SNARE does not make it percussive.
- Common gated controls: `11` triangle, `21` saw, `41` pulse, `81` noise.
  A mistyped `C1` is not equivalent to `41`.
- WF table `FE` is a jump. In the arpeggio column `00` means root,
  `01..5F` upward semitone offsets, `80` preserves the previous value,
  and `7F` enters the chord table. Arpeggio updates can cancel slide or
  vibrato; use NOPs where pitch modulation needs to continue.
- A direct looping WF arpeggio is a practical alternative to the chord
  table: root/minor third/fifth = `00 03 07`; major = `00 04 07`.
  Copy the instrument and change the third for a major/minor pair.
- Pulse table `8x..Fx xx` sets width `xxx`; `00..7F xx` adds a delta
  for the given duration; `FE xx` jumps to a table row. Keep the initial
  width row separate from the loop jump.
- A pulse-table sequence used in the session was `84 00`, `20 18`,
  `20 E8`, `FE 01`: initialize width then loop the two sweep rows.
  This is a starting point, not a guaranteed finished sound.
- Filter table `9r xx` sets low-pass/resonance/cutoff; A selects band-pass
  and C high-pass. Timed deltas and `FE xx` jumps work similarly to pulse.
  The SID filter is shared: the leftmost controlling voice takes priority.
  Do not design three supposedly independent simultaneous filter sweeps.
- Arps and percussion can alternate on voice 3, trading sustained harmony
  for rhythmic hits. The SID still has only three simultaneous voices.

Chord-table offsets `00 03 07` and `00 04 07` encode minor and major triads.
`7E` returns to the WF arp table; `7F` loops the chord. Ctrl+N toggles
note/number entry there; Shift+K/L selects chords. If navigation is
unclear, consult help rather than accidentally editing the orderlist.

### Useful pattern effects

Big effects have a separate value column:

| Hex effect | Meaning |
| --- | --- |
| 01 / 02 / 03 | Pitch slide up / down / tone portamento |
| 05 / 06 | Attack-decay / sustain-release |
| 07 / 08 | Chord selection / vibrato amplitude and rate |
| 09 / 0A / 0B | Jump to WF / pulse / filter table row |
| 0C / 0E / 0F | Chord speed / pulse width / filter cutoff high byte |
| 10 | Main single tempo (e.g. value 05) |
| 11 / 12 | Main funktempo / main tempo program |
| 13 / 14 / 15 | Per-track tempo / funktempo / tempo program |

Instrument-column `3F` ties a note (pitch only); `50..5F` changes sustain,
`60..6F` release, `70..7F` chord. Small effect `A0..AF` sets main volume.
Effects and editor shortcuts are context-specific, not interchangeable.
Keep track tempos aligned unless intentional polymeter is the goal.

## Save, reload, and prove the result

1. Stop deliberately and open F8 > SAVE TUNE. Editable songs use SWM;
   individual instruments use SWI. Save to the writable work disk.
2. In file dialogs, TAB (`ctrl`) cycles filename/info/selector fields;
   Return approves; F7/STOP exits. F1 rereads the directory. Since 1.8,
   save dialogs need not list files automatically: a blank list does not
   mean the disk is empty or the save failed.
3. Wait for disk completion and check success before another operation.
   Keep earlier checkpoints. Never erase a disk to simplify naming.
4. Reload the exact saved version, check instruments and orderlists, then
   F1 from the beginning. Observe the transition through every section,
   the end/loop, and voice synchronization.
5. Export is optional: SID-Maker is a separate addon that converts saved
   SWM to SID or executable formats. A saved SWM is not a standalone SID.
   Do not risk the editable master or promise export without verifying it.

## Lessons from the observed session

- **Pattern Size is compressed byte usage, not row count.** Sizes 41, 42,
  and 60 can belong to equally long patterns. Do not delete rows merely
  to make these numbers match. Inspect actual row boundaries instead.
- `h` enters G#, not A; `n` enters A in the normal lower piano row.
- Recheck table cursor position before writing a loop: the session put
  `FE 01` at pulse row 00 instead of row 03 and had to restore initialization.
- Copied instruments retained unintended sustain values. Inspect envelope,
  waveform, table speed, loop destinations, and balance before final save.
- The first saved master stopped at the end because it used FE. Only a
  full playback after reload exposed this; replacing it with FF 00 and
  testing beyond the boundary established the intended loop.
- A moving clock, raster display, and advancing patterns establish that
  playback is running, not that it sounds good. Use actual audio when
  available. Otherwise describe observable notes/timing/settings without
  claiming to have heard or judged the mix.

## Provenance and operator installation note

This original summary draws on the December 7, 2026 resident composition
session for "Midnight Garage", including its user-supplied SID-Wizard 1.9
manual excerpt. Workflow anecdotes are observations from that session;
additional shortcut and hex references come from the supplied manual and
are not all independently exercised. Prefer live Instant Help on conflict.
No raw transcript, screenshots, credentials, or private reasoning belong
in this skill. Do not copy the full historical manual into project assets.

The c64-pi resident advertises this bundled skill in its system catalog.
Use `read_skill` with `skill_id: "sid-wizard"` to load it on demand. Pi
skill discovery stays disabled; no generic filesystem or shell access is
needed. Bundled skills provide knowledge, not additional capabilities.

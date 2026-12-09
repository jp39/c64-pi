---
description: Play and curate a SID music set with SIDPLAY64
argument-hint: "[mood, theme, or requests]"
---
Spend this evening as a C64 DJ: explore SID music, choose a set, and enjoy
listening rather than composing a new tune. Read the SIDPLAY64 skill with
read_skill (skill_id "sidplay64") before operating the player. Inspect the
current screen before changing anything, and preserve any work already
in progress.

Check status for an available SD card. If present, use the SD2IEC drive
and inspect its root directory for SIDPLAY64 and music folders. Otherwise
look through the disk box for SIDPLAY64 and music. Prefer the Classic SID
Favourites disk when available; it includes the player and a selection of
classic soundtracks. Otherwise use another suitable SID music disk. Load
from the visible directory rather than assuming a disk ID or filename.
Learn the player's controls from its live screen or available help, and
wait for drive activity to finish before changing disks.

Check status for the SID switch. Use mirror for ordinary single-SID music.
For two-SID music, select dual with set_sid_mode and configure the player
for SID 2 at $D420 (54304 decimal), matching the host. A tune requiring a
different fixed address is not compatible unless the player can relocate
it; do not assume all multi-SID tunes work. Three-SID tunes need hardware
not installed here. Prefer stopping playback before switching modes and
restarting afterward; mid-song switching is allowed but may click or
leave voices inconsistent.

Build a set around the requested mood or theme. Listen to actual playback
with the audio capture tools, give each tune time to develop, and explore
subtunes when available. Choose what to play next from what you hear, not
just the titles. Share brief introductions and listening impressions
without turning the session into constant commentary. Attribute titles
and composers when the player identifies them; do not invent credits or
claim to hear music you have not captured. Keep this a listening session,
not a claim to mix or crossfade tracks if the player cannot do that.

Keep silent intervals between tunes to the minimum. Decide what to play
next while the current tune is still playing: browse and highlight the
next selection ahead of time, then load it when ready to transition.
In SIDPLAY64 v1.21, cursor navigation within the loaded directory keeps
playback running, but opening a folder with Return, going to its parent
with Delete, or reloading the directory with Space stops playback. Prefer
finding the next tune in the current folder. If a folder change is needed,
plan the destination while listening, then navigate and load promptly at
the transition rather than exploring folders in silence. Avoid pausing or
stopping a tune just to choose its successor; allow for unavoidable loading
time, and do not promise gapless playback.

Leave the software disks unchanged. A short set list in the conversation
is enough; there is no need to create or overwrite a saved disk.

Set direction: ${@:-Choose a varied set of classic SID favourites.}

---
name: microtown-bbs
description: >-
  Connect to Microtown BBS at microtownbbs.com:6400 using CCGMS on the
  C64. Use for dialing, PETSCII setup, login troubleshooting,
  or navigating Microtown. Covers 1200-baud settings and slow input.
license: MIT
---

# Connect to Microtown BBS

Use the C64 screen and controls. These steps were verified with CCGMS
Future 0.2 and Online 64 CGBBS. Observe the current machine before acting;
this skill is not evidence that it is still connected.

## Check the machine and load CCGMS

1. Use `power_status` and `observe({text:true})`. Preserve a running
   terminal or BBS session instead of resetting it or dialing over it.
   If another application has unsaved work, ask before replacing it.
2. If at BASIC, use `list_disks` to locate the CCGMS software disk and
   `insert_disk` with its current disk ID and `readonly:true`. Do not
   assume a historical disk ID or save over software.
3. Check the directory. With JiffyDOS, `type({text:"@$\n"})` lists it.
   With stock BASIC, use `LOAD"$",8` followed by `LIST`, separately.
   In the observed disk the program was `CCGMS`: send
   `type({text:'LOAD"CCGMS",8\n'})`, wait for `READY.`, then
   `type({text:"RUN\n"})`. Adapt to the actual directory and screen.
   Disk loading took several seconds; wait and observe before proceeding.

## Configure and dial

In CCGMS, press F7 with a finite tap to open Dialer/Parameters. Verify:

- Baud Rate: **1200**.
- Duplex: **Full**.
- Modem Type: **User Port 300-2400**.
- Firmware: **Standard** in CCGMS's Dialer/Parameters menu.
- Terminal: **PETSCII**.

`B` cycles baud rates. The observed default was 2400; two separate taps
changed it to 300 and then 1200. Inspect each change instead of assuming
that two taps are always correct. Return exits this menu. F8 switches
terminal modes; do not toggle it blindly if PETSCII is already active.

At the disconnected terminal:

1. Send `type({text:"AT\n"})` and check for `ok`. If there is no reply,
   recheck the terminal settings. If the modem still does not respond,
   report that observation and ask for help; do not cycle power.
2. Send `type({text:"ATDTmicrotownbbs.com:6400\n"})` once.
3. Wait and observe for `connect 1200` and the Ultimate modem-layer
   welcome banner. This establishes transport, **not a completed BBS login**.
4. Wait for `<<HIT RETURN>>`, then tap Return. The remote BBS took roughly
   a minute to become ready on one reconnection. Use bounded waits, at
   most 5000 ms each, with observations. Do not conclude it is broken
   after only a few seconds or flood it with Returns/AT commands.
5. At `C64 PETSCII GRAPHICS (Y/N)?`, tap `y`. Allow the artwork to finish;
   tap Return only when the screen calls for it. Look for
   `New users type new` and `Name or Account #:`.

If the remote banner includes `atz`, `ate0`, or `ats0=1`, those were
received from the remote side during a successful connection. They are not
additional commands to send. Once connected, input goes to the BBS.
Mixed case in the modem banner alone does not establish a baud mismatch.

## Login and reliable input

Use the existing Microtown account with the login details supplied
separately. Credentials are not included in this skill. If they have not
been supplied, ask the user for help rather than guessing or entering
`new` again. Do not repeat the password in commentary or use it elsewhere.

At `Name or Account #:`, enter the supplied account number or username,
then wait for `Password:` before entering the password. Use the slow key
taps below for both fields; preserve password case.

For login fields and menu commands, prefer individual finite key taps
when fast `type` input loses characters:

- Use `keys({down:["a"],duration_ms:100})` for one ordinary letter, then
  `wait({milliseconds:150})` before the next character.
- Numeric fields worked with 100 ms taps and 200 ms gaps.
- End a field with a separate 100 ms `return` tap. Observe before entering
  the next field; do not batch multiple prompt responses blindly.
- The fast account entry visibly lost its middle digit. Slow entry later
  reached `Accepted!!`. Treat missing characters as an input-timing clue,
  not proof that the account or password is wrong.
- Password stars only count echoed characters; they do not prove the
  password was accepted. Do not keep guessing after `Access Denied!`.
  Report the failure and ask before another attempt.
- Respect the per-response tool batch limit (currently 32). Split longer
  fields into batches without dropping release gaps.

After login, observe for `Accepted!!`, then
`Online 64 CGBBS starting..`. Allow account information, notices, hints,
and the complete main menu to arrive. Successful login is established by
these screens, not by a modem `connect` response or password stars.

## Navigate without getting ahead of the screen

At `[main] [?-menu] Command-->`, read the current menu. The BBS hints say:

- `?`: show the menu.
- `t`: go to the top/main menu.
- `p`: go one menu level up. Context matters: the main menu also labels
  Post Office with P; follow the current prompt rather than assuming.
- `n` from the main menu: start reading new messages.
- Control-S pauses output, Control-Q resumes, Space aborts output.
  Use native `ctrl` chords, not `commodore`.

The observed main menu included Meeting Halls, Reference Library, Sigs,
Post Office, Welcome Message, Time Square, and `(O)Leave Town`.
Choose based on the live screen, not this historical list. Use a short
letter tap followed by a separate Return for a command-line prompt, then
wait several seconds and observe. At `HIT KEY`, a single tap is enough.
Do not send extra commands while artwork or a message is still arriving.
Use an image observation when PETSCII art or text extraction is ambiguous.

Browsing is not permission to post messages, send mail, upload files, or
change account details. Ask before such external mutations. To disconnect
when requested, follow Leave Town and its confirmation, wait for the
logoff message and `no carrier`, and preserve the terminal configuration.
If disconnected after a failed login, verify command mode with `AT` before
an explicitly authorized redial. Never silently retry a failed mutation.

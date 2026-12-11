# Resident modem use

The separate c64-host repository owns tcpser, emulated serial support,
installation, transport safety, and native validation. Follow its
`docs/modem.md` before enabling network access.

The host's modem is always attached; no launch flag is required.
Exiting the resident leaves the host and modem running. Powering off the
host stops its owned modem.

Use CCGMS/Novaterm's User Port driver at 1200 baud, PETSCII when required,
and full duplex/local echo off. No SwiftLink/Turbo232/UP9600 is supported.
Connections are plain TCP/Telnet, not SSH or HTTPS. Do not treat this as a
network sandbox. Software remains protected; save downloads/settings on a
writable storage disk.

Keep private BBS login details in the authorized private append, never
skills, versioned
files, public logs, or learned notes. See [resident setup](agent-harness.md).

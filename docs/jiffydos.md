# JiffyDOS resident setup and bookshelf

Licensed ROMs are provisioned in the separate c64-host repository. Follow
its docs/jiffydos.md, then rebuild/install that host. The resident detects
available firmware beside the selected host executable; `--system-dir`
remains an explicit operator override, mainly useful for disposable tests.

## Select firmware

The resident launcher prepares the computer before Pi opens. If no host is
running, it prefers JiffyDOS when the licensed required pair is available;
otherwise it selects stock before starting. To require a startup profile:

```bash
./scripts/c64-pi --firmware jiffydos
# Or, for software that needs the original firmware:
./scripts/c64-pi --firmware stock
```

This preference applies only when off. Any responsive running host is
attached unchanged, even if its firmware differs or is unknown. Explicit
JiffyDOS without the required pair is an error. A failed JiffyDOS launch is
never retried with stock. `--attach` requires an existing host and never
starts one.

The model's separate power tool must explicitly choose
`power_on({"firmware":"jiffydos"})` or `power_on({"firmware":"stock"})` on
every call. Missing firmware is a schema error, even when already running;
there is no tool default. Check `power_status` for active firmware and
available profiles before choosing.


## Install the manual on the shelf

Visit the [official documentation page](https://www.jiffydos.com/). Under
Documentation, download these links into `assets/bookshelf/jiffydos/`, using
the local names shown:

| Official link | Local filename |
| --- | --- |
| JiffyDOS User Manual (searchable) | `user-manual.pdf` |
| JiffyDOS Function Key Overlays | `function-key-overlays.pdf` |
| JiffyDOS C64 Installation Guide | `c64-installation.pdf` |
| JiffyDOS 1541 Installation Guide | `1541-installation.pdf` |
| JiffyDOS 1541 II Installation Guide | `1541-ii-installation.pdf` |

Create the directory first if needed. Keep existing copies rather than
silently overwriting them. Installation guides describe physical hardware
work, not emulator setup. The searchable user manual is version 6.01.

With Poppler's `pdftotext` installed, convert the manual to the fixed shelf
filename. This shell fragment refuses to overwrite an existing text file:

```bash
mkdir -p bookshelf
(
  set -o noclobber
  pdftotext -layout assets/bookshelf/jiffydos/user-manual.pdf - \
    > assets/bookshelf/jiffydos.txt
)
```

The resident exposes this as manual ID **`jiffydos`**, with the same bounded
search/read rules as the Commodore guides. For `--manual-dir DIR`, install
`jiffydos.txt` directly in that directory. Restart/reload the resident after
adding the ID or replacing cached book text. No character-prompt changes
are needed. The current local shelf already has the extracted v6.01 text.

The PDFs have a local provenance/checksum record. The official site permits
free manual downloads but asks for links to its main page and no rehosting,
except for overlays. Keep PDFs and extracted text local; they are not
MIT-licensed or redistributable project documentation.

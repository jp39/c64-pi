#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Provision a local FAT16 SID card from operator-owned player/music ZIPs.

No downloads, overwrites, or music payloads in the repository. Requires
mkfs.fat and mtools. All embedded files are read back before publication.
"""

import argparse
import collections
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import zipfile

PLAYER = "normal/sidplay64-sd2iec.prg"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def card_name(stem, used):
    # Full names must fit the C64 directory's 16 bytes, including .SID.
    # Otherwise SD2IEC falls back to FAT-generated, hard-to-read 8.3 aliases.
    title = re.sub(r"[^A-Z0-9]+", " ", stem.upper()).strip() or "TUNE"
    number = 1
    while True:
        suffix = "" if number == 1 else f" {number}"
        name = title[:12 - len(suffix)].rstrip() + suffix + ".SID"
        if name not in used:
            used.add(name)
            return name
        number += 1


def run(args):
    output = args.output.absolute()
    manifest_path = output.with_suffix(".json")
    if (output.exists() or output.is_symlink() or
            manifest_path.exists() or manifest_path.is_symlink()):
        raise FileExistsError("Choose a new image and sidecar; never overwrite")
    output.parent.mkdir(parents=True, exist_ok=True)
    manifest = {
        "format": "FAT16", "bytes": 16 * 1024 * 1024,
        "player_archive_sha256": digest(args.player.read_bytes()),
        "collection_archive_sha256": digest(args.collection.read_bytes()),
        "files": [],
    }

    with tempfile.TemporaryDirectory(prefix=".sidcard-",
                                     dir=output.parent) as temporary:
        directory = Path(temporary)
        stage = directory / "files"
        stage.mkdir()
        entries = []
        with zipfile.ZipFile(args.player) as archive:
            entries.append(("SIDPLAY64.PRG", PLAYER, archive.read(PLAYER)))
        with zipfile.ZipFile(args.collection) as archive:
            names = sorted(n for n in archive.namelist()
                           if n.startswith("Mod/") and n.endswith(".sid"))
            if len(names) != 1096:
                raise ValueError("Expected the 1,096-tune v0.73 Mod collection")
            used = collections.defaultdict(set)
            for source in names:
                stem = PurePosixPath(source).stem
                letter = stem[0].upper()
                group = letter if "A" <= letter <= "Z" else "0-9"
                name = card_name(stem, used[group])
                data = archive.read(source)
                if not data.startswith((b"PSID", b"RSID")):
                    raise ValueError(f"Not a SID file: {source}")
                entries.append((f"{group}/{name}", source, data))

        for name, source, data in entries:
            file = stage / name
            file.parent.mkdir(exist_ok=True)
            file.write_bytes(data)
            manifest["files"].append({
                "name": name, "source": source,
                "bytes": len(data), "sha256": digest(data),
            })
        # Every bucket fits the non-REU player's 164-entry browser limit.
        assert max(len(list(p.iterdir())) for p in stage.iterdir()
                   if p.is_dir()) + 1 <= 164

        image = directory / "card.img"
        with image.open("xb") as file:
            file.truncate(manifest["bytes"])
        os.chmod(image, 0o600)
        subprocess.run(["mkfs.fat", "-F", "16", "-n", "SID LIBRARY",
                        str(image)], check=True, stdout=subprocess.DEVNULL)
        subprocess.run(["mcopy", "-s", "-i", str(image),
                        *(str(p) for p in sorted(stage.iterdir())), "::"],
                       check=True)
        verify = directory / "verify"
        verify.mkdir()
        subprocess.run(["mcopy", "-s", "-i", str(image), "::*", str(verify)],
                       check=True)
        for entry in manifest["files"]:
            assert digest((verify / entry["name"]).read_bytes()) == \
                entry["sha256"], entry["name"]
        manifest["image_sha256"] = digest(image.read_bytes())
        # Atomic, no-overwrite publication on the output filesystem.
        os.link(image, output)
        with manifest_path.open("x") as file:
            json.dump(manifest, file, indent=2)
            file.write("\n")

    groups = {name.split("/")[0] for name, _, _ in entries if "/" in name}
    print(f"Created {output}: SIDPLAY64 + 1,096 tunes in {len(groups)} folders")
    print(f"Read-back verification passed; manifest: {manifest_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--player", type=Path, required=True)
    parser.add_argument("--collection", type=Path, required=True)
    parser.add_argument("output", type=Path)
    run(parser.parse_args())

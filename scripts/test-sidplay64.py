#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Validate the card made by make-sid-card.py on a disposable C64 host.

Captures remain in a fresh output directory for visual title/clock checks.
Text extraction may be unavailable for unsupported frame geometry.
"""

import argparse
import array
import hashlib
import io
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import wave

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("image", type=Path)
parser.add_argument("--output", type=Path)
parser.add_argument("--host-tools", type=Path, required=True)
parser.add_argument("--host", type=Path,
                    default=shutil.which("c64-host"))
parser.add_argument("--system-dir", type=Path)
args = parser.parse_args()
if args.host is None:
    parser.error("Provide --host or install c64-host on PATH")
args.host = Path(args.host).resolve(strict=True)
sys.path.insert(0, str(args.host_tools.resolve(strict=True)))

from capture import RemoteError
from controller import Controller

ROOT = Path(__file__).resolve().parents[1]


def screen(c):
    try:
        rows = c.screen_text()["screen_text"]["rows"]
        return "\n".join(r.rstrip() for r in rows)
    except RemoteError as error:
        if str(error) != "UnsupportedTextFrame":
            raise
        return None


def ready(process, c):
    deadline = time.monotonic() + 40
    while time.monotonic() < deadline:
        assert process.poll() is None, "Host stopped unexpectedly"
        try:
            text = screen(c)
            if text and text.strip().endswith("READY."):
                return text
        except (OSError, RemoteError):
            pass  # The first rendered text screen may not exist yet.
        time.sleep(0.1)
    raise AssertionError("C64 did not return to READY")


def key(c, name):
    c.keys(down=[name], duration_ms=80)
    time.sleep(0.17)


def snapshot(c, output, name):
    text = screen(c)
    metadata, png, audio = c.observe(audio_ms=1000)
    (output / (name + ".png")).write_bytes(png)
    (output / (name + ".wav")).write_bytes(audio)
    print(name, text or "Text unavailable: inspect the PNG", flush=True)
    return text, audio


def run(args):
    image = args.image.resolve()
    original = hashlib.sha256(image.read_bytes()).digest()
    if args.output:
        output = args.output.resolve()
        output.mkdir(mode=0o700, parents=True, exist_ok=False)
    else:
        output = Path(tempfile.mkdtemp(prefix="c64-sidplay-sd2iec-"))
    print("Disposable host and capture directory:", output, flush=True)
    system = output / "system/vice"
    system.mkdir(parents=True)
    installed = args.system_dir or (
        args.host.parent / "../share/c64-host/system").resolve()
    for source in (installed / "vice").glob("JiffyDOS*.bin"):
        shutil.copyfile(source, system / source.name)
    for name in ("software", "storage", "saves"):
        (output / name).mkdir()
    card = output / "software/SID.img"
    shutil.copyfile(image, card)
    socket = output / "host.sock"
    launch = [
        str(args.host), "--firmware", "jiffydos",
        "--socket", str(socket), "--mute",
        "--disks", str(output / "software"),
        "--storage-disks", str(output / "storage"),
        "--save-dir", str(output / "saves"),
        "--system-dir", str(output / "system"),
        "--output", str(output / "captures"), "--history-ms", "1500",
    ]
    with (output / "host.log").open("w+") as log:
        process = subprocess.Popen(
            launch, cwd=output, stdout=log, stderr=log,
            env=dict(os.environ, SDL_VIDEODRIVER="dummy",
                     SDL_AUDIODRIVER="dummy"),
        )
        try:
            c = Controller(socket)
            ready(process, c)
            c.select_drive("sd2iec")
            media = next(d for d in c.disks() if
                         (d["label"] or "").endswith(".img"))
            c.insert_disk(media["id"])
            c.type('LOAD "SIDPLAY64.PRG",8,1\n')
            assert "ERROR" not in ready(process, c)
            c.type("RUN\n")
            time.sleep(5)
            snapshot(c, output, "01-startup")
            for _ in range(6):
                key(c, "return")
                time.sleep(0.33)
            key(c, "space")
            time.sleep(4)
            text, _ = snapshot(c, output, "02-root")
            assert text and "0-9" in text and "DIR" in text, text

            # The provisioner's root order starts 0-9, A, B, C.
            for _ in range(3):
                key(c, "down")
            key(c, "return")
            time.sleep(8)
            text, _ = snapshot(c, output, "03-folder")
            assert text and "C64 303 EMUL.SID" in text, text
            # Commando is the 48th entry in this specific provisioned fixture.
            for _ in range(47):
                key(c, "down")
            text, _ = snapshot(c, output, "04-selection")
            assert text and "COMMANDO.SID" in text, text
            key(c, "return")
            time.sleep(6)
            _, audio = snapshot(c, output, "05-playing")
            with wave.open(io.BytesIO(audio), "rb") as wav:
                assert wav.getframerate() == 48000
                samples = array.array("h", wav.readframes(wav.getnframes()))
            rms = math.sqrt(sum(s * s for s in samples) / len(samples))
            assert rms > 500, rms
            print(f"Playback RMS: {rms:.1f}", flush=True)
            time.sleep(2)
            snapshot(c, output, "06-later")
            key(c, "delete")
            time.sleep(4)
            snapshot(c, output, "07-parent")
        except Exception:
            log.seek(0)
            print(log.read(), flush=True)
            raise
        finally:
            process.terminate()
            process.wait(timeout=10)
        assert process.returncode == 0

    assert hashlib.sha256(image.read_bytes()).digest() == original
    assert hashlib.sha256(card.read_bytes()).digest() == original
    print("PASS: player boot, card browsing, tune load and audible playback")
    print("Visually verify title/composer, advancing clock and parent folder")
    print("in the PNGs above. Card unchanged; no existing host was touched.")


if __name__ == "__main__":
    run(args)

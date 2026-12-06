#!/usr/bin/env bash
# Provision the optional bookshelf without starting Pi or the emulator.
set -euo pipefail
cd "$(dirname "$0")/.."

if (( $# > 1 )); then
    echo 'Usage: ./scripts/fetch-manuals.sh [DIR]' >&2
    exit 2
fi

shelf="${1:-assets/bookshelf}"
archive=https://www.zimmers.net/anonftp/pub/cbm/c64/manuals
limit=$((2 * 1024 * 1024))
mkdir -p -- "$shelf"

fetch_manual() (
    destination="$shelf/$1.txt"
    if [[ -f "$destination" && ! -L "$destination" ]]; then
        printf 'Already installed: %s\n' "$destination"
        exit 0
    fi
    if [[ -e "$destination" || -L "$destination" ]]; then
        printf 'Refusing to overwrite: %s\n' "$destination" >&2
        exit 1
    fi

    # Stage in the shelf so publishing is atomic and never replaces a file.
    temporary=$(mktemp -- "$shelf/.manual-XXXXXXXX")
    trap 'rm -f -- "$temporary"' EXIT
    status=$(curl --disable --proto '=https' --fail --silent --show-error \
        --max-time 30 --max-filesize "$limit" --output "$temporary" \
        --write-out '%{http_code}' "$archive/$2")
    if [[ "$status" != 200 ]] || (( $(wc -c < "$temporary") > limit )) ||
        ! LC_ALL=C grep -aqF 'Welcome to Project 64!' "$temporary"; then
        printf 'Expected a Project 64 text transcription: %s\n' "$2" >&2
        exit 1
    fi
    ln -T -- "$temporary" "$destination"
    printf 'Installed: %s\n' "$destination"
)

fetch_manual users-guide c64-manual.txt
fetch_manual programmers-reference c64-programmers-reference-guide.txt

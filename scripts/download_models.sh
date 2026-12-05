#!/usr/bin/env bash
set -euo pipefail

VOICE="${1:-en_US-lessac-medium}"
WHISPER_MODEL="${WHISPER_MODEL:-small.en}"
SKIP_WHISPER="${SKIP_WHISPER:-0}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PIPER_DIR="${REPO_ROOT}/models/piper"
BASE_URL="https://huggingface.co/rhasspy/piper-voices/resolve/main"

IFS='-' read -r LOCALE SPEAKER QUALITY <<< "${VOICE}"
if [[ -z "${LOCALE}" || -z "${SPEAKER:-}" || -z "${QUALITY:-}" ]]; then
    echo "Invalid voice name '${VOICE}', expected e.g. en_US-lessac-medium" >&2
    exit 1
fi
LANGUAGE="${LOCALE%%_*}"
VOICE_URL="${BASE_URL}/${LANGUAGE}/${LOCALE}/${SPEAKER}/${QUALITY}"

mkdir -p "${PIPER_DIR}"

download() {
    local url="$1"
    local target="$2"
    if [[ -s "${target}" ]]; then
        echo "Exists, skipping: ${target}"
        return
    fi
    echo "Downloading ${url}"
    curl --fail --location --silent --show-error --output "${target}.part" "${url}"
    mv "${target}.part" "${target}"
}

download "${VOICE_URL}/${VOICE}.onnx" "${PIPER_DIR}/${VOICE}.onnx"
download "${VOICE_URL}/${VOICE}.onnx.json" "${PIPER_DIR}/${VOICE}.onnx.json"

if [[ "${SKIP_WHISPER}" == "1" ]]; then
    echo "Skipping Whisper model download (SKIP_WHISPER=1)"
    exit 0
fi

echo "Pre-fetching Whisper model ${WHISPER_MODEL}"
cd "${REPO_ROOT}"
uv run python -c "import sys; from faster_whisper.utils import download_model; print(download_model(sys.argv[1]))" "${WHISPER_MODEL}"
echo "Done"

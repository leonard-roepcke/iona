#!/usr/bin/env bash
set -euo pipefail

VOICE="${1:-en_GB-southern_english_female-low}"
WHISPER_MODEL="${WHISPER_MODEL:-base.en}"
SKIP_WHISPER="${SKIP_WHISPER:-0}"
WITH_KOKORO="${WITH_KOKORO:-0}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PIPER_DIR="${REPO_ROOT}/models/piper"
KOKORO_DIR="${REPO_ROOT}/models/kokoro"
BASE_URL="https://huggingface.co/rhasspy/piper-voices/resolve/main"
KOKORO_URL="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"

IFS='-' read -r LOCALE SPEAKER QUALITY <<< "${VOICE}"
if [[ -z "${LOCALE}" || -z "${SPEAKER:-}" || -z "${QUALITY:-}" ]]; then
    echo "Invalid voice name '${VOICE}', expected e.g. en_GB-alan-medium" >&2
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

if [[ "${WITH_KOKORO}" == "1" ]]; then
    mkdir -p "${KOKORO_DIR}"
    download "${KOKORO_URL}/kokoro-v1.0.onnx" "${KOKORO_DIR}/kokoro-v1.0.onnx"
    download "${KOKORO_URL}/voices-v1.0.bin" "${KOKORO_DIR}/voices-v1.0.bin"
fi

if [[ "${SKIP_WHISPER}" == "1" ]]; then
    echo "Skipping Whisper model download (SKIP_WHISPER=1)"
    exit 0
fi

echo "Pre-fetching Whisper model ${WHISPER_MODEL}"
cd "${REPO_ROOT}"
uv run python -c "import sys; from faster_whisper.utils import download_model; print(download_model(sys.argv[1]))" "${WHISPER_MODEL}"
echo "Done"

#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
VENV_DIR="$ROOT_DIR/.venv"
BACKEND_DIR="$ROOT_DIR/backend"
PORT="${PORT:-8000}"

if [ ! -d "$VENV_DIR" ]; then
  echo "Membuat virtual environment Python di .venv ..."
  python3 -m venv "$VENV_DIR"
fi

echo "Memasang/memperbarui dependensi backend (fastapi, uvicorn, yt-dlp) ..."
"$VENV_DIR/bin/pip" install -q -r "$BACKEND_DIR/requirements.txt"

echo ""
echo "=================================================="
echo " AhaTik Web (Frontend + Backend yt-dlp) siap!"
echo " Buka di browser: http://localhost:$PORT"
echo " Tekan Ctrl+C untuk menghentikan server."
echo "=================================================="
echo ""

cd "$BACKEND_DIR"
exec "$VENV_DIR/bin/uvicorn" main:app --host 127.0.0.1 --port "$PORT"

from __future__ import annotations

import os
import sys
from pathlib import Path

import gradio as gr
import uvicorn

# Pastikan module main.py & tiktok_api.py di folder yang sama bisa diimpor
BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from main import HAS_FFMPEG, _extract_info, app as fastapi_app, detect_platform_name, validate_public_url


def preview_link(url: str) -> str:
    if not url or not url.strip():
        return "Masukkan tautan video terlebih dahulu."
    try:
        target = validate_public_url(url)
        info = _extract_info(target)
        platform = detect_platform_name(info.get("extractor_key") or info.get("extractor"), target)
        title = info.get("title") or info.get("description") or f"Video {platform}"
        author = info.get("uploader") or info.get("channel") or platform
        return (
            f"Platform: {platform}\n"
            f"Judul: {title}\n"
            f"Kreator: {author}\n"
            f"ffmpeg: {'Tersedia (video + audio tergabung)' if HAS_FFMPEG else 'Tidak tersedia'}\n"
            f"Status: Siap diunduh melalui frontend AhaTik Web!"
        )
    except Exception as exc:
        return f"Gagal memproses tautan: {exc}"


with gr.Blocks(title="AhaTik Web Backend API") as demo:
    gr.Markdown(
        "# AhaTik Web Backend (FastAPI + yt-dlp + ffmpeg)\n"
        "Backend multi-platform gratis untuk [AhaTik Web](https://ahhatik-download.netlify.app/).\n\n"
        "Endpoint API aktif di origin ini: `/health`, `POST /api/extract`, `/api/info`, `/api/download`, dan `/api/tiktok/*`."
    )
    url_box = gr.Textbox(
        label="Tes Tautan Video (TikTok / Pinterest / IG / FB / Threads / X)",
        placeholder="https://www.pinterest.com/pin/...",
    )
    check_btn = gr.Button("Cek Metadata", variant="primary")
    output_box = gr.Textbox(label="Hasil", lines=6)
    check_btn.click(fn=preview_link, inputs=url_box, outputs=output_box)

# Mount Gradio UI di root '/' tanpa mengganggu endpoint /health dan /api/*
combined_app = gr.mount_gradio_app(fastapi_app, demo, path="/")

if __name__ == "__main__":
    port = int(os.getenv("PORT", "7860"))
    uvicorn.run(combined_app, host="0.0.0.0", port=port)

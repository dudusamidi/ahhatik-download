from __future__ import annotations

import os
import sys
import threading
from pathlib import Path

import gradio as gr
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

try:
    import spaces

    @spaces.GPU(duration=10)
    def _zerogpu_keepalive() -> str:
        return "ok"
except Exception:
    pass

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from main import (
    HAS_FFMPEG,
    _extract_info,
    detect_platform_name,
    download_media,
    extract_media,
    get_media_info,
    health,
    validate_public_url,
)
from tiktok_api import router as tiktok_router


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
        "# AhaTik Web Backend (Gradio + FastAPI + yt-dlp + ffmpeg)\n"
        "Backend multi-platform gratis untuk [AhaTik Web](https://ahhatik-download.netlify.app/).\n\n"
        "Endpoint API aktif: `/health`, `POST /api/extract`, `/api/info`, `/api/download`, dan `/api/tiktok/*`."
    )
    url_box = gr.Textbox(
        label="Tes Tautan Video (TikTok / Pinterest / IG / FB / Threads / X)",
        placeholder="https://www.pinterest.com/pin/...",
    )
    check_btn = gr.Button("Cek Metadata", variant="primary")
    output_box = gr.Textbox(label="Hasil", lines=6)
    check_btn.click(fn=preview_link, inputs=url_box, outputs=output_box)


def attach_api_routes(target_app) -> None:
    # Bangun router terpisah lalu sisipkan DI DEPAN route catch-all Gradio
    api_tmp = FastAPI()
    api_tmp.add_api_route("/health", health, methods=["GET"])
    api_tmp.add_api_route("/api/extract", extract_media, methods=["POST"])
    api_tmp.add_api_route("/api/info", get_media_info, methods=["GET"])
    api_tmp.add_api_route("/api/download", download_media, methods=["GET"])
    api_tmp.include_router(tiktok_router)

    # Sisipkan di awal agar tidak tertangkap oleh SPA catch-all milik Gradio 6
    target_app.router.routes[:0] = list(api_tmp.router.routes)

    # Pastikan CORS diizinkan untuk Netlify frontend
    try:
        raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
        origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]
        target_app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["*"],
            expose_headers=["Content-Disposition"],
        )
    except Exception:
        pass


if __name__ == "__main__":
    demo.launch(prevent_thread_lock=True)
    attach_api_routes(demo.app)
    threading.Event().wait()

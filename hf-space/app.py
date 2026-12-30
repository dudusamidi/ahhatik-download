from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import quote

import gradio as gr
import gradio.routes as gr_routes
from fastapi import FastAPI, Request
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
    ExtractRequest,
    ExtractResponse,
    _extract_info,
    detect_platform_name,
    download_media,
    extract_media,
    get_media_info,
    health,
    pick_direct_urls,
    validate_public_url,
)
from tiktok_api import router as tiktok_router

_orig_create_app = gr_routes.App.create_app


def _extract_media_gradio_proxy(body: ExtractRequest, request: Request) -> ExtractResponse:
    """Versi /gradio_api/api/extract agar videoUrl/audioUrl memakai HTTPS & prefix /gradio_api."""
    target_url = validate_public_url(body.url)
    info = _extract_info(target_url)
    platform = body.platform.strip() or detect_platform_name(
        info.get("extractor_key") or info.get("extractor"),
        target_url,
    )
    direct_video, direct_audio = pick_direct_urls(info)

    proto = request.headers.get("x-forwarded-proto") or request.url.scheme or "https"
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    base_url = f"{proto}://{host}/gradio_api"
    encoded_url = quote(target_url, safe="")

    video_url = direct_video or f"{base_url}/api/download?url={encoded_url}&format_id=best&audio_only=false"
    audio_url = direct_audio or f"{base_url}/api/download?url={encoded_url}&format_id=bestaudio/best&audio_only=true"

    return ExtractResponse(
        title=str(info.get("title") or info.get("description") or f"Video {platform}"),
        author=str(info.get("uploader") or info.get("channel") or info.get("creator") or platform),
        thumbnail=str(info.get("thumbnail") or ""),
        videoUrl=video_url,
        audioUrl=audio_url,
    )


def _install_api_routes(app) -> None:
    if getattr(app, "_ahatik_routes_installed", False):
        return
    setattr(app, "_ahatik_routes_installed", True)

    api_tmp = FastAPI()
    # Route standar (untuk akses langsung)
    api_tmp.add_api_route("/health", health, methods=["GET"])
    api_tmp.add_api_route("/api/extract", extract_media, methods=["POST"])
    api_tmp.add_api_route("/api/info", get_media_info, methods=["GET"])
    api_tmp.add_api_route("/api/download", download_media, methods=["GET"])
    api_tmp.include_router(tiktok_router)

    # Route di bawah /gradio_api/ (diproxy penuh oleh SvelteKit Gradio 6 di HF Spaces)
    api_tmp.add_api_route("/gradio_api/health", health, methods=["GET"])
    api_tmp.add_api_route("/gradio_api/api/extract", _extract_media_gradio_proxy, methods=["POST"])
    api_tmp.add_api_route("/gradio_api/api/info", get_media_info, methods=["GET"])
    api_tmp.add_api_route("/gradio_api/api/download", download_media, methods=["GET"])
    api_tmp.include_router(tiktok_router, prefix="/gradio_api")

    app.router.routes[:0] = list(api_tmp.router.routes)

    raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
    origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )


def _patched_create_app(*args, **kwargs):
    app = _orig_create_app(*args, **kwargs)
    _install_api_routes(app)
    return app


gr_routes.App.create_app = (
    staticmethod(_patched_create_app)
    if isinstance(gr_routes.App.__dict__.get("create_app"), staticmethod)
    else _patched_create_app
)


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
        "Endpoint API aktif melalui Gradio proxy: `/gradio_api/health`, `POST /gradio_api/api/extract`, `/gradio_api/api/download`, dan `/gradio_api/api/tiktok/*`."
    )
    url_box = gr.Textbox(
        label="Tes Tautan Video (TikTok / Pinterest / IG / FB / Threads / X)",
        placeholder="https://www.pinterest.com/pin/...",
    )
    check_btn = gr.Button("Cek Metadata", variant="primary")
    output_box = gr.Textbox(label="Hasil", lines=6)
    check_btn.click(fn=preview_link, inputs=url_box, outputs=output_box)


if __name__ == "__main__":
    demo.launch()

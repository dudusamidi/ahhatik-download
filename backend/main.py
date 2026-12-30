from __future__ import annotations

import ipaddress
import os
import re
import shutil
import socket
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

import yt_dlp
from fastapi import BackgroundTasks, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from tiktok_api import router as tiktok_router

app = FastAPI(
    title="AhaTik Web Multi-Platform API",
    description=(
        "Backend FastAPI + yt-dlp untuk mengunduh media dari TikTok, Pinterest, "
        "Instagram, Facebook, Threads, dan X.com dengan konfigurasi CORS."
    ),
    version="1.1.0",
)

raw_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
allowed_origins = (
    ["*"]
    if raw_origins == "*"
    else [o.strip() for o in raw_origins.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

app.include_router(tiktok_router)

def _find_ffmpeg() -> str | None:
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        return exe if exe and os.path.isfile(exe) else None
    except Exception:
        return None


FFMPEG_PATH = _find_ffmpeg()
HAS_FFMPEG = FFMPEG_PATH is not None


class ExtractRequest(BaseModel):
    url: str = Field(..., description="Tautan media dari TikTok, Pinterest, Instagram, Facebook, Threads, atau X.com")
    platform: str = Field("", description="Nama/kode platform (opsional, akan dideteksi otomatis jika kosong)")


class ExtractResponse(BaseModel):
    title: str
    author: str
    thumbnail: str
    videoUrl: str
    audioUrl: str


def _is_blocked_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_public_url(raw_url: str) -> str:
    url = raw_url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL tidak boleh kosong.")

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(
            status_code=400,
            detail="URL harus menggunakan http:// atau https:// yang valid.",
        )

    hostname = parsed.hostname.lower()
    if hostname in ("localhost", "localhost.localdomain"):
        raise HTTPException(status_code=400, detail="Hostname lokal tidak diizinkan.")

    try:
        addr_info = socket.getaddrinfo(
            hostname,
            parsed.port or (443 if parsed.scheme == "https" else 80),
        )
    except socket.gaierror as exc:
        raise HTTPException(status_code=400, detail="Domain tidak dapat dijangkau.") from exc

    for entry in addr_info:
        ip_str = entry[4][0]
        if _is_blocked_ip(ip_str):
            raise HTTPException(
                status_code=400,
                detail="Akses ke alamat IP internal tidak diizinkan.",
            )

    return url


def sanitize_filename(name: str, fallback: str = "ahatik-media") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", name or "").strip("-.")
    return cleaned[:70] or fallback


def detect_platform_name(extractor: str | None, url: str) -> str:
    ext = (extractor or "").lower()
    host = (urlparse(url).hostname or "").lower()

    if "tiktok" in ext or "tiktok.com" in host:
        return "TikTok"
    if "pinterest" in ext or "pinterest." in host or "pin.it" in host:
        return "Pinterest"
    if "instagram" in ext or "instagram.com" in host or "instagr.am" in host:
        return "Instagram"
    if "facebook" in ext or "facebook.com" in host or "fb.watch" in host or "fb.com" in host:
        return "Facebook"
    if "threads" in ext or "threads.net" in host or "threads.com" in host:
        return "Threads"
    if "twitter" in ext or "x.com" in host or "twitter.com" in host or "t.co" in host:
        return "X"
    return extractor or host or "Media"


def pick_direct_urls(info: dict[str, Any]) -> tuple[str, str]:
    raw_formats = info.get("formats") or []
    best_video = ""
    best_video_score = (-1, -1, -1)
    best_audio = ""
    best_audio_score = -1.0

    for fmt in raw_formats:
        fmt_url = fmt.get("url") or ""
        if not fmt_url or not fmt_url.startswith(("http://", "https://")):
            continue
        vcodec = fmt.get("vcodec")
        acodec = fmt.get("acodec")
        has_video = bool(vcodec and vcodec != "none")
        has_audio = bool(acodec and acodec != "none")
        ext = (fmt.get("ext") or "").lower()

        if has_video and has_audio:
            height = int(fmt.get("height") or 0)
            is_mp4 = 1 if ext == "mp4" else 0
            score = (is_mp4, height, int(fmt.get("tbr") or 0))
            if score > best_video_score:
                best_video_score = score
                best_video = fmt_url
        elif has_audio and not has_video:
            abr = float(fmt.get("abr") or fmt.get("tbr") or 0)
            if abr >= best_audio_score:
                best_audio_score = abr
                best_audio = fmt_url

    if not best_video:
        direct_url = info.get("url") or ""
        if isinstance(direct_url, str) and direct_url.startswith(("http://", "https://")):
            best_video = direct_url

    return best_video, best_audio


def pick_formats(info: dict[str, Any]) -> list[dict[str, Any]]:
    raw_formats = info.get("formats") or []
    options: list[dict[str, Any]] = [
        {
            "format_id": "best",
            "label": "Video Terbaik (Otomatis)",
            "ext": "mp4",
            "filesize": info.get("filesize") or info.get("filesize_approx"),
            "type": "video",
            "audio_only": False,
        }
    ]
    seen_labels: set[str] = set()

    video_candidates = []
    for fmt in raw_formats:
        vcodec = fmt.get("vcodec")
        acodec = fmt.get("acodec")
        if not vcodec or vcodec == "none":
            continue
        height = fmt.get("height") or 0
        ext = fmt.get("ext") or "mp4"
        has_audio = bool(acodec and acodec != "none")
        if not has_audio and not HAS_FFMPEG:
            continue
        if height <= 0:
            continue
        video_candidates.append(
            (height, 1 if has_audio else 0, 1 if ext == "mp4" else 0, fmt)
        )

    video_candidates.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)

    for height, has_audio, _, fmt in video_candidates:
        label = f"Video {height}p"
        if label in seen_labels:
            continue
        seen_labels.add(label)
        fmt_id = str(fmt.get("format_id") or "")
        if not fmt_id:
            continue
        fmt_selector = f"{fmt_id}+bestaudio/best" if (not has_audio and HAS_FFMPEG) else fmt_id
        options.append(
            {
                "format_id": fmt_selector,
                "label": label,
                "ext": "mp4" if (not has_audio and HAS_FFMPEG) else (fmt.get("ext") or "mp4"),
                "filesize": fmt.get("filesize") or fmt.get("filesize_approx"),
                "type": "video",
                "audio_only": False,
            }
        )
        if len(seen_labels) >= 5:
            break

    options.append(
        {
            "format_id": "bestaudio/best",
            "label": "Audio MP3" if HAS_FFMPEG else "Audio Terbaik",
            "ext": "mp3" if HAS_FFMPEG else "m4a",
            "filesize": None,
            "type": "audio",
            "audio_only": True,
        }
    )
    return options


def cleanup_temp_dir(path: str) -> None:
    shutil.rmtree(path, ignore_errors=True)


def extract_error_message(exc: Exception) -> str:
    msg = str(exc).strip()
    if "Private" in msg or "login" in msg.lower() or "cookies" in msg.lower():
        return "Konten bersifat privat atau memerlukan login untuk diakses."
    if "DRM" in msg:
        return "Konten dilindungi DRM dan tidak dapat diunduh."
    if "Unsupported URL" in msg:
        return "Tautan ini belum didukung oleh yt-dlp."
    return msg or "Gagal memproses tautan."


def _extract_info(target_url: str) -> dict[str, Any]:
    ydl_opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "socket_timeout": 20,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(target_url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        raise HTTPException(status_code=422, detail=extract_error_message(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Kesalahan server: {extract_error_message(exc)}",
        ) from exc

    if not info:
        raise HTTPException(status_code=404, detail="Metadata media tidak ditemukan.")

    if info.get("_type") == "playlist" and info.get("entries"):
        first = next((entry for entry in info["entries"] if entry), None)
        if first:
            info = first
    return info


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "yt_dlp_version": yt_dlp.version.__version__,
        "ffmpeg": HAS_FFMPEG,
    }


@app.post("/api/extract", response_model=ExtractResponse)
def extract_media(body: ExtractRequest, request: Request) -> ExtractResponse:
    """
    Kontrak utama untuk app.js:
    Request JSON:  { "url": "...", "platform": "tiktok|pinterest|instagram|facebook|threads|x" }
    Response JSON: { "title": "...", "author": "...", "thumbnail": "...", "videoUrl": "...", "audioUrl": "..." }
    """
    target_url = validate_public_url(body.url)
    info = _extract_info(target_url)

    platform = body.platform.strip() or detect_platform_name(
        info.get("extractor_key") or info.get("extractor"),
        target_url,
    )
    direct_video, direct_audio = pick_direct_urls(info)

    base_url = str(request.base_url).rstrip("/")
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


@app.get("/api/info")
def get_media_info(url: str = Query(..., description="URL media dari platform yang didukung")) -> dict[str, Any]:
    target_url = validate_public_url(url)
    info = _extract_info(target_url)
    platform = detect_platform_name(info.get("extractor_key") or info.get("extractor"), target_url)

    return {
        "id": str(info.get("id") or ""),
        "platform": platform,
        "title": info.get("title") or info.get("description") or f"Video {platform}",
        "author": info.get("uploader") or info.get("channel") or info.get("creator") or platform,
        "author_handle": info.get("uploader_id") or "",
        "thumbnail": info.get("thumbnail") or "",
        "duration": info.get("duration") or 0,
        "view_count": info.get("view_count"),
        "like_count": info.get("like_count"),
        "comment_count": info.get("comment_count"),
        "source_url": target_url,
        "formats": pick_formats(info),
    }


@app.get("/api/download")
def download_media(
    background_tasks: BackgroundTasks,
    url: str = Query(..., description="URL media"),
    format_id: str = Query("best", description="ID format dari /api/info"),
    audio_only: bool = Query(False, description="Set true untuk unduh audio saja"),
):
    target_url = validate_public_url(url)

    if not re.fullmatch(r"[a-zA-Z0-9_+/.,:=\[\]\- ]{1,80}", format_id):
        raise HTTPException(status_code=400, detail="Parameter format_id tidak valid.")

    tmp_dir = tempfile.mkdtemp(prefix="ahatik_")
    output_template = os.path.join(tmp_dir, "%(id)s.%(ext)s")

    ydl_opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "outtmpl": output_template,
        "socket_timeout": 30,
        "max_filesize": 250 * 1024 * 1024,
    }
    if FFMPEG_PATH:
        ydl_opts["ffmpeg_location"] = FFMPEG_PATH

    if audio_only:
        ydl_opts["format"] = "bestaudio/best"
        if HAS_FFMPEG:
            ydl_opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }
            ]
    else:
        if format_id == "best":
            ydl_opts["format"] = (
                "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best"
                if HAS_FFMPEG
                else "best[ext=mp4]/best/bestvideo[ext=mp4]/bestvideo"
            )
        else:
            ydl_opts["format"] = format_id
        if HAS_FFMPEG:
            ydl_opts["merge_output_format"] = "mp4"

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(target_url, download=True)
    except yt_dlp.utils.DownloadError as exc:
        cleanup_temp_dir(tmp_dir)
        raise HTTPException(status_code=422, detail=extract_error_message(exc)) from exc
    except Exception as exc:
        cleanup_temp_dir(tmp_dir)
        raise HTTPException(
            status_code=500,
            detail=f"Gagal mengunduh media: {extract_error_message(exc)}",
        ) from exc

    files = sorted(Path(tmp_dir).glob("*"), key=lambda p: p.stat().st_size, reverse=True)
    if not files:
        cleanup_temp_dir(tmp_dir)
        raise HTTPException(status_code=404, detail="File hasil unduhan tidak ditemukan.")

    file_path = files[0]
    raw_title = (info or {}).get("title") or (info or {}).get("id") or "ahatik-media"
    download_name = f"{sanitize_filename(raw_title)}{file_path.suffix or '.mp4'}"

    background_tasks.add_task(cleanup_temp_dir, tmp_dir)

    return FileResponse(
        path=str(file_path),
        filename=download_name,
        media_type="application/octet-stream",
    )


# Layani frontend statis jika dijalankan langsung dari folder proyek (tanpa VPS / tanpa Docker)
ROOT_DIR = Path(__file__).resolve().parent.parent
if (ROOT_DIR / "index.html").is_file():
    if (ROOT_DIR / "icons").is_dir():
        app.mount("/icons", StaticFiles(directory=str(ROOT_DIR / "icons")), name="icons")

    @app.get("/", include_in_schema=False)
    def serve_index():
        return FileResponse(str(ROOT_DIR / "index.html"))

    @app.get("/{filename}", include_in_schema=False)
    def serve_static_file(filename: str):
        allowed = {
            "index.html",
            "style.css",
            "app.js",
            "sw.js",
            "manifest.webmanifest",
            "terms.html",
            "privacy.html",
        }
        if filename in allowed:
            file_path = ROOT_DIR / filename
            if file_path.is_file():
                return FileResponse(str(file_path))
        raise HTTPException(status_code=404, detail="File tidak ditemukan.")

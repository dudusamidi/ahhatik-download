from __future__ import annotations

import json
import os
import secrets
import shutil
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

import yt_dlp
from fastapi import APIRouter, BackgroundTasks, Cookie, Header, HTTPException, Query, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tiktok", tags=["TikTok Upload"])

BACKEND_DIR = Path(__file__).resolve().parent
SESSION_COOKIE_NAME = "ahatik_tt_session"
SESSION_TTL_SECONDS = 3600 * 12

# Penyimpanan sesi sementara di memori (untuk penggunaan lokal/dev).
# Untuk produksi multi-user, gunakan Redis atau database terenkripsi.
_oauth_states: dict[str, float] = {}
_sessions: dict[str, dict[str, Any]] = {}


def _load_dotenv_file(env_path: Path) -> None:
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


_load_dotenv_file(BACKEND_DIR / ".env")


def _get_config() -> dict[str, str]:
    return {
        "client_key": os.getenv("TIKTOK_CLIENT_KEY", "").strip(),
        "client_secret": os.getenv("TIKTOK_CLIENT_SECRET", "").strip(),
        "redirect_uri": os.getenv(
            "TIKTOK_REDIRECT_URI",
            "http://127.0.0.1:8000/api/tiktok/callback",
        ).strip(),
        "scopes": os.getenv("TIKTOK_SCOPES", "user.info.basic,video.upload").strip(),
    }


def _is_configured(cfg: dict[str, str]) -> bool:
    return bool(
        cfg["client_key"]
        and cfg["client_secret"]
        and not cfg["client_key"].startswith("your_")
        and not cfg["client_secret"].startswith("your_")
    )


def _prune_expired() -> None:
    now = time.time()
    for state, created in list(_oauth_states.items()):
        if now - created > 600:
            _oauth_states.pop(state, None)
    for sid, sess in list(_sessions.items()):
        if now > float(sess.get("expires_at", 0)):
            _sessions.pop(sid, None)


def _find_ffmpeg() -> str | None:
    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        return sys_ffmpeg
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        return exe if exe and os.path.isfile(exe) else None
    except Exception:
        return None


def _http_json_request(
    url: str,
    method: str = "POST",
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 30,
) -> tuple[int, dict[str, Any]]:
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            body = json.loads(raw) if raw else {}
        except Exception:
            body = {"raw": raw}
        return exc.code, body


class UploadDraftRequest(BaseModel):
    sourceUrl: str = Field(..., description="URL sumber video yang akan diunduh lalu dikirim ke Draft TikTok")
    caption: str = Field("", description="Catatan/judul video (opsional)")


def _get_frontend_url() -> str:
    explicit = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
    if explicit.startswith(("http://", "https://")):
        return explicit
    allowed = os.getenv("ALLOWED_ORIGINS", "").strip()
    if allowed and allowed != "*":
        first = allowed.split(",")[0].strip().rstrip("/")
        if first.startswith(("http://", "https://")):
            return first
    return ""


def _resolve_session_id(
    cookie_sid: str | None,
    header_sid: str | None,
) -> str | None:
    if header_sid and header_sid.strip():
        return header_sid.strip()
    if cookie_sid and cookie_sid.strip():
        return cookie_sid.strip()
    return None


@router.get("/status")
def tiktok_status(
    ahatik_tt_session: str | None = Cookie(default=None),
    x_tiktok_session: str | None = Header(default=None),
) -> dict[str, Any]:
    _prune_expired()
    cfg = _get_config()
    configured = _is_configured(cfg)
    sid = _resolve_session_id(ahatik_tt_session, x_tiktok_session)
    session = _sessions.get(sid or "") if sid else None
    connected = bool(session and session.get("access_token"))

    return {
        "configured": configured,
        "connected": connected,
        "open_id": session.get("open_id") if connected else None,
        "display_name": session.get("display_name") if connected else None,
        "avatar_url": session.get("avatar_url") if connected else None,
        "scopes": session.get("scopes", []) if connected else cfg["scopes"].split(","),
        "redirect_uri": cfg["redirect_uri"],
    }


@router.get("/login")
def tiktok_login():
    _prune_expired()
    cfg = _get_config()
    if not _is_configured(cfg):
        raise HTTPException(
            status_code=400,
            detail=(
                "Kredensial TikTok belum dikonfigurasi. Salin backend/.env.example "
                "menjadi backend/.env lalu isi TIKTOK_CLIENT_KEY dan TIKTOK_CLIENT_SECRET."
            ),
        )

    state = secrets.token_urlsafe(24)
    _oauth_states[state] = time.time()

    params = urllib.parse.urlencode(
        {
            "client_key": cfg["client_key"],
            "response_type": "code",
            "scope": cfg["scopes"],
            "redirect_uri": cfg["redirect_uri"],
            "state": state,
        }
    )
    return RedirectResponse(f"https://www.tiktok.com/v2/auth/authorize/?{params}")


@router.get("/callback")
def tiktok_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
):
    _prune_expired()
    frontend_base = _get_frontend_url()
    if error:
        target = f"{frontend_base}/?tiktok=error&reason={urllib.parse.quote(error)}" if frontend_base else f"/?tiktok=error&reason={urllib.parse.quote(error)}"
        return RedirectResponse(target)
    if not code or not state or state not in _oauth_states:
        target = f"{frontend_base}/?tiktok=error&reason=invalid_state" if frontend_base else "/?tiktok=error&reason=invalid_state"
        return RedirectResponse(target)

    _oauth_states.pop(state, None)
    cfg = _get_config()
    if not _is_configured(cfg):
        target = f"{frontend_base}/?tiktok=error&reason=not_configured" if frontend_base else "/?tiktok=error&reason=not_configured"
        return RedirectResponse(target)

    form_data = urllib.parse.urlencode(
        {
            "client_key": cfg["client_key"],
            "client_secret": cfg["client_secret"],
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": cfg["redirect_uri"],
        }
    ).encode("utf-8")

    status_code, payload = _http_json_request(
        "https://open.tiktokapis.com/v2/oauth/token/",
        method="POST",
        data=form_data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )

    access_token = payload.get("access_token")
    if status_code != 200 or not access_token:
        reason = payload.get("error_description") or payload.get("error") or f"http_{status_code}"
        target = f"{frontend_base}/?tiktok=error&reason={urllib.parse.quote(str(reason))}" if frontend_base else f"/?tiktok=error&reason={urllib.parse.quote(str(reason))}"
        return RedirectResponse(target)

    sid = secrets.token_urlsafe(32)
    expires_in = int(payload.get("expires_in") or SESSION_TTL_SECONDS)

    display_name = ""
    avatar_url = ""
    try:
        info_status, info_payload = _http_json_request(
            "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url",
            method="GET",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=15,
        )
        if info_status == 200:
            user_data = (info_payload.get("data") or {}).get("user") or {}
            display_name = str(user_data.get("display_name") or "").strip()
            avatar_url = str(user_data.get("avatar_url") or "").strip()
    except Exception:
        pass

    _sessions[sid] = {
        "access_token": access_token,
        "refresh_token": payload.get("refresh_token"),
        "open_id": payload.get("open_id"),
        "display_name": display_name,
        "avatar_url": avatar_url,
        "scopes": str(payload.get("scope") or "").split(","),
        "expires_at": time.time() + min(expires_in, SESSION_TTL_SECONDS),
    }

    target = f"{frontend_base}/?tiktok=connected&tt_session={urllib.parse.quote(sid)}" if frontend_base else f"/?tiktok=connected&tt_session={urllib.parse.quote(sid)}"
    redirect = RedirectResponse(target)
    redirect.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=sid,
        httponly=True,
        samesite="none" if frontend_base.startswith("https://") else "lax",
        secure=frontend_base.startswith("https://"),
        max_age=min(expires_in, SESSION_TTL_SECONDS),
    )
    return redirect


@router.post("/logout")
def tiktok_logout(
    response: Response,
    ahatik_tt_session: str | None = Cookie(default=None),
    x_tiktok_session: str | None = Header(default=None),
) -> dict[str, Any]:
    sid = _resolve_session_id(ahatik_tt_session, x_tiktok_session)
    if sid:
        _sessions.pop(sid, None)
    response.delete_cookie(SESSION_COOKIE_NAME)
    return {"ok": True}


def _cleanup_dir(path: str) -> None:
    shutil.rmtree(path, ignore_errors=True)


@router.post("/upload-draft")
def upload_video_to_tiktok_draft(
    body: UploadDraftRequest,
    background_tasks: BackgroundTasks,
    ahatik_tt_session: str | None = Cookie(default=None),
    x_tiktok_session: str | None = Header(default=None),
) -> dict[str, Any]:
    _prune_expired()
    sid = _resolve_session_id(ahatik_tt_session, x_tiktok_session)
    session = _sessions.get(sid or "") if sid else None
    if not session or not session.get("access_token"):
        raise HTTPException(
            status_code=401,
            detail="Belum terhubung ke akun TikTok. Klik tombol 'Hubungkan TikTok' terlebih dahulu.",
        )

    parsed = urllib.parse.urlparse(body.sourceUrl.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="sourceUrl tidak valid.")

    access_token = str(session["access_token"])
    ffmpeg_path = _find_ffmpeg()
    tmp_dir = tempfile.mkdtemp(prefix="ahatik_tt_")
    output_template = os.path.join(tmp_dir, "%(id)s.%(ext)s")

    ydl_opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "outtmpl": output_template,
        "socket_timeout": 30,
        "max_filesize": 250 * 1024 * 1024,
        "format": (
            "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best"
            if ffmpeg_path
            else "best[ext=mp4]/best/bestvideo[ext=mp4]/bestvideo"
        ),
    }
    if ffmpeg_path:
        ydl_opts["ffmpeg_location"] = ffmpeg_path
        ydl_opts["merge_output_format"] = "mp4"

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.extract_info(body.sourceUrl.strip(), download=True)

        files = sorted(Path(tmp_dir).glob("*"), key=lambda p: p.stat().st_size, reverse=True)
        if not files:
            raise HTTPException(status_code=404, detail="Gagal mengunduh file video untuk dikirim ke TikTok.")

        video_path = files[0]
        video_size = video_path.stat().st_size
        if video_size <= 0:
            raise HTTPException(status_code=400, detail="File video kosong.")

        # Langkah 1: Init Upload ke Inbox/Draft TikTok
        init_payload = json.dumps(
            {
                "source_info": {
                    "source": "FILE_UPLOAD",
                    "video_size": video_size,
                    "chunk_size": video_size,
                    "total_chunk_count": 1,
                }
            }
        ).encode("utf-8")

        init_status, init_data = _http_json_request(
            "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
            method="POST",
            data=init_payload,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json; charset=UTF-8",
            },
            timeout=30,
        )

        upload_url = (init_data.get("data") or {}).get("upload_url")
        publish_id = (init_data.get("data") or {}).get("publish_id")
        if init_status not in (200, 201) or not upload_url:
            err_obj = init_data.get("error") or {}
            err_code = str(err_obj.get("code") or "").strip()
            err_msg = str(err_obj.get("message") or "").strip()
            combined = f"{err_code} {err_msg}".lower()
            if "spam_risk_too_many_pending_share" in combined:
                detail = (
                    "Batas draft tertunda di TikTok sudah penuh (maks. ~5 video pending dalam 24 jam). "
                    "Buka aplikasi TikTok → Kotak Masuk / Draft, lalu posting atau hapus beberapa draft terlebih dahulu."
                )
            elif "spam_risk_too_many_posts" in combined:
                detail = "Batas posting harian akun TikTok sudah tercapai. Silakan coba lagi setelah 24 jam."
            elif "rate_limit" in combined:
                detail = "Terlalu banyak permintaan ke TikTok. Tunggu beberapa menit lalu coba lagi."
            elif "access_token_invalid" in combined or "scope_not_authorized" in combined:
                detail = "Sesi TikTok sudah kedaluwarsa atau belum memiliki izin video.upload. Klik 'Ganti Akun' atau 'Hubungkan TikTok' ulang."
            else:
                detail = f"Gagal inisialisasi upload TikTok: {err_msg or err_code or f'HTTP {init_status}'}"
            raise HTTPException(status_code=502, detail=detail)

        # Langkah 2: Upload byte video ke upload_url TikTok
        video_bytes = video_path.read_bytes()
        put_req = urllib.request.Request(
            upload_url,
            data=video_bytes,
            method="PUT",
            headers={
                "Content-Type": "video/mp4",
                "Content-Length": str(video_size),
                "Content-Range": f"bytes 0-{video_size - 1}/{video_size}",
            },
        )
        with urllib.request.urlopen(put_req, timeout=120) as put_resp:
            if put_resp.status not in (200, 201, 204):
                raise HTTPException(
                    status_code=502,
                    detail=f"Upload file video ke TikTok gagal dengan status {put_resp.status}.",
                )

        background_tasks.add_task(_cleanup_dir, tmp_dir)
        return {
            "ok": True,
            "publish_id": publish_id,
            "message": "Video berhasil dikirim ke Draft / Kotak Masuk aplikasi TikTok kamu!",
        }
    except HTTPException:
        _cleanup_dir(tmp_dir)
        raise
    except Exception as exc:
        _cleanup_dir(tmp_dir)
        raise HTTPException(status_code=500, detail=f"Gagal mengunggah ke TikTok: {exc}") from exc

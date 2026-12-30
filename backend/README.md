---
title: AhaTik Web Backend
emoji: 🎬
colorFrom: pink
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
---

# AhaTik Web Backend (FastAPI + yt-dlp + ffmpeg)

Backend API multi-platform untuk **AhaTik Web** (`https://ahhatik-download.netlify.app/`).

## Endpoints
- `GET /health` — Cek status server, versi `yt-dlp`, dan ketersediaan `ffmpeg`.
- `POST /api/extract` — Ekstrak metadata & URL unduhan (`{ url, platform }` → `{ title, author, thumbnail, videoUrl, audioUrl }`).
- `GET /api/info?url=...` — Metadata lengkap & daftar kualitas.
- `GET /api/download?url=...&format_id=best&audio_only=false` — Unduh media (gambar + audio tergabung via `ffmpeg`).
- `GET /api/tiktok/status`, `/login`, `/callback`, `POST /logout`, `POST /upload-draft` — OAuth 2.0 & upload Draft ke TikTok.

## Variables & Secrets (di Hugging Face Spaces Settings)
- `PORT` = `7860`
- `ALLOWED_ORIGINS` = `https://ahhatik-download.netlify.app`
- `TIKTOK_CLIENT_KEY` = *(Client key TikTok Developer)*
- `TIKTOK_CLIENT_SECRET` = *(Client secret TikTok Developer)*
- `TIKTOK_REDIRECT_URI` = `https://dudusamidi-ahatik-backend.hf.space/api/tiktok/callback`
- `TIKTOK_SCOPES` = `user.info.basic,video.upload`

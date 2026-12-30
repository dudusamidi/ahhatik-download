---
title: AhaTik Web Backend
emoji: 🎬
colorFrom: pink
colorTo: indigo
sdk: gradio
sdk_version: 5.9.1
app_file: app.py
pinned: false
---

# AhaTik Web Backend (Gradio + FastAPI + yt-dlp + ffmpeg)

Backend API gratis 24/7 untuk **AhaTik Web** (`https://ahhatik-download.netlify.app/`).

- UI Gradio di `/` (bisa juga dipakai langsung untuk mengetes unduhan video/audio).
- Endpoint REST API (CORS aktif):
  - `GET /health`
  - `POST /api/extract` (`{ url, platform }` → `{ title, author, thumbnail, videoUrl, audioUrl }`)
  - `GET /api/info?url=...`
  - `GET /api/download?url=...&format_id=best&audio_only=false`
  - `GET /api/tiktok/status`, `/login`, `/callback`, `POST /logout`, `POST /upload-draft`

# Tracking History — AhaTik Web (`ahatik-upload-v0`)

Dokumen ini mencatat riwayat perubahan proyek secara berurutan agar mudah dilacak dan dilanjutkan kembali saat *vibe coding*.

> **Aturan Pencatatan:** Setiap kali ada perubahan baru pada kode/konfigurasi, tanyakan terlebih dahulu apakah perubahan tersebut ingin disimpan ke `HISTORY.md`.

---

## Ringkasan URL & Environment Saat Ini

| Komponen | URL / Lokasi | Status |
| --- | --- | --- |
| **GitHub Repo** | `https://github.com/dudusamidi/ahhatik-download` | Aktif (`main`) |
| **Frontend (Netlify)** | `https://ahhatik-download.netlify.app/` | Aktif (`HTTP 200`, HTTPS, PWA v9) |
| **Terms of Service** | `https://ahhatik-download.netlify.app/terms.html` | Terverifikasi TikTok |
| **Privacy Policy** | `https://ahhatik-download.netlify.app/privacy.html` | Terverifikasi TikTok |
| **Backend (Hugging Face Spaces — Gratis)** | `https://dudusamidi-ahatik-backend.hf.space` (proxy: `/gradio_api`) | Aktif (`yt-dlp`, `ffmpeg: true`) |
| **TikTok OAuth Callback** | `https://dudusamidi-ahatik-backend.hf.space/gradio_api/api/tiktok/callback` | Aktif (mode Sandbox) |

---

## Riwayat Perubahan (Kronologis)

| Tanggal & Waktu (WIB) | Commit | Nama Perubahan | Ringkasan |
| --- | --- | --- | --- |
| 2026-12-30 23:41:56 | `f535ec9` | Initial Commit: AhaTik Web Multi-Platform, PWA, Legal Pages & Backend | Frontend statis (`index.html`, `style.css`, `app.js`), validasi & preview TikTok/Pinterest/Instagram/Facebook/Threads/X, riwayat `localStorage` + filter platform + pencarian + Ekspor/Impor JSON, PWA (`manifest.webmanifest`, `sw.js`, `icons/`), `terms.html`, `privacy.html`, `run-local.sh`, backend FastAPI + `yt-dlp` + `imageio-ffmpeg` (`POST /api/extract`, `/api/info`, `/api/download`, `/health`), serta kerangka OAuth & upload Draft TikTok (`backend/tiktok_api.py`). |
| 2026-12-31 00:22:14 | `2ca8af0` | Switch GitHub Pages ke Deploy from a branch | Menghapus `.github/workflows/deploy.yml` yang antre dan memicu build bawaan branch `main`. |
| 2026-12-31 00:48:08 | `fd7289f` | Tambah file verifikasi URL TikTok | Menambahkan `tiktoknBXt8vP5LzJhSoGn0rg13TaiLG56SsIu.txt` untuk verifikasi domain di TikTok Developer. |
| 2026-12-31 00:52:43 | `7fc8d32` | Tambah Netlify `_redirects` untuk verifikasi TikTok | Menambahkan aturan rewrite `/terms.html/...` & `/privacy.html/...` agar mengembalikan `HTTP 200`. |
| 2026-12-31 00:55:15 | `d60ab05` | Tambah file verifikasi root TikTok | Menambahkan `tiktokeswiEMgzks9kwa0XMyNVAHlzfc4N8Dob.txt` untuk prefix root `https://ahhatik-download.netlify.app/`. |
| 2026-12-31 02:32:39 | `f417e92` | Perbaikan Dockerfile & config HF Spaces | Menambahkan `tiktok_api.py` ke `backend/Dockerfile`, set default port `7860`, dan menambahkan `backend/README.md`. |
| 2026-12-31 02:42:19 | `dbd3307` | Paket Backend Gratis Hugging Face Spaces (Gradio + FastAPI) | Menambahkan folder `hf-space/` (`app.py`, `main.py`, `tiktok_api.py`, `requirements.txt`, `README.md`) untuk hosting gratis 24/7. |
| 2026-12-31 02:53:26 | `4747ca4` | Perbaikan Gradio `Errno 98` | Mengganti startup `uvicorn.run` manual dengan `demo.launch(prevent_thread_lock=True)` agar tidak bentrok port `7860`. |
| 2026-12-31 02:54:52 | `a36ef57` | Tambah stub `@spaces.GPU` untuk ZeroGPU | Mengatasi error `No @spaces.GPU function detected during startup` pada hardware ZeroGPU gratis. |
| 2026-12-31 02:58:14 | `272b099` | Sisipkan route FastAPI di depan catch-all Gradio | Menempatkan route `/health` dan `/api/*` di awal `router.routes`. |
| 2026-12-31 03:01:45 | `efcef9e` | Patch `gradio.routes.App.create_app` | Memastikan route FastAPI & CORS terpasang sebelum `uvicorn` Gradio berjalan. |
| 2026-12-31 03:03:44 | `cb32d56` | Dukungan proxy `/gradio_api` Gradio 6 | Mengekspos endpoint di bawah `/gradio_api/*` dan membuat `app.js` otomatis menambahkan `/gradio_api` untuk domain `*.hf.space` (`sw.js` v5). |
| 2026-12-31 03:35:30 | `5d390bc` | Redirect OAuth TikTok kembali ke Netlify + Header Sesi | Callback OAuth mengarahkan kembali ke `https://ahhatik-download.netlify.app/?tiktok=connected&tt_session=...` dan mengirim header `X-TikTok-Session` (`sw.js` v6). |
| 2026-12-31 03:52:02 | `cffee65` | Tambah dukungan platform YouTube | Menambahkan deteksi `youtube.com`/`youtu.be`, pill hero, placeholder, dan filter riwayat YouTube (`sw.js` v7). *(Catatan: YouTube sering memblokir IP datacenter cloud; berjalan lebih lancar di backend lokal.)* |
| 2026-12-31 11:36:42 | `56daa6d` | Tombol Ganti Akun & Putuskan TikTok selalu tampil | Memudahkan pergantian antar 2+ akun TikTok Sandbox (`sw.js` v8). |
| 2026-12-31 11:39:17 | `58776f1` | Tampilkan nama & foto profil akun TikTok | Mengambil `display_name` & `avatar_url` via `/v2/user/info/` menggunakan scope `user.info.basic` (`sw.js` v9). |
| 2026-12-31 11:52:16 | `129ad6f` | Tambah file tracking `HISTORY.md` | Mencatat seluruh riwayat perubahan proyek beserta rencana arsitektur Supabase & keamanan untuk produksi. |
| 2026-12-31 12:01:12 | `1e56d46` | Tambah aturan workspace `AGENTS.md` | Menyimpan aturan proyek permanen via `/learn` (konfirmasi `HISTORY.md`, sinkronisasi `backend/`↔`hf-space/`, bump cache `sw.js`, kompatibilitas `/gradio_api/`, dan keamanan secret). |
| 2026-12-31 13:01:07 | `5f596ab` | Tambah aturan `append-only` pada `AGENTS.md` | Memastikan catatan lama di `HISTORY.md` tidak pernah dihapus atau ditimpa saat menambahkan entri history baru. |
| 2026-12-31 17:00:50 | `83d73dc` | Tambah tombol `Kirim ke Draft TikTok` di hasil Batch | Memisahkan helper `handleUploadDraftTikTok(item, btn)` dan menampilkan tombol `Kirim ke Draft TikTok` pada mode Batch maupun Satu Tautan (`sw.js` v10). |
| 2026-12-31 17:19:30 | `167a3d1` | Terjemahkan error TikTok upload Draft ke Bahasa Indonesia | Menangani kode `spam_risk_too_many_pending_share`, `spam_risk_too_many_posts`, `rate_limit`, dan `access_token_invalid` di `backend/tiktok_api.py` & `hf-space/tiktok_api.py` (HF Space: `d1d0f74`). |
| 2026-12-31 17:22:00 | `a40a237` | Indikator loading & perubahan warna tombol `Kirim ke Draft TikTok` | Menambahkan spinner + warna kuning saat mengirim, hijau saat `✓ Terkirim ke Draft`, dan merah saat `✕ Gagal Kirim` di `style.css` & `app.js` (`sw.js` v11). |

---

## Catatan & Keputusan Arsitektur (Diskusi 2026-12-31)

- **Hosting Gratis 24/7:**
  - Frontend: **Netlify** (`https://ahhatik-download.netlify.app/`) — tidak terkena masalah antrean runner GitHub Actions.
  - Backend: **Hugging Face Spaces (`Gradio` ZeroGPU Free)** — aktif 24/7, `ffmpeg: true`, tidur otomatis hanya setelah ~48 jam idle.
- **TikTok Developers:**
  - Mode **Sandbox** berjalan normal untuk akun yang didaftarkan di **Target Users** (maks. 10 akun).
  - Untuk lolos **Production App Review**, TikTok mensyaratkan:
    1. **Custom domain sendiri** (bukan `netlify.app` / `github.io`).
    2. **Redirect URI** pada second-level domain yang sama (bisa memakai proxy `/api/*` di Netlify `_redirects` ke HF Spaces agar tetap tanpa VPS).

---

## Rencana Pengembangan Berikutnya (Roadmap)

- [ ] **Supabase (PostgreSQL) + Authentication:**
  - Fitur Daftar & Login pengguna (email/password atau Google OAuth via Supabase Auth).
  - Tabel riwayat tautan per user (dilindungi Row Level Security / RLS).
  - Penyimpanan terenkripsi untuk `access_token` & `refresh_token` TikTok per user (agar tidak hilang saat HF Space restart/sleep).
- [ ] **Peningkatan Security (Produksi Publik):**
  - Enkripsi token OAuth di database.
  - Rate limiting per user/IP pada `/api/extract`, `/api/download`, dan `/api/tiktok/upload-draft`.
  - Ketatkan `ALLOWED_ORIGINS` ke domain resmi saja.
  - Pertahankan validasi Anti-SSRF (`validate_public_url`) dan batas ukuran file (`250 MB`).
- [ ] **Custom Domain + Proxy Netlify:**
  - Hubungkan domain sendiri ke Netlify.
  - Tambahkan proxy `/api/*` di `_redirects` menuju `https://dudusamidi-ahatik-backend.hf.space/gradio_api/api/:splat`.
  - Submit ulang **TikTok Production App Review** dengan domain yang sama.

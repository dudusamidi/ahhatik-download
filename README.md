# AhaTik Web (Multi-Platform)

Versi web **AhaTik Web** untuk mengunduh video dan audio dari **TikTok, Instagram, Facebook, Threads, X.com, Pinterest, YouTube**, dan situs lainnya.

Proyek ini terdiri dari dua bagian:
1. **Frontend statis (root folder)** — langsung bisa di-deploy gratis ke **GitHub Pages**.
2. **Backend API (`backend/`)** — server ringan **FastAPI + `yt-dlp`** (opsional, dibutuhkan untuk platform selain TikTok).

> Tanpa backend `yt-dlp`, tautan **TikTok** tetap langsung bekerja di GitHub Pages menggunakan API publik TikWM.

---

## Struktur Proyek

```text
.
├── index.html                    # Halaman utama (frontend)
├── style.css                     # Desain responsif & tema gelap/terang
├── app.js                        # Deteksi platform, routing API/backend, batch & riwayat
├── manifest.json                 # Manifest web app (PWA)
├── .nojekyll                     # Nonaktifkan Jekyll di GitHub Pages
├── .github/workflows/deploy.yml  # Workflow deploy otomatis ke GitHub Pages
└── backend/
    ├── main.py                   # API FastAPI + yt-dlp (/health, /api/info, /api/download)
    ├── requirements.txt          # Dependensi Python
    ├── Dockerfile                # Image Docker lengkap dengan ffmpeg
    └── render.yaml               # Konfigurasi siap pakai untuk Render
```

---

## 1. Deploy Frontend ke GitHub Pages

1. Buat repository baru di GitHub, lalu push seluruh proyek ini ke branch `main`:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: AhaTik Web Multi-Platform"
   git branch -M main
   git remote add origin https://github.com/USERNAME/NAMA-REPO.git
   git push -u origin main
   ```
2. Di repository GitHub, buka **Settings → Pages**.
3. Pada **Build and deployment → Source**, pilih **GitHub Actions**.
4. Tunggu workflow selesai, lalu buka URL GitHub Pages kamu.

---

## 2. Deploy Backend `yt-dlp` (untuk IG, FB, Threads, X.com, Pinterest, YouTube)

### Opsi A — Deploy ke Render (Mudah)
1. Buka [Render](https://render.com/) → **New → Blueprint** atau **Web Service** dari repository GitHub kamu.
2. Pilih **Root Directory**: `backend` (otomatis mendeteksi `Dockerfile` & `render.yaml`).
3. Setelah selesai deploy, salin URL backend (contoh: `https://ahatik-web-backend.onrender.com`).

### Opsi B — Jalankan Lokal / VPS (Docker)
```bash
cd backend
docker build -t ahatik-backend .
docker run -p 8000:8000 -e ALLOWED_ORIGINS="*" ahatik-backend
```

### Opsi C — Jalankan Lokal (Python)
Pastikan `python3` dan `ffmpeg` sudah terpasang:
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

---

## 3. Hubungkan Backend ke Frontend

1. Buka website **AhaTik Web** (di GitHub Pages atau lokal).
2. Buka menu **Pengaturan Backend Multi-Platform & API (Opsional)**.
3. Masukkan URL backend pada kolom **Backend `yt-dlp`** (contoh: `https://ahatik-web-backend.onrender.com` atau `http://localhost:8000`).
4. Klik **Tes Koneksi** lalu **Simpan**.

Setelah terhubung, semua tautan dari **TikTok, Instagram, Facebook, Threads, X.com, Pinterest, YouTube**, dan situs lain yang didukung `yt-dlp` akan otomatis diproses melalui backend tersebut.

---

## Catatan Keamanan & Penafian

- Endpoint `/api/info` dan `/api/download` di [backend/main.py](backend/main.py) memvalidasi URL agar hanya mengakses host publik `http/https` (memblokir IP lokal/privat).
- File unduhan sementara otomatis dihapus setelah dikirim ke pengguna.
- Konten yang bersifat **privat**, memerlukan login, atau dilindungi **DRM** tidak dapat diunduh.
- Harap gunakan secara bertanggung jawab dan hormati hak cipta pemilik konten.

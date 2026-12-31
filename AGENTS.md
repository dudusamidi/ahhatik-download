---
description: Aturan kerja proyek AhaTik Web (HISTORY.md, sinkronisasi backend/hf-space, PWA cache, Gradio 6 proxy, dan keamanan secret)
---

# Aturan Proyek — AhaTik Web (`ahatik-upload-v0`)

1. **Tracking History (`HISTORY.md`)**
   - Setiap kali selesai melakukan perubahan kode atau konfigurasi, **selalu tanyakan** kepada pengguna apakah perubahan tersebut ingin disimpan ke `HISTORY.md`.
   - Jika disetujui, tambahkan baris baru berisi **tanggal & waktu (WIB)**, **hash commit** (jika ada), **nama perubahan**, dan **ringkasan singkat**.
   - **Jangan pernah menghapus atau menimpa** catatan history lama di `HISTORY.md` — selalu tambahkan entri baru secara kronologis (*append-only*).

2. **Sinkronisasi Backend Lokal & Hugging Face Spaces**
   - Jika mengubah `backend/main.py` atau `backend/tiktok_api.py`, sinkronkan juga salinannya ke `hf-space/` (dan ke repo Hugging Face Space jika relevan).
   - Di `hf-space/app.py`, pertahankan patch `gradio.routes.App.create_app` dengan prefix `/gradio_api/` serta stub `@spaces.GPU` agar tidak bentrok dengan Gradio 6 SSR proxy dan ZeroGPU.

3. **Pembaruan Cache PWA (`sw.js`)**
   - Setiap kali mengubah file frontend statis (`index.html`, `style.css`, `app.js`), naikkan nilai `CACHE_NAME` di `sw.js` agar pengguna Netlify/PWA langsung menerima versi terbaru.

4. **Keamanan Kredensial**
   - Jangan pernah menuliskan password, `TIKTOK_CLIENT_SECRET`, atau API key produksi ke file yang dilacak Git. Pastikan `.env`, `backend/.env`, dan `.venv/` tetap ada di `.gitignore`.

(() => {
  "use strict";

  const DEFAULT_TIKTOK_API = "https://www.tikwm.com/api/";
  const STORAGE_KEYS = {
    history: "ahatik_web_history_v1",
    theme: "ahatik_web_theme_v1",
    api: "ahatik_web_api_v1",
    backend: "ahatik_web_backend_v1",
    ttSession: "ahatik_tt_session_v1",
  };
  const MAX_HISTORY = 100;
  const MAX_BATCH = 10;

  const SUPPORTED_PLATFORMS = [
    {
      key: "tiktok",
      name: "TikTok",
      short: "TT",
      match: (host) => host === "tiktok.com" || host.endsWith(".tiktok.com"),
    },
    {
      key: "pinterest",
      name: "Pinterest",
      short: "PIN",
      match: (host) =>
        host === "pinterest.com" ||
        host.endsWith(".pinterest.com") ||
        host.includes(".pinterest.") ||
        host === "pin.it",
    },
    {
      key: "instagram",
      name: "Instagram",
      short: "IG",
      match: (host) =>
        host === "instagram.com" ||
        host.endsWith(".instagram.com") ||
        host === "instagr.am",
    },
    {
      key: "facebook",
      name: "Facebook",
      short: "FB",
      match: (host) =>
        host === "facebook.com" ||
        host.endsWith(".facebook.com") ||
        host === "fb.watch" ||
        host === "fb.com" ||
        host.endsWith(".fb.com"),
    },
    {
      key: "threads",
      name: "Threads",
      short: "TH",
      match: (host) =>
        host === "threads.net" ||
        host.endsWith(".threads.net") ||
        host === "threads.com" ||
        host.endsWith(".threads.com"),
    },
    {
      key: "x",
      name: "X",
      short: "X",
      match: (host) =>
        host === "x.com" ||
        host.endsWith(".x.com") ||
        host === "twitter.com" ||
        host.endsWith(".twitter.com") ||
        host === "t.co",
    },
    {
      key: "youtube",
      name: "YouTube",
      short: "YT",
      match: (host) =>
        host === "youtube.com" ||
        host.endsWith(".youtube.com") ||
        host === "youtu.be",
    },
  ];

  // State
  let activePlatformFilter = "all";
  let historySearchQuery = "";
  let tiktokAuthState = { connected: false, displayName: "" };

  function buildTikTokReadyBadgeHtml() {
    if (tiktokAuthState.connected) {
      const name = tiktokAuthState.displayName ? ` (${escapeHtml(tiktokAuthState.displayName)})` : "";
      return `<span class="tiktok-ready-badge ready" data-tiktok-ready-badge="1">● Siap kirim${name}</span>`;
    }
    return `<span class="tiktok-ready-badge not-ready" data-tiktok-ready-badge="1">● Belum terhubung TikTok</span>`;
  }

  function syncTikTokReadyBadges() {
    document.querySelectorAll("[data-tiktok-ready-badge]").forEach((el) => {
      if (tiktokAuthState.connected) {
        const name = tiktokAuthState.displayName ? ` (${tiktokAuthState.displayName})` : "";
        el.className = "tiktok-ready-badge ready";
        el.textContent = `● Siap kirim${name}`;
      } else {
        el.className = "tiktok-ready-badge not-ready";
        el.textContent = "● Belum terhubung TikTok";
      }
    });
  }

  // DOM References
  const htmlEl = document.documentElement;
  const themeToggle = document.getElementById("themeToggle");
  const modeTabs = document.querySelectorAll(".mode-tab");
  const singleForm = document.getElementById("singleForm");
  const batchForm = document.getElementById("batchForm");
  const urlInput = document.getElementById("urlInput");
  const pasteBtn = document.getElementById("pasteBtn");
  const clearBtn = document.getElementById("clearBtn");
  const submitBtn = document.getElementById("submitBtn");
  const batchInput = document.getElementById("batchInput");
  const batchCount = document.getElementById("batchCount");
  const clearBatchBtn = document.getElementById("clearBatchBtn");
  const submitBatchBtn = document.getElementById("submitBatchBtn");
  const statusBanner = document.getElementById("statusBanner");
  const resultContainer = document.getElementById("resultContainer");
  const batchResultsContainer = document.getElementById("batchResultsContainer");

  // History DOM
  const historyList = document.getElementById("historyList");
  const historyCountBadge = document.getElementById("historyCountBadge");
  const historySearch = document.getElementById("historySearch");
  const filterChips = document.querySelectorAll(".filter-chip");
  const exportHistoryBtn = document.getElementById("exportHistoryBtn");
  const importHistoryBtn = document.getElementById("importHistoryBtn");
  const importHistoryInput = document.getElementById("importHistoryInput");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");

  // Settings DOM
  const apiSettingsPanel = document.getElementById("apiSettingsPanel");
  const backendUrlInput = document.getElementById("backendUrlInput");
  const testBackendBtn = document.getElementById("testBackendBtn");
  const saveBackendBtn = document.getElementById("saveBackendBtn");
  const clearBackendBtn = document.getElementById("clearBackendBtn");
  const apiEndpointInput = document.getElementById("apiEndpointInput");
  const saveApiBtn = document.getElementById("saveApiBtn");
  const resetApiBtn = document.getElementById("resetApiBtn");
  const tiktokAuthStatusText = document.getElementById("tiktokAuthStatusText");
  const connectTikTokBtn = document.getElementById("connectTikTokBtn");
  const switchTikTokBtn = document.getElementById("switchTikTokBtn");
  const logoutTikTokBtn = document.getElementById("logoutTikTokBtn");
  const toastContainer = document.getElementById("toastContainer");

  // Helpers
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(value) {
    if (!value) return "";
    try {
      const parsed = new URL(value, window.location.href);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
      return "";
    } catch {
      return "";
    }
  }

  function isValidHttpUrl(raw) {
    try {
      const parsed = new URL(raw.trim());
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  }

  function detectPlatform(rawUrl) {
    try {
      const host = new URL(rawUrl.trim()).hostname.toLowerCase();
      const matched = SUPPORTED_PLATFORMS.find((p) => p.match(host));
      if (matched) return { ...matched, supported: true };
      return {
        key: "other",
        name: host.replace(/^www\./, ""),
        short: "WEB",
        supported: false,
      };
    } catch {
      return { key: "unknown", name: "Tidak diketahui", short: "?", supported: false };
    }
  }

  function normalizePlatformKey(value) {
    const lower = String(value || "").toLowerCase();
    if (lower.includes("tiktok")) return "tiktok";
    if (lower.includes("pinterest") || lower === "pin") return "pinterest";
    if (lower.includes("instagram") || lower === "ig") return "instagram";
    if (lower.includes("facebook") || lower === "fb") return "facebook";
    if (lower.includes("threads")) return "threads";
    if (lower === "x" || lower.includes("twitter")) return "x";
    if (lower.includes("youtube") || lower === "yt") return "youtube";
    return "other";
  }

  function formatBytes(bytes) {
    const num = Number(bytes);
    if (!Number.isFinite(num) || num <= 0) return "";
    const units = ["B", "KB", "MB", "GB"];
    let idx = 0;
    let val = num;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx += 1;
    }
    return `${val.toFixed(val >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!total) return "";
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${String(secs).padStart(2, "0")}`;
  }

  function formatCount(num) {
    const val = Number(num);
    if (!Number.isFinite(val) || val < 0) return "";
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)} jt`;
    if (val >= 1_000) return `${(val / 1_000).toFixed(1)} rb`;
    return String(val);
  }

  function getTikTokApiEndpoint() {
    const saved = localStorage.getItem(STORAGE_KEYS.api);
    return safeUrl(saved) || DEFAULT_TIKTOK_API;
  }

  function normalizeBackendBase(raw) {
    let val = String(raw || "").trim().replace(/\/+$/, "");
    if (!val) return "";
    // Otomatis tambahkan /gradio_api untuk Hugging Face Spaces (Gradio 6 SSR proxy)
    try {
      const parsed = new URL(val);
      if (parsed.hostname.endsWith(".hf.space") && !parsed.pathname.includes("/gradio_api")) {
        val = `${parsed.origin}/gradio_api`;
      }
    } catch {
      return val;
    }
    return val;
  }

  function getBackendBaseUrl() {
    const saved = normalizeBackendBase(localStorage.getItem(STORAGE_KEYS.backend) || "");
    if (!saved || !safeUrl(saved)) return "";
    // Abaikan & bersihkan otomatis jika tautan media sosial tersimpan sebagai URL backend
    if (detectPlatform(saved).supported) {
      localStorage.removeItem(STORAGE_KEYS.backend);
      return "";
    }
    return saved;
  }

  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  function setStatus(message, type = "info") {
    if (!message) {
      statusBanner.className = "status-banner hidden";
      statusBanner.textContent = "";
      return;
    }
    statusBanner.className = `status-banner ${type}`;
    statusBanner.textContent = message;
  }

  function setButtonLoading(button, isLoading, loadingText, defaultText) {
    const label = button.querySelector(".btn-label");
    const spinner = button.querySelector(".spinner");
    button.disabled = isLoading;
    if (label) label.textContent = isLoading ? loadingText : defaultText;
    if (spinner) spinner.classList.toggle("hidden", !isLoading);
  }

  function sanitizeFilename(name) {
    return (
      String(name || "ahatik-media")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60) || "ahatik-media"
    );
  }

  // Theme
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const theme = saved === "light" ? "light" : "dark";
    htmlEl.setAttribute("data-theme", theme);
  }

  themeToggle.addEventListener("click", () => {
    const current = htmlEl.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    htmlEl.setAttribute("data-theme", next);
    localStorage.setItem(STORAGE_KEYS.theme, next);
  });

  // Mode Tabs
  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const mode = tab.dataset.mode;
      modeTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
      });
      singleForm.classList.toggle("hidden", mode !== "single");
      batchForm.classList.toggle("hidden", mode !== "batch");
      setStatus("");
    });
  });

  // Input helpers
  urlInput.addEventListener("input", () => {
    clearBtn.classList.toggle("hidden", !urlInput.value.trim());
  });

  clearBtn.addEventListener("click", () => {
    urlInput.value = "";
    clearBtn.classList.add("hidden");
    setStatus("");
    urlInput.focus();
  });

  pasteBtn.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast("Clipboard kosong.", "error");
        return;
      }
      urlInput.value = text.trim();
      clearBtn.classList.remove("hidden");
      showToast("Tautan berhasil ditempel.", "success");
    } catch {
      showToast("Izin clipboard ditolak. Tempel manual dengan Ctrl+V.", "error");
      urlInput.focus();
    }
  });

  function parseBatchUrls(rawText) {
    return rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  batchInput.addEventListener("input", () => {
    const lines = parseBatchUrls(batchInput.value);
    const validCount = lines.filter((line) => isValidHttpUrl(line) && detectPlatform(line).supported).length;
    batchCount.textContent = `${validCount} tautan platform valid${lines.length > MAX_BATCH ? ` (maks. ${MAX_BATCH})` : ""}`;
  });

  clearBatchBtn.addEventListener("click", () => {
    batchInput.value = "";
    batchCount.textContent = "0 tautan terdeteksi";
    batchResultsContainer.classList.add("hidden");
    batchResultsContainer.innerHTML = "";
    setStatus("");
  });

  // Settings: Backend FastAPI & TikTok API
  backendUrlInput.value = getBackendBaseUrl();
  apiEndpointInput.value = getTikTokApiEndpoint();

  saveBackendBtn.addEventListener("click", () => {
    const val = normalizeBackendBase(backendUrlInput.value);
    if (!val) {
      localStorage.removeItem(STORAGE_KEYS.backend);
      showToast("Backend dikosongkan. Mode preview/TikWM aktif.", "info");
      return;
    }
    if (!isValidHttpUrl(val)) {
      showToast("URL backend tidak valid. Gunakan https:// atau http://.", "error");
      return;
    }
    if (detectPlatform(val).supported) {
      showToast("Itu tautan media sosial, bukan URL server backend! Klik Hapus untuk mode preview.", "error");
      return;
    }
    localStorage.setItem(STORAGE_KEYS.backend, val);
    backendUrlInput.value = val;
    showToast("Backend multi-platform disimpan!", "success");
    refreshTikTokAuthStatus();
  });

  clearBackendBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEYS.backend);
    backendUrlInput.value = "";
    showToast("Backend dihapus.", "info");
    refreshTikTokAuthStatus();
  });

  testBackendBtn.addEventListener("click", async () => {
    const val = normalizeBackendBase(backendUrlInput.value);
    if (!isValidHttpUrl(val)) {
      showToast("Masukkan URL backend terlebih dahulu.", "error");
      return;
    }
    if (detectPlatform(val).supported) {
      localStorage.removeItem(STORAGE_KEYS.backend);
      backendUrlInput.value = "";
      showToast("Itu tautan media sosial, bukan server backend. Kolom sudah dibersihkan.", "error");
      return;
    }
    testBackendBtn.disabled = true;
    const prev = testBackendBtn.textContent;
    testBackendBtn.textContent = "Menguji...";
    try {
      const res = await fetch(`${val}/health`, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.status === "ok") {
        localStorage.setItem(STORAGE_KEYS.backend, val);
        showToast(`Terhubung! yt-dlp v${data.yt_dlp_version || "?"}${data.ffmpeg ? " + ffmpeg" : ""}`, "success");
      } else {
        throw new Error("Respons tidak sesuai");
      }
    } catch (err) {
      showToast(`Gagal terhubung ke backend: ${err.message}`, "error");
    } finally {
      testBackendBtn.disabled = false;
      testBackendBtn.textContent = prev;
    }
  });

  saveApiBtn.addEventListener("click", () => {
    const value = apiEndpointInput.value.trim();
    if (!safeUrl(value)) {
      showToast("URL endpoint API tidak valid.", "error");
      return;
    }
    localStorage.setItem(STORAGE_KEYS.api, value);
    showToast("Endpoint API TikTok berhasil disimpan.", "success");
  });

  resetApiBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEYS.api);
    apiEndpointInput.value = DEFAULT_TIKTOK_API;
    showToast("Endpoint API TikTok dikembalikan ke default.", "success");
  });

  // Fetchers & Normalizers
  /**
   * Memanggil backend FastAPI:
   * POST {backend}/api/extract
   * Request body:  { url, platform }
   * Response body: { title, author, thumbnail, videoUrl, audioUrl }
   */
  async function fetchViaBackend(backendBase, mediaUrl, platform) {
    let response;
    try {
      response = await fetch(`${backendBase}/api/extract`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          url: mediaUrl,
          platform: platform.key,
        }),
      });
    } catch (networkErr) {
      throw new Error(
        `Tidak dapat terhubung ke backend (${backendBase}). Pastikan server FastAPI di folder backend/ sudah berjalan dan URL benar, atau klik "Hapus" pada kolom Backend untuk kembali ke mode preview.`
      );
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(payload?.detail || `Backend merespons dengan status ${response.status}.`);
    }

    const title = payload?.title || `Video ${platform.name}`;
    const author = payload?.author || platform.name;
    const thumbnail = safeUrl(payload?.thumbnail);
    const videoUrl = safeUrl(payload?.videoUrl);
    const audioUrl = safeUrl(payload?.audioUrl);
    const baseName = sanitizeFilename(`${platform.key}-${title}`);

    const actions = [];
    if (videoUrl) {
      actions.push({
        label: "Unduh Video",
        url: videoUrl,
        filename: `${baseName}.mp4`,
        variant: "btn-primary",
        directBackend: videoUrl.includes("/api/download"),
      });
    }
    if (audioUrl) {
      actions.push({
        label: "Unduh Audio MP3",
        url: audioUrl,
        filename: `${baseName}.mp3`,
        variant: "btn-secondary",
        directBackend: audioUrl.includes("/api/download"),
      });
    }
    actions.push({
      label: `Buka di ${platform.name}`,
      url: mediaUrl,
      variant: "btn-ghost",
      externalLink: true,
    });

    return {
      source: "backend",
      id: `${platform.key}-${Date.now()}`,
      platform: platform.name,
      platformKey: platform.key,
      title,
      authorName: author,
      authorHandle: "",
      avatarUrl: "",
      coverUrl: thumbnail,
      previewUrl: videoUrl,
      duration: 0,
      stats: ["Diambil via Backend FastAPI"],
      actions,
      images: [],
      sourceUrl: mediaUrl,
      note: "",
    };
  }

  async function fetchViaTikWM(tiktokUrl) {
    const base = getTikTokApiEndpoint();
    const requestUrl = new URL(base);
    requestUrl.searchParams.set("url", tiktokUrl);
    requestUrl.searchParams.set("hd", "1");

    const response = await fetch(requestUrl.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Server API TikTok merespons dengan status ${response.status}.`);
    }

    const payload = await response.json();
    if (!payload || payload.code !== 0 || !payload.data) {
      throw new Error(payload?.msg || "Video TikTok tidak ditemukan atau bersifat privat.");
    }

    const data = payload.data;
    const playUrl = safeUrl(data.play);
    const hdUrl = safeUrl(data.hdplay);
    const wmUrl = safeUrl(data.wmplay);
    const musicUrl = safeUrl(data.music || data.music_info?.play);
    const images = Array.isArray(data.images) ? data.images.map(safeUrl).filter(Boolean) : [];
    const baseFilename = sanitizeFilename(`${data.author?.unique_id || "tiktok"}-${data.id || Date.now()}`);

    const actions = [];
    if (hdUrl) {
      actions.push({
        label: `Video HD${data.hd_size ? ` (${formatBytes(data.hd_size)})` : ""}`,
        url: hdUrl,
        filename: `${baseFilename}-hd.mp4`,
        variant: "btn-primary",
      });
    }
    if (playUrl && !images.length) {
      actions.push({
        label: `Tanpa Watermark${data.size ? ` (${formatBytes(data.size)})` : ""}`,
        url: playUrl,
        filename: `${baseFilename}-nowm.mp4`,
        variant: hdUrl ? "btn-secondary" : "btn-primary",
      });
    }
    if (wmUrl && !images.length) {
      actions.push({
        label: `Dengan Watermark${data.wm_size ? ` (${formatBytes(data.wm_size)})` : ""}`,
        url: wmUrl,
        filename: `${baseFilename}-wm.mp4`,
        variant: "btn-ghost",
      });
    }
    if (musicUrl) {
      actions.push({
        label: "Audio MP3",
        url: musicUrl,
        filename: `${baseFilename}.mp3`,
        variant: "btn-secondary",
      });
    }

    return {
      source: "tikwm",
      id: String(data.id || tiktokUrl),
      platform: "TikTok",
      platformKey: "tiktok",
      title: data.title || "Video TikTok tanpa judul",
      authorName: data.author?.nickname || "Kreator TikTok",
      authorHandle: data.author?.unique_id ? `@${data.author.unique_id}` : "",
      avatarUrl: safeUrl(data.author?.avatar),
      coverUrl: safeUrl(data.cover || data.origin_cover),
      previewUrl: images.length ? "" : playUrl,
      duration: data.duration || 0,
      stats: [
        data.play_count ? `Ditonton ${formatCount(data.play_count)}` : "",
        data.digg_count ? `${formatCount(data.digg_count)} suka` : "",
        data.comment_count ? `${formatCount(data.comment_count)} komentar` : "",
        data.share_count ? `${formatCount(data.share_count)} dibagikan` : "",
      ].filter(Boolean),
      actions,
      images: images.map((imgUrl, idx) => ({
        url: imgUrl,
        filename: `${baseFilename}-foto-${idx + 1}.jpg`,
      })),
      sourceUrl: tiktokUrl,
      note: "",
    };
  }

  function buildLinkPreviewItem(mediaUrl, platform, reasonNote = "") {
    return {
      source: "preview",
      id: `${platform.key}-${mediaUrl}`,
      platform: platform.name,
      platformKey: platform.key,
      title: `Tautan ${platform.name} valid`,
      authorName: platform.name,
      authorHandle: new URL(mediaUrl).hostname.replace(/^www\./, ""),
      avatarUrl: "",
      coverUrl: "",
      previewUrl: "",
      duration: 0,
      stats: ["Tautan tervalidasi", "Tersimpan di riwayat"],
      actions: [
        {
          label: `Buka di ${platform.name}`,
          url: mediaUrl,
          variant: "btn-primary",
          externalLink: true,
        },
        {
          label: "Atur Backend FastAPI",
          actionType: "open-settings",
          variant: "btn-secondary",
        },
      ],
      images: [],
      sourceUrl: mediaUrl,
      note:
        reasonNote ||
        `Tautan ${platform.name} berhasil divalidasi dan disimpan ke Riwayat Tautan Terakhir. Untuk mengekstrak & mengunduh file video/audio langsung, hubungkan backend Python FastAPI (POST /api/extract) di menu Pengaturan Backend.`,
    };
  }

  async function resolveMedia(mediaUrl) {
    const platform = detectPlatform(mediaUrl);
    if (!platform.supported) {
      throw new Error(
        "Platform belum dikenali. Gunakan tautan dari TikTok, Pinterest, Instagram, Facebook, Threads, X.com, atau YouTube."
      );
    }

    const backendBase = getBackendBaseUrl();
    if (backendBase) {
      try {
        return await fetchViaBackend(backendBase, mediaUrl, platform);
      } catch (err) {
        if (platform.key === "tiktok") {
          try {
            return await fetchViaTikWM(mediaUrl);
          } catch {
            // lanjut ke preview tautan
          }
        }
        return buildLinkPreviewItem(
          mediaUrl,
          platform,
          `${err.message}`
        );
      }
    }

    if (platform.key === "tiktok") {
      try {
        return await fetchViaTikWM(mediaUrl);
      } catch (err) {
        return buildLinkPreviewItem(
          mediaUrl,
          platform,
          `API TikTok publik sedang gagal (${err.message}). Tautan tetap divalidasi dan disimpan ke riwayat.`
        );
      }
    }

    return buildLinkPreviewItem(mediaUrl, platform);
  }

  // Trigger download
  async function triggerDownload(url, filename, btn, directBackend = false) {
    const targetUrl = safeUrl(url);
    if (!targetUrl) {
      showToast("Tautan unduhan tidak tersedia.", "error");
      return;
    }

    if (directBackend) {
      const a = document.createElement("a");
      a.href = targetUrl;
      a.download = filename || "";
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("Permintaan unduhan dikirim ke backend!", "success");
      return;
    }

    const originalText = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Menyiapkan...";
    }

    try {
      const res = await fetch(targetUrl);
      if (!res.ok) throw new Error("CORS atau server menolak unduhan langsung");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      showToast("Unduhan dimulai!", "success");
    } catch {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
      showToast("Membuka file di tab baru. Pilih 'Simpan video/gambar'.", "info");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }
  }

  // History (localStorage + Filter + Search + Export/Import JSON)
  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.history);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory(items) {
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(items.slice(0, MAX_HISTORY)));
  }

  function addToHistory(item) {
    const items = loadHistory();
    const id = item.sourceUrl;
    const entry = {
      id,
      url: item.sourceUrl,
      platform: item.platform,
      platformKey: item.platformKey || normalizePlatformKey(item.platform),
      title: (item.title || `Tautan ${item.platform}`).slice(0, 120),
      author: item.authorHandle || item.authorName || item.platform,
      cover: safeUrl(item.coverUrl),
      isSlideshow: item.images.length > 0,
      savedAt: new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short" }),
      timestamp: Date.now(),
    };
    const filtered = items.filter((existing) => existing.url !== id && existing.id !== id);
    filtered.unshift(entry);
    saveHistory(filtered);
    renderHistory();
  }

  function removeFromHistory(id) {
    saveHistory(loadHistory().filter((item) => item.id !== id && item.url !== id));
    renderHistory();
  }

  function getFilteredHistory(items) {
    const query = historySearchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const itemKey = item.platformKey || normalizePlatformKey(item.platform);
      const matchesPlatform = activePlatformFilter === "all" || itemKey === activePlatformFilter;
      if (!matchesPlatform) return false;
      if (!query) return true;
      const haystack = `${item.title || ""} ${item.author || ""} ${item.platform || ""} ${item.url || ""}`.toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderHistory() {
    const allItems = loadHistory();
    const filtered = getFilteredHistory(allItems);

    if (historyCountBadge) {
      historyCountBadge.textContent = String(allItems.length);
    }
    clearHistoryBtn.classList.toggle("hidden", allItems.length === 0);

    if (allItems.length === 0) {
      historyList.innerHTML = `
        <div class="empty-state">
          <p>Belum ada riwayat tautan. Tempel tautan TikTok, Pinterest, Instagram, Facebook, Threads, atau X.com di atas.</p>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      historyList.innerHTML = `
        <div class="empty-state">
          <p>Tidak ada riwayat yang cocok dengan filter atau kata kunci pencarian.</p>
        </div>
      `;
      return;
    }

    historyList.innerHTML = filtered
      .map((item) => {
        const key = item.platformKey || normalizePlatformKey(item.platform);
        const info = SUPPORTED_PLATFORMS.find((p) => p.key === key);
        const shortLabel = info ? info.short : "WEB";
        return `
        <article class="history-card">
          ${
            item.cover
              ? `<img class="history-thumb" src="${escapeHtml(item.cover)}" alt="" loading="lazy" />`
              : `<div class="history-thumb-placeholder">${escapeHtml(shortLabel)}</div>`
          }
          <div class="history-info">
            <h4 class="history-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</h4>
            <p class="history-meta">${escapeHtml(item.platform || "Media")} · ${escapeHtml(item.savedAt || "")}${item.isSlideshow ? " · Foto" : ""}</p>
            <div class="history-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-history-load="${escapeHtml(item.url)}">Buka</button>
              <button class="btn btn-ghost btn-sm" type="button" data-history-delete="${escapeHtml(item.id || item.url)}">Hapus</button>
            </div>
          </div>
        </article>
      `;
      })
      .join("");

    historyList.querySelectorAll("[data-history-load]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-history-load");
        if (!url) return;
        modeTabs[0].click();
        urlInput.value = url;
        clearBtn.classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
        handleSingleSubmit(url);
      });
    });

    historyList.querySelectorAll("[data-history-delete]").forEach((btn) => {
      btn.addEventListener("click", () => {
        removeFromHistory(btn.getAttribute("data-history-delete"));
        showToast("Item dihapus dari riwayat.", "info");
      });
    });
  }

  // Filter chips
  filterChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      activePlatformFilter = chip.dataset.filter || "all";
      filterChips.forEach((c) => c.classList.toggle("active", c === chip));
      renderHistory();
    });
  });

  // Search box
  historySearch?.addEventListener("input", () => {
    historySearchQuery = historySearch.value || "";
    renderHistory();
  });

  // Export JSON
  exportHistoryBtn?.addEventListener("click", () => {
    const items = loadHistory();
    if (items.length === 0) {
      showToast("Riwayat masih kosong, tidak ada yang diekspor.", "error");
      return;
    }
    const payload = {
      app: "AhaTik Web",
      version: 1,
      exportedAt: new Date().toISOString(),
      items,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const datePart = new Date().toISOString().slice(0, 10);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ahatik-riwayat-${datePart}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast(`${items.length} riwayat berhasil diekspor ke JSON.`, "success");
  });

  // Import JSON
  importHistoryBtn?.addEventListener("click", () => {
    importHistoryInput?.click();
  });

  importHistoryInput?.addEventListener("change", async () => {
    const file = importHistoryInput.files?.[0];
    importHistoryInput.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
      if (!rawList) {
        throw new Error("Format JSON harus berupa array atau objek dengan properti 'items'.");
      }

      const existing = loadHistory();
      const seenUrls = new Set(existing.map((item) => item.url));
      let addedCount = 0;

      const normalizedImported = [];
      for (const entry of rawList) {
        if (!entry || typeof entry !== "object") continue;
        const url = safeUrl(entry.url);
        if (!url || seenUrls.has(url)) continue;
        const detected = detectPlatform(url);
        const key = entry.platformKey ? normalizePlatformKey(entry.platformKey) : normalizePlatformKey(entry.platform || detected.key);
        const matched = SUPPORTED_PLATFORMS.find((p) => p.key === key);
        normalizedImported.push({
          id: String(entry.id || url),
          url,
          platform: String(entry.platform || (matched ? matched.name : detected.name)),
          platformKey: key,
          title: String(entry.title || `Tautan ${detected.name}`).slice(0, 120),
          author: String(entry.author || detected.name),
          cover: safeUrl(entry.cover),
          isSlideshow: Boolean(entry.isSlideshow),
          savedAt: String(entry.savedAt || new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short" })),
          timestamp: Number(entry.timestamp) || Date.now(),
        });
        seenUrls.add(url);
        addedCount += 1;
      }

      if (addedCount === 0) {
        showToast("Tidak ada tautan baru yang diimpor (mungkin sudah ada).", "info");
        return;
      }

      saveHistory([...normalizedImported, ...existing]);
      renderHistory();
      showToast(`${addedCount} tautan baru berhasil diimpor dari JSON!`, "success");
    } catch (err) {
      showToast(`Gagal mengimpor JSON: ${err.message}`, "error");
    }
  });

  clearHistoryBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEYS.history);
    renderHistory();
    showToast("Semua riwayat telah dibersihkan.", "info");
  });

  // Render Result
  function renderResult(item) {
    const duration = formatDuration(item.duration);
    const slidesHtml = item.images.length
      ? `
        <div class="slides-section">
          <h4>Slide Foto (${item.images.length} gambar)</h4>
          <div class="slides-grid">
            ${item.images
              .map(
                (img, idx) => `
              <div class="slide-item">
                <img src="${escapeHtml(img.url)}" alt="Slide foto ${idx + 1}" loading="lazy" />
                <button class="btn btn-primary" type="button" data-dl-url="${escapeHtml(img.url)}" data-dl-name="${escapeHtml(img.filename)}">
                  Unduh Foto ${idx + 1}
                </button>
              </div>
            `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    const platformInfo = SUPPORTED_PLATFORMS.find((p) => p.key === item.platformKey);

    resultContainer.innerHTML = `
      <article class="card result-card">
        <div class="media-preview" id="mediaPreview">
          ${
            item.coverUrl
              ? `<img src="${escapeHtml(item.coverUrl)}" alt="Thumbnail media" />`
              : `<div style="text-align:center;padding:16px;">
                  <div style="font-size:2rem;font-weight:800;letter-spacing:-0.03em;margin-bottom:6px;">${escapeHtml(platformInfo?.short || "LINK")}</div>
                  <p class="muted-text">${escapeHtml(item.platform)}</p>
                </div>`
          }
          ${duration && !item.images.length ? `<span class="duration-badge">${escapeHtml(duration)}</span>` : ""}
          ${item.previewUrl ? `<button class="preview-toggle" type="button" id="previewToggleBtn">Putar Pratinjau</button>` : ""}
        </div>

        <div class="result-details">
          <span class="platform-badge">${escapeHtml(item.platform)}</span>

          <div class="author-row">
            ${item.avatarUrl ? `<img class="author-avatar" src="${escapeHtml(item.avatarUrl)}" alt="${escapeHtml(item.authorName)}" loading="lazy" />` : ""}
            <div>
              <h3 class="author-name">${escapeHtml(item.authorName)}</h3>
              ${item.authorHandle ? `<p class="author-handle">${escapeHtml(item.authorHandle)}</p>` : ""}
            </div>
          </div>

          <p class="video-title">${escapeHtml(item.title)}</p>
          ${item.note ? `<p class="muted-text">${escapeHtml(item.note)}</p>` : ""}

          ${item.stats.length ? `<div class="stats-row">${item.stats.map((s) => `<span class="stat-chip">${escapeHtml(s)}</span>`).join("")}</div>` : ""}

          <div class="download-actions">
            ${item.actions
              .map((action) => {
                if (action.externalLink) {
                  return `<a class="btn ${escapeHtml(action.variant)}" href="${escapeHtml(action.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(action.label)}</a>`;
                }
                if (action.actionType === "open-settings") {
                  return `<button class="btn ${escapeHtml(action.variant)}" type="button" data-open-settings="1">${escapeHtml(action.label)}</button>`;
                }
                return `
                  <button
                    class="btn ${escapeHtml(action.variant)}"
                    type="button"
                    data-dl-url="${escapeHtml(action.url)}"
                    data-dl-name="${escapeHtml(action.filename || "ahatik-media.mp4")}"
                    data-dl-backend="${action.directBackend ? "1" : "0"}"
                  >
                    ${escapeHtml(action.label)}
                  </button>
                `;
              })
              .join("")}
          </div>

          <div class="utility-actions" style="align-items: center;">
            <button class="btn btn-secondary btn-sm" type="button" id="uploadDraftTikTokBtn">Kirim ke Draft TikTok</button>
            ${buildTikTokReadyBadgeHtml()}
            <button class="btn btn-ghost btn-sm" type="button" id="copyCaptionBtn">Salin Judul/Caption</button>
            <button class="btn btn-ghost btn-sm" type="button" id="copySourceBtn">Salin Tautan</button>
          </div>
        </div>

        ${slidesHtml}
      </article>
    `;

    resultContainer.classList.remove("hidden");

    const previewToggleBtn = document.getElementById("previewToggleBtn");
    if (previewToggleBtn && item.previewUrl) {
      previewToggleBtn.addEventListener("click", () => {
        const previewBox = document.getElementById("mediaPreview");
        previewBox.innerHTML = `<video src="${escapeHtml(item.previewUrl)}" controls autoplay playsinline poster="${escapeHtml(item.coverUrl)}"></video>`;
      });
    }

    resultContainer.querySelectorAll("[data-open-settings]").forEach((btn) => {
      btn.addEventListener("click", () => {
        apiSettingsPanel.open = true;
        apiSettingsPanel.scrollIntoView({ behavior: "smooth", block: "center" });
        backendUrlInput.focus();
      });
    });

    resultContainer.querySelectorAll("[data-dl-url]").forEach((btn) => {
      btn.addEventListener("click", () => {
        triggerDownload(
          btn.getAttribute("data-dl-url"),
          btn.getAttribute("data-dl-name"),
          btn,
          btn.getAttribute("data-dl-backend") === "1"
        );
      });
    });

    document.getElementById("uploadDraftTikTokBtn")?.addEventListener("click", (e) => {
      handleUploadDraftTikTok(item, e.currentTarget);
    });

    document.getElementById("copyCaptionBtn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(item.title);
        showToast("Caption disalin.", "success");
      } catch {
        showToast("Gagal menyalin caption.", "error");
      }
    });

    document.getElementById("copySourceBtn")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(item.sourceUrl);
        showToast("Tautan disalin.", "success");
      } catch {
        showToast("Gagal menyalin tautan.", "error");
      }
    });
  }

  async function handleUploadDraftTikTok(item, btn) {
    const backendBase = getBackendBaseUrl();
    if (!backendBase) {
      apiSettingsPanel.open = true;
      showToast("Backend FastAPI belum terhubung untuk fitur upload TikTok.", "error");
      return;
    }
    const defaultLabel = "Kirim ke Draft TikTok";
    btn.disabled = true;
    btn.classList.remove("btn-success", "btn-error");
    btn.classList.add("btn-loading");
    btn.innerHTML = `<span class="spinner-inline" aria-hidden="true"></span><span>Mengirim ke TikTok...</span>`;
    try {
      const ttSession = localStorage.getItem(STORAGE_KEYS.ttSession) || "";
      const headers = { "Content-Type": "application/json", Accept: "application/json" };
      if (ttSession) headers["X-TikTok-Session"] = ttSession;
      const res = await fetch(`${backendBase}/api/tiktok/upload-draft`, {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: JSON.stringify({
          sourceUrl: item.sourceUrl,
          caption: item.title,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.detail || `HTTP ${res.status}`);
      }
      btn.classList.remove("btn-loading");
      btn.classList.add("btn-success");
      btn.textContent = "✓ Terkirim ke Draft";
      btn.disabled = false;
      showToast(data?.message || "Video berhasil dikirim ke Draft TikTok!", "success");
    } catch (err) {
      btn.classList.remove("btn-loading");
      btn.classList.add("btn-error");
      btn.textContent = "✕ Gagal Kirim";
      btn.disabled = false;
      showToast(`Upload Draft TikTok gagal: ${err.message}`, "error");
      setTimeout(() => {
        if (btn.classList.contains("btn-error")) {
          btn.classList.remove("btn-error");
          btn.textContent = defaultLabel;
        }
      }, 4000);
    }
  }

  // Single Submit
  async function handleSingleSubmit(rawUrl) {
    const url = rawUrl.trim();
    if (!url) {
      setStatus("Masukkan tautan video terlebih dahulu.", "error");
      return;
    }
    if (!isValidHttpUrl(url)) {
      setStatus("Tautan tidak valid. Pastikan dimulai dengan https:// atau http://.", "error");
      return;
    }

    const platform = detectPlatform(url);
    if (!platform.supported) {
      setStatus(
        "Platform belum didukung. Gunakan tautan dari TikTok, Pinterest, Instagram, Facebook, Threads, X.com, atau YouTube.",
        "error"
      );
      return;
    }

    setStatus(`Memproses tautan ${platform.name}...`, "info");
    setButtonLoading(submitBtn, true, "Memproses...", "Unduh");
    resultContainer.classList.add("hidden");

    try {
      const item = await resolveMedia(url);
      renderResult(item);
      addToHistory(item);
      setStatus("");
      showToast(
        item.source === "preview"
          ? `Preview tautan ${item.platform} ditampilkan & disimpan ke riwayat.`
          : `Media ${item.platform} siap diunduh!`,
        "success"
      );
    } catch (error) {
      console.error(error);
      setStatus(error.message || "Gagal mengambil media. Periksa tautan atau coba lagi.", "error");
    } finally {
      setButtonLoading(submitBtn, false, "Memproses...", "Unduh");
    }
  }

  singleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleSingleSubmit(urlInput.value);
  });

  // Batch Submit
  batchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const urls = parseBatchUrls(batchInput.value)
      .filter((u) => isValidHttpUrl(u) && detectPlatform(u).supported)
      .slice(0, MAX_BATCH);
    if (urls.length === 0) {
      setStatus(
        "Tidak ada tautan valid dari TikTok, Pinterest, Instagram, Facebook, Threads, atau X.com.",
        "error"
      );
      return;
    }

    setButtonLoading(submitBatchBtn, true, "Memproses...", "Proses Semua");
    setStatus(`Memproses ${urls.length} tautan secara berurutan...`, "info");
    batchResultsContainer.innerHTML = `<div class="batch-list" id="batchList"></div>`;
    batchResultsContainer.classList.remove("hidden");
    const batchList = document.getElementById("batchList");

    let successCount = 0;

    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i];
      setStatus(`Memproses ${i + 1} dari ${urls.length} tautan...`, "info");
      try {
        const item = await resolveMedia(url);
        successCount += 1;
        addToHistory(item);

        const primaryAction = item.actions[0];
        const audioAction = item.actions.find((a) => /MP3|Audio/i.test(a.label));

        const itemEl = document.createElement("article");
        itemEl.className = "card batch-item";
        itemEl.innerHTML = `
          <div class="batch-item-info">
            ${item.coverUrl ? `<img class="batch-thumb" src="${escapeHtml(item.coverUrl)}" alt="" loading="lazy" />` : `<div class="batch-thumb"></div>`}
            <div class="batch-meta">
              <h4>${escapeHtml(item.title)}</h4>
              <p>${escapeHtml(item.platform)} · ${escapeHtml(item.authorHandle || item.authorName)}</p>
            </div>
          </div>
          <div class="batch-item-actions">
            ${
              primaryAction
                ? primaryAction.externalLink
                  ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(primaryAction.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(primaryAction.label)}</a>`
                  : `<button class="btn btn-primary btn-sm" type="button" data-dl-url="${escapeHtml(primaryAction.url)}" data-dl-name="${escapeHtml(primaryAction.filename || "ahatik-media.mp4")}" data-dl-backend="${primaryAction.directBackend ? "1" : "0"}">Unduh Video</button>`
                : ""
            }
            ${
              audioAction && audioAction !== primaryAction
                ? `<button class="btn btn-secondary btn-sm" type="button" data-dl-url="${escapeHtml(audioAction.url)}" data-dl-name="${escapeHtml(audioAction.filename || "ahatik-audio.mp3")}" data-dl-backend="${audioAction.directBackend ? "1" : "0"}">MP3</button>`
                : ""
            }
            <button class="btn btn-secondary btn-sm" type="button" data-upload-draft="1">Kirim ke Draft TikTok</button>
            ${buildTikTokReadyBadgeHtml()}
          </div>
        `;
        itemEl.querySelectorAll("[data-dl-url]").forEach((btn) => {
          btn.addEventListener("click", () => {
            triggerDownload(
              btn.getAttribute("data-dl-url"),
              btn.getAttribute("data-dl-name"),
              btn,
              btn.getAttribute("data-dl-backend") === "1"
            );
          });
        });
        itemEl.querySelector("[data-upload-draft]")?.addEventListener("click", (e) => {
          handleUploadDraftTikTok(item, e.currentTarget);
        });
        batchList.appendChild(itemEl);
      } catch (error) {
        const itemEl = document.createElement("article");
        itemEl.className = "card batch-item";
        itemEl.innerHTML = `
          <div class="batch-meta">
            <h4>Gagal memproses tautan #${i + 1}</h4>
            <p>${escapeHtml(error.message || "Tautan tidak dapat diakses")}</p>
          </div>
        `;
        batchList.appendChild(itemEl);
      }
    }

    setButtonLoading(submitBatchBtn, false, "Memproses...", "Proses Semua");
    setStatus(`Selesai: ${successCount} dari ${urls.length} tautan berhasil diproses.`, successCount > 0 ? "info" : "error");
  });

  async function refreshTikTokAuthStatus() {
    if (!tiktokAuthStatusText) return;
    const backendBase = getBackendBaseUrl();
    if (!backendBase) {
      tiktokAuthStatusText.textContent = "Status: Memerlukan backend FastAPI lokal atau cloud.";
      connectTikTokBtn?.classList.remove("hidden");
      switchTikTokBtn?.classList.add("hidden");
      logoutTikTokBtn?.classList.toggle("hidden", !localStorage.getItem(STORAGE_KEYS.ttSession));
      return;
    }
    try {
      const ttSession = localStorage.getItem(STORAGE_KEYS.ttSession) || "";
      const headers = { Accept: "application/json" };
      if (ttSession) headers["X-TikTok-Session"] = ttSession;
      const res = await fetch(`${backendBase}/api/tiktok/status`, {
        headers,
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.configured) {
        tiktokAuthState = { connected: false, displayName: "" };
        tiktokAuthStatusText.textContent =
          "Status: Kredensial belum diisi di backend/.env (salin dari backend/.env.example).";
        connectTikTokBtn?.classList.remove("hidden");
        switchTikTokBtn?.classList.add("hidden");
        logoutTikTokBtn?.classList.toggle("hidden", !ttSession);
      } else if (data.connected) {
        const accountLabel = data.display_name
          ? `${data.display_name}`
          : data.open_id
            ? `ID: ${data.open_id.slice(0, 10)}...`
            : "Akun TikTok";
        tiktokAuthState = { connected: true, displayName: data.display_name || "" };
        const avatarHtml = data.avatar_url
          ? `<img src="${escapeHtml(safeUrl(data.avatar_url))}" alt="" style="width:22px;height:22px;border-radius:50%;vertical-align:middle;margin-right:6px;object-fit:cover;" />`
          : "";
        tiktokAuthStatusText.innerHTML = `${avatarHtml}Status: Terhubung sebagai <strong>${escapeHtml(accountLabel)}</strong>.`;
        connectTikTokBtn?.classList.add("hidden");
        switchTikTokBtn?.classList.remove("hidden");
        logoutTikTokBtn?.classList.remove("hidden");
      } else {
        tiktokAuthState = { connected: false, displayName: "" };
        tiktokAuthStatusText.textContent = "Status: Belum terhubung. Klik 'Hubungkan TikTok' untuk login OAuth.";
        connectTikTokBtn?.classList.remove("hidden");
        switchTikTokBtn?.classList.remove("hidden");
        logoutTikTokBtn?.classList.toggle("hidden", !ttSession);
      }
      syncTikTokReadyBadges();
    } catch {
      tiktokAuthState = { connected: false, displayName: "" };
      tiktokAuthStatusText.textContent = "Status: Gagal memeriksa /api/tiktok/status pada backend.";
      logoutTikTokBtn?.classList.toggle("hidden", !localStorage.getItem(STORAGE_KEYS.ttSession));
      syncTikTokReadyBadges();
    }
  }

  connectTikTokBtn?.addEventListener("click", () => {
    const backendBase = getBackendBaseUrl();
    if (!backendBase) {
      showToast("Jalankan backend FastAPI terlebih dahulu.", "error");
      return;
    }
    window.location.href = `${backendBase}/api/tiktok/login`;
  });

  switchTikTokBtn?.addEventListener("click", async () => {
    const backendBase = getBackendBaseUrl();
    if (!backendBase) {
      showToast("Backend belum terhubung.", "error");
      return;
    }
    const ttSession = localStorage.getItem(STORAGE_KEYS.ttSession) || "";
    const headers = ttSession ? { "X-TikTok-Session": ttSession } : {};
    await fetch(`${backendBase}/api/tiktok/logout`, {
      method: "POST",
      headers,
      credentials: "same-origin",
    }).catch(() => {});
    localStorage.removeItem(STORAGE_KEYS.ttSession);
    showToast("Sesi lama dilepas. Silakan login akun TikTok lain.", "info");
    window.location.href = `${backendBase}/api/tiktok/login`;
  });

  logoutTikTokBtn?.addEventListener("click", async () => {
    const backendBase = getBackendBaseUrl();
    if (!backendBase) return;
    const ttSession = localStorage.getItem(STORAGE_KEYS.ttSession) || "";
    const headers = ttSession ? { "X-TikTok-Session": ttSession } : {};
    await fetch(`${backendBase}/api/tiktok/logout`, {
      method: "POST",
      headers,
      credentials: "same-origin",
    }).catch(() => {});
    localStorage.removeItem(STORAGE_KEYS.ttSession);
    showToast("Koneksi akun TikTok diputuskan.", "info");
    refreshTikTokAuthStatus();
  });

  // Tangkap hasil redirect OAuth TikTok (?tiktok=connected&tt_session=...)
  const urlParams = new URLSearchParams(window.location.search);
  const ttParam = urlParams.get("tiktok");
  const ttSessionParam = urlParams.get("tt_session");
  if (ttSessionParam) {
    localStorage.setItem(STORAGE_KEYS.ttSession, ttSessionParam);
  }
  if (ttParam === "connected") {
    showToast("Berhasil terhubung ke akun TikTok!", "success");
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (ttParam === "error") {
    showToast(`OAuth TikTok gagal: ${urlParams.get("reason") || "unknown"}`, "error");
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // Init
  initTheme();
  renderHistory();
  refreshTikTokAuthStatus();

  // Auto-deteksi jika frontend & backend FastAPI berjalan di server lokal yang sama
  async function autoDetectSameOriginBackend() {
    if (getBackendBaseUrl()) return;
    if (window.location.hostname.endsWith("github.io")) return;
    try {
      const res = await fetch("./health", { headers: { Accept: "application/json" } });
      if (!res.ok) return;
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) return;
      const data = await res.json();
      if (data && data.status === "ok") {
        const origin = window.location.origin;
        localStorage.setItem(STORAGE_KEYS.backend, origin);
        if (backendUrlInput) backendUrlInput.value = origin;
        showToast(
          `Backend lokal otomatis terhubung! (yt-dlp v${data.yt_dlp_version || "?"}${data.ffmpeg ? " + ffmpeg" : ""})`,
          "success"
        );
      }
    } catch {
      // Abaikan jika dijalankan sebagai situs statis murni
    }
  }
  autoDetectSameOriginBackend();

  // PWA: Service Worker & Install Prompt (aman untuk subpath GitHub Pages)
  const installPwaBtn = document.getElementById("installPwaBtn");
  let deferredInstallPrompt = null;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { scope: "./" })
        .catch((err) => console.warn("Gagal mendaftarkan service worker:", err));
    });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installPwaBtn?.classList.remove("hidden");
  });

  installPwaBtn?.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === "accepted") {
      showToast("Aplikasi sedang dipasang!", "success");
    }
    deferredInstallPrompt = null;
    installPwaBtn.classList.add("hidden");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installPwaBtn?.classList.add("hidden");
    showToast("AhaTik Web berhasil dipasang sebagai PWA!", "success");
  });
})();

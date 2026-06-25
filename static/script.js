/* ─────────────────────────────────────────────────────────
   Transcript Maker — Frontend Logic
   ───────────────────────────────────────────────────────── */

(function () {
  "use strict";

  // ── DOM refs ──────────────────────────────────────────────
  const dropZone        = document.getElementById("dropZone");
  const fileInput       = document.getElementById("fileInput");
  const browseBtn       = document.getElementById("browseBtn");

  const uploadSection   = document.getElementById("uploadSection");
  const progressSection = document.getElementById("progressSection");
  const resultsSection  = document.getElementById("resultsSection");
  const errorBanner     = document.getElementById("errorBanner");
  const errorText       = document.getElementById("errorText");
  const errorClose      = document.getElementById("errorClose");

  const progressBar     = document.getElementById("progressBar");
  const progressStatus  = document.getElementById("progressStatus");
  const progressFileName= document.getElementById("progressFileName");
  const cancelBtn       = document.getElementById("cancelBtn");

  const videoPlayer     = document.getElementById("videoPlayer");
  const videoMeta       = document.getElementById("videoMeta");
  const transcriptBody  = document.getElementById("transcriptBody");
  const transcriptMeta  = document.getElementById("transcriptMeta");
  const copyBtn         = document.getElementById("copyBtn");
  const downloadBtn     = document.getElementById("downloadBtn");
  const downloadMenu    = document.getElementById("downloadMenu");
  const newVideoBtn     = document.getElementById("newVideoBtn");

  const modelBadge      = document.getElementById("modelBadge");
  const modelBadgeText  = document.getElementById("modelBadgeText");

  const steps = {
    upload:     document.getElementById("step-upload"),
    extract:    document.getElementById("step-extract"),
    transcribe: document.getElementById("step-transcribe"),
    done:       document.getElementById("step-done"),
  };

  // ── State ─────────────────────────────────────────────────
  let currentJobId    = null;
  let pollInterval    = null;
  let currentSegments = [];
  let videoObjectURL  = null;

  // ── Model status polling ───────────────────────────────────
  function pollModelStatus() {
    fetch("/model_status")
      .then(r => r.json())
      .then(data => {
        modelBadge.className = "model-badge";
        if (data.state === "loading") {
          modelBadge.classList.add("model-badge--loading");
          modelBadgeText.textContent = "Loading model…";
          setTimeout(pollModelStatus, 2000);
        } else if (data.state === "ready") {
          modelBadge.classList.add("model-badge--ready");
          const dev = data.device === "cuda" ? "⚡ GPU Ready" : "✓ CPU Ready";
          modelBadgeText.textContent = `Whisper small · ${dev}`;
        } else if (data.state === "error") {
          modelBadge.classList.add("model-badge--error");
          modelBadgeText.textContent = "Model error — check console";
          showError("Whisper model failed to load. Check the terminal for details.");
        } else {
          setTimeout(pollModelStatus, 1500);
        }
      })
      .catch(() => setTimeout(pollModelStatus, 3000));
  }
  pollModelStatus();

  // ── Drag & Drop ───────────────────────────────────────────
  dropZone.addEventListener("dragover", e => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", e => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  // ── Browse button ─────────────────────────────────────────
  browseBtn.addEventListener("click", e => { e.stopPropagation(); fileInput.click(); });
  dropZone.addEventListener("click",  () => fileInput.click());
  dropZone.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") fileInput.click(); });
  fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) handleFile(fileInput.files[0]);
    fileInput.value = "";
  });

  // ── File handling ─────────────────────────────────────────
  function handleFile(file) {
    // Basic client-side type check
    const allowed = ["video/mp4","video/quicktime","video/x-msvideo","video/x-matroska","video/webm","video/x-m4v","video/avi","video/x-flv","video/x-ms-wmv"];
    if (!file.type.startsWith("video/") && !allowed.includes(file.type)) {
      showError(`Unsupported file type: ${file.type || file.name}. Please use MP4, MOV, AVI, MKV, or WebM.`);
      return;
    }

    // Create local video preview URL
    if (videoObjectURL) URL.revokeObjectURL(videoObjectURL);
    videoObjectURL = URL.createObjectURL(file);

    // Show progress UI
    showProgressSection(file.name);
    uploadFile(file);
  }

  function showProgressSection(filename) {
    uploadSection.classList.add("hidden");
    progressSection.classList.remove("hidden");
    resultsSection.classList.add("hidden");
    progressFileName.textContent = filename;
    setProgress(5, "Uploading…");
    setSteps("upload");
  }

  function uploadFile(file) {
    const formData = new FormData();
    formData.append("video", file);

    fetch("/upload", { method: "POST", body: formData })
      .then(r => r.json())
      .then(data => {
        if (data.error) { showError(data.error); resetToUpload(); return; }
        currentJobId = data.job_id;
        setProgress(15, "Processing…");
        startPolling();
      })
      .catch(err => { showError("Upload failed: " + err.message); resetToUpload(); });
  }

  // ── Job polling ───────────────────────────────────────────
  function startPolling() {
    clearInterval(pollInterval);
    pollInterval = setInterval(pollJobStatus, 1200);
  }
  function stopPolling() { clearInterval(pollInterval); pollInterval = null; }

  function pollJobStatus() {
    if (!currentJobId) { stopPolling(); return; }

    fetch(`/status/${currentJobId}`)
      .then(r => r.json())
      .then(data => {
        switch (data.status) {
          case "queued":
            setProgress(8, "Queued…"); setSteps("upload"); break;
          case "extracting_audio":
            setProgress(data.progress || 20, "Extracting audio…"); setSteps("extract"); break;
          case "transcribing":
            animateTranscribingProgress(data.progress || 35); setSteps("transcribe"); break;
          case "parsing":
            setProgress(90, "Finalising…"); setSteps("transcribe"); break;
          case "done":
            stopPolling();
            setProgress(100, "Done!");
            setSteps("done");
            setTimeout(() => showResults(data), 500);
            break;
          case "error":
            stopPolling();
            showError(data.error || "Transcription failed.");
            resetToUpload();
            break;
        }
      })
      .catch(() => { /* network blip, keep polling */ });
  }

  // Smoothly animate progress during long transcription
  let simulatedProgress = 35;
  function animateTranscribingProgress(serverProgress) {
    simulatedProgress = Math.max(simulatedProgress, serverProgress);
    if (simulatedProgress < 88) simulatedProgress += 0.4;
    setProgress(Math.min(simulatedProgress, 88), "Transcribing audio…");
  }

  // ── Progress helpers ──────────────────────────────────────
  function setProgress(pct, label) {
    progressBar.style.width = pct + "%";
    progressStatus.textContent = label;
  }

  function setSteps(active) {
    const order = ["upload", "extract", "transcribe", "done"];
    const idx   = order.indexOf(active);
    order.forEach((key, i) => {
      const el = steps[key];
      el.classList.remove("active", "done");
      if (i < idx)  el.classList.add("done");
      if (i === idx) el.classList.add("active");
    });
  }

  // ── Show results ──────────────────────────────────────────
  function showResults(data) {
    progressSection.classList.add("hidden");
    resultsSection.classList.remove("hidden");

    currentSegments = data.segments || [];

    // Video player
    videoPlayer.src = videoObjectURL;

    // Meta info
    const langLabel = data.language ? `🌐 Language: ${data.language.toUpperCase()}` : "";
    const devLabel  = data.device === "cuda" ? "⚡ GPU Accelerated" : "🖥 CPU";
    const segCount  = `${currentSegments.length} segments`;
    videoMeta.innerHTML = `<span>${devLabel}</span><span>${langLabel}</span><span>${segCount}</span>`;
    transcriptMeta.innerHTML = `<span>${devLabel}</span><span>${langLabel}</span><span>${segCount}</span>`;

    // Render segments
    renderSegments(currentSegments);

    // Set up download links
    document.querySelectorAll(".dropdown-item").forEach(el => {
      el.addEventListener("click", e => {
        e.preventDefault();
        downloadMenu.classList.add("hidden");
        window.location.href = `/download/${currentJobId}/${el.dataset.fmt}`;
      });
    });
  }

  function renderSegments(segments) {
    transcriptBody.innerHTML = "";
    segments.forEach((seg, idx) => {
      const div = document.createElement("div");
      div.className = "segment";
      div.dataset.idx = idx;

      const timeStr = formatTime(seg.start);

      div.innerHTML = `
        <span class="segment-time" title="Jump to ${timeStr}">${timeStr}</span>
        <span class="segment-text">${escapeHtml(seg.text)}</span>
      `;

      // Click on segment → seek video
      div.querySelector(".segment-time").addEventListener("click", e => {
        e.stopPropagation();
        videoPlayer.currentTime = seg.start;
        videoPlayer.play();
        highlightSegment(div);
      });
      div.addEventListener("click", () => {
        videoPlayer.currentTime = seg.start;
        videoPlayer.play();
        highlightSegment(div);
      });

      transcriptBody.appendChild(div);
    });

    // Sync video time → highlight segment
    videoPlayer.addEventListener("timeupdate", syncHighlight);
  }

  function syncHighlight() {
    const t = videoPlayer.currentTime;
    const segs = transcriptBody.querySelectorAll(".segment");
    segs.forEach((el, i) => {
      const seg = currentSegments[i];
      const active = t >= seg.start && t <= seg.end;
      el.classList.toggle("active", active);
      if (active) {
        const bRect = transcriptBody.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        if (eRect.bottom > bRect.bottom || eRect.top < bRect.top) {
          el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
    });
  }

  function highlightSegment(el) {
    transcriptBody.querySelectorAll(".segment").forEach(s => s.classList.remove("active"));
    el.classList.add("active");
  }

  // ── Copy transcript ───────────────────────────────────────
  copyBtn.addEventListener("click", () => {
    const text = currentSegments.map(s => s.text).join("\n");
    navigator.clipboard.writeText(text).then(() => showToast("✓ Copied to clipboard!")).catch(() => {});
  });

  // ── Download dropdown ─────────────────────────────────────
  downloadBtn.addEventListener("click", e => {
    e.stopPropagation();
    downloadMenu.classList.toggle("hidden");
  });
  document.addEventListener("click", () => downloadMenu.classList.add("hidden"));

  // ── Cancel ────────────────────────────────────────────────
  cancelBtn.addEventListener("click", () => {
    stopPolling();
    if (currentJobId) {
      fetch(`/delete/${currentJobId}`, { method: "DELETE" }).catch(() => {});
    }
    currentJobId = null;
    simulatedProgress = 35;
    resetToUpload();
  });

  // ── New video ─────────────────────────────────────────────
  newVideoBtn.addEventListener("click", () => {
    stopPolling();
    if (currentJobId) {
      fetch(`/delete/${currentJobId}`, { method: "DELETE" }).catch(() => {});
    }
    currentJobId = null;
    currentSegments = [];
    simulatedProgress = 35;
    videoPlayer.src = "";
    transcriptBody.innerHTML = "";
    resetToUpload();
  });

  // ── Error ─────────────────────────────────────────────────
  function showError(msg) {
    errorText.textContent = msg;
    errorBanner.classList.remove("hidden");
  }
  errorClose.addEventListener("click", () => errorBanner.classList.add("hidden"));

  // ── Reset ─────────────────────────────────────────────────
  function resetToUpload() {
    uploadSection.classList.remove("hidden");
    progressSection.classList.add("hidden");
    resultsSection.classList.add("hidden");
    setProgress(0, "");
    Object.values(steps).forEach(el => el.classList.remove("active", "done"));
  }

  // ── Utilities ─────────────────────────────────────────────
  function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = Math.floor(sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  function escapeHtml(str) {
    return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }

  function showToast(msg) {
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2500);
  }

})();

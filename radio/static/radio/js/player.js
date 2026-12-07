function fmtTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

document.addEventListener("DOMContentLoaded", () => {
  const audio = document.getElementById("audio");

  const npTitle = document.getElementById("npTitle");
  const npSub = document.getElementById("npSub");
  const statusPill = document.getElementById("statusPill");

  const btnPlay = document.getElementById("btnPlay");
  const btnPrev = document.getElementById("btnPrev");
  const btnNext = document.getElementById("btnNext");

  const seekBar = document.getElementById("seekBar");
  const curTime = document.getElementById("curTime");
  const durTime = document.getElementById("durTime");

  const trackButtons = Array.from(document.querySelectorAll(".trackRow"));
  const albumPlayBtn = document.getElementById("btnAlbumPlay");

  let queue = trackButtons;
  let currentIndex = -1;

  function setNowPlaying(btn) {
    const title = btn.dataset.title || "Unknown";
    const album = btn.dataset.album || "";
    npTitle.textContent = title;
    npSub.textContent = album;
  }

  function loadTrackAt(index, autoplay = true) {
    if (!queue.length) return;
    index = Math.max(0, Math.min(index, queue.length - 1));
    currentIndex = index;

    const btn = queue[currentIndex];
    const src = btn.dataset.src;

    if (!src) {
      statusPill.textContent = "Missing file";
      return;
    }

    audio.src = src;
    setNowPlaying(btn);

    statusPill.textContent = "Loading";
    if (autoplay) audio.play().catch(() => {});
  }

  function togglePlay() {
    if (!audio.src) {
      // If nothing loaded, try first track
      if (queue.length) loadTrackAt(0, true);
      return;
    }
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  }

  // Track click
  trackButtons.forEach((btn, idx) => {
    btn.addEventListener("click", () => loadTrackAt(idx, true));
  });

  // Album play (first track)
  if (albumPlayBtn) {
    albumPlayBtn.addEventListener("click", () => {
      if (queue.length) loadTrackAt(0, true);
    });
  }

  // Player buttons
  btnPlay?.addEventListener("click", togglePlay);
  btnPrev?.addEventListener("click", () => {
    if (!queue.length) return;
    loadTrackAt(currentIndex <= 0 ? queue.length - 1 : currentIndex - 1, true);
  });
  btnNext?.addEventListener("click", () => {
    if (!queue.length) return;
    loadTrackAt((currentIndex + 1) % queue.length, true);
  });

  // Audio events
  audio.addEventListener("play", () => {
    btnPlay.textContent = "❚❚";
    statusPill.textContent = "Playing";
  });
  audio.addEventListener("pause", () => {
    btnPlay.textContent = "▶";
    statusPill.textContent = "Paused";
  });
  audio.addEventListener("loadedmetadata", () => {
    durTime.textContent = fmtTime(audio.duration);
    statusPill.textContent = "Ready";
  });
  audio.addEventListener("timeupdate", () => {
    curTime.textContent = fmtTime(audio.currentTime);
    if (isFinite(audio.duration) && audio.duration > 0) {
      seekBar.value = Math.floor((audio.currentTime / audio.duration) * 1000);
    }
  });
  audio.addEventListener("ended", () => {
    statusPill.textContent = "Ended";
    if (queue.length) loadTrackAt((currentIndex + 1) % queue.length, true);
  });
  audio.addEventListener("error", () => {
    statusPill.textContent = "Audio error";
  });

  // Seek bar
  seekBar.addEventListener("input", () => {
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    const pct = Number(seekBar.value) / 1000;
    audio.currentTime = pct * audio.duration;
  });
});

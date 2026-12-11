/* ChillStation player: queue, shuffle/repeat, persistence, media keys,
   full screen stage, queue & synced lyrics panel, sleep timer, ambient tint. */
(function () {
  "use strict";

  var Chill = window.Chill;
  var $ = Chill.$, $$ = Chill.$$, esc = Chill.esc;

  var audio, dock, stage, panel;
  var state = {
    list: [],        // the album / playlist / results the music came from
    order: [],       // play order over list (shuffled or not)
    pos: -1,         // position in order
    upNext: [],      // songs added with Play next / Add to queue
    extra: null,     // an upNext song that is playing right now
    shuffle: false,
    repeat: "off",   // off | all | one
    volume: 0.8,
    muted: false
  };
  var seeking = false;
  var countedPlay = false;
  var errorStreak = 0;
  var lastSave = 0;
  var sleep = { timer: null, until: 0, endOfSong: false, tick: null };

  /* ------------------------------------------------------------- queue logic */
  function current() {
    if (state.extra) return state.extra;
    return state.pos >= 0 && state.pos < state.order.length ? state.list[state.order[state.pos]] : null;
  }

  function range(n) { var out = []; for (var i = 0; i < n; i++) out.push(i); return out; }

  function shuffled(items) {
    var a = items.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function buildOrder(startIndex) {
    if (!state.shuffle) { state.order = range(state.list.length); state.pos = startIndex; return; }
    var rest = range(state.list.length).filter(function (i) { return i !== startIndex; });
    state.order = [startIndex].concat(shuffled(rest));
    state.pos = 0;
  }

  function playList(tracks, startIndex, opts) {
    opts = opts || {};
    if (!tracks.length) return;
    if (opts.shuffle) state.shuffle = true;
    state.list = tracks.slice();
    state.extra = null;
    buildOrder(Math.max(0, Math.min(startIndex || 0, tracks.length - 1)));
    errorStreak = 0;
    load(current(), true);
    paintModes();
  }

  function playPreview(song) {
    if (!song.preview) { Chill.toast("No preview for this song. Download it to listen."); return; }
    var cur = current();
    if (cur && cur.preview && cur.key === song.key) { toggle(); return; }
    var track = {
      id: null, preview: true, key: song.key, src: song.preview, title: song.title, artist: song.artist,
      album: song.album, albumUrl: "", art: song.artwork, duration: 30, liked: false
    };
    state.list = [track];
    state.extra = null;
    state.order = [0];
    state.pos = 0;
    load(track, true);
  }

  function next(auto) {
    if (state.repeat === "one" && auto) { audio.currentTime = 0; audio.play(); return; }
    if (sleep.endOfSong && auto) { stopForSleep(); return; }
    if (state.upNext.length) {
      state.extra = state.upNext.shift();
      load(state.extra, true);
      return;
    }
    if (state.extra) state.extra = null;
    if (state.pos + 1 < state.order.length) {
      state.pos += 1;
    } else if (state.repeat === "all" && state.order.length) {
      if (state.shuffle) state.order = shuffled(state.order);
      state.pos = 0;
    } else {
      // End of the line: stop at the start of the last song.
      audio.pause();
      audio.currentTime = 0;
      paintQueue();
      return;
    }
    load(current(), true);
  }

  function prev() {
    if (audio.currentTime > 3 || (!state.extra && state.pos <= 0 && state.repeat !== "all")) {
      audio.currentTime = 0;
      return;
    }
    if (state.extra) { state.upNext.unshift(state.extra); state.extra = null; }
    else if (state.pos > 0) state.pos -= 1;
    else state.pos = state.order.length - 1;
    load(current(), true);
  }

  function playNext(tracks) {
    state.upNext = tracks.concat(state.upNext);
    if (!current()) { next(false); return; }
    paintQueue(); save();
  }

  function addToQueue(tracks) {
    state.upNext = state.upNext.concat(tracks);
    if (!current()) { next(false); return; }
    paintQueue(); save();
  }

  function toggleShuffle() {
    var cur = state.extra ? null : (state.pos >= 0 ? state.order[state.pos] : null);
    state.shuffle = !state.shuffle;
    if (state.list.length) {
      if (state.shuffle) buildOrder(cur == null ? 0 : cur);
      else { state.order = range(state.list.length); state.pos = cur == null ? 0 : cur; }
    }
    paintModes(); paintQueue(); save();
    Chill.toast(state.shuffle ? "Shuffle on" : "Shuffle off", { duration: 1400 });
  }

  function cycleRepeat() {
    state.repeat = { off: "all", all: "one", one: "off" }[state.repeat];
    paintModes(); save();
    Chill.toast({ off: "Repeat off", all: "Repeating the list", one: "Repeating this song" }[state.repeat], { duration: 1400 });
  }

  function toggle() {
    if (!audio.src) {
      if (current()) load(current(), true);
      return;
    }
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }

  /* ------------------------------------------------------------- loading */
  function load(track, autoplay) {
    if (!track) return;
    countedPlay = false;
    audio.src = track.src;
    audio.load();
    if (autoplay) {
      audio.play().catch(function (err) {
        if (err && err.name === "NotAllowedError") paintPlaying();
      });
    }
    paintTrack(track);
    paintQueue();
    loadLyrics();
    setMediaSession(track);
    save();
  }

  /* ------------------------------------------------------------- painting */
  function paintTrack(track) {
    dock.removeAttribute("data-empty");
    $$("[data-np-title]").forEach(function (el) {
      el.textContent = track.title || "Untitled";
      if (el.tagName === "A") { el.href = track.albumUrl || "#"; el.tabIndex = track.albumUrl ? 0 : -1; }
    });
    $$("[data-np-artist]").forEach(function (el) { el.textContent = track.artist || ""; });
    $$("[data-np-context]").forEach(function (el) { el.textContent = track.preview ? "Preview" : (track.album || ""); });
    $$("img[data-np-art]").forEach(function (img) {
      if (track.art) { img.src = track.art; img.hidden = false; } else { img.removeAttribute("src"); img.hidden = true; }
    });
    $$("[data-np-art-fallback]").forEach(function (el) { el.style.display = track.art ? "none" : ""; });
    $$('[data-action="like-current"]').forEach(function (btn) {
      btn.disabled = !track.id || !!track.preview;
      btn.setAttribute("aria-pressed", String(!!track.liked));
    });
    $("[data-preview-tag]").hidden = !track.preview;
    $$("[data-time-total]").forEach(function (el) { el.textContent = Chill.mmss(track.duration || 0); });
    tintFrom(track.art);
  }

  function paintPlaying() {
    var playing = !audio.paused && !audio.ended;
    document.body.classList.toggle("isPlaying", playing);
    $$('[data-action="toggle"]').forEach(function (b) { b.setAttribute("aria-label", playing ? "Pause" : "Play"); });
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    document.dispatchEvent(new CustomEvent("chill:state"));
  }

  function paintModes() {
    $$('[data-action="shuffle"]').forEach(function (b) { b.setAttribute("aria-pressed", String(state.shuffle)); });
    $$('[data-action="repeat"]').forEach(function (b) {
      b.dataset.mode = state.repeat;
      b.setAttribute("aria-label", { off: "Repeat off", all: "Repeat all", one: "Repeat one" }[state.repeat]);
    });
    var muted = state.muted || state.volume === 0;
    $$('[data-action="mute"]').forEach(function (b) { b.setAttribute("aria-pressed", String(muted)); b.setAttribute("aria-label", muted ? "Unmute" : "Mute"); });
    $$("[data-volume]").forEach(function (s) { s.value = Math.round((state.muted ? 0 : state.volume) * 100); fill(s); });
  }

  function fill(slider) {
    var min = Number(slider.min) || 0, max = Number(slider.max) || 100;
    slider.style.setProperty("--fill", ((slider.value - min) / (max - min)) * 100 + "%");
  }

  function paintTime() {
    var duration = audio.duration && isFinite(audio.duration) ? audio.duration : (current() && current().duration) || 0;
    var t = audio.currentTime || 0;
    $$("[data-time-current]").forEach(function (el) { el.textContent = Chill.mmss(t); });
    $$("[data-time-total]").forEach(function (el) { el.textContent = Chill.mmss(duration); });
    if (!seeking) {
      $$("[data-seek]").forEach(function (s) { s.value = duration ? Math.round((t / duration) * 1000) : 0; fill(s); });
    }
    var bar = $("[data-progress-fill]");
    if (bar) bar.style.width = (duration ? (t / duration) * 100 : 0) + "%";
  }

  /* ------------------------------------------------------------- queue panel */
  function qItem(track, attrs, removable) {
    return '<div class="qItem' + (attrs.now ? " isNow" : "") + '">' +
      '<button class="qArt" type="button" ' + attrs.data + ' aria-label="Play ' + esc(track.title) + '">' +
        (track.art ? '<img src="' + esc(track.art) + '" alt="" loading="lazy">' : Chill.icon("note")) + "</button>" +
      '<button class="qText" type="button" ' + attrs.data + '><span class="qTitle">' + esc(track.title) + '</span><span class="qSub">' + esc(track.artist || "") + "</span></button>" +
      (removable ? '<button class="iconBtn small" type="button" data-q-remove="' + attrs.index + '" aria-label="Remove ' + esc(track.title) + ' from queue">' + Chill.icon("close") + "</button>" : "") +
      "</div>";
  }

  function paintQueue() {
    var body = panel && $('[data-panel="queue"]', panel);
    if (!body || panel.hidden) return;
    var cur = current();
    if (!cur) { body.innerHTML = '<p class="panelEmpty">Nothing queued. Play an album or playlist and it lines up here.</p>'; return; }
    var html = '<div class="queueLabel">Now playing</div>' + qItem(cur, { now: true, data: 'data-q-now=""' }, false);
    if (state.upNext.length) {
      html += '<div class="queueLabel">Next from your queue <button type="button" data-q-clear>Clear</button></div>';
      html += state.upNext.map(function (t, i) { return qItem(t, { data: 'data-q-up="' + i + '"', index: "up-" + i }, true); }).join("");
    }
    var rest = state.order.slice(state.pos + 1, state.pos + 51);
    if (rest.length) {
      html += '<div class="queueLabel">Next up</div>';
      html += rest.map(function (listIndex, i) {
        return qItem(state.list[listIndex], { data: 'data-q-pos="' + (state.pos + 1 + i) + '"', index: "pos-" + (state.pos + 1 + i) }, false);
      }).join("");
    }
    body.innerHTML = html;
  }

  function openPanel(tab) {
    var wasOpen = !panel.hidden;
    var same = $('[data-panel-tab="' + tab + '"]', panel).getAttribute("aria-selected") === "true";
    if (wasOpen && same) { closePanel(); return; }
    panel.hidden = false;
    $$("[data-panel-tab]", panel).forEach(function (t) { t.setAttribute("aria-selected", String(t.dataset.panelTab === tab)); });
    $$("[data-panel]", panel).forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
    $('[data-action="panel-queue"]').setAttribute("aria-pressed", String(tab === "queue"));
    $('[data-action="panel-lyrics"]').setAttribute("aria-pressed", String(tab === "lyrics"));
    Chill.store("panel", tab);
    if (tab === "queue") paintQueue(); else loadLyrics();
  }

  function closePanel() {
    panel.hidden = true;
    $('[data-action="panel-queue"]').setAttribute("aria-pressed", "false");
    $('[data-action="panel-lyrics"]').setAttribute("aria-pressed", "false");
    Chill.store("panel", null);
  }

  /* ------------------------------------------------------------- lyrics */
  var lyricsCache = {};
  var lyricLines = [];
  var lyricsFor = null;
  var userScrolledAt = 0;

  function lyricsTargets() {
    var targets = [];
    if (panel && !panel.hidden && !$('[data-panel="lyrics"]', panel).hidden) targets.push($('[data-panel="lyrics"]', panel));
    var stageLyrics = $("[data-stage-lyrics]");
    if (stage && !stage.hidden && stageLyrics && !stageLyrics.hidden) targets.push(stageLyrics);
    return targets;
  }

  function parseLrc(text) {
    var out = [];
    text.split(/\r?\n/).forEach(function (line) {
      var stamps = line.match(/\[\d+:\d+(?:\.\d+)?\]/g);
      if (!stamps) return;
      var words = line.replace(/\[[^\]]*\]/g, "").trim();
      stamps.forEach(function (s) {
        var m = s.match(/\[(\d+):(\d+(?:\.\d+)?)\]/);
        out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: words });
      });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }

  function renderLyrics(html) {
    lyricsTargets().forEach(function (el) { el.innerHTML = html; });
  }

  function loadLyrics() {
    var targets = lyricsTargets();
    if (!targets.length) return;
    var track = current();
    if (!track) { renderLyrics('<p class="panelEmpty">Play a song to see its lyrics.</p>'); return; }
    if (!track.id) { renderLyrics('<p class="panelEmpty">Lyrics show up for songs in your library.</p>'); lyricLines = []; return; }
    if (lyricsFor === track.id && targets.every(function (t) { return t.childElementCount; })) return;
    lyricsFor = track.id;
    var cached = lyricsCache[track.id];
    if (cached) { showLyrics(cached); return; }
    renderLyrics('<div class="loading"><span class="spinner"></span>Finding lyrics</div>');
    Chill.api("/api/lyrics/" + track.id).then(function (data) {
      lyricsCache[track.id] = data;
      if (current() && current().id === track.id) showLyrics(data);
    }).catch(function (err) {
      renderLyrics('<p class="panelEmpty">' + esc(err.message) + "</p>");
    });
  }

  function showLyrics(data) {
    lyricLines = data.synced ? parseLrc(data.synced) : [];
    var html;
    if (lyricLines.length) {
      html = lyricLines.map(function (l, i) {
        return '<button class="line" type="button" data-lyric="' + i + '" data-t="' + l.t + '">' + (esc(l.text) || "♪") + "</button>";
      }).join("");
    } else if (data.plain) {
      html = '<div class="plain">' + esc(data.plain) + "</div>";
    } else if (data.instrumental) {
      html = '<p class="panelEmpty">This one is instrumental.</p>';
    } else {
      html = '<p class="panelEmpty">No lyrics found for this song.</p>';
    }
    renderLyrics(html + (data.synced || data.plain ? '<p class="credit">Lyrics from LRCLIB</p>' : ""));
    syncLyrics(true);
  }

  var activeLyric = -1;
  function syncLyrics(force) {
    if (!lyricLines.length) return;
    var t = audio.currentTime + 0.25;
    var index = -1;
    for (var i = 0; i < lyricLines.length; i++) { if (lyricLines[i].t <= t) index = i; else break; }
    if (index === activeLyric && !force) return;
    activeLyric = index;
    lyricsTargets().forEach(function (box) {
      $$("[data-lyric]", box).forEach(function (el, i) {
        el.classList.toggle("isActive", i === index);
        el.classList.toggle("isPast", i < index);
      });
      var active = box.querySelector(".line.isActive");
      if (active && Date.now() - userScrolledAt > 3000) {
        box.scrollTo({ top: active.offsetTop - box.clientHeight / 2 + active.offsetHeight / 2, behavior: force ? "auto" : "smooth" });
      }
    });
  }

  /* ------------------------------------------------------------- stage */
  function openStage() {
    stage.hidden = false;
    stage.classList.remove("isClosing");
    document.body.style.overflow = "hidden";
    $('[data-action="fullscreen-close"]', stage).focus();
    loadLyrics();
  }

  function closeStage() {
    if (stage.hidden) return;
    stage.classList.add("isClosing");
    setTimeout(function () { stage.hidden = true; stage.classList.remove("isClosing"); }, 260);
  }

  function toggleStageLyrics() {
    var box = $("[data-stage-lyrics]");
    var art = $(".stageArt", stage);
    var show = box.hidden;
    box.hidden = !show;
    art.hidden = show;
    $('[data-action="stage-lyrics"]', stage).setAttribute("aria-pressed", String(show));
    if (show) { lyricsFor = null; loadLyrics(); }
  }

  /* ------------------------------------------------------------- sleep timer */
  function setSleep(minutes) {
    clearTimeout(sleep.timer);
    clearInterval(sleep.tick);
    sleep.endOfSong = false;
    sleep.until = 0;
    var btn = $('[data-action="sleep"]');
    btn.setAttribute("aria-pressed", "false");
    btn.title = "Sleep timer";
    if (minutes === "end") {
      sleep.endOfSong = true;
      btn.setAttribute("aria-pressed", "true");
      btn.title = "Stops after this song";
      Chill.toast("Music stops after this song");
      return;
    }
    if (!minutes) { Chill.toast("Sleep timer off"); return; }
    sleep.until = Date.now() + minutes * 60000;
    sleep.timer = setTimeout(stopForSleep, minutes * 60000);
    btn.setAttribute("aria-pressed", "true");
    sleep.tick = setInterval(function () {
      btn.title = "Stops in " + Math.ceil((sleep.until - Date.now()) / 60000) + " min";
    }, 15000);
    btn.title = "Stops in " + minutes + " min";
    Chill.toast("Music stops in " + minutes + " minutes");
  }

  function stopForSleep() {
    var start = audio.volume, steps = 30, i = 0;
    var fade = setInterval(function () {
      i++;
      audio.volume = Math.max(0, start * (1 - i / steps));
      if (i >= steps) {
        clearInterval(fade);
        audio.pause();
        audio.volume = state.muted ? 0 : state.volume;
        setSleep(null);
      }
    }, 100);
  }

  function sleepMenu(anchor) {
    var on = sleep.until || sleep.endOfSong;
    Chill.menu(anchor, [
      { label: "Sleep timer", heading: true },
      { label: "15 minutes", icon: "moon", run: function () { setSleep(15); } },
      { label: "30 minutes", icon: "moon", run: function () { setSleep(30); } },
      { label: "45 minutes", icon: "moon", run: function () { setSleep(45); } },
      { label: "1 hour", icon: "moon", run: function () { setSleep(60); } },
      { label: "End of this song", icon: "clock", run: function () { setSleep("end"); } },
      on ? "sep" : null,
      on ? { label: "Turn off", icon: "close", run: function () { setSleep(null); } } : null
    ]);
  }

  /* ------------------------------------------------------------- ambient tint */
  var tintImg = new Image();
  tintImg.crossOrigin = "anonymous";
  var defaultTint = "#4b3f72";

  function tintFrom(src) {
    if (!src) { setTint(defaultTint); return; }
    tintImg.onload = function () {
      try {
        var c = document.createElement("canvas");
        c.width = c.height = 24;
        var ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(tintImg, 0, 0, 24, 24);
        var px = ctx.getImageData(0, 0, 24, 24).data;
        var r = 0, g = 0, b = 0, w = 0;
        for (var i = 0; i < px.length; i += 4) {
          var max = Math.max(px[i], px[i + 1], px[i + 2]), min = Math.min(px[i], px[i + 1], px[i + 2]);
          var weight = 0.15 + (max - min) / 255 + (max > 40 && max < 235 ? 0.3 : 0);  // favour colourful, mid-tone pixels
          r += px[i] * weight; g += px[i + 1] * weight; b += px[i + 2] * weight; w += weight;
        }
        setTint(normalize(r / w, g / w, b / w));
      } catch (err) {
        setTint(defaultTint);  // cross-origin art without CORS
      }
    };
    tintImg.onerror = function () { setTint(defaultTint); };
    tintImg.src = src;
  }

  function normalize(r, g, b) {
    // Keep the glow in a mid-lightness band so text stays readable on top.
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 510;
    var target = Math.min(0.5, Math.max(0.32, l));
    var scale = l ? target / l : 1;
    return "rgb(" + [r, g, b].map(function (v) { return Math.round(Math.min(255, v * scale)); }).join(",") + ")";
  }

  function setTint(color) { document.body.style.setProperty("--tint", color); }

  function pageTint(el) {
    // With nothing playing, album and playlist pages borrow their own cover colour.
    if (current()) return;
    tintFrom(el && el.dataset.artTint ? el.dataset.artTint : "");
  }

  /* ------------------------------------------------------------- media session */
  function setMediaSession(track) {
    if (!("mediaSession" in navigator)) return;
    var art = track.art ? [{ src: new URL(track.art, location.href).href, sizes: "512x512" }] : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || "", artist: track.artist || "", album: track.album || "", artwork: art
    });
  }

  function bindMediaSession() {
    if (!("mediaSession" in navigator)) return;
    var ms = navigator.mediaSession;
    var handlers = {
      play: function () { audio.play(); },
      pause: function () { audio.pause(); },
      previoustrack: prev,
      nexttrack: function () { next(false); },
      seekbackward: function (d) { audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset || 10)); },
      seekforward: function (d) { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset || 10)); },
      seekto: function (d) { audio.currentTime = d.seekTime; }
    };
    Object.keys(handlers).forEach(function (k) { try { ms.setActionHandler(k, handlers[k]); } catch (err) {} });
  }

  /* ------------------------------------------------------------- persistence */
  function save(force) {
    var now = Date.now();
    if (!force && now - lastSave < 1500) return;
    lastSave = now;
    var cur = current();
    if (cur && cur.preview) return;  // don't resume previews
    Chill.store("player", {
      list: state.list.slice(0, 500), order: state.order.slice(0, 500), pos: state.pos, upNext: state.upNext.slice(0, 200),
      extra: state.extra, shuffle: state.shuffle, repeat: state.repeat,
      volume: state.volume, muted: state.muted, time: audio ? audio.currentTime : 0
    });
  }

  function restore() {
    var saved = Chill.store("player");
    if (!saved) return;
    state.volume = typeof saved.volume === "number" ? saved.volume : 0.8;
    state.muted = !!saved.muted;
    state.shuffle = !!saved.shuffle;
    state.repeat = saved.repeat || "off";
    state.list = saved.list || [];
    state.order = saved.order && saved.order.length === state.list.length ? saved.order : range(state.list.length);
    state.pos = typeof saved.pos === "number" ? saved.pos : -1;
    state.upNext = saved.upNext || [];
    state.extra = saved.extra || null;
    var cur = current();
    if (cur) {
      audio.src = cur.src;
      var resumeAt = saved.time || 0;
      audio.addEventListener("loadedmetadata", function once() {
        audio.removeEventListener("loadedmetadata", once);
        if (resumeAt < (audio.duration || 0) - 2) audio.currentTime = resumeAt;
        paintTime();
      });
      paintTrack(cur);
      setMediaSession(cur);
    }
  }

  /* ------------------------------------------------------------- likes */
  function reflectLike(id, liked) {
    [state.extra].concat(state.list, state.upNext).forEach(function (t) {
      if (t && String(t.id) === String(id)) t.liked = liked;
    });
    var cur = current();
    if (cur && String(cur.id) === String(id)) {
      $$('[data-action="like-current"]').forEach(function (b) { b.setAttribute("aria-pressed", String(liked)); });
    }
    save(true);
  }

  /* ------------------------------------------------------------- audio events */
  function bindAudio() {
    audio.addEventListener("play", paintPlaying);
    audio.addEventListener("pause", function () { paintPlaying(); save(true); });
    audio.addEventListener("ended", function () { paintPlaying(); next(true); });
    audio.addEventListener("loadedmetadata", function () { paintTime(); errorStreak = 0; });
    audio.addEventListener("timeupdate", function () {
      paintTime();
      syncLyrics(false);
      save(false);
      var cur = current();
      if (!countedPlay && cur && cur.id && !cur.preview && audio.currentTime > Math.min(20, (audio.duration || 40) / 2)) {
        countedPlay = true;
        Chill.api("/api/tracks/" + cur.id + "/played", { duration: isFinite(audio.duration) ? audio.duration : null }).catch(function () {});
      }
      if ("mediaSession" in navigator && navigator.mediaSession.setPositionState && isFinite(audio.duration) && audio.duration > 0) {
        try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: 1 }); } catch (err) {}
      }
    });
    audio.addEventListener("error", function () {
      var cur = current();
      if (!cur || !audio.getAttribute("src")) return;
      errorStreak++;
      Chill.toast("Couldn't play " + (cur.title || "this song") + (errorStreak < 3 ? ". Skipping it." : "."), { error: true });
      if (errorStreak < Math.min(5, state.list.length + state.upNext.length)) setTimeout(function () { next(false); }, 800);
    });
  }

  /* ------------------------------------------------------------- controls */
  function setVolume(v) {
    state.volume = Math.max(0, Math.min(1, v));
    state.muted = state.volume === 0 ? state.muted : false;
    audio.volume = state.muted ? 0 : state.volume;
    paintModes(); save(true);
  }

  function bindControls() {
    document.addEventListener("click", function (event) {
      var el = event.target.closest("[data-action]");
      var t = event.target;
      if (el) {
        switch (el.dataset.action) {
          case "toggle": toggle(); return;
          case "next": next(false); return;
          case "prev": prev(); return;
          case "shuffle": toggleShuffle(); return;
          case "repeat": cycleRepeat(); return;
          case "mute":
            state.muted = !state.muted;
            if (!state.muted && state.volume === 0) state.volume = 0.5;
            audio.volume = state.muted ? 0 : state.volume;
            paintModes(); save(true);
            return;
          case "like-current":
            var cur = current();
            if (cur && cur.id && !cur.preview) Chill.setLike(cur.id, !cur.liked);
            return;
          case "panel-queue": openPanel("queue"); return;
          case "panel-lyrics": openPanel("lyrics"); return;
          case "fullscreen": if (current()) openStage(); return;
          case "fullscreen-close": closeStage(); return;
          case "stage-lyrics": toggleStageLyrics(); return;
          case "sleep": sleepMenu(el); return;
        }
      }
      if ((el = t.closest("[data-panel-tab]"))) { openPanel(el.dataset.panelTab); return; }
      if (t.closest("[data-panel-close]")) { closePanel(); return; }
      if ((el = t.closest("[data-q-pos]"))) {
        state.extra = null; state.pos = Number(el.dataset.qPos); load(current(), true); return;
      }
      if ((el = t.closest("[data-q-up]"))) {
        var i = Number(el.dataset.qUp);
        state.extra = state.upNext.splice(i, 1)[0];
        load(state.extra, true); return;
      }
      if ((el = t.closest("[data-q-remove]"))) {
        var key = el.dataset.qRemove;
        if (key.indexOf("up-") === 0) state.upNext.splice(Number(key.slice(3)), 1);
        paintQueue(); save(true); return;
      }
      if (t.closest("[data-q-clear]")) { state.upNext = []; paintQueue(); save(true); return; }
      if ((el = t.closest("[data-lyric]"))) { audio.currentTime = Number(el.dataset.t); if (audio.paused) audio.play(); return; }
      if ((el = t.closest("a.dockTitle"))) {
        event.preventDefault();
        if (el.getAttribute("href") && el.getAttribute("href") !== "#") { closeStage(); Chill.navigate(el.href); }
      }
    });

    $$("[data-seek]").forEach(function (slider) {
      slider.addEventListener("input", function () {
        seeking = true;
        fill(slider);
        var d = audio.duration || 0;
        $$("[data-time-current]").forEach(function (el) { el.textContent = Chill.mmss((slider.value / 1000) * d); });
      });
      slider.addEventListener("change", function () {
        var d = audio.duration || 0;
        if (d) audio.currentTime = (slider.value / 1000) * d;
        seeking = false;
      });
    });

    $$("[data-volume]").forEach(function (slider) {
      slider.addEventListener("input", function () { setVolume(slider.value / 100); });
    });

    $$(".lyricsBody").forEach(function (box) {
      box.addEventListener("wheel", function () { userScrolledAt = Date.now(); }, { passive: true });
      box.addEventListener("touchmove", function () { userScrolledAt = Date.now(); }, { passive: true });
    });

    document.addEventListener("keydown", function (event) {
      if (event.target.closest("input, textarea, select, [contenteditable]") || event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      var key = event.key;
      if (key === "Escape" && !stage.hidden) { closeStage(); return; }
      if (key === " " && !event.target.closest("button, a")) { event.preventDefault(); toggle(); return; }
      if (key === "ArrowRight" && event.shiftKey) { event.preventDefault(); next(false); return; }
      if (key === "ArrowLeft" && event.shiftKey) { event.preventDefault(); prev(); return; }
      if (event.target.closest(".slider")) return;
      if (key === "ArrowRight") { event.preventDefault(); audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10); return; }
      if (key === "ArrowLeft") { event.preventDefault(); audio.currentTime = Math.max(0, audio.currentTime - 10); return; }
      if (key === "ArrowUp" && !event.target.closest(".menu")) { event.preventDefault(); setVolume(state.volume + 0.05); return; }
      if (key === "ArrowDown" && !event.target.closest(".menu")) { event.preventDefault(); setVolume(state.volume - 0.05); return; }
      var k = key.toLowerCase();
      if (k === "m") $('[data-action="mute"]').click();
      else if (k === "s") toggleShuffle();
      else if (k === "r") cycleRepeat();
      else if (k === "q") openPanel("queue");
      else if (k === "f") { if (stage.hidden) { if (current()) openStage(); } else closeStage(); }
      else if (k === "l") { var cur = current(); if (cur && cur.id && !cur.preview) Chill.setLike(cur.id, !cur.liked); }
    });

    window.addEventListener("beforeunload", function () { save(true); });
  }

  /* ------------------------------------------------------------- init */
  document.addEventListener("DOMContentLoaded", function () {
    audio = $("#audio");
    dock = $("#dock");
    stage = $("#stage");
    panel = $("#sidePanel");
    restore();
    audio.volume = state.muted ? 0 : state.volume;
    paintModes();
    paintTime();
    bindAudio();
    bindControls();
    bindMediaSession();
    var openTab = Chill.store("panel");
    if (openTab && window.innerWidth > 1180) openPanel(openTab);
    if (!current()) pageTint($("#view [data-art-tint]"));
    Chill.markPlaying();
  });

  window.ChillPlayer = {
    playList: playList,
    playPreview: playPreview,
    playNext: playNext,
    addToQueue: addToQueue,
    toggle: toggle,
    current: current,
    isPlaying: function () { return audio && !audio.paused && !audio.ended; },
    reflectLike: reflectLike,
    pageTint: pageTint
  };
})();

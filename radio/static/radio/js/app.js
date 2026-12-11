/* ChillStation shell: in-page navigation (music keeps playing), menus, likes,
   playlists, catalog search and download tracking. Player lives in player.js. */
(function () {
  "use strict";

  var Chill = (window.Chill = window.Chill || {});
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  Chill.$ = $;
  Chill.$$ = $$;

  /* ------------------------------------------------------------- utils */
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  Chill.esc = esc;

  Chill.mmss = function (seconds) {
    seconds = Math.max(0, Math.round(Number(seconds) || 0));
    var h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  };

  function icon(name) { return '<svg class="icon"><use href="#i-' + name + '"/></svg>'; }
  Chill.icon = icon;

  function store(key, value) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem("chill." + key) || "null");
      localStorage.setItem("chill." + key, JSON.stringify(value));
    } catch (err) { return null; }
  }
  Chill.store = store;

  function csrf() {
    var meta = $('meta[name="csrf-token"]');
    return meta ? meta.content : "";
  }

  Chill.api = function (url, body, options) {
    var init = { headers: { "X-Requested-With": "chill" }, signal: options && options.signal };
    if (body !== undefined) {
      init.method = "POST";
      init.headers["Content-Type"] = "application/json";
      init.headers["X-CSRFToken"] = csrf();
      init.body = JSON.stringify(body);
    }
    return fetch(url, init).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) throw new Error(data.error || "Something went wrong (" + response.status + ").");
        return data;
      });
    });
  };

  Chill.trackFrom = function (el) {
    var d = el.dataset;
    return {
      id: Number(d.id) || null, src: d.src, title: d.title, artist: d.artist, album: d.album,
      albumUrl: d.albumUrl, art: d.art, duration: parseFloat(d.duration) || null,
      liked: d.liked === "1", sourceUrl: d.sourceUrl || ""
    };
  };

  function tracksIn(container) {
    return $$("[data-track]", container).filter(function (el) { return el.dataset.src; });
  }

  /* ------------------------------------------------------------- toasts */
  Chill.toast = function (message, opts) {
    opts = opts || {};
    var host = $("#toasts");
    var el = document.createElement("div");
    el.className = "toast" + (opts.error ? " error" : "");
    el.innerHTML = "<span>" + esc(message) + "</span>";
    if (opts.action) {
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = opts.action.label;
      button.addEventListener("click", function () { opts.action.run(); dismiss(); });
      el.appendChild(button);
    }
    host.appendChild(el);
    while (host.children.length > 3) host.firstChild.remove();
    var timer = setTimeout(dismiss, opts.duration || (opts.action ? 6000 : 3200));
    function dismiss() {
      clearTimeout(timer);
      el.classList.add("isLeaving");
      setTimeout(function () { el.remove(); }, 220);
    }
    return dismiss;
  };

  /* ------------------------------------------------------------- dialogs */
  Chill.prompt = function (opts) {
    var dialog = $("#promptDialog");
    var form = dialog.querySelector("form");
    $("[data-dialog-title]", dialog).textContent = opts.title;
    $("[data-dialog-label]", dialog).textContent = opts.label || "Name";
    $("[data-dialog-ok]", dialog).textContent = opts.ok || "Save";
    form.value.value = opts.value || "";
    $("[data-dialog-extra]", dialog).hidden = !opts.extra;
    form.extra.value = opts.extraValue || "";
    dialog.returnValue = "";
    dialog.showModal();
    form.value.select();
    return new Promise(function (resolve) {
      dialog.addEventListener("close", function onClose() {
        dialog.removeEventListener("close", onClose);
        var value = form.value.value.trim();
        resolve(dialog.returnValue === "ok" && value ? { value: value, extra: form.extra.value.trim() } : null);
      });
    });
  };

  Chill.confirm = function (opts) {
    var dialog = $("#confirmDialog");
    $("[data-dialog-title]", dialog).textContent = opts.title;
    $("[data-dialog-body]", dialog).textContent = opts.body || "";
    $("[data-dialog-ok]", dialog).textContent = opts.ok || "Confirm";
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise(function (resolve) {
      dialog.addEventListener("close", function onClose() {
        dialog.removeEventListener("close", onClose);
        resolve(dialog.returnValue === "ok");
      });
    });
  };

  /* ------------------------------------------------------------- menu */
  var menuEl, menuTrigger, menuRow;

  function closeMenu(restoreFocus) {
    if (!menuEl || menuEl.hidden) return;
    menuEl.hidden = true;
    menuEl.innerHTML = "";
    if (menuRow) menuRow.classList.remove("isMenuOpen");
    if (restoreFocus && menuTrigger) menuTrigger.focus();
    menuTrigger = menuRow = null;
  }
  Chill.closeMenu = closeMenu;

  function renderMenu(items) {
    menuEl.innerHTML = "";
    items.forEach(function (item) {
      if (!item) return;
      if (item === "sep") { menuEl.insertAdjacentHTML("beforeend", '<div class="menuSep" role="separator"></div>'); return; }
      if (item.label && item.heading) { menuEl.insertAdjacentHTML("beforeend", '<div class="menuLabel">' + esc(item.label) + "</div>"); return; }
      var button = document.createElement("button");
      button.type = "button";
      button.className = "menuItem" + (item.danger ? " danger" : "");
      button.setAttribute("role", "menuitem");
      button.innerHTML = (item.icon ? icon(item.icon) : "") + "<span>" + esc(item.label) + "</span>" +
        (item.hint ? '<span class="menuHint">' + esc(item.hint) + "</span>" : "") +
        (item.submenu ? '<svg class="icon menuHint"><use href="#i-chev-right"/></svg>' : "");
      button.addEventListener("click", function (event) {
        event.stopPropagation();
        if (item.submenu) {
          renderMenu([{ label: "Back", icon: "chev-left", keep: true, run: function () { renderMenu(items); } }, "sep"].concat(item.submenu()));
          var first = menuEl.querySelector(".menuItem");
          if (first) first.focus();
          return;
        }
        if (!item.keep) closeMenu(false);
        item.run();
      });
      menuEl.appendChild(button);
    });
  }

  Chill.menu = function (anchor, items, opts) {
    opts = opts || {};
    menuEl = menuEl || $("#menu");
    closeMenu(false);
    menuTrigger = opts.trigger || (anchor instanceof Element ? anchor : null);
    menuRow = opts.row || null;
    if (menuRow) menuRow.classList.add("isMenuOpen");
    renderMenu(items);
    menuEl.hidden = false;

    var rect = anchor instanceof Element ? anchor.getBoundingClientRect()
      : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
    var width = menuEl.offsetWidth, height = menuEl.offsetHeight;
    var x = rect.right - width, y = rect.bottom + 6, origin = "top right";
    if (!(anchor instanceof Element)) { x = rect.left; origin = "top left"; }
    if (x < 8) { x = Math.min(rect.left, window.innerWidth - width - 8); origin = "top left"; }
    if (y + height > window.innerHeight - 8) { y = Math.max(8, rect.top - height - 6); origin = origin.replace("top", "bottom"); }
    menuEl.style.left = Math.max(8, x) + "px";
    menuEl.style.top = y + "px";
    menuEl.style.setProperty("--origin", origin);
    var first = menuEl.querySelector(".menuItem");
    if (first && opts.keyboard !== false) first.focus({ preventScroll: true });
  };

  document.addEventListener("keydown", function (event) {
    if (!menuEl || menuEl.hidden) return;
    var items = $$(".menuItem", menuEl);
    var index = items.indexOf(document.activeElement);
    if (event.key === "Escape") { event.preventDefault(); closeMenu(true); }
    else if (event.key === "ArrowDown") { event.preventDefault(); (items[index + 1] || items[0]).focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); (items[index - 1] || items[items.length - 1]).focus(); }
    else if (event.key === "Tab") { closeMenu(false); }
  }, true);

  document.addEventListener("pointerdown", function (event) {
    if (menuEl && !menuEl.hidden && !menuEl.contains(event.target)) closeMenu(false);
  });
  window.addEventListener("resize", function () { closeMenu(false); });

  /* ------------------------------------------------------------- playlists */
  function sidebarPlaylists() {
    return $$("#sidebarLibrary [data-playlist-id]").map(function (el) {
      return { id: Number(el.dataset.playlistId), name: el.dataset.playlistName };
    });
  }

  function addSidebarPlaylist(playlist) {
    var lib = $("#sidebarLibrary");
    if (!lib || lib.querySelector('[data-playlist-id="' + playlist.id + '"]')) return;
    var liked = lib.querySelector('[data-nav="liked"]');
    var a = document.createElement("a");
    a.className = "libItem";
    a.href = playlist.url;
    a.dataset.nav = "playlist-" + playlist.id;
    a.dataset.playlistId = playlist.id;
    a.dataset.playlistName = playlist.name;
    a.innerHTML = '<span class="libArt playlistArt">' + icon("playlist") + '</span><span class="libMeta"><span class="libName">' +
      esc(playlist.name) + '</span><span class="libSub">Playlist</span></span>';
    liked.after(a);
    $$("[data-dl-target]").forEach(function (select) {
      var option = new Option("Add to " + playlist.name, String(playlist.id));
      select.insertBefore(option, select.querySelector('option[value="new"]'));
    });
  }

  Chill.createPlaylist = function (trackIds) {
    return Chill.prompt({ title: "New playlist", ok: "Create", value: "", extra: true }).then(function (result) {
      if (!result) return null;
      return Chill.api("/api/playlists/new", { name: result.value, description: result.extra, tracks: trackIds || [] })
        .then(function (playlist) {
          addSidebarPlaylist(playlist);
          Chill.toast(trackIds && trackIds.length ? "Added to " + playlist.name : "Created " + playlist.name, {
            action: { label: "Open", run: function () { Chill.navigate(playlist.url); } }
          });
          return playlist;
        });
    }).catch(function (err) { Chill.toast(err.message, { error: true }); });
  };

  function addToPlaylist(playlist, trackIds) {
    return Chill.api("/api/playlists/" + playlist.id + "/add", { tracks: trackIds }).then(function (data) {
      var msg = data.added ? "Added to " + data.name : "Already in " + data.name;
      if (data.added && data.skipped) msg = "Added " + data.added + " to " + data.name + ", skipped " + data.skipped + " already there";
      Chill.toast(msg);
    }).catch(function (err) { Chill.toast(err.message, { error: true }); });
  }

  function playlistMenuItems(trackIds) {
    var items = [{ label: "New playlist", icon: "plus", run: function () { Chill.createPlaylist(trackIds); } }];
    var lists = sidebarPlaylists();
    if (lists.length) items.push("sep");
    lists.forEach(function (p) {
      items.push({ label: p.name, icon: "playlist", run: function () { addToPlaylist(p, trackIds); } });
    });
    return items;
  }
  Chill.playlistMenuItems = playlistMenuItems;

  /* ------------------------------------------------------------- likes */
  Chill.setLike = function (id, liked) {
    return Chill.api("/api/tracks/" + id + "/like", liked === undefined ? {} : { liked: liked }).then(function (data) {
      reflectLike(id, data.liked);
      var count = $("[data-liked-count]");
      if (count) count.textContent = data.count + " song" + (data.count === 1 ? "" : "s");
      Chill.toast(data.liked ? "Added to Liked songs" : "Removed from Liked songs");
      return data.liked;
    }).catch(function (err) { Chill.toast(err.message, { error: true }); });
  };

  function reflectLike(id, liked) {
    $$('[data-track][data-id="' + id + '"]').forEach(function (row) {
      row.dataset.liked = liked ? "1" : "0";
      var btn = row.querySelector("[data-like]");
      if (btn) btn.setAttribute("aria-pressed", String(liked));
    });
    if (window.ChillPlayer) window.ChillPlayer.reflectLike(id, liked);
  }

  /* ------------------------------------------------------------- track menu */
  function openTrackMenu(row, anchor) {
    var track = Chill.trackFrom(row);
    var player = window.ChillPlayer;
    var playlistId = row.dataset.inPlaylist;
    var onAlbum = location.pathname === track.albumUrl;
    var items = [
      { label: "Play next", icon: "play-next", run: function () { player.playNext([track]); Chill.toast("Playing next"); } },
      { label: "Add to queue", icon: "queue", run: function () { player.addToQueue([track]); Chill.toast("Added to queue"); } },
      { label: "Add to playlist", icon: "plus", submenu: function () { return playlistMenuItems([track.id]); } },
      "sep",
      { label: track.liked ? "Remove from Liked songs" : "Add to Liked songs", icon: track.liked ? "heart-fill" : "heart",
        run: function () { Chill.setLike(track.id, !track.liked); } },
      onAlbum ? null : { label: "Go to album", icon: "album", run: function () { Chill.navigate(track.albumUrl); } },
      track.sourceUrl ? { label: "Open the YouTube source", icon: "link", run: function () { window.open(track.sourceUrl, "_blank", "noopener"); } } : null
    ];
    if (playlistId) {
      items.push("sep", { label: "Remove from this playlist", icon: "trash", danger: true, run: function () { removeFromPlaylist(playlistId, row); } });
    }
    Chill.menu(anchor, items, { row: row, trigger: row.querySelector("[data-row-menu]") });
  }

  function removeFromPlaylist(playlistId, row) {
    Chill.api("/api/playlists/" + playlistId + "/remove", { track: Number(row.dataset.id) }).then(function () {
      row.style.transition = "opacity .2s";
      row.style.opacity = "0";
      setTimeout(function () { var list = row.parentNode; row.remove(); renumber(list); }, 200);
      Chill.toast("Removed from playlist");
    }).catch(function (err) { Chill.toast(err.message, { error: true }); });
  }

  function renumber(list) {
    $$("[data-track] .rowNum", list).forEach(function (num, i) { num.textContent = i + 1; });
  }

  /* ------------------------------------------------------------- playing */
  function playFromRow(row, opts) {
    var list = row.closest("[data-tracklist]") || row.parentNode;
    var rows = tracksIn(list);
    var index = rows.indexOf(row);
    if (index < 0) return;
    var player = window.ChillPlayer;
    var current = player.current();
    if (current && current.id && String(current.id) === row.dataset.id && !current.preview) {
      player.toggle();
      return;
    }
    player.playList(rows.map(Chill.trackFrom), index, opts);
  }

  function playAll(shuffle) {
    var list = $("#view [data-tracklist]");
    if (!list) return;
    var cur = window.ChillPlayer.current();
    if (!shuffle && cur && cur.id && list.querySelector('[data-track][data-id="' + cur.id + '"]')) {
      window.ChillPlayer.toggle();  // this collection is already loaded: play/pause it
      return;
    }
    var rows = tracksIn(list);
    if (!rows.length) return;
    var start = shuffle ? Math.floor(Math.random() * rows.length) : 0;
    window.ChillPlayer.playList(rows.map(Chill.trackFrom), start, { shuffle: shuffle });
  }

  function playAlbumUrl(url) {
    fetch(url).then(function (r) { return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, "text/html");
      var rows = tracksIn(doc.querySelector("#view [data-tracklist]") || doc.createElement("div"));
      if (!rows.length) { Chill.toast("This album has no playable songs."); return; }
      window.ChillPlayer.playList(rows.map(Chill.trackFrom), 0);
    });
  }

  Chill.markPlaying = function () {
    var player = window.ChillPlayer;
    var current = player && player.current();
    var id = current && !current.preview ? String(current.id) : null;
    var playing = player && player.isPlaying();
    $$("[data-track]").forEach(function (row) {
      var on = id && row.dataset.id === id;
      row.classList.toggle("isCurrent", !!on);
      row.classList.toggle("isPlaying", !!(on && playing));
    });
    var list = $("#view [data-tracklist]");
    var bigPlay = $("#view [data-play-all]");
    if (bigPlay && list) {
      var mine = !!(id && list.querySelector('[data-track][data-id="' + id + '"]'));
      var on = mine && playing;
      bigPlay.classList.toggle("isPlaying", on);
      bigPlay.querySelector("use").setAttribute("href", on ? "#i-pause" : "#i-play");
      if (!bigPlay.dataset.label) bigPlay.dataset.label = bigPlay.getAttribute("aria-label");
      bigPlay.setAttribute("aria-label", on ? "Pause" : bigPlay.dataset.label);
    }
    $$("[data-preview-key]").forEach(function (row) {
      var on = current && current.preview && current.key === row.dataset.previewKey;
      row.classList.toggle("isCurrent", !!on);
      row.classList.toggle("isPlaying", !!(on && playing));
    });
  };

  /* ------------------------------------------------------------- router */
  var main, view, navToken = 0;
  var scrollMemory = {};

  function isInternal(a) {
    if (!a || a.target || a.hasAttribute("download") || a.dataset.noRoute !== undefined) return false;
    var url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return false;
    return !/^\/(admin|media|static)\//.test(url.pathname);
  }

  Chill.navigate = function (url, opts) {
    opts = opts || {};
    var token = ++navToken;
    var target = new URL(url, location.href);
    scrollMemory[location.pathname + location.search] = main.scrollTop;
    var keepTop = main.scrollTop;
    if (!opts.silent) { view.classList.add("isLeaving"); closeMenu(false); }

    return fetch(target.href, { headers: { "X-Requested-With": "chill" } }).then(function (response) {
      return response.text().then(function (html) { return { html: html, url: response.url, ok: response.ok || response.status === 404 }; });
    }).then(function (result) {
      if (token !== navToken) return;
      if (!result.ok) throw new Error("bad response");
      var doc = new DOMParser().parseFromString(result.html, "text/html");
      var nextView = doc.getElementById("view");
      if (!nextView) { location.href = target.href; return; }

      var finalUrl = new URL(result.url || target.href);
      finalUrl.hash = target.hash;
      if (opts.replace) history.replaceState({}, "", finalUrl.href);
      else if (opts.push !== false) history.pushState({}, "", finalUrl.href);

      document.title = doc.title;
      document.body.dataset.page = doc.body.dataset.page;
      view.innerHTML = nextView.innerHTML;
      var nextLib = doc.getElementById("sidebarLibrary"), lib = $("#sidebarLibrary");
      if (nextLib && lib) lib.innerHTML = nextLib.innerHTML;
      var nextCount = doc.querySelector("[data-activity-count]");
      if (nextCount) setActivity(Number(nextCount.textContent) || 0);

      var input = $("#searchInput"), nextInput = doc.getElementById("searchInput");
      if (input && nextInput && document.activeElement !== input) input.value = nextInput.value;

      view.classList.remove("isLeaving");
      view.classList.remove("isEntering");
      if (!opts.silent) {
        void view.offsetWidth;
        view.classList.add("isEntering");
      }
      main.scrollTop = opts.silent ? keepTop : opts.restoreScroll ? (scrollMemory[finalUrl.pathname + finalUrl.search] || 0) : 0;
      if (!opts.keepFocus && !opts.silent) view.focus({ preventScroll: true });
      mount();
    }).catch(function () {
      if (token === navToken) location.href = target.href;
    });
  };

  function syncNav() {
    var path = location.pathname;
    var key = path === "/" ? "home" : path.startsWith("/search") ? "search" : path.startsWith("/library") ? "library"
      : path.startsWith("/downloads") ? "downloads" : path.startsWith("/liked") ? "liked"
      : (path.match(/^\/playlist\/(\d+)/) ? "playlist-" + RegExp.$1 : path.match(/^\/album\/(\d+)/) ? "album-" + RegExp.$1 : "");
    $$("[data-nav]").forEach(function (el) {
      if (el.dataset.nav === key) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
  }

  /* ------------------------------------------------------------- search */
  var searchTimer, catalogAbort;

  function bindSearch() {
    var form = $("[data-search-form]");
    var input = $("#searchInput");
    if (!form || !input) return;

    function go(replace) {
      var q = input.value.trim();
      var url = "/search/" + (q ? "?q=" + encodeURIComponent(q) : "");
      if (location.pathname + location.search === url) return;
      Chill.navigate(url, { replace: replace && location.pathname.startsWith("/search"), keepFocus: true });
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      clearTimeout(searchTimer);
      go(false);
    });
    input.addEventListener("input", function () {
      clearTimeout(searchTimer);
      var q = input.value.trim();
      var isLink = /^https?:\/\//i.test(q);
      if (isLink) return;  // links run on Enter or paste
      searchTimer = setTimeout(function () { go(true); }, q ? 450 : 200);
    });
    input.addEventListener("paste", function () {
      setTimeout(function () {
        if (/^https?:\/\//i.test(input.value.trim())) { clearTimeout(searchTimer); go(false); }
      }, 0);
    });
  }

  function rememberSearch(q) {
    if (!q || /^https?:/i.test(q)) return;
    var list = (store("recent") || []).filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    list.unshift(q);
    store("recent", list.slice(0, 8));
  }

  function mountSearch(page) {
    var query = page.dataset.query;
    if (!query) {
      var recent = store("recent") || [];
      var box = $("[data-recent-searches]", page);
      if (box && recent.length) {
        box.hidden = false;
        $("[data-recent-list]", box).innerHTML = recent.map(function (q) {
          return '<a class="chip" href="/search/?q=' + encodeURIComponent(q) + '">' + icon("clock") + esc(q) + "</a>";
        }).join("");
      }
      return;
    }
    var body = $("[data-catalog-body]", page);
    if (catalogAbort) catalogAbort.abort();
    catalogAbort = new AbortController();
    Chill.api("/api/catalog/search?q=" + encodeURIComponent(query), undefined, { signal: catalogAbort.signal })
      .then(function (data) {
        rememberSearch(query);
        renderCatalog(body, data);
      })
      .catch(function (err) {
        if (err.name === "AbortError") return;
        body.innerHTML = '<div class="notice"><strong>' + esc(err.message) + "</strong><p>Check your internet connection, then search again.</p></div>";
      });
  }

  /* ------------------------------------------------------------- catalog rendering */
  var songsByKey = {};

  function sourceLabel(s) { return { apple: "Apple Music", deezer: "Deezer", spotify: "Spotify" }[s] || s; }

  function songRow(song, index) {
    songsByKey[song.key] = song;
    return '<div class="row" data-preview-key="' + esc(song.key) + '">' +
      '<button class="rowIndex" type="button" data-preview="' + esc(song.key) + '" aria-label="Preview ' + esc(song.title) + '"' + (song.preview ? "" : " disabled") + ">" +
        '<span class="rowNum">' + (index + 1) + '</span><svg class="icon rowPlay"><use href="#i-play"/></svg><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></button>' +
      '<div class="rowMain">' + (song.artwork_small ? '<span class="rowArt"><img src="' + esc(song.artwork_small) + '" alt="" loading="lazy"></span>' : "") +
        '<span class="rowText"><span class="rowTitle">' + esc(song.title) + (song.explicit ? ' <span class="tag muted">E</span>' : "") + "</span>" +
        '<span class="rowArtist">' + esc(song.artist) + "</span></span></div>" +
      '<span class="rowAlbum">' + esc(song.album || "") + "</span>" +
      '<div class="rowEnd"><span class="source">' + esc(sourceLabel(song.source)) + '</span><span class="rowTime">' + (song.duration ? Chill.mmss(song.duration) : "") + "</span>" +
        dlButton(song) + "</div></div>";
  }

  function dlButton(song) {
    var owned = song.owned;
    return '<button class="dlBtn" type="button" data-download="' + esc(song.key) + '"' + (owned ? ' data-state="done"' : "") +
      ' aria-label="' + (owned ? "In your library: " : "Download ") + esc(song.title) + '" title="' + (owned ? "In your library" : "Download") + '">' +
      '<svg class="ring" viewBox="0 0 38 38" aria-hidden="true"><circle class="track" cx="19" cy="19" r="18"/><circle class="bar" cx="19" cy="19" r="18"/></svg>' +
      '<svg class="icon"><use href="#i-' + (owned ? "check" : "download") + '"/></svg></button>';
  }

  function renderCatalog(body, data) {
    var html = "";
    var link = data.link;
    if (link && link.type === "youtube") {
      html = '<div class="topResult"><div class="topText"><h3>YouTube link</h3><p>' + esc(link.url) + '</p>' +
        '<div class="topActions"><button class="btn primary" type="button" data-download-url="' + esc(link.url) + '">' + icon("download") + "Download audio</button></div></div></div>";
      body.innerHTML = html;
      return;
    }
    if (link && link.type !== "track") {
      html += '<div class="linkHead">' + (link.artwork ? '<img src="' + esc(link.artwork) + '" alt="">' : "") +
        "<div><h3>" + esc(link.name) + "</h3><p>" + esc(link.artist || "") + (link.artist ? ", " : "") + link.tracks.length + " songs</p>" +
        '<button class="btn primary" type="button" data-download-all data-link-name="' + esc(link.name) + '" data-link-type="' + esc(link.type) + '">' +
        icon("download") + "Download all " + link.tracks.length + "</button></div></div>";
    }
    var songs = data.songs || [];
    if (!songs.length && !(data.albums || []).length) {
      body.innerHTML = '<div class="empty slim"><h2>No songs found</h2><p>Try the artist and song name together, or paste a link from Spotify or Apple Music.</p></div>';
      return;
    }
    if (!link && songs.length) {
      var top = songs[0];
      songsByKey[top.key] = top;
      html += '<div class="topResult" data-preview-key="' + esc(top.key) + '">' +
        (top.artwork ? '<img src="' + esc(top.artwork) + '" alt="">' : "") +
        '<div class="topText"><h3>' + esc(top.title) + "</h3><p>" + esc(top.artist) + (top.album ? ", " + esc(top.album) : "") + (top.year ? " (" + top.year + ")" : "") + "</p>" +
        '<div class="topActions">' +
          '<button class="btn primary" type="button" data-download="' + esc(top.key) + '"' + (top.owned ? ' data-state="done"' : "") + ">" + icon(top.owned ? "check" : "download") + (top.owned ? "In your library" : "Download") + "</button>" +
          (top.preview ? '<button class="btn ghost" type="button" data-preview="' + esc(top.key) + '">' + icon("play") + "Preview</button>" : "") +
          (top.album_id ? '<a class="btn ghost" href="/catalog/album/' + encodeURIComponent(top.album_id) + '/">' + icon("album") + "See album</a>" : "") +
        "</div></div></div>";
    }
    if (songs.length) {
      html += '<div class="rows catalogRows" data-catalog-list>' + songs.map(songRow).join("") + "</div>";
    }
    var albums = data.albums || [];
    if (albums.length) {
      html += '<section class="shelf"><h2 class="shelfTitle">Albums</h2><div class="cards">' + albums.map(function (a) {
        return '<a class="card" href="/catalog/album/' + encodeURIComponent(a.key) + '/"><span class="cardArt"><img src="' + esc(a.artwork_small) + '" alt="" loading="lazy"></span>' +
          '<span class="cardTitle">' + esc(a.title) + '</span><span class="cardSub">' + esc(a.artist) + (a.year ? ", " + a.year : "") + "</span></a>";
      }).join("") + "</div></section>";
    }
    body.innerHTML = html;
    body._songs = songs;
    Downloads.paint();
    Chill.markPlaying();
  }

  function mountCatalogAlbum(page) {
    var data = $("#catalog-songs", page);
    var songs = data ? JSON.parse(data.textContent) : [];
    var list = $("[data-catalog-list]", page);
    list.innerHTML = songs.map(songRow).join("");
    list._songs = songs;
    Downloads.paint();
    Chill.markPlaying();
  }

  /* ------------------------------------------------------------- download options */
  function dlPrefs() { return store("dl") || { target: "album", variant: "original" }; }

  function mountDlOptions(root) {
    var prefs = dlPrefs();
    $$("[data-dl-options]", root).forEach(function (box) {
      var select = $("[data-dl-target]", box);
      if (select.querySelector('option[value="' + prefs.target + '"]')) select.value = prefs.target;
      else select.value = "album";
      $$("[data-dl-variant]", box).forEach(function (b) { b.setAttribute("aria-checked", String(b.dataset.dlVariant === prefs.variant)); });
    });
  }

  function onTargetChange(select) {
    var prefs = dlPrefs();
    if (select.value !== "new") { prefs.target = select.value; store("dl", prefs); return; }
    select.value = select.querySelector('option[value="' + prefs.target + '"]') ? prefs.target : "album";
    Chill.createPlaylist([]).then(function (playlist) {
      if (!playlist) return;
      prefs.target = String(playlist.id);
      store("dl", prefs);
      mountDlOptions(document);
    });
  }

  /* ------------------------------------------------------------- downloads */
  var Downloads = {
    jobs: {},        // id -> job
    byKey: {},       // song key -> job id
    pollTimer: null,
    watching: {},    // ids started in this tab, toast when they finish

    start: function (songs, extra) {
      var prefs = dlPrefs();
      var body = { songs: songs, variant: prefs.variant };
      if (extra && extra.newPlaylist) body.newPlaylist = extra.newPlaylist;
      else if (prefs.target !== "album") body.playlist = Number(prefs.target);
      if (extra && extra.url) { body = { url: extra.url, variant: prefs.variant }; if (prefs.target !== "album") body.playlist = Number(prefs.target); }
      return Chill.api("/api/downloads/new", body).then(function (data) {
        data.jobs.forEach(function (job) { Downloads.track(job); Downloads.watching[job.id] = true; });
        if (data.playlist) addSidebarPlaylist(data.playlist);
        var n = data.jobs.length;
        Chill.toast(n === 1 ? "Downloading " + (data.jobs[0].title || "your link") : "Downloading " + n + " songs", {
          action: { label: "View", run: function () { Chill.navigate("/downloads/"); } }
        });
        Downloads.paint();
        Downloads.poll(true);
      }).catch(function (err) { Chill.toast(err.message, { error: true }); });
    },

    track: function (job) {
      var previous = this.jobs[job.id];
      this.jobs[job.id] = job;
      if (job.key) this.byKey[job.key] = job.id;
      if (previous && previous.active && !job.active && job.status === "done") {
        this.lastFinish = Date.now();
        refreshSidebar();
      }
      if (previous && previous.active && !job.active && this.watching[job.id]) {
        delete this.watching[job.id];
        if (job.status === "done" && job.track) {
          Chill.toast(job.message === "Already in your library" ? job.title + " is already in your library" : "Saved " + job.title, {
            action: { label: "Play", run: function () { window.ChillPlayer.playList([job.track], 0); } }
          });
        } else if (job.status === "error") {
          Chill.toast("Couldn't download " + (job.title || "that link") + ": " + job.message, { error: true, duration: 6000 });
        }
      }
    },

    poll: function (soon) {
      clearTimeout(this.pollTimer);
      this.pollTimer = setTimeout(function () {
        Chill.api("/api/downloads").then(function (data) {
          data.jobs.forEach(function (job) { Downloads.track(job); });
          setActivity(data.active);
          Downloads.paint();
          var watching = Object.keys(Downloads.watching).length;
          var starter = $("#view [data-starter]");
          if (starter) Downloads.refreshStarter(starter, data);
          if (data.active || watching || starter) Downloads.poll();
        }).catch(function () { Downloads.poll(); });
      }, soon ? 400 : 1200);
    },

    lastFinish: 0,
    lastRefresh: 0,

    // While the starter library downloads, quietly re-render the home page so
    // new albums and songs appear without a reload.
    refreshStarter: function (banner, data) {
      var now = Date.now();
      if (view.classList.contains("isLeaving")) return;  // you're already going somewhere else
      var firstJobs = banner.dataset.total === "0" && data.jobs.length;
      var finishedSince = this.lastFinish > this.lastRefresh;
      var allDone = !data.active && banner.querySelector(".spinner");
      if ((firstJobs || finishedSince || allDone) && now - this.lastRefresh > 6000) {
        this.lastRefresh = now;
        Chill.navigate(location.href, { replace: true, silent: true, keepFocus: true });
      }
    },

    paint: function () {
      $$("[data-download]").forEach(function (btn) {
        var id = Downloads.byKey[btn.dataset.download];
        var job = id && Downloads.jobs[id];
        if (!job) return;
        var isBtn = btn.classList.contains("dlBtn");
        if (job.active) {
          btn.dataset.state = "busy";
          btn.style.setProperty("--p", job.progress || 0);
          if (job.status !== "downloading" || !job.progress) btn.setAttribute("data-indeterminate", "");
          else btn.removeAttribute("data-indeterminate");
          btn.title = job.message || "Working";
          if (!isBtn) btn.innerHTML = '<span class="spinner"></span>' + esc(job.status === "downloading" ? "Downloading " + Math.round(job.progress * 100) + "%" : job.message || "Working");
        } else if (job.status === "done") {
          btn.dataset.state = "done";
          btn.title = job.message;
          if (isBtn) btn.querySelector(".icon use").setAttribute("href", "#i-check");
          else btn.innerHTML = icon("check") + "In your library";
        } else if (job.status === "error") {
          btn.dataset.state = "error";
          btn.title = job.message + " Click to try again.";
          if (isBtn) btn.querySelector(".icon use").setAttribute("href", "#i-retry");
          else btn.innerHTML = icon("retry") + "Try again";
        }
      });
      paintJobs();
    }
  };
  Chill.Downloads = Downloads;

  var sidebarTimer;
  function refreshSidebar() {
    // New albums and playlist counts after a download; debounced for bulk downloads.
    clearTimeout(sidebarTimer);
    sidebarTimer = setTimeout(function () {
      fetch("/library/").then(function (r) { return r.text(); }).then(function (html) {
        var next = new DOMParser().parseFromString(html, "text/html").getElementById("sidebarLibrary");
        var lib = $("#sidebarLibrary");
        if (next && lib) { lib.innerHTML = next.innerHTML; syncNav(); }
      }).catch(function () {});
    }, 600);
  }

  function setActivity(count) {
    var btn = $("[data-activity]");
    if (!btn) return;
    $("[data-activity-count]", btn).textContent = count;
    if (count) btn.removeAttribute("data-idle"); else btn.setAttribute("data-idle", "");
    btn.setAttribute("aria-label", count ? count + " downloads in progress" : "Downloads");
  }

  function songListFor(el) {
    var holder = el.closest("[data-catalog-list]") || el.closest("[data-catalog-body]");
    if (holder && holder._songs) return holder._songs;
    var body = $("[data-catalog-body]");
    if (body && body._songs) return body._songs;
    var list = $("[data-catalog-list]");
    return (list && list._songs) || [];
  }

  function onDownloadClick(btn) {
    var key = btn.dataset.download;
    var song = songsByKey[key];
    var id = Downloads.byKey[key];
    var job = id && Downloads.jobs[id];
    if (btn.dataset.state === "busy") { Chill.navigate("/downloads/"); return; }
    if (btn.dataset.state === "done") {
      if (job && job.track) window.ChillPlayer.playList([job.track], 0);
      else Chill.toast("Already in your library. Find it under Library or Search.");
      return;
    }
    if (btn.dataset.state === "error" && job) {
      Chill.api("/api/downloads/" + job.id + "/retry", {}).then(function (data) {
        Downloads.watching[job.id] = true;
        Downloads.track(data.job); Downloads.paint(); Downloads.poll(true);
      });
      return;
    }
    if (song) Downloads.start([song]);
  }

  function onDownloadAll(btn) {
    var list = $("[data-catalog-list]");
    var songs = (list && list._songs) || songListFor(btn);
    songs = songs.filter(function (s) { var id = Downloads.byKey[s.key]; return !s.owned && !(id && Downloads.jobs[id] && Downloads.jobs[id].status !== "error"); });
    if (!songs.length) { Chill.toast("Every song here is already downloaded or on its way."); return; }
    var extra = {};
    // A pasted playlist becomes a playlist of the same name, unless you picked one.
    if (btn.dataset.linkType === "playlist" && dlPrefs().target === "album") extra.newPlaylist = btn.dataset.linkName;
    Downloads.start(songs, extra);
  }

  /* downloads page */
  function jobHtml(job) {
    var art = job.artwork ? '<img src="' + esc(job.artwork) + '" alt="" loading="lazy">' : icon("note");
    return '<div class="job" data-job="' + job.id + '" data-status="' + job.status + '">' +
      '<span class="jobArt">' + art + "</span>" +
      '<div class="jobMain"><span class="jobTitle">' + esc(job.title || "YouTube link") + (job.variant === "8d" ? ' <span class="tag">8D</span>' : "") + "</span>" +
      '<span class="jobArtist">' + esc(job.artist || "") + (job.playlist ? ", into " + esc(job.playlist) : "") + "</span>" +
      '<div class="jobBar"><span style="--p:' + (job.status === "done" ? 1 : job.progress) + '"></span></div></div>' +
      '<div class="jobState"><span class="jobMsg">' + esc(job.status === "downloading" ? "Downloading " + Math.round(job.progress * 100) + "%" : job.message || "Waiting to start") + "</span>" +
      (job.matchedUrl ? '<a class="jobMatch" href="' + esc(job.matchedUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(job.matched || "Source") + "</a>" : "") + "</div>" +
      '<div class="jobActions">' +
      (job.status === "done" && job.track ? '<button class="iconBtn round" type="button" data-job-play="' + job.id + '" aria-label="Play ' + esc(job.title) + '">' + icon("play") + "</button>" : "") +
      (job.status === "error" ? '<button class="iconBtn round" type="button" data-job-retry="' + job.id + '" aria-label="Try again">' + icon("retry") + "</button>" : "") +
      "</div></div>";
  }

  function paintJobs() {
    var host = $("[data-jobs]");
    if (!host) return;
    var jobs = Object.keys(Downloads.jobs).map(function (id) { return Downloads.jobs[id]; })
      .sort(function (a, b) { return b.id - a.id; });
    if (!jobs.length) return;
    host.innerHTML = jobs.map(jobHtml).join("");
    var clear = $('[data-action="clear-downloads"]');
    if (clear) clear.disabled = !jobs.some(function (j) { return !j.active; });
  }

  /* ------------------------------------------------------------- playlist page: reorder */
  function mountSortable(list, playlistId) {
    var dragging = null;
    list.addEventListener("dragstart", function (event) {
      dragging = event.target.closest("[data-track]");
      if (!dragging) return;
      dragging.classList.add("isDragging");
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", dragging.dataset.id);
    });
    list.addEventListener("dragover", function (event) {
      var over = event.target.closest("[data-track]");
      if (!dragging || !over || over === dragging) return;
      event.preventDefault();
      var rect = over.getBoundingClientRect();
      var after = event.clientY > rect.top + rect.height / 2;
      $$(".dropBefore, .dropAfter", list).forEach(function (r) { r.classList.remove("dropBefore", "dropAfter"); });
      over.classList.add(after ? "dropAfter" : "dropBefore");
    });
    list.addEventListener("drop", function (event) {
      var over = event.target.closest("[data-track]");
      if (!dragging || !over) return;
      event.preventDefault();
      if (over.classList.contains("dropAfter")) over.after(dragging); else over.before(dragging);
    });
    list.addEventListener("dragend", function () {
      if (!dragging) return;
      dragging.classList.remove("isDragging");
      $$(".dropBefore, .dropAfter", list).forEach(function (r) { r.classList.remove("dropBefore", "dropAfter"); });
      dragging = null;
      renumber(list);
      var order = $$("[data-track]", list).map(function (r) { return Number(r.dataset.id); });
      Chill.api("/api/playlists/" + playlistId + "/reorder", { tracks: order })
        .catch(function (err) { Chill.toast(err.message, { error: true }); });
    });
  }

  /* ------------------------------------------------------------- library page */
  function mountLibrary(page) {
    var params = new URLSearchParams(location.search);
    var current = params.get("view") || store("libView") || "playlists";
    var filter = $("[data-lib-filter]", page);

    function show(name) {
      current = name;
      store("libView", name);
      $$("[data-lib-view]", page).forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.libView === name)); });
      $$("[data-lib-panel]", page).forEach(function (p) { p.hidden = p.dataset.libPanel !== name; });
      applyFilter();
    }
    function applyFilter() {
      var q = filter.value.trim().toLowerCase();
      var panel = $('[data-lib-panel="' + current + '"]', page);
      var items = $$("[data-filter-text], [data-track]", panel);
      var shown = 0;
      items.forEach(function (el) {
        var text = el.dataset.filterText || ((el.dataset.title || "") + " " + (el.dataset.artist || "") + " " + (el.dataset.album || "")).toLowerCase();
        var hit = !q || text.indexOf(q) !== -1;
        el.hidden = !hit;
        if (hit) shown++;
      });
      $("[data-lib-none]", page).hidden = !(q && !shown);
    }
    $$("[data-lib-view]", page).forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.libView); }); });
    filter.addEventListener("input", applyFilter);
    show(current);
  }

  /* ------------------------------------------------------------- mount (per page) */
  function greeting() {
    var h = new Date().getHours();
    return h < 5 ? "Up late?" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  }

  function fitTitles(root) {
    $$("[data-fit]", root).forEach(function (el) {
      var n = el.textContent.trim().length;
      if (n > 30) el.dataset.size = "s"; else if (n > 16) el.dataset.size = "m"; else delete el.dataset.size;
    });
  }

  function mount() {
    syncNav();
    var greet = $("[data-greeting]", view);
    if (greet) greet.textContent = greeting();
    fitTitles(view);
    mountDlOptions(view);

    var searchPage = $("[data-search-page]", view);
    if (searchPage) mountSearch(searchPage);
    var catalogAlbum = $("[data-catalog-album]", view);
    if (catalogAlbum) mountCatalogAlbum(catalogAlbum);
    var libraryPage = $("[data-library-page]", view);
    if (libraryPage) mountLibrary(libraryPage);
    var playlistPage = $("[data-playlist-page]", view);
    var sortable = $("[data-sortable]", view);
    if (playlistPage && sortable) mountSortable(sortable, playlistPage.dataset.playlistPage);
    if ($("[data-downloads-page]", view)) { paintJobs(); Downloads.poll(true); }
    if ($("[data-starter]", view)) Downloads.poll(true);

    if (window.ChillPlayer) window.ChillPlayer.pageTint($("[data-art-tint]", view));
    Chill.markPlaying();
  }
  Chill.mount = mount;

  /* ------------------------------------------------------------- global events */
  document.addEventListener("click", function (event) {
    var t = event.target;
    var el;

    if ((el = t.closest("[data-play-album]"))) {
      event.preventDefault(); event.stopPropagation();
      playAlbumUrl(el.dataset.playAlbum);
      return;
    }
    if ((el = t.closest("[data-play-row]"))) { playFromRow(el.closest("[data-track]")); return; }
    if ((el = t.closest("[data-like]"))) {
      var row = el.closest("[data-track]");
      Chill.setLike(row.dataset.id, row.dataset.liked !== "1");
      return;
    }
    if ((el = t.closest("[data-row-menu]"))) { openTrackMenu(el.closest("[data-track]"), el); return; }
    if (t.closest("[data-play-all]")) { playAll(false); return; }
    if (t.closest("[data-shuffle-all]")) { playAll(true); return; }
    if ((el = t.closest("[data-preview]"))) {
      var song = songsByKey[el.dataset.preview];
      if (song) window.ChillPlayer.playPreview(song);
      return;
    }
    if ((el = t.closest("[data-download]"))) { onDownloadClick(el); return; }
    if ((el = t.closest("[data-download-all]"))) { onDownloadAll(el); return; }
    if ((el = t.closest("[data-download-url]"))) { Downloads.start([], { url: el.dataset.downloadUrl }); return; }
    if ((el = t.closest("[data-dl-variant]"))) {
      var prefs = dlPrefs();
      prefs.variant = el.dataset.dlVariant;
      store("dl", prefs);
      mountDlOptions(document);
      return;
    }
    if ((el = t.closest("[data-job-play]"))) {
      var job = Downloads.jobs[el.dataset.jobPlay];
      if (job && job.track) window.ChillPlayer.playList([job.track], 0);
      return;
    }
    if ((el = t.closest("[data-job-retry]"))) {
      var id = el.dataset.jobRetry;
      Chill.api("/api/downloads/" + id + "/retry", {}).then(function (data) {
        Downloads.watching[id] = true; Downloads.track(data.job); Downloads.paint(); Downloads.poll(true);
      });
      return;
    }
    if ((el = t.closest("[data-dialog-cancel]"))) { el.closest("dialog").close("cancel"); return; }
    if ((el = t.closest("[data-history]"))) {
      if (el.dataset.history === "back") history.back(); else history.forward();
      return;
    }
    if ((el = t.closest("[data-action]"))) {
      var action = el.dataset.action;
      if (action === "new-playlist") { Chill.createPlaylist([]); return; }
      if (action === "clear-recent") { store("recent", []); $("[data-recent-searches]").hidden = true; return; }
      if (action === "clear-downloads") {
        Chill.api("/api/downloads/clear", {}).then(function () {
          Object.keys(Downloads.jobs).forEach(function (id) { if (!Downloads.jobs[id].active) delete Downloads.jobs[id]; });
          Chill.navigate("/downloads/", { replace: true });
        });
        return;
      }
      if (action === "add-all-to-playlist") {
        var ids = tracksIn($("#view [data-tracklist]")).map(function (r) { return Number(r.dataset.id); });
        Chill.menu(el, playlistMenuItems(ids));
        return;
      }
      if (action === "rename-playlist") { renamePlaylist(); return; }
      if (action === "delete-playlist") { deletePlaylist(); return; }
    }
    if ((el = t.closest("[data-focus-search]"))) {
      event.preventDefault();
      Chill.navigate(el.getAttribute("href")).then(function () { $("#searchInput").focus(); });
      return;
    }

    var a = t.closest("a[href]");
    if (a && isInternal(a) && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      var url = new URL(a.href, location.href);
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
      event.preventDefault();
      Chill.navigate(url.href);
    }
  });

  document.addEventListener("dblclick", function (event) {
    var row = event.target.closest(".row[data-track]");
    if (row && !event.target.closest("button, a")) playFromRow(row);
  });

  document.addEventListener("contextmenu", function (event) {
    var row = event.target.closest(".row[data-track]");
    if (!row) return;
    event.preventDefault();
    openTrackMenu(row, { x: event.clientX, y: event.clientY });
  });

  document.addEventListener("change", function (event) {
    if (event.target.matches("[data-dl-target]")) onTargetChange(event.target);
  });

  document.addEventListener("keydown", function (event) {
    var typing = event.target.closest("input, textarea, select, [contenteditable]");
    if (event.key === "Enter" && !typing) {
      var row = event.target.closest(".row[data-track]");
      if (row && event.target === row) playFromRow(row);
    }
    if (typing || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) return;
    if (event.key === "/") { event.preventDefault(); $("#searchInput").focus(); $("#searchInput").select(); }
    if (event.key === "?") { event.preventDefault(); $("#keysDialog").showModal(); }
  });

  function renamePlaylist() {
    var page = $("[data-playlist-page]");
    if (!page) return;
    var id = page.dataset.playlistPage;
    var name = $("[data-playlist-name]", page).textContent.trim();
    var desc = $("[data-playlist-desc]", page).textContent.trim();
    Chill.prompt({ title: "Edit playlist", ok: "Save", value: name, extra: true, extraValue: desc === "Playlist" ? "" : desc })
      .then(function (result) {
        if (!result) return;
        return Chill.api("/api/playlists/" + id + "/update", { name: result.value, description: result.extra }).then(function (data) {
          $("[data-playlist-name]", page).textContent = data.name;
          $("[data-playlist-desc]", page).textContent = data.description || "Playlist";
          fitTitles(page);
          var item = $('#sidebarLibrary [data-playlist-id="' + id + '"]');
          if (item) { item.dataset.playlistName = data.name; $(".libName", item).textContent = data.name; }
          document.title = data.name + " - ChillStation";
          Chill.toast("Saved");
        });
      }).catch(function (err) { Chill.toast(err.message, { error: true }); });
  }

  function deletePlaylist() {
    var page = $("[data-playlist-page]");
    if (!page) return;
    var id = page.dataset.playlistPage;
    var name = $("[data-playlist-name]", page).textContent.trim();
    Chill.confirm({ title: "Delete " + name + "?", body: "The playlist goes away. Its songs stay in your library.", ok: "Delete playlist" })
      .then(function (yes) {
        if (!yes) return;
        return Chill.api("/api/playlists/" + id + "/delete", {}).then(function (data) {
          var item = $('#sidebarLibrary [data-playlist-id="' + id + '"]');
          if (item) item.remove();
          Chill.toast("Deleted " + name);
          Chill.navigate(data.redirect, { replace: true });
        });
      }).catch(function (err) { Chill.toast(err.message, { error: true }); });
  }

  window.addEventListener("popstate", function () {
    Chill.navigate(location.href, { push: false, restoreScroll: true });
  });

  document.addEventListener("DOMContentLoaded", function () {
    main = $("#main");
    view = $("#view");
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    main.addEventListener("scroll", function () {
      main.classList.toggle("isScrolled", main.scrollTop > 8);
    }, { passive: true });
    bindSearch();
    mount();
    var count = Number(($("[data-activity-count]") || {}).textContent) || 0;
    if (count) Downloads.poll(true);
    document.addEventListener("chill:state", Chill.markPlaying);
  });
})();

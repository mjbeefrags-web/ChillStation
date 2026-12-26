import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router";
import { ApiError, api } from "./api/client";
import { invalidateLibrary, keys, queryClient, useServerEvents, useSystem } from "./api/hooks";
import { Dock } from "./components/Dock";
import { Gate } from "./components/Gate";
import { IconSprite } from "./components/Icon";
import { SidePanel } from "./components/SidePanel";
import { Sidebar, TabBar, Topbar } from "./components/Shell";
import { Dialogs, Loading, Menu, Toasts, toast } from "./components/ui";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { WhatsNew } from "./components/WhatsNew";
import { playTracks, setNavigator } from "./lib/actions";
import { FestivalLayer } from "./festival/FestivalLayer";
import { startVibes } from "./player/vibe";
import { native } from "./lib/native";
import { useNetwork } from "./lib/offline";
import { ZOOM_STEP, initZoom, resetZoom, zoomBy } from "./lib/zoom";
import { audio, restore, seek, setVolume, skip, toggle, toggleLikeCurrent, toggleMute } from "./player/engine";
import { fromTrack, upcoming, usePlayer } from "./player/store";
import { AlbumPage } from "./pages/Album";
import { ArtistPage } from "./pages/Artist";
import { CatalogAlbumPage } from "./pages/CatalogAlbum";
import { DiscoverPage } from "./pages/Discover";
import { DownloadsPage } from "./pages/Downloads";
import { HomePage } from "./pages/Home";
import { FestivalPage } from "./pages/Festival";
import { ImportPage } from "./pages/Import";
import { PortraitPage } from "./pages/Portrait";
import { RecapPage } from "./pages/Recap";
import { ShelfPage } from "./pages/Shelf";
import { LibraryPage } from "./pages/Library";
import { LikedPage } from "./pages/Liked";
import { MiniPlayer } from "./pages/Mini";
import { NotFound } from "./pages/NotFound";
import { PlaylistPage } from "./pages/Playlist";
import { SearchPage } from "./pages/Search";
import { SettingsPage } from "./pages/Settings";
import { SoundPage } from "./pages/Sound";
import { SuggestPage } from "./pages/Suggest";

const Stage = lazy(() => import("./components/Stage"));
const DeskPage = lazy(() => import("./pages/Desk"));

export function App() {
  const system = useSystem();
  const navigate = useNavigate();
  useEffect(() => setNavigator((to) => navigate(to)), [navigate]);

  if (native?.isMini || location.pathname.startsWith("/app/mini")) return <><IconSprite /><MiniPlayer /></>;

  if (system.isLoading) return <><IconSprite /><div className="gate"><Loading label="Opening Festi" /></div></>;
  if (system.error) {
    const status = system.error instanceof ApiError ? system.error.status : 0;
    return <><IconSprite /><Gate status={status} message={system.error.message} onDone={() => void system.refetch()} /></>;
  }
  return <Station />;
}

function Station() {
  const location = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const stage = usePlayer((s) => s.stage);
  const panel = usePlayer((s) => s.panel);
  const [scrolled, setScrolled] = useState(false);
  const online = useNetwork();
  useServerEvents(true);

  useEffect(() => { void restore(); startVibes(); initZoom(); }, []);

  // new page: scroll to top and move focus for screen readers
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    setScrolled(false);
  }, [location.pathname]);

  useKeyboard();
  useNativeCommands(navigate);
  useAutoplay();
  const dragging = useFileDrop();

  return (
    <>
      <IconSprite />
      <a className="skipLink" href="#main">Skip to content</a>
      <FestivalLayer />
      <div className="shell">
        <Sidebar />
        <main id="main" ref={mainRef} className={`main ${scrolled ? "isScrolled" : ""}`} tabIndex={-1}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 8)}>
          <Topbar />
          <div className="view isEntering" key={location.pathname}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/festival" element={<FestivalPage />} />
              <Route path="/desk" element={<Suspense fallback={<Loading />}><DeskPage /></Suspense>} />
              <Route path="/liked" element={<LikedPage />} />
              <Route path="/album/:id" element={<AlbumPage />} />
              <Route path="/playlist/:id" element={<PlaylistPage />} />
              <Route path="/artist/:name" element={<ArtistPage />} />
              <Route path="/catalog/:key" element={<CatalogAlbumPage />} />
              <Route path="/downloads" element={<DownloadsPage />} />
              <Route path="/discover" element={<DiscoverPage />} />
              <Route path="/recap" element={<RecapPage />} />
              <Route path="/portrait" element={<PortraitPage />} />
              <Route path="/import" element={<ImportPage />} />
              <Route path="/shelf/:kind" element={<ShelfPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/sound" element={<SoundPage />} />
              <Route path="/suggest" element={<SuggestPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </div>
        </main>
        {panel && <SidePanel />}
      </div>
      <Dock />
      <TabBar />
      {stage && <Suspense fallback={null}><Stage /></Suspense>}
      {!online && <div className="netBanner" role="status">You're offline. Songs saved for offline still play.</div>}
      {dragging && (
        <div className="dropZone" aria-hidden="true">
          <div>Drop to add to your library<small>MP3, M4A, FLAC, OGG, WAV or OPUS</small></div>
        </div>
      )}
      <UpdatePrompt />
      <WhatsNew />
      <Menu />
      <Toasts />
      <Dialogs />
    </>
  );
}

/** When autoplay is on and the queue runs dry, keep it going with songs like the current one. */
function useAutoplay() {
  const current = usePlayer((s) => s.current);
  const autoplay = usePlayer((s) => s.autoplay);
  const upNextLen = usePlayer((s) => s.upNext.length);
  const lastSeed = useRef<number | null>(null);
  useEffect(() => {
    if (!autoplay || !current || current.id === null || current.preview) return;
    if (upNextLen > 0 || upcoming(usePlayer.getState()).length > 0) return; // still something to play
    if (lastSeed.current === current.id) return; // already topped up for this song
    lastSeed.current = current.id;
    const seed = current.id;
    void api.recommendNext(seed, 20)
      .then((r) => {
        const picks = r.tracks.filter((t) => t.id !== seed);
        if (picks.length && usePlayer.getState().autoplay) usePlayer.getState().addToQueue(picks.map(fromTrack));
      })
      .catch(() => {});
  }, [current, autoplay, upNextLen]);
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)));
}

function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>("#search")?.focus();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && ["=", "+", "-", "_", "0"].includes(e.key)) {
        e.preventDefault();
        const z = e.key === "0" ? resetZoom() : zoomBy(e.key === "-" || e.key === "_" ? -ZOOM_STEP : ZOOM_STEP);
        toast(`Zoom ${Math.round(z * 100)}%`);
        return;
      }
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector("dialog[open], .menu")) return;
      const s = usePlayer.getState();
      switch (e.key) {
        case " ": e.preventDefault(); toggle(); break;
        case "ArrowRight": e.preventDefault(); e.shiftKey ? s.next() : skip(5); break;
        case "ArrowLeft": e.preventDefault(); e.shiftKey ? (audio.currentTime > 3 ? seek(0) : s.prev()) : skip(-5); break;
        case "ArrowUp": e.preventDefault(); setVolume(s.volume + 0.05); break;
        case "ArrowDown": e.preventDefault(); setVolume(s.volume - 0.05); break;
        case "m": toggleMute(); break;
        case "l": void toggleLikeCurrent(); break;
        case "s": s.toggleShuffle(); break;
        case "r": s.cycleRepeat(); break;
        case "q": s.togglePanel("queue"); break;
        case "y": s.togglePanel("lyrics"); break;
        case "f": if (s.current) { if (!s.stage) localStorage.setItem("chill.stage", "festival"); s.setStage(!s.stage); } break;
        case "Escape": if (s.stage) s.setStage(false); else if (s.panel) s.setPanel(null); break;
        case "/": e.preventDefault(); document.querySelector<HTMLInputElement>("#search")?.focus(); break;
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}

function useNativeCommands(navigate: (to: string) => void) {
  useEffect(() => {
    const onCommand = (e: Event) => {
      const cmd = String((e as CustomEvent).detail);
      if (cmd === "search") {
        navigate("/search");
        setTimeout(() => document.querySelector<HTMLInputElement>("#search")?.focus(), 50);
      } else if (cmd.startsWith("navigate:")) navigate(`/${cmd.slice(9)}`);
      else if (cmd.startsWith("download-link:")) navigate(`/search?q=${encodeURIComponent(cmd.slice(14))}`);
      else if (cmd.startsWith("play-track:")) {
        void api.tracks([Number(cmd.slice(11))]).then((tracks) => {
          invalidateLibrary();
          if (tracks.length) playTracks(tracks, 0, { label: "Opened file", url: `/album/${tracks[0].album_id}` });
        }).catch((err) => toast(err.message, "error"));
      }
    };
    addEventListener("chill:command", onCommand);
    return () => removeEventListener("chill:command", onCommand);
  }, [navigate]);
}

function useFileDrop(): boolean {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm)$/i.test(f.name));
      if (!files.length) return toast("Those files aren't songs Festi can play.", "error");
      toast(`Adding ${files.length === 1 ? files[0].name : `${files.length} songs`}…`);
      try {
        const added = await api.upload(files);
        invalidateLibrary();
        void queryClient.invalidateQueries({ queryKey: keys.home });
        toast(`Added ${added.length === 1 ? added[0].title : `${added.length} songs`} to your library`);
      } catch (err) {
        toast((err as Error).message, "error");
      }
    };
    addEventListener("dragenter", enter);
    addEventListener("dragleave", leave);
    addEventListener("dragover", over);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragenter", enter);
      removeEventListener("dragleave", leave);
      removeEventListener("dragover", over);
      removeEventListener("drop", drop);
    };
  }, []);
  return dragging;
}

import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router";
import { useDownloads, useLibrary, useSystem } from "../api/hooks";
import { albumMenu, newPlaylist, playlistMenu } from "../lib/actions";
import { openMenu } from "./ui";
import { plural } from "../lib/format";
import { isDesktop } from "../lib/native";
import { alive } from "../player/vibe";
import { FestRing } from "./FestRing";
import { Icon } from "./Icon";
import { Art, Mosaic } from "./tracks";

const NAV = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/search", label: "Search", icon: "search" },
  { to: "/festival", label: "Festival", icon: "tent" },
  { to: "/library", label: "Your library", icon: "library" },
  { to: "/downloads", label: "Downloads", icon: "download" },
];

const DISCOVER = [
  { to: "/discover", label: "Made for you", icon: "sparkles" },
  { to: "/import", label: "Import", icon: "link" },
  { to: "/recap", label: "Your year", icon: "clock" },
  { to: "/portrait", label: "Your portrait", icon: "headphones" },
  { to: "/shelf/podcast", label: "Podcasts", icon: "mic" },
  { to: "/shelf/audiobook", label: "Audiobooks", icon: "book" },
  { to: "/shelf/esoteric", label: "Esoteric", icon: "moon" },
];

export function Sidebar() {
  const { data } = useLibrary();
  const system = useSystem();
  return (
    <nav className="sidebar" aria-label="Main">
      <Link className="brand" to="/">
        <Icon name="logo" className="brandMark" />
        <span className="brandName">Festi</span>
      </Link>
      <div className="nav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="navLink"><Icon name={n.icon} />{n.label}</NavLink>
        ))}
      </div>
      <div className="nav navDiscover">
        <span className="navGroupLabel">Discover</span>
        {DISCOVER.map((n) => (
          <NavLink key={n.to} to={n.to} className="navLink"><Icon name={n.icon} />{n.label}</NavLink>
        ))}
      </div>
      <div className="libraryHead">
        <span>Playlists & albums</span>
        <button className="iconBtn small" type="button" aria-label="New playlist" onClick={() => void newPlaylist()}>
          <Icon name="plus" />
        </button>
      </div>
      <div className="libraryScroll">
        <NavLink className="libItem" to="/liked">
          <span className="libArt likedArt"><Icon name="heart-fill" /></span>
          <span className="libMeta"><span className="libName">Liked songs</span>
            <span className="libSub">{plural(data?.liked_count ?? 0, "song")}</span></span>
        </NavLink>
        {data?.playlists.map((p) => (
          <NavLink key={`p${p.id}`} className="libItem" to={`/playlist/${p.id}`}
            onContextMenu={(e) => { e.preventDefault(); openMenu(playlistMenu(p), { x: e.clientX, y: e.clientY }); }}>
            <Mosaic covers={p.covers.slice(0, 1)} className="libArt playlistArt" />
            <span className="libMeta"><span className="libName">{p.name}</span>
              <span className="libSub">Playlist, {plural(p.track_count, "song")}</span></span>
          </NavLink>
        ))}
        {data?.albums.map((a) => (
          <NavLink key={`a${a.id}`} className="libItem" to={`/album/${a.id}`}
            onContextMenu={(e) => { e.preventDefault(); openMenu(albumMenu(a), { x: e.clientX, y: e.clientY }); }}>
            <span className="libArt"><Art src={a.art} name={a.title} /></span>
            <span className="libMeta"><span className="libName">{a.title}</span>
              <span className="libSub">{a.artist || "Album"}</span></span>
          </NavLink>
        ))}
      </div>
      <div className="sidebarFoot">
        <NavLink className="navLink" to="/sound"><Icon name="waves" />Sound</NavLink>
        <NavLink className="navLink" to="/settings">
          <Icon name={isDesktop ? "windows" : "phone"} />{isDesktop ? "Settings" : "Devices & settings"}
        </NavLink>
        {system.data?.feedback !== false && (
          <NavLink className="navLink" to="/suggest"><Icon name="bulb" />Suggest a feature</NavLink>
        )}
      </div>
    </nav>
  );
}

const MEDIA = [
  { to: "/", label: "Music", icon: "note",
    match: (p: string) => p === "/" || p.startsWith("/album") || p.startsWith("/playlist") || p === "/library" || p === "/liked" || p === "/discover" },
  { to: "/shelf/podcast", label: "Podcasts", icon: "mic", match: (p: string) => p === "/shelf/podcast" },
  { to: "/shelf/audiobook", label: "Audiobooks", icon: "book", match: (p: string) => p === "/shelf/audiobook" },
];

export function MediaTabs() {
  const { pathname } = useLocation();
  return (
    <div className="mediaTabs" role="tablist" aria-label="Library type">
      {MEDIA.map((m) => {
        const active = m.match(pathname);
        return (
          <NavLink key={m.to} to={m.to} role="tab" aria-selected={active} className={`mediaTab ${active ? "isActive" : ""}`}>
            <Icon name={m.icon} /><span>{m.label}</span>
          </NavLink>
        );
      })}
    </div>
  );
}

export function Topbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const onSearch = location.pathname === "/search";
  const urlQ = onSearch ? params.get("q") ?? "" : "";
  const [value, setValue] = useState(urlQ);
  const lastUrlQ = useRef(urlQ);
  const { data } = useDownloads();
  const active = data?.active ?? 0;

  // Follow the URL only when its query really changes (a chip, Back, leaving search).
  // navigate() runs in a transition, so syncing on every render would wipe what was typed meanwhile.
  useEffect(() => {
    if (urlQ !== lastUrlQ.current) {
      lastUrlQ.current = urlQ;
      setValue((v) => (v.trim() === urlQ.trim() ? v : urlQ));
    }
  }, [urlQ]);

  // search as you type, debounced; replace history so Back leaves search
  useEffect(() => {
    const q = value.trim();
    if (!onSearch && !q) return;
    if (q === lastUrlQ.current.trim() && onSearch) return;
    const t = setTimeout(() => {
      lastUrlQ.current = q;
      navigate(q ? `/search?q=${encodeURIComponent(q)}` : "/search", { replace: onSearch });
    }, 320);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <header className="topbar">
      <div className="historyBtns">
        <button className="iconBtn round" type="button" aria-label="Go back" onClick={() => navigate(-1)}><Icon name="chev-left" /></button>
        <button className="iconBtn round" type="button" aria-label="Go forward" onClick={() => navigate(1)}><Icon name="chev-right" /></button>
      </div>
      <MediaTabs />
      <form className="searchBox" role="search" onSubmit={(e) => {
        e.preventDefault();
        const q = value.trim();
        navigate(q ? `/search?q=${encodeURIComponent(q)}` : "/search", { replace: onSearch });
      }}>
        <Icon name="search" />
        <label className="visuallyHidden" htmlFor="search">Search songs, albums, or paste a link</label>
        <input id="search" type="search" autoComplete="off" spellCheck={false} value={value}
          placeholder="What do you want to hear? Paste a Spotify or YouTube link too"
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => { if (!onSearch && !value) navigate("/search"); }} />
        <kbd className="searchKey">Ctrl K</kbd>
      </form>
      <Link className="activityBtn" to="/downloads" data-idle={active ? undefined : ""}
        aria-label={active ? `${plural(active, "download")} in progress` : "Downloads"}>
        <Icon name="download" />
        <span className="activityCount">{active}</span>
      </Link>
    </header>
  );
}

/** On a phone. Downloads are the round button at the top. */
const TABS = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/search", label: "Search", icon: "search" },
  { to: "/festival", label: "Festival", icon: "tent" },
  { to: "/library", label: "Library", icon: "library" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

export function TabBar() {
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.to === "/"}>
          {n.to === "/festival" ? <span className="festTab" ref={alive}><FestRing /><Icon name={n.icon} /></span> : <Icon name={n.icon} />}{n.label}
        </NavLink>
      ))}
    </nav>
  );
}

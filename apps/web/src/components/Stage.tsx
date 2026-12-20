import { lazy, Suspense, useEffect, useState } from "react";
import type { Cue } from "../festival/festival";
import { fireCue, useFestival } from "../festival/prefs";
import { setLiked } from "../lib/actions";
import { usePlayer } from "../player/store";
import { alive } from "../player/vibe";
import { Controls, sleepMenu, Timeline } from "./Dock";
import { Icon } from "./Icon";
import { Lyrics } from "./SidePanel";
import { Art } from "./tracks";
import { openMenu } from "./ui";

const Visualizer = lazy(() => import("./Visualizer"));
type View = "festival" | "art" | "lyrics" | "visualizer";
const VIEWS: View[] = ["festival", "art", "lyrics", "visualizer"];
const PADS: { cue: Cue; label: string; color: string }[] = [
  { cue: "pyro", label: "🔥 Pyro", color: "#ff7a2e" },
  { cue: "fireworks", label: "🎆 Fireworks", color: "#ffd34e" },
  { cue: "confetti", label: "🎊 Confetti", color: "#ff4fa3" },
  { cue: "lasers", label: "⟋ Lasers", color: "#39ff88" },
];

function savedView(): View {
  const v = localStorage.getItem("chill.stage") as View | null;
  return v && VIEWS.includes(v) ? v : "festival";
}

/** Full-screen now playing: cover, lyrics or a three.js visualiser. */
export default function Stage() {
  const current = usePlayer((s) => s.current);
  const label = usePlayer((s) => s.contextLabel);
  const [view, setView] = useState<View>(savedView);
  const [closing, setClosing] = useState(false);
  const close = () => { setClosing(true); setTimeout(() => usePlayer.getState().setStage(false), 260); };

  useEffect(() => { localStorage.setItem("chill.stage", view); }, [view]);
  // The Festival view shows the live show behind this dialog (FestivalLayer goes full screen).
  useEffect(() => {
    useFestival.getState().setFull(view === "festival" && !closing);
    return () => useFestival.getState().setFull(false);
  }, [view, closing]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    return () => { prev?.focus?.(); };
  }, []);

  if (!current) return null;
  return (
    <div className={`stage ${closing ? "isClosing" : ""} ${view === "visualizer" ? "hasVisualizer" : ""} ${view === "festival" ? "isFestival" : ""}`}
      role="dialog" aria-modal="true" aria-label="Now playing" ref={alive}>
      {view === "visualizer" && (
        <div className="stageViz" aria-hidden="true">
          <Suspense fallback={null}><Visualizer art={current.art} /></Suspense>
        </div>
      )}
      <div className="stageBackdrop" aria-hidden="true">{current.art && <img src={current.art} alt="" />}</div>
      <div className="stageHead">
        <button className="iconBtn round" type="button" aria-label="Close full-screen player" onClick={close} autoFocus>
          <Icon name="chev-down" />
        </button>
        <span className="stageContext">{label ? `Playing from ${label}` : "Now playing"}</span>
        <div className="segmented" role="radiogroup" aria-label="Show">
          {VIEWS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
              disabled={v === "lyrics" && !current.id}>
              {{ festival: "Festival", art: "Cover", lyrics: "Lyrics", visualizer: "Visualiser" }[v]}
            </button>
          ))}
        </div>
      </div>
      <div className="stageBody">
        {view === "festival" ? (
          <div className="fxPads" role="group" aria-label="Fire an effect">
            {PADS.map((p) => (
              <button key={p.cue} type="button" className="fxPad" style={{ ["--pad" as string]: p.color }} onClick={() => fireCue(p.cue)}>{p.label}</button>
            ))}
          </div>
        ) : view === "lyrics" ? <Lyrics big /> : view === "visualizer" ? null : (
          <div className="stageArtWrap"><div className="stageArt"><Art src={current.art} name={current.title} /></div></div>
        )}
      </div>
      <div className="stageInfo">
        <div className="stageTitles">
          <h2>{current.title}</h2>
          <p>{current.artist}{current.album ? `, ${current.album}` : ""}</p>
        </div>
        <div className="controls">
          <button className="iconBtn" type="button" aria-label="Sleep timer" onClick={(e) => openMenu(sleepMenu(), e.currentTarget)}>
            <Icon name="moon" />
          </button>
          {current.id && (
            <button type="button" className="iconBtn likeBtn big" aria-pressed={current.liked}
              aria-label={current.liked ? "Remove from Liked songs" : "Save to Liked songs"}
              onClick={() => void setLiked({ id: current.id!, title: current.title }, !current.liked)}>
              <Icon name="heart" className="icon off" /><Icon name="heart-fill" className="icon on" />
            </button>
          )}
        </div>
      </div>
      <Timeline className="timeline stageTimeline" />
      <Controls big />
    </div>
  );
}

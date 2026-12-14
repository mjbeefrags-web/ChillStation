import { lazy, Suspense, useEffect, useState } from "react";
import { setLiked } from "../lib/actions";
import { usePlayer } from "../player/store";
import { alive } from "../player/vibe";
import { Controls, sleepMenu, Timeline } from "./Dock";
import { Icon } from "./Icon";
import { Lyrics } from "./SidePanel";
import { Art } from "./tracks";
import { openMenu } from "./ui";

const Visualizer = lazy(() => import("./Visualizer"));
type View = "art" | "lyrics" | "visualizer";

/** Full-screen now playing: cover, lyrics or a three.js visualiser. */
export default function Stage() {
  const current = usePlayer((s) => s.current);
  const label = usePlayer((s) => s.contextLabel);
  const [view, setView] = useState<View>(() => (localStorage.getItem("chill.stage") as View) || "visualizer");
  const [closing, setClosing] = useState(false);
  const close = () => { setClosing(true); setTimeout(() => usePlayer.getState().setStage(false), 260); };

  useEffect(() => { localStorage.setItem("chill.stage", view); }, [view]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    return () => { prev?.focus?.(); };
  }, []);

  if (!current) return null;
  return (
    <div className={`stage ${closing ? "isClosing" : ""} ${view === "visualizer" ? "hasVisualizer" : ""}`}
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
          {(["art", "lyrics", "visualizer"] as View[]).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
              disabled={v === "lyrics" && !current.id}>
              {{ art: "Cover", lyrics: "Lyrics", visualizer: "Visualiser" }[v]}
            </button>
          ))}
        </div>
      </div>
      <div className="stageBody">
        {view === "lyrics" ? <Lyrics big /> : view === "visualizer" ? null : (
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

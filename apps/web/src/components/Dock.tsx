import { useEffect, useState } from "react";
import { Link } from "react-router";
import { setLiked } from "../lib/actions";
import { mmss } from "../lib/format";
import { native } from "../lib/native";
import { audio, seek, setVolume, toggle, toggleMute } from "../player/engine";
import { usePlayer } from "../player/store";
import { alive } from "../player/vibe";
import { VibeChip } from "./Aura";
import { openFestival, useFestival, warmFestival } from "../festival/prefs";
import { FestRing } from "./FestRing";
import { Icon } from "./Icon";
import { Art } from "./tracks";
import { openMenu, type MenuItem } from "./ui";

export function Timeline({ className = "timeline" }: { className?: string }) {
  const time = usePlayer((s) => s.time);
  const duration = usePlayer((s) => s.duration);
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? time;
  const fill = duration ? `${(shown / duration) * 100}%` : "0%";
  return (
    <div className={className}>
      <span className="time">{mmss(shown)}</span>
      <input className="slider" type="range" min={0} max={duration || 1} step={0.1} value={Math.min(shown, duration || 1)}
        aria-label="Seek" aria-valuetext={`${mmss(shown)} of ${mmss(duration)}`} style={{ ["--fill" as string]: fill }}
        disabled={!duration}
        onChange={(e) => setScrub(Number(e.target.value))}
        onPointerUp={() => { if (scrub !== null) { seek(scrub); setScrub(null); } }}
        onKeyUp={() => { if (scrub !== null) { seek(scrub); setScrub(null); } }} />
      <span className="time">{mmss(duration)}</span>
    </div>
  );
}

export function Controls({ big = false }: { big?: boolean }) {
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const playing = usePlayer((s) => s.playing);
  const has = usePlayer((s) => Boolean(s.current));
  const s = usePlayer.getState;
  return (
    <div className={big ? "controls stageControls" : "controls"}>
      <button className="iconBtn toggle" data-action="shuffle" type="button" aria-pressed={shuffle} aria-label="Shuffle"
        onClick={() => s().toggleShuffle()}><Icon name="shuffle" /></button>
      <button className="iconBtn" data-action="prev" type="button" aria-label="Previous" disabled={!has}
        onClick={() => (audio.currentTime > 3 ? seek(0) : s().prev())}><Icon name="prev" /></button>
      <button className="playBtn" type="button" aria-label={playing ? "Pause" : "Play"} disabled={!has} onClick={toggle}>
        <Icon name="play" className="icon play" /><Icon name="pause" className="icon pause" />
      </button>
      <button className="iconBtn" data-action="next" type="button" aria-label="Next" disabled={!has}
        onClick={() => s().next()}><Icon name="next" /></button>
      <button className="iconBtn toggle repeatBtn" data-action="repeat" data-mode={repeat} type="button"
        aria-label={`Repeat: ${repeat}`} onClick={() => s().cycleRepeat()}>
        <Icon name="repeat" /><span className="repeatOne">1</span>
      </button>
    </div>
  );
}

function SleepBadge() {
  const sleepAt = usePlayer((s) => s.sleepAt);
  const afterTrack = usePlayer((s) => s.sleepAfterTrack);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sleepAt) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [sleepAt]);
  if (afterTrack) return <span className="sleepBadge">End of song</span>;
  if (!sleepAt) return null;
  return <span className="sleepBadge">{mmss(Math.max(0, (sleepAt - Date.now()) / 1000))}</span>;
}

export function sleepMenu(): MenuItem[] {
  const set = usePlayer.getState().setSleep;
  const on = usePlayer.getState().sleepAt || usePlayer.getState().sleepAfterTrack;
  return [
    { label: "Sleep timer", heading: true },
    ...[5, 15, 30, 45, 60].map((m) => ({ label: `${m} minutes`, onSelect: () => set(m) })),
    { label: "End of this song", onSelect: () => set("track") },
    ...(on ? [{ label: "", separator: true }, { label: "Turn off timer", icon: "close", onSelect: () => set(null) }] : []),
  ];
}

export function Dock() {
  const current = usePlayer((s) => s.current);
  const panel = usePlayer((s) => s.panel);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const time = usePlayer((s) => s.time);
  const duration = usePlayer((s) => s.duration);
  const visits = useFestival((s) => s.visits);
  const { togglePanel, setStage } = usePlayer.getState();

  return (
    <section className="dock" aria-label="Now playing" data-empty={current ? undefined : ""} ref={alive}>
      <div className="dockTrack">
        <button className="dockArt" type="button" aria-label="Open full-screen player" disabled={!current}
          onClick={() => setStage(true)}>
          {current ? <Art src={current.art} name={current.title} /> : <Icon name="note" />}
        </button>
        <div className="dockMeta">
          {current?.albumId ? <Link className="dockTitle" to={`/album/${current.albumId}`}>{current.title}</Link>
            : <span className="dockTitle">{current?.title ?? "Nothing playing"}</span>}
          <span className="dockArtist">{current ? current.artist : "Pick a song to start"}</span>
        </div>
        {current?.id && (
          <button type="button" className="iconBtn small likeBtn" aria-pressed={current.liked}
            aria-label={current.liked ? "Remove from Liked songs" : "Save to Liked songs"}
            onClick={() => void setLiked({ id: current.id!, title: current.title }, !current.liked)}>
            <Icon name="heart" className="icon off" /><Icon name="heart-fill" className="icon on" />
          </button>
        )}
      </div>
      <div className="dockCenter">
        <Controls />
        <Timeline />
      </div>
      <div className="dockRight">
        {current?.preview && <span className="previewTag">Preview</span>}
        <VibeChip />
        <button className="iconBtn festBtn" type="button" aria-label="Festival: step inside this song" title="Festival (F)"
          disabled={!current} onPointerEnter={warmFestival} onFocus={warmFestival} onClick={() => openFestival(() => setStage(true))}>
          <FestRing /><Icon name="tent" />
          {current && <span className="festHint" key={current.key} data-new={visits < 3 || undefined} aria-hidden="true">Step inside this song</span>}
        </button>
        <SleepBadge />
        <button className="iconBtn toggle" type="button" aria-pressed={panel === "lyrics"} aria-label="Lyrics"
          disabled={!current?.id} onClick={() => togglePanel("lyrics")}><Icon name="lyrics" /></button>
        <button className="iconBtn toggle" type="button" aria-pressed={panel === "queue"} aria-label="Queue"
          onClick={() => togglePanel("queue")}><Icon name="queue" /></button>
        <button className="iconBtn" data-action="sleep" type="button" aria-label="Sleep timer"
          onClick={(e) => openMenu(sleepMenu(), e.currentTarget)}><Icon name="moon" /></button>
        {native && (
          <button className="iconBtn" type="button" aria-label="Mini player" title="Mini player, always on top"
            onClick={() => native!.openMiniPlayer()}><Icon name="mini" /></button>
        )}
        <div className="volume">
          <button className="iconBtn muteBtn" type="button" aria-pressed={muted} aria-label={muted ? "Unmute" : "Mute"}
            onClick={toggleMute}>
            <Icon name="volume" className="icon vol" /><Icon name="mute" className="icon muted" />
          </button>
          <input className="slider" type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume} aria-label="Volume"
            style={{ ["--fill" as string]: `${(muted ? 0 : volume) * 100}%` }}
            onChange={(e) => setVolume(Number(e.target.value))} />
        </div>
        <button className="iconBtn" type="button" aria-label="Full-screen player" disabled={!current}
          onClick={() => setStage(true)}><Icon name="expand" /></button>
      </div>
      <div className="dockProgress" aria-hidden="true">
        <span style={{ width: duration ? `${(time / duration) * 100}%` : 0 }} />
      </div>
    </section>
  );
}

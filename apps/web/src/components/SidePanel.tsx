import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import { api } from "../api/client";
import { seek } from "../player/engine";
import { activeIndex, parseLrc } from "../player/lyrics";
import { upcoming, usePlayer, type Playable } from "../player/store";
import { Icon } from "./Icon";
import { Art } from "./tracks";

export function SidePanel() {
  const panel = usePlayer((s) => s.panel);
  const { setPanel } = usePlayer.getState();
  return (
    <aside className="sidePanel" aria-label={panel === "queue" ? "Queue" : "Lyrics"}>
      <div className="panelTabs" role="tablist">
        <button role="tab" type="button" aria-selected={panel === "queue"} onClick={() => setPanel("queue")}>Queue</button>
        <button role="tab" type="button" aria-selected={panel === "lyrics"} onClick={() => setPanel("lyrics")}>Lyrics</button>
        <button className="iconBtn small" type="button" aria-label="Close panel" onClick={() => setPanel(null)}>
          <Icon name="close" />
        </button>
      </div>
      <div className="panelBody" role="tabpanel">
        {panel === "queue" ? <Queue /> : <Lyrics />}
      </div>
    </aside>
  );
}

function QItem({ track, now, onPlay, onRemove }: { track: Playable; now?: boolean; onPlay?: () => void; onRemove?: () => void }) {
  return (
    <div className={`qItem ${now ? "isNow" : ""}`}>
      <span className="qArt"><Art src={track.art} name={track.title} /></span>
      <button type="button" className="qText" onClick={onPlay} disabled={!onPlay} aria-label={`Play ${track.title}`}>
        <span className="qTitle">{track.title}</span>
        <span className="qSub">{track.artist}</span>
      </button>
      {onRemove && (
        <button type="button" className="iconBtn small" aria-label={`Remove ${track.title} from queue`} onClick={onRemove}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

function Queue() {
  const state = usePlayer();
  const next = useMemo(() => upcoming(state).slice(0, 80), [state]);
  if (!state.current) return <p className="panelEmpty">Play something and what's coming up shows here.</p>;
  return (
    <>
      <div className="queueLabel">Now playing</div>
      <QItem track={state.current} now />
      {state.upNext.length > 0 && (
        <>
          <div className="queueLabel">Next in queue
            <button type="button" onClick={() => usePlayer.setState({ upNext: [] })}>Clear</button>
          </div>
          {state.upNext.map((t, i) => (
            <QItem key={t.key} track={t} onRemove={() => state.removeUpNext(i)}
              onPlay={() => { usePlayer.setState({ upNext: state.upNext.slice(i + 1), current: t, playing: true }); }} />
          ))}
        </>
      )}
      {next.length > 0 && (
        <>
          <div className="queueLabel">
            {state.contextUrl ? <Link to={state.contextUrl}>Next from {state.contextLabel || "this list"}</Link>
              : `Next from ${state.contextLabel || "this list"}`}
          </div>
          {next.map(({ track, position }) => (
            <QItem key={`${track.key}-${position}`} track={track} onPlay={() => state.jumpTo(position)} />
          ))}
        </>
      )}
    </>
  );
}

export function Lyrics({ big = false }: { big?: boolean }) {
  const current = usePlayer((s) => s.current);
  const time = usePlayer((s) => s.time);
  const id = current?.id ?? null;
  const { data, isLoading, error } = useQuery({
    queryKey: ["lyrics", id], queryFn: () => api.lyrics(id!), enabled: id !== null, staleTime: Infinity, retry: false,
  });
  const lines = useMemo(() => (data?.synced ? parseLrc(data.synced) : []), [data]);
  const active = activeIndex(lines, time);
  const box = useRef<HTMLDivElement>(null);
  const userScrolled = useRef(0);

  useEffect(() => {
    if (Date.now() - userScrolled.current < 4000) return;
    const el = box.current?.querySelector<HTMLElement>(".line.isActive");
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [active]);

  if (!current) return <p className="panelEmpty">Play a song to see its lyrics.</p>;
  if (current.preview || id === null) return <p className="panelEmpty">Lyrics show for songs in your library.</p>;
  if (isLoading) return <p className="panelEmpty">Finding lyrics…</p>;
  if (error) return <p className="panelEmpty">No lyrics found for {current.title}.</p>;
  if (data?.instrumental) return <p className="panelEmpty">{current.title} is an instrumental.</p>;

  return (
    <div className={`lyricsBody ${big ? "stageLyrics" : ""}`} ref={box}
      onWheel={() => { userScrolled.current = Date.now(); }} onTouchMove={() => { userScrolled.current = Date.now(); }}>
      {lines.length ? lines.map((line, i) => (
        <button key={i} type="button" className={`line ${i === active ? "isActive" : i < active ? "isPast" : ""}`}
          onClick={() => seek(line.time)}>{line.text || "♪"}</button>
      )) : <div className="plain">{data?.plain}</div>}
      <p className="credit">Lyrics from LRCLIB</p>
    </div>
  );
}

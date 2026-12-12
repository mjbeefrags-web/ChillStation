import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../api/client";
import { keys } from "../api/hooks";
import { seek } from "../player/engine";
import { activeIndex, parseLrc } from "../player/lyrics";
import { fromTrack, upcoming, usePlayer, type Playable } from "../player/store";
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

interface QItemProps {
  track: Playable;
  now?: boolean;
  onPlay?: () => void;
  onRemove?: () => void;
  onAdd?: () => void;
  drag?: {
    index: number;
    dragging: number | null;
    over: number | null;
    onStart: (i: number) => void;
    onOver: (i: number) => void;
    onDrop: () => void;
    onEnd: () => void;
  };
}

function QItem({ track, now, onPlay, onRemove, onAdd, drag }: QItemProps) {
  const cls = ["qItem", now && "isNow", drag && "qDraggable",
    drag?.dragging === drag?.index && drag?.dragging !== null && "isDragging",
    drag?.over === drag?.index && drag?.over !== null && "isOver"].filter(Boolean).join(" ");
  return (
    <div className={cls}
      draggable={Boolean(drag)}
      onDragStart={drag ? () => drag.onStart(drag.index) : undefined}
      onDragOver={drag ? (e) => { e.preventDefault(); drag.onOver(drag.index); } : undefined}
      onDrop={drag ? (e) => { e.preventDefault(); drag.onDrop(); } : undefined}
      onDragEnd={drag ? drag.onEnd : undefined}>
      {drag && <span className="qGrip" aria-hidden="true"><Icon name="grip" /></span>}
      <span className="qArt"><Art src={track.art} name={track.title} /></span>
      <button type="button" className="qText" onClick={onPlay} disabled={!onPlay} aria-label={`Play ${track.title}`}>
        <span className="qTitle">{track.title}</span>
        <span className="qSub">{track.artist}</span>
      </button>
      {onAdd && (
        <button type="button" className="iconBtn small" aria-label={`Add ${track.title} to queue`} onClick={onAdd}>
          <Icon name="plus" />
        </button>
      )}
      {onRemove && (
        <button type="button" className="iconBtn small" aria-label={`Remove ${track.title} from queue`} onClick={onRemove}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

function Suggested() {
  const current = usePlayer((s) => s.current);
  const seed = current?.id ?? null;
  const { data } = useQuery({
    queryKey: [...keys.recommend, "next", seed],
    queryFn: () => api.recommendNext(seed, 12),
    staleTime: 120_000,
  });
  const upNext = usePlayer((s) => s.upNext);
  const queuedIds = useMemo(() => new Set(upNext.map((t) => t.id)), [upNext]);
  const picks = (data?.tracks ?? []).filter((t) => t.id !== seed && !queuedIds.has(t.id)).slice(0, 8);
  if (!picks.length) return null;
  return (
    <>
      <div className="queueLabel">Suggested for you
        <span className="queueNote">from your taste</span>
      </div>
      {picks.map((t) => (
        <QItem key={`sug-${t.id}`} track={fromTrack(t)}
          onPlay={() => usePlayer.getState().playNext([fromTrack(t)])}
          onAdd={() => usePlayer.getState().addToQueue([fromTrack(t)])} />
      ))}
    </>
  );
}

function Queue() {
  const state = usePlayer();
  const next = useMemo(() => upcoming(state).slice(0, 80), [state]);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  if (!state.current) return <p className="panelEmpty">Play something and what's coming up shows here.</p>;

  const finishDrag = () => {
    if (dragging !== null && over !== null && dragging !== over) state.reorderUpNext(dragging, over);
    setDragging(null);
    setOver(null);
  };

  return (
    <>
      <div className="queueLabel">Now playing
        <button type="button" className={`queueToggle ${state.autoplay ? "isOn" : ""}`} aria-pressed={state.autoplay}
          title="Keep playing similar songs when the queue ends" onClick={() => state.setAutoplay(!state.autoplay)}>
          <Icon name="infinity" />Autoplay
        </button>
      </div>
      <QItem track={state.current} now />
      {state.upNext.length > 0 && (
        <>
          <div className="queueLabel">Next in queue
            <button type="button" onClick={() => usePlayer.setState({ upNext: [] })}>Clear</button>
          </div>
          {state.upNext.map((t, i) => (
            <QItem key={t.key} track={t} onRemove={() => state.removeUpNext(i)}
              onPlay={() => { usePlayer.setState({ upNext: state.upNext.slice(i + 1), current: t, playing: true }); }}
              drag={{ index: i, dragging, over, onStart: setDragging, onOver: setOver, onDrop: finishDrag,
                onEnd: () => { setDragging(null); setOver(null); } }} />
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
      <Suggested />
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

import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { native, type PlaybackState } from "../lib/native";
import { applyTint } from "../lib/tint";

/**
 * The Windows mini player: a separate always-on-top window. It doesn't play audio itself;
 * it mirrors the main window's state and sends commands back through the desktop bridge.
 */
export function MiniPlayer() {
  const [state, setState] = useState<PlaybackState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [since, setSince] = useState(Date.now());

  useEffect(() => {
    if (!native) return;
    return native.onPlaybackState((s) => { setState(s); setSince(Date.now()); });
  }, []);
  useEffect(() => { if (state?.art) applyTint(state.art); }, [state?.art]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  if (!native) return <div className="gate"><p>The mini player is part of the Windows app.</p></div>;
  const send = native.sendCommand;
  const position = state ? Math.min(state.duration, state.position + (state.playing ? (now - since) / 1000 : 0)) : 0;

  return (
    <div className="mini">
      <div className="miniArt">{state?.art ? <img src={state.art} alt="" /> : null}</div>
      <div className="miniMain">
        <span className="miniTitle">{state?.hasTrack ? state.title : "Nothing playing"}</span>
        <span className="miniArtist">{state?.artist ?? ""}</span>
        <div className="miniBar"><span style={{ width: state?.duration ? `${(position / state.duration) * 100}%` : 0 }} /></div>
        <div className="miniControls">
          <button className="iconBtn small" type="button" aria-label="Previous" onClick={() => send("prev")}><Icon name="prev" /></button>
          <button className="playBtn" type="button" aria-label={state?.playing ? "Pause" : "Play"} onClick={() => send("toggle")}>
            <Icon name={state?.playing ? "pause" : "play"} />
          </button>
          <button className="iconBtn small" type="button" aria-label="Next" onClick={() => send("next")}><Icon name="next" /></button>
          <button className="iconBtn small likeBtn" type="button" aria-pressed={state?.liked ?? false} aria-label="Like" onClick={() => send("like")}>
            <Icon name="heart" className="icon off" /><Icon name="heart-fill" className="icon on" />
          </button>
        </div>
      </div>
      <button className="iconBtn small miniClose" type="button" aria-label="Close mini player" onClick={() => window.close()}>
        <Icon name="close" />
      </button>
    </div>
  );
}

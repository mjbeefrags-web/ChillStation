import { useEffect, useRef } from "react";
import { dropHint } from "../festival/hint";
import { showScriptIfReady } from "../festival/showScript";
import { audio } from "../player/engine";
import { usePlayer } from "../player/store";

/**
 * The hint round the festival button: a little wristband of light, turning while music plays, kicking with
 * the beat, with sparks going round it. It fills up as a drop comes in the song and bursts when it lands:
 * the moment to be standing inside. Everything is drawn by CSS (styles/festival.css); this only says when.
 */
export function FestRing() {
  const ref = useRef<HTMLSpanElement>(null);
  const playing = usePlayer((s) => s.playing);
  const song = usePlayer((s) => s.current);

  useEffect(() => {
    const el = ref.current;
    if (!el || !playing || !song) return;
    const tick = () => {
      const drops = showScriptIfReady(song)?.drops;
      if (!drops) return;
      const { charge, hit } = dropHint(drops, audio.currentTime);
      el.style.setProperty("--charge", charge.toFixed(3));
      el.toggleAttribute("data-near", charge > 0);
      el.toggleAttribute("data-hit", hit);
    };
    const timer = setInterval(tick, 80);
    return () => {
      clearInterval(timer);
      el.style.removeProperty("--charge");
      el.removeAttribute("data-near");
      el.removeAttribute("data-hit");
    };
  }, [playing, song]);

  return (
    <span className="festRing" data-on={playing || undefined} aria-hidden="true" ref={ref}>
      <svg viewBox="-32 -32 64 64">
        <circle className="festPulse" r="21" />
        <g className="festWeave"><circle className="threadA" r="22.4" /><circle className="threadB" r="20" /><circle className="threadC" r="17.6" /></g>
        <circle className="festCharge" r="25.4" pathLength={1} />
        <g className="festSpark sparkA"><circle cx="26" r="1.9" /></g>
        <g className="festSpark sparkB"><circle cx="-28.5" r="1.3" /></g>
        <g className="festSpark sparkC"><circle cy="29.5" r="1.1" /></g>
        <g className="festRays">{Array.from({ length: 12 }, (_, i) => <path key={i} d="M0-24V-31" transform={`rotate(${i * 30})`} />)}</g>
      </svg>
    </span>
  );
}

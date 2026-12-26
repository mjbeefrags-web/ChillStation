/** The song laid out end to end: its shape, its parts, its drops, and every cue on its own lane. */
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef } from "react";
import { audio, seek } from "../../player/engine";
import type { ShowScript } from "../../festival/analysis/analyze";
import { CONCEPT } from "../../show/concepts";
import { clock } from "../../show/cuesheet";
import { type Cue, type Lane, LANES, type ShowPlan, STATE_LANES } from "../../show/plan";

export const LANE_NAME: Record<Lane, string> = { light: "Light", laser: "Lasers", screen: "Screens", sky: "Sky", stage: "Stage", pyro: "Fire", camera: "Cameras", crowd: "Crowd", dancers: "Dancers", fx: "Picture", sound: "Sound", wild: "Surprises", mood: "Feeling" };
export const plain = (kind: string) => kind.replace(":", ", ");

interface Props { plan: ShowPlan; script: ShowScript | null; selected: string | null; cueOn(id: string): boolean; laneOn(l: Lane): boolean; onSelect(c: Cue): void; onLane(l: Lane, on: boolean): void }

export function Timeline({ plan, script, selected, cueOn, laneOn, onSelect, onLane }: Props) {
  const head = useRef<HTMLDivElement>(null), time = useRef<HTMLSpanElement>(null), body = useRef<HTMLDivElement>(null);
  const D = plan.duration, pct = (t: number) => `${(t / D) * 100}%`;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (head.current) head.current.style.left = `${Math.min(100, (audio.currentTime / D) * 100)}%`;
      if (time.current) time.current.textContent = clock(audio.currentTime, true);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [D]);

  const shape = useMemo(() => {
    if (!script) return "";
    const e = script.env.energy, n = 240, y: number[] = [];
    for (let i = 0; i < n; i++) { const a = Math.floor((i / n) * e.length), b = Math.max(a + 1, Math.floor(((i + 1) / n) * e.length)); y.push(e.slice(a, b).reduce((p, c) => p + c, 0) / (b - a) / 255); }
    const top = y.map((v, i) => `${(i / (n - 1)) * 1000},${50 - v * 48}`).join(" L");
    return `M0,50 L${top} L1000,50 Z`;
  }, [script]);

  const lanes = useMemo(() => LANES.map((lane) => {
    const cues = plan.cues.filter((c) => c.lane === lane);
    return { lane, cues: cues.map((cue, i) => ({ cue, end: STATE_LANES.has(lane) ? cues[i + 1]?.t ?? D : cue.t + cue.dur })) };
  }), [plan, D]);

  const touch = useRef(false);
  const at = (e: { clientX: number }) => { const r = body.current!.getBoundingClientRect(); return Math.max(0, Math.min(D - 0.1, ((e.clientX - r.left) / r.width) * D)); };
  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    touch.current = e.pointerType === "touch";
    if (touch.current || (e.target as HTMLElement).closest("button")) return; // a finger slides the timeline and taps to move the song
    e.currentTarget.setPointerCapture(e.pointerId);
    seek(at(e));
  };
  // one tab stop per lane; arrows walk along it
  const walk = (cues: { cue: Cue }[]) => (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault(); e.stopPropagation();
    const i = cues.findIndex((c) => c.cue.id === (e.target as HTMLElement).dataset.cue), to = cues[i + step]?.cue;
    if (!to) return;
    onSelect(to);
    e.currentTarget.querySelector<HTMLElement>(`[data-cue="${CSS.escape(to.id)}"]`)?.focus();
  };

  return (
    <div className="deskLine">
      <div className="deskLineNames">
        <span className="deskClock" ref={time}>0:00.00</span>
        {LANES.map((l) => (
          <label key={l} className="deskLaneName">
            <input type="checkbox" checked={laneOn(l)} onChange={(e) => onLane(l, e.target.checked)} />{LANE_NAME[l]}
          </label>
        ))}
      </div>
      <div className="deskLineBody" ref={body} onPointerDown={scrub} onPointerMove={(e) => { if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) seek(at(e)); }}
        onClick={(e) => { if (touch.current && !(e.target as HTMLElement).closest("button")) seek(at(e)); }}>
        <div className="deskShape">
          <svg viewBox="0 0 1000 50" preserveAspectRatio="none" aria-hidden="true"><path d={shape} /></svg>
          {plan.sections.map((s) => <span key={s.start} className="deskPart" data-part={s.label} style={{ left: pct(s.start), width: pct(s.end - s.start) }}><i>{s.label}</i></span>)}
          {plan.drops.map((d, i) => (
            <button key={d.t} type="button" className="deskDrop" style={{ left: pct(d.t) }} onClick={() => seek(Math.max(0, d.t - 6))}
              title={`Drop ${i + 1} at ${clock(d.t)}: ${d.concept ? CONCEPT[d.concept].name : "played straight"}. Starts six seconds before.`}>
              {d.concept ? CONCEPT[d.concept].name : "Drop"}
            </button>
          ))}
        </div>
        {lanes.map(({ lane, cues }) => (
          <div key={lane} className="deskLane" data-name={LANE_NAME[lane]} role="group" aria-label={`${LANE_NAME[lane]}, ${cues.length} cues`} data-off={!laneOn(lane) || undefined} data-state={STATE_LANES.has(lane) || undefined} onKeyDown={walk(cues)}>
            {cues.map(({ cue, end }, i) => (
              <button key={cue.id} type="button" data-cue={cue.id} data-off={!cueOn(cue.id) || undefined} aria-pressed={selected === cue.id}
                tabIndex={selected === cue.id || (i === 0 && !cues.some((c) => c.cue.id === selected)) ? 0 : -1}
                aria-label={`${plain(cue.kind)} at ${clock(cue.t)}`} title={`${clock(cue.t, true)} ${plain(cue.kind)}`}
                style={{ left: pct(cue.t), width: pct(Math.max(0, end - cue.t)), "--force": cue.level } as React.CSSProperties} onClick={() => onSelect(cue)}>
                {STATE_LANES.has(lane) && end - cue.t > D * 0.045 && <span>{plain(cue.kind)}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="deskHead" ref={head} aria-hidden="true" />
      </div>
    </div>
  );
}

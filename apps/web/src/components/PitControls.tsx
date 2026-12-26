/**
 * What you can do at the festival: stand in the pit, get carried over it, or watch from the cameras;
 * jump, push, set things off, and run the drop back. Sits over the live show in the full-screen player.
 */
import { useEffect, useRef, useState } from "react";
import { bindPit } from "../festival/controls";
import type { Cue, Ride, Shot } from "../festival/festival";
import { activeFestival, canRunBack, fireCue, isPhone, runItBack, useFestival } from "../festival/prefs";
import { SHOT_NAME, SHOTS } from "../show/plan";
import { Icon } from "./Icon";
import { openMenu } from "./ui";

const RIDES: { value: Ride; label: string }[] = [
  { value: "pit", label: "In the pit" },
  { value: "carry", label: "Carry me" },
  { value: "watch", label: "Watch" },
];
const EFFECTS: { cue: Cue; label: string }[] = [
  { cue: "pyro", label: "Flames" },
  { cue: "fireworks", label: "Fireworks" },
  { cue: "confetti", label: "Confetti" },
  { cue: "lasers", label: "Lasers" },
  { cue: "blackhole", label: "Black hole" },
  { cue: "dive", label: "Stage dive" },
  { cue: "plunge", label: "Singer jumps in" },
];
const HOW: Record<Ride, string> = {
  pit: isPhone ? "Left thumb walks, right thumb looks round" : "W A S D to walk, drag to look, Space to jump, E to push",
  carry: isPhone ? "Drag to look round" : "Drag to look round, R to run it back",
  watch: "The cameras cut with the song",
};

export function PitControls() {
  const ride = useFestival((s) => s.ride);
  const set = useFestival((s) => s.set);
  const surface = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState(true);
  const [ready, setReady] = useState(false);
  const [times, setTimes] = useState(0);
  const [idle, setIdle] = useState(false);
  const [shot, setShot] = useState<Shot>("auto");
  const film = (s: Shot) => { setShot(s); activeFestival()?.setShot(s); };

  const again = () => { const n = runItBack(); if (n) setTimes(n); };

  useEffect(() => {
    if (!surface.current) return;
    surface.current.focus({ preventScroll: true });
    return bindPit(surface.current, activeFestival, {
      runBack: again,
      moved: () => setHint(false),
      stick: (at) => {
        const el = knob.current;
        if (!el) return;
        el.hidden = !at;
        if (!at) return;
        el.style.translate = `${at.x}px ${at.y}px`;
        (el.firstElementChild as HTMLElement).style.translate = `${at.dx}px ${at.dy}px`;
      },
    });
  }, []);

  useEffect(() => { setHint(true); const t = setTimeout(() => setHint(false), 7000); return () => clearTimeout(t); }, [ride]);

  // The button lights up once there's a drop behind you.
  useEffect(() => {
    const t = setInterval(() => { const yes = canRunBack(); setReady(yes); if (!yes) setTimes(0); }, 400);
    return () => clearInterval(t);
  }, []);

  // Leave them alone and the controls step back, so it's only the show.
  useEffect(() => {
    let t = 0;
    const wake = () => { setIdle(false); clearTimeout(t); t = window.setTimeout(() => setIdle(true), 4500); };
    wake();
    const events = ["pointermove", "pointerdown", "keydown", "focusin"] as const;
    events.forEach((e) => addEventListener(e, wake, true));
    return () => { clearTimeout(t); events.forEach((e) => removeEventListener(e, wake, true)); };
  }, []);
  useEffect(() => {
    const stage = surface.current?.closest<HTMLElement>(".stage");
    stage?.toggleAttribute("data-idle", idle);
    return () => stage?.removeAttribute("data-idle");
  }, [idle]);

  const press = (key: "jump" | "push") => () => { const f = activeFestival(); if (f) f.keys[key] = true; };

  return (
    <>
      <div className="pitSurface" ref={surface} tabIndex={0} role="application" aria-label={`The festival. ${HOW[ride]}`} />
      <div className="pitStick" ref={knob} hidden aria-hidden="true"><i /></div>
      <div className="pitHud">
        <p className="pitHow" data-show={hint || undefined}>{HOW[ride]}</p>
        {ride === "pit" && (
          <div className="pitThumbs">
            <button type="button" className="pitThumb" onPointerDown={press("push")} onClick={(e) => { if (!e.detail) press("push")(); }}>Push</button>
            <button type="button" className="pitThumb big" onPointerDown={press("jump")} onClick={(e) => { if (!e.detail) press("jump")(); }}>Jump</button>
          </div>
        )}
        <div className="pitBar">
          <div className="segmented" role="radiogroup" aria-label="Where you are">
            {RIDES.map((r) => (
              <button key={r.value} type="button" role="radio" aria-checked={ride === r.value} onClick={() => set({ ride: r.value })}>{r.label}</button>
            ))}
          </div>
          {ride === "watch" && (
            <label className="select pitCam">
              <select value={shot} aria-label="Camera" onChange={(e) => film(e.target.value as Shot)}>
                <option value="auto">Director's cut</option>
                {SHOTS.map((s) => <option key={s} value={s}>{SHOT_NAME[s]}</option>)}
              </select>
              <Icon name="chev-down" />
            </label>
          )}
          <button type="button" className="runBack" disabled={!ready} onClick={again}
            title={ready ? "Back to just before the drop (R)" : "Wait for the first drop"}>
            <Icon name="retry" />Run it back{times > 1 && <b>{times}</b>}
          </button>
          <button type="button" className="iconBtn round" aria-label="Set something off" title="Set something off"
            onClick={(e) => openMenu(EFFECTS.map((x) => ({ label: x.label, icon: "sparkles", onSelect: () => fireCue(x.cue) })), e.currentTarget)}>
            <Icon name="sparkles" />
          </button>
        </div>
      </div>
    </>
  );
}

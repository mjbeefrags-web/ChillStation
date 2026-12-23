/**
 * ChillStation Sound — the page where the station's voice lives. Loudness-matches every song,
 * re-voices it, keeps the peaks safe, and (on headphones) opens it into space. Everything here is
 * transparent when off, and the Hold-to-compare button lets you hear exactly what it's doing.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../components/Icon";
import { analyserIfReady, songLoudness } from "../player/engine";
import { useSound, TARGET_LABEL, type LoudnessTarget, type Spatial, type Voicing } from "../player/sound";

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" />
    </span>
  );
}

function Setting({ title, children, control }: { title: string; children?: ReactNode; control: ReactNode }) {
  return (
    <div className="setting">
      <div className="settingText"><strong>{title}</strong>{children && <span>{children}</span>}</div>
      {control}
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function SoundPage() {
  const s = useSound();
  const voicings: { value: Voicing; label: string }[] = [
    { value: "off", label: "Off" }, { value: "rich", label: "Rich" }, { value: "adaptive", label: "Adaptive" },
  ];
  const targets: { value: LoudnessTarget; label: string }[] =
    (["night", "balanced", "loud", "reference"] as LoudnessTarget[]).map((v) => ({ value: v, label: TARGET_LABEL[v] }));
  const spatials: { value: Spatial; label: string }[] = [
    { value: "off", label: "Off" }, { value: "room", label: "Room" }, { value: "wide", label: "Wide" },
  ];

  return (
    <div className="page">
      <header className="pageHead">
        <h1 className="display"><Icon name="waves" /> ChillStation Sound</h1>
        <p className="lede">The station doesn't just play your music — it voices it. Every song is matched to one loudness,
          re-voiced, kept under a true-peak ceiling, and (on headphones) opened into space. Leave it all on, or hear the
          difference with Hold to compare.</p>
      </header>

      <Meter />

      <section className="section">
        <h2>Voicing</h2>
        <div className="settingList">
          <Setting title="Tone" control={<Segmented value={s.voicing} options={voicings} label="Voicing" onChange={(v) => s.set({ voicing: v })} />}>
            <b>Rich</b> is a fixed hi-fi voicing: trims inaudible sub-rumble, adds warmth, presence and air.
            <b> Adaptive</b> leans the curve toward what each song needs, read from its own analysis. <b>Off</b> is dead flat.
          </Setting>
        </div>
      </section>

      <section className="section">
        <h2>Loudness</h2>
        <div className="settingList">
          <Setting title="Match every song to one loudness" control={<Switch checked={s.normalize} label="Loudness match" onChange={(v) => s.set({ normalize: v })} />}>
            No more reaching for the volume between a quiet master and a loud one. Measured once per song and shared across your devices.
          </Setting>
          <Setting title="Target" control={<Segmented value={s.target} options={targets} label="Loudness target" onChange={(v) => s.set({ target: v })} />}>
            <b>Balanced</b> is the streaming standard (−14 LUFS). <b>Night</b> is quieter and more even, <b>Loud</b> pushes harder,
            <b> Reference</b> keeps full dynamics (−23 LUFS).
          </Setting>
        </div>
      </section>

      <section className="section">
        <h2>Peaks</h2>
        <div className="settingList">
          <Setting title="True-peak limiter" control={<Switch checked={s.limiter} label="True-peak limiter" onChange={(v) => s.set({ limiter: v })} />}>
            A brickwall at −1 dBTP that catches peaks the loudness boost and voicing can create, without the pumping of a compressor.
            Leave it on.
          </Setting>
        </div>
      </section>

      <section className="section">
        <h2>Headphone space</h2>
        <div className="settingList">
          <Setting title="Open it up" control={<Segmented value={s.spatial} options={spatials} label="Headphone space" onChange={(v) => s.set({ spatial: v })} />}>
            <b>Room</b> blends the channels a little so headphones feel like speakers in a room instead of hard left/right.
            <b> Wide</b> adds a slow drift for a modern 8D feel. Best on headphones; off on speakers.
          </Setting>
        </div>
      </section>

      <section className="section">
        <h2>Between songs</h2>
        <div className="settingList">
          <Setting title={`Crossfade${s.crossfade ? ` — ${s.crossfade}s` : " — off"}`} control={
            <input type="range" min={0} max={12} step={1} value={s.crossfade} aria-label="Crossfade seconds"
              onChange={(e) => s.set({ crossfade: Number(e.target.value) })} style={{ width: 200 }} />}>
            Overlap the end of one song with the start of the next. 0 is off (songs follow straight on).
          </Setting>
        </div>
      </section>
    </div>
  );
}

/** A live output meter plus the current song's measured loudness, so you can see what Sound is doing. */
function Meter() {
  const [peak, setPeak] = useState(-60);
  const [loud, setLoud] = useState<{ lufs: number | null; makeupDb: number }>({ lufs: null, makeupDb: 0 });
  const raf = useRef(0);
  useEffect(() => {
    const buf = new Float32Array(256);
    const tick = () => {
      const g = analyserIfReady();
      if (g) {
        g.left.getFloatTimeDomainData(buf);
        let p = 0;
        for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
        g.right.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
        const db = p > 0 ? 20 * Math.log10(p) : -60;
        setPeak((prev) => Math.max(db, prev - 1.5)); // fast attack, smooth fall
      }
      setLoud(songLoudness());
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const pct = Math.max(0, Math.min(100, ((peak + 60) / 60) * 100));
  const compare = useCompare();
  return (
    <section className="section">
      <div className="setting">
        <div className="settingText" style={{ flex: 1 }}>
          <strong>Now</strong>
          <span>
            {loud.lufs != null && loud.lufs > -70
              ? <>This song measures <b>{loud.lufs.toFixed(1)} LUFS</b>{loud.makeupDb ? <> · matched <b>{loud.makeupDb > 0 ? "+" : ""}{loud.makeupDb.toFixed(1)} dB</b></> : <> · already on target</>}</>
              : <>Play a song to see its loudness.</>}
          </span>
          <div aria-hidden="true" style={{ marginTop: 8, height: 8, borderRadius: 6, background: "rgba(255,255,255,.08)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, borderRadius: 6, background: pct > 92 ? "var(--lamp, #ff8a5b)" : "var(--accent, #ffb46a)", transition: "width .05s linear" }} />
          </div>
        </div>
        <button className="btn ghost" type="button" aria-label="Hold to compare with Sound off"
          onPointerDown={compare.on} onPointerUp={compare.off} onPointerLeave={compare.off}>
          <Icon name="retry" />Hold to compare
        </button>
      </div>
    </section>
  );
}

/** While held, bypass everything (A/B). Restores the real settings on release. */
function snapshotSound() {
  const { voicing, normalize, limiter, spatial } = useSound.getState();
  return { voicing, normalize, limiter, spatial };
}
function useCompare() {
  const saved = useRef<ReturnType<typeof snapshotSound> | null>(null);
  const snapshot = snapshotSound;
  return {
    on: () => {
      if (saved.current) return;
      saved.current = snapshot();
      useSound.getState().set({ voicing: "off", normalize: false, limiter: false, spatial: "off" });
    },
    off: () => {
      if (!saved.current) return;
      useSound.getState().set(saved.current);
      saved.current = null;
    },
  };
}

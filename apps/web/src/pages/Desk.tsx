/** The control desk: the show for the song that's playing, every cue in it, and your hands on all of it. */
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link } from "react-router";
import { useLibrary } from "../api/hooks";
import { Direction } from "../components/desk/Direction";
import { LANE_NAME, plain, Timeline } from "../components/desk/Timeline";
import { Icon } from "../components/Icon";
import { Empty, toast } from "../components/ui";
import { FestivalCanvas, showNow } from "../festival/FestivalLayer";
import type { Shot } from "../festival/festival";
import { activeFestival, useFestival, webglAvailable } from "../festival/prefs";
import { showScriptIfReady } from "../festival/showScript";
import { plural } from "../lib/format";
import { audio, seek } from "../player/engine";
import { fromTrack, usePlayer } from "../player/store";
import { ACTS } from "../show/acts";
import { type Edit, matchPack } from "../show/book";
import { CONCEPT } from "../show/concepts";
import { clock, cueSheet } from "../show/cuesheet";
import { loadBook, nextTrack, planHeadline, rehearse, showFor, useBook, useLive } from "../show/live";
import { FEELINGS } from "../show/feeling";
import { type Cue, FORMATIONS, type Lane, LIGHTS, MOVES, SCREENS, SHOT_NAME, SHOTS, SKIES, STATE_LANES, type Treatment } from "../show/plan";
import { type Pack, readPack, songKey, writePack } from "../show/treatment";
import "../styles/desk.css";

/** What each lane can be held at. Cameras have their own picker. */
const HOLDS: [Lane, readonly string[]][] = [
  ["light", LIGHTS], ["screen", SCREENS], ["sky", SKIES], ["laser", ["off", "fan", "sheet", "tunnel", "burst"]],
  ["dancers", FORMATIONS.flatMap((f) => (f === "off" ? ["off:still"] : MOVES.map((m) => `${f}:${m}`)))], ["crowd", ["wait", "bounce", "hands", "rise", "down", "jump", "pit", "bliss", "both", "lights"]],
  ["mood", FEELINGS],
];
const FIRE: [Lane, string, string, number][] = [
  ["pyro", "flames", "Flames", 1.5], ["pyro", "co2", "Cold smoke", 1.5], ["pyro", "fireworks", "Fireworks", 3], ["pyro", "confetti", "Confetti", 5],
  ["wild", "blackhole", "Black hole", 4], ["wild", "surfer", "Crowd surfers", 6], ["wild", "dive", "Stage dive", 6], ["wild", "plunge", "Singer jumps in", 14], ["wild", "invade", "Stage invasion", 6], ["wild", "slab", "Head to the wall", 6], ["wild", "fists", "Fists", 6], ["wild", "edge", "Front row", 6], ["wild", "indulge", "18+ scene", 6], ["wild", "flare", "Flare", 6], ["wild", "meteor", "Meteor", 6], ["wild", "wave", "Crowd wave", 6],
];

function save(name: string, text: string, type: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function DeskPage() {
  const { data } = useLibrary();
  const current = usePlayer((s) => s.current), playing = usePlayer((s) => s.playing);
  const full = useFestival((s) => s.full);
  const { plan, runner, next, state } = useLive();
  const edits = useBook((s) => s.edits);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState<Edit>({ v: 1 });
  const [shot, setShot] = useState<Shot>("auto");
  const [debug, setDebug] = useState(false);
  const [master, setMaster] = useState(1);
  const [dark, setDark] = useState(false);
  const [hearing, setHearing] = useState<number | null>(null);
  const [mounted, setMounted] = useState(!full);
  const view = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);

  // only one festival may run: wait for the full-screen one to be gone before starting this one
  useEffect(() => { if (full) { setMounted(false); return; } const t = setTimeout(() => setMounted(true), 750); return () => clearTimeout(t); }, [full]);
  useEffect(() => { void loadBook(); }, []);

  const saved = current?.id != null ? edits[current.id] : undefined;
  useEffect(() => { setDraft(saved ?? { v: 1 }); setPicked(null); }, [saved, current?.id]);
  useEffect(() => { if (runner) runner.master = dark ? 0 : master; }, [runner, master, dark]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved ?? { v: 1 });
  const change = (d: Edit) => { setDraft(d); const f = activeFestival(); if (f && current) rehearse(f, current, d); };
  const t: Treatment | undefined = draft.treatment ?? plan?.treatment;
  const cue = plan?.cues.find((c) => c.id === picked) ?? null;
  const toggle = (c: Cue, on: boolean) => {
    runner?.setCue(c.id, on);
    const off = (draft.off ?? []).filter((x) => x !== c.id);
    if (!on) off.push(c.id);
    setDraft({ ...draft, off: off.length ? off : undefined });
  };
  const hold = (lane: Lane, kind: string) => { if (kind) runner?.hold(lane, kind); else runner?.release(lane); redraw(); };
  const keep = async (edit: Edit | null) => {
    if (current?.id == null) return;
    const shared = await useBook.getState().save(current.id, edit);
    toast(edit ? (shared ? `Saved the show for ${current.title}` : "Saved on this device. The station couldn't keep it.") : `${current.title} is back to the show worked out from the recording`);
  };

  const songs = useMemo(() => [...(data?.songs ?? [])].sort((a, b) => a.title.localeCompare(b.title)), [data]);
  const load = (id: number) => { const i = songs.findIndex((s) => s.id === id); if (i >= 0) usePlayer.getState().playList(songs.map(fromTrack), i, { shuffle: false, label: "The control desk", url: "/desk" }); };
  const concert = async () => {
    if (hearing !== null) return;
    setHearing(0);
    const set = await planHeadline(songs.map(fromTrack), setHearing).catch(() => []);
    setHearing(null);
    if (!set.length) { toast("None of your songs could be listened to yet", "error"); return; }
    usePlayer.getState().playList(set.map((s) => s.track), 0, { shuffle: false, label: "The headline set", url: "/desk" });
    toast(`${plural(set.length, "song")} in seven acts, starting now`);
  };

  // The show fills the window by itself; where the browser allows it, the window fills the screen too.
  const [performing, setPerforming] = useState(false);
  const perform = (on: boolean) => {
    setPerforming(on);
    if (on) void view.current?.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  useEffect(() => {
    const left = () => { if (!document.fullscreenElement) setPerforming(false); };
    document.addEventListener("fullscreenchange", left);
    return () => document.removeEventListener("fullscreenchange", left);
  }, []);
  useEffect(() => { activeFestival()?.resize(); }, [performing]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input:not([type=checkbox]), select, textarea, dialog") || useFestival.getState().full) return;
      if (e.key === "b") setDark((d) => !d);
      else if (e.key === "f") perform(!performing);
      else if (e.key === "Escape" && performing) perform(false);
      else if (e.key === "d") setDebug((d) => !d);
      else { const n = Number(e.key); const x = n >= 1 && FIRE[n - 1]; if (!x) return; useLive.getState().runner?.fire(x[0], x[1], x[3]); }
      e.preventDefault();
      e.stopImmediatePropagation(); // here F means the show, not the player
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [performing]);

  const bring = async (f: File | undefined) => {
    if (!f) return;
    try {
      const { songs: pack, skipped } = readPack(await f.text());
      const found = matchPack(pack, songs);
      for (const { song, treatment } of found) await useBook.getState().save(song.id, { ...(edits[song.id] ?? { v: 1 }), treatment });
      toast(`${plural(found.length, "show")} added${skipped.length ? `, ${skipped.length} couldn't be read` : ""}`);
    } catch (e) { toast(e instanceof SyntaxError ? "That file isn't a Festi show file" : (e as Error).message, "error"); }
    if (file.current) file.current.value = "";
  };
  const take = () => {
    const pack: Pack = {};
    for (const s of songs) { const x = edits[s.id]?.treatment; if (x) pack[songKey(s.title, s.artist)] = x; }
    if (!Object.keys(pack).length) { toast("Nothing saved yet. Save a song's show first."); return; }
    save("festi-shows.json", writePack(pack), "application/json");
  };
  const print = async () => {
    if (!current) return;
    const p = await showFor(current, 0);
    if (p) save(`${current.title} cue sheet.md`, cueSheet(p, next ? { title: next.track.title, transition: next.transition } : undefined), "text/markdown");
  };

  return (
    <div className="page deskPage" style={t ? ({ "--a": t.palette[0], "--b": t.palette[1], "--c": t.palette[2] } as React.CSSProperties) : undefined}>
      <header className="deskTop">
        <h1 className="display">Control desk</h1>
        <label className="select deskSong"><select aria-label="Song" value={current?.id ?? ""} onChange={(e) => load(Number(e.target.value))}>
          {!current && <option value="">Pick a song</option>}
          {current && !songs.some((s) => s.id === current.id) && <option value={current.id ?? ""}>{current.title}</option>}
          {songs.map((s) => <option key={s.id} value={s.id}>{s.title}, {s.artist}</option>)}
        </select><Icon name="chev-down" /></label>
        <button type="button" className="btn primary" onClick={() => void concert()} disabled={hearing !== null || !songs.length}>
          <Icon name="play" />{hearing === null ? "Play the headline set" : `Listening to ${hearing + 1} of ${songs.length}`}
        </button>
      </header>

      {!current ? (
        <Empty title="No song on the desk" action={<Link className="btn primary" to="/library?view=songs">Choose from your library</Link>}>
          Play something and its show opens here: every light, screen, camera and flame, laid out along the song.
        </Empty>
      ) : (
        <>
          <div className="deskRig">
            <div className="deskView" data-performing={performing || undefined} ref={view}>
              {mounted && webglAvailable() && <FestivalCanvas className="deskCanvas" ride="watch" />}
              {debug && <Debug />}
              <p className="deskOn"><strong>{t?.universe ?? current.title}</strong>{plan ? ` Act ${plan.act}, ${ACTS[plan.act - 1].name.toLowerCase()}` : state === "ear" ? " This one can't be analysed, so it's played by ear" : " Listening to the song"}</p>
              <button type="button" className="iconBtn round deskFull" aria-label={performing ? "Back to the desk" : "Perform full screen"} title={performing ? "Back to the desk (F)" : "Perform full screen (F)"} onClick={() => perform(!performing)}><Icon name={performing ? "close" : "expand"} /></button>
            </div>
            <div className="deskHands">
              <div className="deskMaster">
                <label><span>Master</span><input type="range" min={0} max={1} step={0.01} value={master} onChange={(e) => setMaster(Number(e.target.value))} /><b>{Math.round(master * 100)}%</b></label>
                <button type="button" className="btn ghost" aria-pressed={dark} title="B" onClick={() => setDark(!dark)}>Blackout</button>
              </div>
              <label className="deskField"><span>Camera</span><span className="select"><select value={shot} onChange={(e) => { setShot(e.target.value as Shot); activeFestival()?.setShot(e.target.value as Shot); }}>
                <option value="auto">Director's cut</option>{SHOTS.map((s) => <option key={s} value={s}>{SHOT_NAME[s]}</option>)}
              </select><Icon name="chev-down" /></span></label>
              {HOLDS.map(([lane, kinds]) => (
                <label key={lane} className="deskField" data-held={runner?.heldKind(lane) || undefined}><span>{LANE_NAME[lane]}</span><span className="select"><select disabled={!runner} value={runner?.heldKind(lane) ?? ""} onChange={(e) => hold(lane, e.target.value)}>
                  <option value="">Follow the show</option>{kinds.map((k) => <option key={k} value={k}>Hold: {plain(k)}</option>)}
                </select><Icon name="chev-down" /></span></label>
              ))}
              <div className="deskFire" role="group" aria-label="Set something off now">
                {FIRE.map(([lane, kind, name, dur], i) => <button key={kind} type="button" disabled={!runner} title={String(i + 1)} onClick={() => runner?.fire(lane, kind, dur)}>{name}</button>)}
              </div>
            </div>
          </div>

          {plan && runner && (
            <Timeline plan={plan} script={showScriptIfReady(current) ?? null} selected={picked} cueOn={(id) => runner.cueOn(id)} laneOn={(l) => runner.laneOn(l)}
              onSelect={(c) => setPicked(c.id)} onLane={(l, on) => { runner.setLane(l, on); redraw(); }} />
          )}

          <div className="deskPair">
            <section aria-label="Selected cue">
              {cue && runner ? (
                <>
                  <h2>{LANE_NAME[cue.lane]}: {cue.lane === "stage" && cue.kind in CONCEPT ? CONCEPT[cue.kind as keyof typeof CONCEPT].name : cue.lane === "camera" ? SHOT_NAME[cue.kind as keyof typeof SHOT_NAME] : plain(cue.kind)}</h2>
                  <p>{cue.why}</p>
                  <p className="deskFacts">{clock(cue.t, true)} for {cue.dur.toFixed(1)} s at {Math.round(cue.level * 100)}%</p>
                  <div className="deskRow">
                    <button type="button" className="btn ghost" onClick={() => seek(Math.max(0, cue.t - 3))}>Play from here</button>
                    <button type="button" className="btn ghost" onClick={() => { if (STATE_LANES.has(cue.lane)) hold(cue.lane, cue.kind); else runner.fire(cue.lane, cue.kind, cue.dur, cue.level); }}>{STATE_LANES.has(cue.lane) ? "Hold it" : "Set it off now"}</button>
                    <button type="button" className="btn ghost" onClick={() => toggle(cue, !runner.cueOn(cue.id))}>{runner.cueOn(cue.id) ? "Switch it off" : "Switch it back on"}</button>
                  </div>
                </>
              ) : <><h2>Every cue has a reason</h2><p>Pick one on the timeline to see what it does and why, play it, hold it or switch it off.</p></>}
            </section>
            <section aria-label="Into the next song">
              {next ? (
                <>
                  <h2>Next: {next.track.title}</h2>
                  <p>{next.transition.look} {next.transition.why}</p>
                  <div className="deskRow">
                    <button type="button" className="btn ghost" onClick={() => activeFestival()?.change(next.transition.kind)}>Preview the look</button>
                    <button type="button" className="btn ghost" onClick={() => seek((audio.duration || plan?.duration || 0) - next.transition.seconds - 12)}>Play up to the change</button>
                  </div>
                </>
              ) : <><h2>Next</h2><p>{nextTrack() ? "Listening to the next song to work out how to get there." : "Nothing is queued after this song."}</p></>}
            </section>
          </div>

          {t && plan && (
            <section className="deskEdit">
              <div className="deskEditHead">
                <h2>Direction</h2>
                <div className="deskRow">
                  {dirty && <button type="button" className="btn ghost" onClick={() => change(saved ?? { v: 1 })}>Undo changes</button>}
                  {saved && !dirty && <button type="button" className="btn ghost" onClick={() => void keep(null)}>Start over</button>}
                  <button type="button" className="btn primary" disabled={!dirty || current.id == null} onClick={() => void keep(draft)}>Save this show</button>
                </div>
              </div>
              <Direction t={t} act={draft.act ?? plan.act} onChange={(x) => change({ ...draft, treatment: x })} onAct={(n) => change({ ...draft, act: n })} />
            </section>
          )}

          <div className="deskRow deskFiles">
            <button type="button" className="btn ghost" onClick={() => void print()} disabled={!plan}>Download the cue sheet</button>
            <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Bring in a show file</button>
            <button type="button" className="btn ghost" onClick={take}>Take your shows with you</button>
            <button type="button" className="btn ghost" aria-pressed={debug} onClick={() => setDebug(!debug)} title="D">Numbers</button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void bring(e.target.files?.[0])} />
            {!playing && <span className="deskFacts">Paused. The show moves with the song.</span>}
          </div>
        </>
      )}
    </div>
  );
}

/** What the show thinks is going on, for finding out why something looked wrong. */
function Debug() {
  const [text, setText] = useState("");
  useEffect(() => {
    let raf = 0, frames = 0, slow = 0, last = performance.now(), since = last;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      frames++; slow = Math.max(slow, now - last); last = now;
      if (now - since < 500) return;
      const s = showNow(), f = activeFestival(), r = useLive.getState().runner;
      setText([
        `${Math.round((frames * 1000) / (now - since))} fps, slowest frame ${slow.toFixed(0)} ms`,
        s ? `song ${s.t.toFixed(2)} s, clock ${((audio.currentTime - s.t) * 1000).toFixed(0)} ms ahead, ${s.bpm} BPM` : "no song",
        s ? `bar ${s.bar}, ${s.section} ${s.sectionBar + 1}/${s.sectionBars || "?"}${s.toDrop != null ? `, drop in ${s.toDrop.toFixed(1)} s` : ""}` : "",
        f ? `camera ${f.onAir}, ${Object.entries(f.now.state).filter(([k]) => k !== "camera").map(([k, c]) => `${k} ${c.kind}`).join(", ")}` : "",
        f?.now.active.length ? `running: ${f.now.active.map((a) => `${a.cue.kind} ${Math.round(a.u * 100)}%`).join(", ")}` : "",
        r ? `next: ${r.next(3).map((c) => `${clock(c.t, true)} ${c.kind}`).join(", ")}` : "",
      ].filter(Boolean).join("\n"));
      frames = 0; slow = 0; since = now;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <pre className="deskDebug">{text}</pre>;
}

/**
 * "What's new": a short motion-graphics tour, presented by Nova (an animated host) and
 * read aloud with the device's own voice (speechSynthesis, free and offline, picking a
 * female voice when one is installed). It plays once after an update lands, and from
 * Settings → About any time. Captions are always shown; Mute keeps the visuals.
 */
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useSystem } from "../api/hooks";
import { Icon } from "./Icon";

interface Slide { title: string; say: string; art: "hello" | "stage" | "album" | "show" | "tune" | "sync" | "pit" | "portal" | "lyrics" | "shelf"; rows?: string[] }

/** Bump `version` with each release that has something to show. */
export const WHATS_NEW: { version: string; slides: Slide[] } = {
  version: "2.2.0",
  slides: [
    { art: "hello", title: "Welcome to ChillStation 2.2",
      say: "Hey, it's Nova again. This one is big. The festival behind your music just learned to perform. Let me show you." },
    { art: "sync", title: "The stage knows your song",
      say: "Every song is now studied once, right on your device. The show knows every beat, every chorus, and exactly when the drop is coming, so the lights build up before it lands, not after." },
    { art: "pit", title: "Step into the pit",
      say: "There's a new camera right in the crowd. Hands up all around you, everyone crouching for the last bar, then jumping when it drops. The camera cuts on the beat, and leans in with the kick." },
    { art: "portal", title: "Drops open portals",
      say: "On a big drop, time freezes for a beat. Then a portal takes the whole festival to another world. Into orbit, under the sea, into an inferno. And a giant performer made of light rises behind the stage." },
    { art: "lyrics", title: "Ad-libs and lyrics, live",
      say: "When a song has synced lyrics, the line floats over the stage like a hologram. And when the artist shouts an ad-lib, the whole rig answers. Flames, beams, the works." },
    { art: "shelf", title: "Podcasts and audiobooks",
      say: "Podcasts and Audiobooks now have a Popular row. Joe Rogan, Call Her Daddy, Huberman and more, plus free classic audiobooks read by LibriVox volunteers. One tap adds them." },
    { art: "tune", title: "Make it yours", rows: ["Surreal drops", "Lyric hologram", "Quality", "Photosafe"],
      say: "It's all in Settings, under Festival. Switch off the surreal drops or the lyrics if you like, and Photosafe still keeps the strobes gentle. Okay. Turn it up!" },
  ],
};

const SEEN_KEY = "chill.whatsNewSeen";
export const useWhatsNew = create<{ open: boolean; show(): void; hide(): void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => { localStorage.setItem(SEEN_KEY, WHATS_NEW.version); set({ open: false }); },
}));

function atLeast(version: string, min: string): boolean {
  const a = version.split(".").map(Number), b = min.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
}

/** Pick a female voice if the system has one (Windows: Aria/Jenny/Zira; macOS: Samantha). */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  const prefer = [/aria/i, /jenny/i, /ava/i, /emma/i, /michelle/i, /samantha/i, /zira/i, /female/i, /hazel/i, /susan/i, /libby/i, /sonia/i];
  for (const p of prefer) {
    const v = voices.find((x) => p.test(x.name) && /natural|online|neural/i.test(x.name)) ?? voices.find((x) => p.test(x.name));
    if (v) return v;
  }
  return voices[0] ?? null;
}

export function WhatsNew() {
  const open = useWhatsNew((s) => s.open);
  const { data: system } = useSystem();

  // Auto-open once on the first launch of a version that has a tour.
  useEffect(() => {
    if (!system?.version) return;
    const seen = localStorage.getItem(SEEN_KEY);
    // Any version at or past the tour's (2.1.1 still shows the 2.1.0 tour to someone who skipped 2.1.0).
    if (atLeast(system.version, WHATS_NEW.version) && seen !== WHATS_NEW.version) {
      const t = setTimeout(() => useWhatsNew.getState().show(), 1500);
      return () => clearTimeout(t);
    }
  }, [system?.version]);

  return open ? <Tour /> : null;
}

function Tour() {
  const slides = WHATS_NEW.slides;
  const [i, setI] = useState(0);
  const [muted, setMuted] = useState(() => localStorage.getItem("chill.whatsNewMuted") === "1");
  const [talking, setTalking] = useState(false);
  const [word, setWord] = useState(-1);
  const [started, setStarted] = useState(false);
  const mouth = useRef<SVGEllipseElement>(null);
  const hide = useWhatsNew((s) => s.hide);
  const slide = slides[i];
  const last = i === slides.length - 1;
  const canSpeak = typeof speechSynthesis !== "undefined";

  // Speak the slide; move on when she finishes.
  useEffect(() => {
    if (!started) return;
    setWord(-1);
    let cancelled = false;
    const timers: number[] = [];
    const total = slide.say.split(/\s+/).length;
    const perWord = 330; // about how fast a person reads along
    // Read along without a voice (muted, no speech engine, or the engine failed).
    let fellBack = false;
    const silent = (fromWord = 0) => {
      if (fellBack) return;
      fellBack = true;
      setTalking(false);
      for (let w = fromWord; w < total; w++) timers.push(window.setTimeout(() => setWord(w), (w - fromWord) * perWord));
      timers.push(window.setTimeout(() => { if (!cancelled && !last) setI((n) => n + 1); }, (total - fromWord) * perWord + 1500));
    };
    if (muted || !canSpeak) {
      silent();
      return () => { cancelled = true; timers.forEach(clearTimeout); };
    }
    let spokenWords = 0;
    let began = 0;
    const speak = () => {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(slide.say);
      const v = pickVoice();
      if (v) u.voice = v;
      u.rate = 1.02;
      u.pitch = 1.08;
      u.onstart = () => { began = performance.now(); setTalking(true); };
      u.onboundary = (e) => {
        if (e.name !== "word") return;
        spokenWords = slide.say.slice(0, e.charIndex).split(/\s+/).filter(Boolean).length;
        setWord(spokenWords);
        mouth.current?.animate([{ ry: "1" }, { ry: "6" }, { ry: "2.5" }], { duration: 220, easing: "ease-out" });
      };
      u.onend = () => {
        if (cancelled || fellBack) return;
        // Ended far too soon for the text: the voice didn't really play. Finish by reading along.
        if (!began || performance.now() - began < total * 120) { silent(spokenWords); return; }
        setTalking(false);
        setWord(total);
        if (!last) timers.push(window.setTimeout(() => !cancelled && setI((n) => n + 1), 700));
      };
      u.onerror = () => { if (!cancelled) silent(spokenWords); };
      speechSynthesis.speak(u);
    };
    if (speechSynthesis.getVoices().length) speak();
    else speechSynthesis.addEventListener("voiceschanged", speak, { once: true });
    // Some engines never fire onstart (no audio device): fall back after a moment.
    timers.push(window.setTimeout(() => { if (!began && !cancelled && !fellBack) { cancelled = true; speechSynthesis.cancel(); cancelled = false; silent(); } }, 2500));
    return () => { cancelled = true; timers.forEach(clearTimeout); speechSynthesis.removeEventListener("voiceschanged", speak); speechSynthesis.cancel(); };
  }, [i, muted, started, slide, last, canSpeak]);

  useEffect(() => () => { if (canSpeak) speechSynthesis.cancel(); }, [canSpeak]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
      if (e.key === "ArrowRight" && !last) setI((n) => n + 1);
      if (e.key === "ArrowLeft" && i > 0) setI((n) => n - 1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [hide, last, i]);

  const toggleMute = () => {
    localStorage.setItem("chill.whatsNewMuted", muted ? "0" : "1");
    setMuted(!muted);
  };
  const words = slide.say.split(/\s+/);

  return (
    <div className="whatsNew" role="dialog" aria-modal="true" aria-label="What's new in ChillStation">
      <div className="wnCard">
        <div className={`wnScene art-${slide.art}`} key={i} aria-hidden="true"><SceneArt art={slide.art} rows={slide.rows} /></div>
        <div className="wnHost">
          <Nova talking={talking} mouth={mouth} />
          <div className="wnBubble">
            <span className="wnKicker">What's new · {i + 1}/{slides.length}</span>
            <h2 key={`t${i}`}>{slide.title}</h2>
            <p className="wnCaption" aria-live="polite">
              {words.map((w, n) => <span key={n} className={n <= word ? "said" : ""}>{w} </span>)}
            </p>
          </div>
        </div>
        {!started && (
          <div className="wnStart">
            <button className="btn primary big" type="button" autoFocus onClick={() => setStarted(true)}>
              <Icon name="play" />Play the tour
            </button>
            <button className="btn ghost" type="button" onClick={hide}>Skip</button>
          </div>
        )}
        <div className="wnBar">
          <div className="wnDots">{slides.map((_, n) => (
            <button key={n} type="button" aria-label={`Slide ${n + 1}`} aria-current={n === i} onClick={() => { setStarted(true); setI(n); }} />
          ))}</div>
          <div className="wnActions">
            {canSpeak && (
              <button className="iconBtn" type="button" aria-pressed={muted} aria-label={muted ? "Turn Nova's voice on" : "Mute Nova"}
                onClick={toggleMute}><Icon name={muted ? "mute" : "volume"} /></button>
            )}
            {last ? (
              <button className="btn primary" type="button" onClick={hide}>Let's go</button>
            ) : (
              <button className="btn" type="button" onClick={() => { setStarted(true); setI(i + 1); }}>Next<Icon name="chev-right" /></button>
            )}
            <button className="iconBtn" type="button" aria-label="Close" onClick={hide}><Icon name="close" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Nova: an illustrated host. Blinks, sways, and her mouth moves with each spoken word. */
function Nova({ talking, mouth }: { talking: boolean; mouth: React.RefObject<SVGEllipseElement | null> }) {
  return (
    <svg className={`nova ${talking ? "isTalking" : ""}`} viewBox="0 0 160 180" aria-hidden="true">
      <defs>
        <linearGradient id="novaHair" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff5fa2" /><stop offset="1" stopColor="#7a4dff" /></linearGradient>
        <linearGradient id="novaTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a2350" /><stop offset="1" stopColor="#120f24" /></linearGradient>
        <radialGradient id="novaGlow"><stop offset="0" stopColor="#ffb45e" stopOpacity=".55" /><stop offset="1" stopColor="#ffb45e" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="80" cy="86" r="78" fill="url(#novaGlow)" className="novaHalo" />
      <g className="novaBody">
        <path d="M22 180c4-34 28-52 58-52s54 18 58 52z" fill="url(#novaTop)" />
        <path d="M66 128h28l-4 14H70z" fill="#c98a6b" />
        <path d="M60 140l20 18 20-18" fill="none" stroke="#ffb45e" strokeWidth="3" strokeLinecap="round" />
        <g className="novaHead">
          <path d="M34 80c-4-40 18-62 46-62s52 22 46 62c-2 22 6 40 10 50-18 6-30-6-34-20H58c-4 14-16 26-34 20 4-10 12-28 10-50z" fill="url(#novaHair)" />
          <ellipse cx="80" cy="80" rx="31" ry="37" fill="#e0a487" />
          <path d="M48 66c8-22 28-30 52-22 8 3 12 10 13 20-14-12-36-14-65 2z" fill="url(#novaHair)" />
          <g className="novaEyes">
            <ellipse cx="67" cy="80" rx="4.2" ry="5" fill="#1b1430" />
            <ellipse cx="93" cy="80" rx="4.2" ry="5" fill="#1b1430" />
            <circle cx="68.5" cy="78.5" r="1.4" fill="#fff" />
            <circle cx="94.5" cy="78.5" r="1.4" fill="#fff" />
          </g>
          <path d="M60 70q7-4 13 0M87 70q7-4 13 0" fill="none" stroke="#5a3048" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="60" cy="93" rx="6" ry="3.5" fill="#ff7b8f" opacity=".35" />
          <ellipse cx="100" cy="93" rx="6" ry="3.5" fill="#ff7b8f" opacity=".35" />
          <ellipse ref={mouth} className="novaMouth" cx="80" cy="101" rx="7" ry="2" fill="#8a2d45" />
          <path d="M73 99q7 3 14 0" fill="none" stroke="#b5475f" strokeWidth="1.5" strokeLinecap="round" className="novaSmile" />
          <circle cx="47" cy="90" r="3" fill="#ffd34e" className="novaEarring" />
          <circle cx="113" cy="90" r="3" fill="#ffd34e" className="novaEarring" />
        </g>
        <path d="M44 62c-6 0-10 8-10 18v8M116 62c6 0 10 8 10 18v8" stroke="#1b1430" strokeWidth="6" fill="none" strokeLinecap="round" />
        <rect x="28" y="84" width="10" height="18" rx="5" fill="#1b1430" />
        <rect x="122" y="84" width="10" height="18" rx="5" fill="#1b1430" />
      </g>
    </svg>
  );
}

/** Motion graphics for each slide (pure CSS animation). */
function SceneArt({ art, rows }: { art: Slide["art"]; rows?: string[] }) {
  if (art === "hello") {
    return (
      <div className="wnHello">
        {Array.from({ length: 18 }, (_, n) => <span key={n} style={{ ["--n" as string]: n }} />)}
        <strong>{WHATS_NEW.version.split(".").slice(0, 2).join(".")}</strong>
      </div>
    );
  }
  if (art === "stage" || art === "show") {
    return (
      <div className="wnStage">
        <div className="wnSky" />
        {Array.from({ length: 6 }, (_, n) => <span key={n} className="wnBeam" style={{ ["--n" as string]: n }} />)}
        {art === "show" && Array.from({ length: 3 }, (_, n) => (
          <span key={`f${n}`} className="wnFirework" style={{ ["--n" as string]: n }}>
            {Array.from({ length: 12 }, (_, k) => <i key={k} style={{ ["--k" as string]: k }} />)}
          </span>
        ))}
        <div className="wnWall">{Array.from({ length: 16 }, (_, n) => <span key={n} style={{ ["--n" as string]: n }} />)}</div>
        <div className="wnDeck" />
        <div className="wnCrowd">{Array.from({ length: 22 }, (_, n) => <span key={n} style={{ ["--n" as string]: n }} />)}</div>
        {art === "show" && <div className="wnPads"><b>🔥</b><b>🎆</b><b>🎊</b><b>⟋</b></div>}
      </div>
    );
  }
  if (art === "album") {
    return (
      <div className="wnAlbum">
        <div className="wnCover"><span /><span /><span /></div>
        <div className="wnArrow" />
        <div className="wnLed"><div className="wnCover small"><span /><span /><span /></div></div>
        <div className="wnSwatches"><i /><i /><i /></div>
      </div>
    );
  }
  if (art === "sync") {
    return (
      <div className="wnSync">
        <div className="wnWave">{Array.from({ length: 48 }, (_, n) => <span key={n} style={{ ["--n" as string]: n, ["--h" as string]: n < 30 ? 0.25 + (n / 30) * 0.5 : 1 }} />)}</div>
        <div className="wnTicks">{Array.from({ length: 16 }, (_, n) => <i key={n} style={{ ["--n" as string]: n }} />)}</div>
        <div className="wnDropTag">DROP</div>
        <div className="wnCount"><b>4</b><b>3</b><b>2</b><b>1</b></div>
        <div className="wnHead" />
      </div>
    );
  }
  if (art === "pit") {
    return (
      <div className="wnStage wnPit">
        <div className="wnSky" />
        {Array.from({ length: 6 }, (_, n) => <span key={n} className="wnBeam" style={{ ["--n" as string]: n }} />)}
        <div className="wnWall">{Array.from({ length: 16 }, (_, n) => <span key={n} style={{ ["--n" as string]: n }} />)}</div>
        <div className="wnPitCrowd">{Array.from({ length: 9 }, (_, n) => <span key={n} style={{ ["--n" as string]: n }}><i /></span>)}</div>
      </div>
    );
  }
  if (art === "portal") {
    return (
      <div className="wnPortal">
        <div className="wnPlanet" />
        <div className="wnGiant"><i className="h" /><i className="b" /><i className="al" /><i className="ar" /></div>
        {Array.from({ length: 3 }, (_, n) => <span key={n} className="wnRing" style={{ ["--n" as string]: n }} />)}
        <div className="wnDeck" />
      </div>
    );
  }
  if (art === "lyrics") {
    return (
      <div className="wnLyrics">
        <div className="wnHolo"><span>I'm the highest in the room</span><em>(It's lit!)</em></div>
        <div className="wnFlames">{Array.from({ length: 4 }, (_, n) => <i key={n} style={{ ["--n" as string]: n }} />)}</div>
      </div>
    );
  }
  if (art === "shelf") {
    const tiles = ["JR", "CH", "HL", "DO", "LF", "TP", "JA", "SH", "MA"];
    return (
      <div className="wnShelf">
        {tiles.map((t, n) => <span key={t} style={{ ["--n" as string]: n }}>{t}<i>+</i></span>)}
      </div>
    );
  }
  return (
    <div className="wnTune">
      {(rows ?? ["Festival", "Colours", "Quality", "Photosafe"]).map((t, n) => (
        <div key={t} className="wnRow" style={{ ["--n" as string]: n }}><span>{t}</span><i /></div>
      ))}
    </div>
  );
}

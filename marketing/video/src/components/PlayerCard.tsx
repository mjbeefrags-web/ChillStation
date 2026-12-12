import { C, FONT_DISPLAY, FONT_BODY } from "../theme";
import { Cover } from "./Cover";
import { Waveform } from "./Waveform";
import { ALBUMS } from "../util";

type Props = {
  id: number;
  width: number;
  progress?: number; // 0..1
  accent?: string;
  title?: string;
};

// A crisp reconstruction of ChillStation's now-playing card — rendered as React
// so it stays razor-sharp at any size (no upscaled screenshot).
export const PlayerCard: React.FC<Props> = ({ id, width, progress = 0.42, accent = C.purple, title }) => {
  const pad = width * 0.07;
  const cover = width * 0.86;
  const album = ALBUMS[id];
  const songTitle = title ?? album.title.toUpperCase();

  return (
    <div
      style={{
        width,
        padding: pad,
        borderRadius: width * 0.08,
        background: "linear-gradient(160deg, rgba(22,20,40,0.92) 0%, rgba(10,9,20,0.95) 100%)",
        border: "1px solid rgba(255,255,255,0.1)",
        boxShadow: `0 40px 120px rgba(0,0,0,0.6), 0 0 90px rgba(122,59,255,0.28)`,
        backdropFilter: "blur(10px)",
        fontFamily: FONT_BODY,
      }}
    >
      <Cover id={id} size={cover} glow={accent} glowStrength={0.6} radius={width * 0.05} />
      <div style={{ marginTop: pad * 0.8, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: width * 0.085, color: C.white, letterSpacing: -0.5, lineHeight: 1.05, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {songTitle}
          </div>
          <div style={{ fontSize: width * 0.045, color: C.fog, marginTop: width * 0.012 }}>{album.artist}</div>
        </div>
        <div style={{ width: width * 0.12, height: width * 0.12, borderRadius: "50%", background: accent, display: "grid", placeItems: "center", boxShadow: `0 0 30px ${accent}`, flex: "none" }}>
          <div style={{ width: 0, height: 0, borderTop: `${width * 0.03}px solid transparent`, borderBottom: `${width * 0.03}px solid transparent`, borderLeft: `${width * 0.05}px solid #fff`, marginLeft: width * 0.012 }} />
        </div>
      </div>
      {/* progress */}
      <div style={{ marginTop: pad * 0.7, height: width * 0.012, borderRadius: 99, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
        <div style={{ width: `${progress * 100}%`, height: "100%", background: `linear-gradient(90deg, ${accent}, ${C.neon})`, boxShadow: `0 0 12px ${accent}` }} />
      </div>
      {/* mini spectrum */}
      <div style={{ marginTop: pad * 0.6, opacity: 0.9 }}>
        <Waveform width={width - pad * 2} height={width * 0.1} bars={40} color={accent} energy={0.8} />
      </div>
    </div>
  );
};

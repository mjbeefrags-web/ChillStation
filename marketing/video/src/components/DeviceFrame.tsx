import { Img, staticFile } from "remotion";
import { C } from "../theme";

type Props = {
  kind: "desktop" | "phone";
  src: string; // public path, e.g. "screens/home.jpg"
  width: number;
  accent?: string;
};

// A clean device mockup wrapping an authentic app screenshot.
export const DeviceFrame: React.FC<Props> = ({ kind, src, width, accent = C.purple }) => {
  if (kind === "phone") {
    const h = width * 2.05;
    return (
      <div
        style={{
          width,
          height: h,
          borderRadius: width * 0.14,
          background: "#0a0a14",
          padding: width * 0.03,
          border: "2px solid rgba(255,255,255,0.14)",
          boxShadow: `0 50px 120px rgba(0,0,0,0.65), 0 0 80px rgba(${rgb(accent)},0.3)`,
          flex: "none",
        }}
      >
        <div style={{ width: "100%", height: "100%", borderRadius: width * 0.11, overflow: "hidden", position: "relative", background: C.black }}>
          <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "left top" }} />
          <div style={{ position: "absolute", top: width * 0.04, left: "50%", transform: "translateX(-50%)", width: width * 0.3, height: width * 0.045, borderRadius: 99, background: "#000" }} />
        </div>
      </div>
    );
  }
  const h = width * 0.62;
  return (
    <div
      style={{
        width,
        borderRadius: width * 0.02,
        background: "#0b0b16",
        border: "1px solid rgba(255,255,255,0.14)",
        boxShadow: `0 50px 130px rgba(0,0,0,0.6), 0 0 90px rgba(${rgb(accent)},0.25)`,
        overflow: "hidden",
        flex: "none",
      }}
    >
      <div style={{ height: width * 0.03, background: "#15151f", display: "flex", alignItems: "center", gap: width * 0.008, paddingLeft: width * 0.015 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <div key={c} style={{ width: width * 0.01, height: width * 0.01, borderRadius: "50%", background: c }} />
        ))}
      </div>
      <Img src={staticFile(src)} style={{ width: "100%", height: h, objectFit: "cover", objectPosition: "left top", display: "block" }} />
    </div>
  );
};

const rgb = (c: string) => `${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)}`;

import { usePlayer } from "../player/store";
import { alive, useVibe, VIBES, type Motion } from "../player/vibe";
import { openMenu } from "./ui";

/** The room behind the app: light in the album's colours that breathes, kicks and sways with the song. */
export function Aura() {
  return (
    <div className="ambient aura" aria-hidden="true" ref={alive}>
      <div className="ambientGlow" />
      <span className="blob blobA" />
      <span className="blob blobB" />
      <span className="blob blobC" />
      <span className="floor" />
    </div>
  );
}

const MOTIONS: { value: Motion; label: string; hint: string }[] = [
  { value: "alive", label: "Alive", hint: "Moves with the beat" },
  { value: "calm", label: "Calm", hint: "Slow breathing only" },
  { value: "off", label: "Off", hint: "Still" },
];

export function motionMenu() {
  const { motion, setMotion } = useVibe.getState();
  return [
    { label: "Motion", heading: true },
    ...MOTIONS.map((m) => ({
      label: m.label, hint: m.hint, icon: m.value === motion ? "check" : undefined, onSelect: () => setMotion(m.value),
    })),
  ];
}

/** "Groove · 96 BPM": what the room thinks the song is doing. Opens the motion setting. */
export function VibeChip() {
  const playing = usePlayer((s) => s.playing);
  const { vibe, bpm, live, motion } = useVibe();
  if (!playing || motion === "off") return null;
  const { label, feel } = VIBES[vibe];
  const text = live ? `${label}${bpm ? ` · ${bpm} BPM` : ""}` : motion === "calm" ? "Calm" : "Breathing";
  const title = live
    ? `The room is moving to the song: ${feel}${bpm ? `, about ${bpm} beats a minute` : ""}. Click to change motion.`
    : "The room breathes with the music. Click to change motion.";
  return (
    <button type="button" className="vibeChip" data-live={live || undefined} ref={alive} title={title}
      aria-label={`Motion: ${text}. Change motion`} onClick={(e) => openMenu(motionMenu(), e.currentTarget)}>
      <span className="vibeDot" aria-hidden="true" />
      <span className="vibeLabel">{text}</span>
    </button>
  );
}

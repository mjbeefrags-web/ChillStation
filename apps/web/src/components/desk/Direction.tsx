/** The creative direction of one song, as choices. Changes play straight away; saving keeps them. */
import { ACTS } from "../../show/acts";
import { CONCEPT } from "../../show/concepts";
import { CONCEPTS, type ConceptId, FX, LIVE_LOOKS, SCREENS, SKIES, type Treatment } from "../../show/plan";
import { Icon } from "../Icon";

const LIGHT = { hard: "Hard and fast", silk: "Silk", cage: "Cage", backlit: "Backlit", search: "Searchlights", fire: "Fire" };
const CAMERA = { broadcast: "Broadcast", handheld: "Handheld", fans: "From the crowd", cinema: "Cinema", surveillance: "Surveillance" };
const DANCE = { rage: "Rage", ritual: "Ritual", glide: "Glide", machine: "Machine", float: "Float", none: "Nobody" };
const same = (list: readonly string[]) => Object.fromEntries(list.map((x) => [x, x[0].toUpperCase() + x.slice(1)]));
const SKY = { ...same(SKIES), hole: "Black hole", dawn: "Dawn", empty: "Nothing" };
const SCREEN = { ...same(SCREENS), hole: "Black hole", live: "Live camera", cover: "Album cover" };
const PICTURE = { ...same(FX), none: "None", vhs: "VHS", kaleido: "Kaleidoscope", blackhole: "Black hole" };
const LIVE = { ...same(LIVE_LOOKS), vhs: "VHS" };

function Pick({ label, value, of, onChange }: { label: string; value: string; of: Record<string, string>; onChange(v: string): void }) {
  return (
    <label className="deskField"><span>{label}</span>
      <span className="select"><select value={value} onChange={(e) => onChange(e.target.value)}>{Object.entries(of).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><Icon name="chev-down" /></span>
    </label>
  );
}

export function Direction({ t, act, onChange, onAct }: { t: Treatment; act: number; onChange(t: Treatment): void; onAct(n: number): void }) {
  const set = (p: Partial<Treatment>) => onChange({ ...t, ...p, by: "hand" });
  const swap = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x));
  const idea = (i: number, v: string) => {
    const list: (ConceptId | "")[] = [t.concepts[0], t.concepts[1] ?? "", t.concepts[2] ?? ""];
    list[i] = v as ConceptId | "";
    const next = [...new Set(list.filter((x): x is ConceptId => x !== ""))];
    if (next.length) set({ concepts: next });
  };
  const ideas = Object.fromEntries(CONCEPTS.map((c) => [c, CONCEPT[c].name]));
  return (
    <div className="deskDirection">
      <label className="deskField wide"><span>World</span><input value={t.universe} maxLength={80} onChange={(e) => set({ universe: e.target.value || " " })} /></label>
      <label className="deskField wide"><span>What this show says</span><input value={t.logline} maxLength={400} onChange={(e) => set({ logline: e.target.value || " " })} /></label>
      <fieldset className="deskField"><legend>Colours</legend>
        <span className="deskColours">{["Main light", "Accent", "Highlight"].map((n, i) => <input key={n} type="color" aria-label={n} title={n} value={t.palette[i]} onChange={(e) => set({ palette: swap(t.palette, i, e.target.value) as Treatment["palette"] })} />)}</span>
      </fieldset>
      <Pick label="Sky" value={t.sky} of={SKY} onChange={(v) => set({ sky: v as Treatment["sky"] })} />
      <Pick label="Screens in the verses" value={t.screens[0]} of={SCREEN} onChange={(v) => set({ screens: swap(t.screens, 0, v as never) as Treatment["screens"] })} />
      <Pick label="Screens at the peaks" value={t.screens[1]} of={SCREEN} onChange={(v) => set({ screens: swap(t.screens, 1, v as never) as Treatment["screens"] })} />
      <Pick label="Screens in the quiet" value={t.screens[2]} of={SCREEN} onChange={(v) => set({ screens: swap(t.screens, 2, v as never) as Treatment["screens"] })} />
      <Pick label="Live camera look" value={t.live} of={LIVE} onChange={(v) => set({ live: v as Treatment["live"] })} />
      <Pick label="Lighting" value={t.light} of={LIGHT} onChange={(v) => set({ light: v as Treatment["light"] })} />
      <Pick label="Camera style" value={t.camera} of={CAMERA} onChange={(v) => set({ camera: v as Treatment["camera"] })} />
      <Pick label="Dancers" value={t.dance} of={DANCE} onChange={(v) => set({ dance: v as Treatment["dance"] })} />
      <Pick label="Picture effect" value={t.fx} of={PICTURE} onChange={(v) => set({ fx: v as Treatment["fx"] })} />
      <Pick label="First big idea" value={t.concepts[0]} of={ideas} onChange={(v) => idea(0, v)} />
      <Pick label="Second" value={t.concepts[1] ?? ""} of={{ "": "None", ...ideas }} onChange={(v) => idea(1, v)} />
      <Pick label="Third" value={t.concepts[2] ?? ""} of={{ "": "None", ...ideas }} onChange={(v) => idea(2, v)} />
      <Pick label="Act" value={String(act)} of={Object.fromEntries(ACTS.map((a) => [a.n, `${a.n}. ${a.name}`]))} onChange={(v) => onAct(Number(v))} />
      <label className="deskField"><span>Energy, {(t.energy ?? 7).toFixed(1)}</span><input type="range" min={1} max={10} step={0.2} value={t.energy ?? 7} onChange={(e) => set({ energy: Number(e.target.value) })} /></label>
    </div>
  );
}

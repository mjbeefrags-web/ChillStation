/** The ten big ideas: what each one does to the festival, why it exists, and what has to stay out of its way. */
import type { ConceptId, ShotId, SkyId } from "./plan";

export interface Concept {
  name: string;
  /** What you see. */
  does: string;
  /** Why it earns a drop. */
  why: string;
  sky: SkyId | null;
  /** The camera it was designed for. */
  shot: ShotId;
  /** Fire would spoil it. */
  noFire?: boolean;
  bars: number;
}

export const CONCEPT: Record<ConceptId, Concept> = {
  portal: { name: "Portal", does: "The back screen opens into an endless tunnel, the ring over the crowd becomes a black hole and the whole field goes through it.", why: "The drop changes the world, so the room should change with it.", sky: "hole", shot: "foh", bars: 12 },
  earthquake: { name: "Earthquake", does: "Glowing cracks run out from the stage through the crowd, the towers rock on their feet and every kick lifts dust off the floor.", why: "The low end is the event. Make the ground carry it.", sky: null, shot: "pit", bars: 12 },
  ascension: { name: "Ascension", does: "The performer's platform climbs, the dancers leave the floor and slabs of the stage rise after them.", why: "The melody lifts, so the picture lifts with it instead of hitting harder.", sky: "stars", shot: "rail", noFire: true, bars: 16 },
  void: { name: "Void", does: "Every lamp dies but one. The sky empties, the screens go black and there is a single figure in a single beam.", why: "Taking everything away is louder than adding one more thing.", sky: "empty", shot: "long", noFire: true, bars: 8 },
  ritual: { name: "Ritual", does: "A ring of fire lights round the island, the dancers circle it and everything else is only the glow.", why: "The rhythm repeats, so the movement repeats until it feels like a ceremony.", sky: "ember", shot: "orbit", bars: 16 },
  collapse: { name: "Collapse", does: "The screens crack into panels and fall away, the towers lean in and the picture breaks up.", why: "The song falls apart here on purpose. So does the stage.", sky: "storm", shot: "truss", bars: 12 },
  rebirth: { name: "Rebirth", does: "A star goes up over the stage in violet and white, its shell rolls over the crowd and the sky it leaves is morning.", why: "After this much dark, the biggest thing left to show is light.", sky: "nebula", shot: "wide", bars: 16 },
  infinite: { name: "Infinite crowd", does: "The field has no end: the crowd is overhead too, upside down, jumping back at you, with lights to the horizon.", why: "Everyone shouts this part. Show them how many they are.", sky: "stars", shot: "behind", bars: 12 },
  giant: { name: "Giant", does: "The back screen splits like doors and somebody forty metres tall is standing behind the stage, moving when the performer moves.", why: "The voice is bigger than a person here, so the person is too.", sky: null, shot: "wide", bars: 16 },
  afterworld: { name: "Afterworld", does: "The floor becomes still water with a galaxy under it, the noise drops away and slabs of stage hang in the air.", why: "The song has left the building. Follow it.", sky: "galaxy", shot: "drone", noFire: true, bars: 16 },
};

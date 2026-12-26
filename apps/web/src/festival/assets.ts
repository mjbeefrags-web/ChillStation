/**
 * What Blender made (art/festival in the repository): the people, their moves, and the stage. Two small
 * files, each a line of JSON saying what is where, then the numbers. Reading them is pure; no three.js.
 */
import peopleUrl from "./assets/people.pack?url";
import stageUrl from "./assets/stage.pack?url";
import summitUrl from "./assets/summit.pack?url";
import type { SetId } from "./sets";

export interface Clip { /** First row in the table of poses. */ row: number; frames: number; beats: number; /** Played through once, not looped. */ once: boolean; /** Metres of ground one loop covers. */ travel: number }
export interface Shape { position: Int16Array; normal: Int8Array; bone: Uint8Array; weight: Uint8Array; paint: Uint8Array; index: Uint16Array }
export interface People {
  /** Frames to a beat. */ step: number; scale: number; shift: number; bones: string[]; rows: number;
  meshes: Record<string, Shape>; moves: Record<string, Clip>; /** Per row, per bone: a turn, then a shift. */ poses: Int16Array;
  /** Where a point of the resting body is in one pose. */
  point(row: number, bone: string, p: readonly number[]): [number, number, number];
  bone(row: number, bone: string): { at: number[] };
}
export interface StageShape { scale: number; position: Int16Array; normal: Int8Array; paint: Uint8Array; index: Uint32Array }

function open(file: ArrayBuffer): { head: Record<string, unknown>; at: number } {
  const v = new DataView(file);
  if (v.getUint32(0) !== 0x46455354) throw new Error("That isn't a festival file."); // "FEST"
  const n = v.getUint32(4, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, n))) as Record<string, unknown>, at: 8 + n };
}

export function readPeople(file: ArrayBuffer): People {
  const { head, at } = open(file), h = head as unknown as Omit<People, "meshes" | "poses"> & { poses: number; meshes: Record<string, { vertices: number; indices: number } & Record<keyof Shape, number>> };
  const poses = new Int16Array(file, at + h.poses, h.rows * h.bones.length * 8), meshes: Record<string, Shape> = {};
  for (const [name, m] of Object.entries(h.meshes)) meshes[name] = {
    position: new Int16Array(file, at + m.position, m.vertices * 4), normal: new Int8Array(file, at + m.normal, m.vertices * 4), bone: new Uint8Array(file, at + m.bone, m.vertices * 4),
    weight: new Uint8Array(file, at + m.weight, m.vertices * 4), paint: new Uint8Array(file, at + m.paint, m.vertices * 4), index: new Uint16Array(file, at + m.index, m.indices),
  };
  const cell = (row: number, bone: string) => (row * h.bones.length + h.bones.indexOf(bone)) * 8;
  const bone = (row: number, b: string) => ({ at: [...poses.subarray(cell(row, b), cell(row, b) + 8)].map((v, i) => (v / 32767) * (i > 3 ? h.shift : 1)) });
  return { ...h, poses, meshes, bone, point(row, b, [x, y, z]) {
    const [qx, qy, qz, qw, sx, sy, sz] = bone(Math.round(row), b).at, tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    return [x + qw * tx + qy * tz - qz * ty + sx, y + qw * ty + qz * tx - qx * tz + sy, z + qw * tz + qx * ty - qy * tx + sz];
  } };
}

export function readStage(file: ArrayBuffer): StageShape {
  const { head, at } = open(file), h = head as unknown as { scale: number; vertices: number; indices: number; position: number; normal: number; paint: number; index: number };
  return { scale: h.scale, position: new Int16Array(file, at + h.position, h.vertices * 4), normal: new Int8Array(file, at + h.normal, h.vertices * 4), paint: new Uint8Array(file, at + h.paint, h.vertices * 4), index: new Uint32Array(file, at + h.index, h.indices) };
}

/** Which row of the table a move is on at this beat (between two rows: a bit of each). For a move played once, `u` is how far through it is. */
export function rowAt(m: Clip, beat: number, u?: number): number {
  if (m.once) return m.row + Math.max(0, Math.min(1, u ?? 0)) * (m.frames - 1);
  const f = (beat * m.frames) / m.beats % m.frames;
  return m.row + (f < 0 ? f + m.frames : f);
}

async function get(url: string): Promise<ArrayBuffer> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return unpack(await r.arrayBuffer()); }
/** The files are gzipped. A server that says so has already had them unzipped by the browser, so look before unzipping. */
export async function unpack(file: ArrayBuffer): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(file, 0, 2);
  return a === 0x1f && b === 0x8b ? new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : file;
}
const STAGES: Record<SetId, string> = { ribcage: stageUrl, summit: summitUrl };
let people: Promise<People> | null = null; const stages: Partial<Record<SetId, Promise<StageShape>>> = {};
/** Loaded once, shared by every festival on the page. A failed load is tried again next time. */
export const loadPeople = (): Promise<People> => (people ??= get(peopleUrl).then(readPeople).catch((e: unknown) => { people = null; throw e; }));
export const loadStage = (id: SetId = "ribcage"): Promise<StageShape> => (stages[id] ??= get(STAGES[id]).then(readStage).catch((e: unknown) => { delete stages[id]; throw e; }));

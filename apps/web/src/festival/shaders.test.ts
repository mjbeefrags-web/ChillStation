import { describe, expect, it } from "vitest";

const files = import.meta.glob("./*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** The first argument of every GLSL `pow(` in a source file. */
function bases(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?<![\w.])pow\(/g)) {
    let depth = 0, i = m.index! + m[0].length;
    const from = i;
    for (; i < src.length; i++) { const c = src[i]; if (c === "(") depth++; else if (c === ")") depth--; else if (c === "," && depth === 0) break; }
    out.push(src.slice(from, i).trim());
  }
  return out;
}
const guarded = (a: string) => { // abs(...) or max(...) wrapped round the whole thing
  if (!/^(abs|max)\(/.test(a)) return false;
  let depth = 0;
  for (let i = 3; i < a.length; i++) { if (a[i] === "(") depth++; else if (a[i] === ")" && --depth === 0) return i === a.length - 1; }
  return false;
};

describe("shaders", () => {
  it("never raise a number that could be below zero to a power: one bad pixel turns half the picture black", () => {
    const bad = Object.entries(files).filter(([f]) => !f.includes(".test.")).flatMap(([f, src]) => bases(src).filter((b) => !guarded(b)).map((b) => `${f}: pow(${b}`));
    expect(bad).toEqual([]);
  });
});

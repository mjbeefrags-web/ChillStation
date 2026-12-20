/** Runs the song analysis off the main thread, so playback and the show never stutter. */
import { analyze } from "./analyze";

(self as unknown as { onmessage: (e: MessageEvent<{ id: number; pcm: Float32Array }>) => void }).onmessage = (e: MessageEvent<{ id: number; pcm: Float32Array }>) => {
  const { id, pcm } = e.data;
  try {
    (self as unknown as Worker).postMessage({ id, script: analyze(pcm) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};

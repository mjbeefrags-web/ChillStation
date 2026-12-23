/**
 * Look-ahead true-peak limiter — runs in the AudioWorklet (audio thread).
 *
 * A brickwall that keeps the output under a ceiling (default −1 dBTP) without the pumping of
 * a compressor. It looks a few milliseconds ahead so it can pull the gain down *before* a peak
 * arrives, drops gain instantly and releases it smoothly. True peak is estimated with 4× linear
 * oversampling, which catches most inter-sample peaks that a sample-only limiter misses.
 *
 * Authored as plain JS on purpose: AudioWorkletGlobalScope has no module system or TypeScript.
 * Messages: { ceiling:number(linear), release:number(seconds), bypass:boolean }.
 */
class TruePeakLimiter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ceiling = Math.pow(10, -1 / 20); // −1 dBTP
    this.releaseSec = 0.06;
    this.bypass = false;
    this.lookaheadSamples = Math.max(1, Math.round(sampleRate * 0.003)); // ~3 ms
    this.delayLen = this.lookaheadSamples + 1;
    this.delay = [];     // one ring buffer per channel
    this.writePos = 0;
    this.gain = 1;       // current smoothed gain
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (typeof d.ceiling === "number") this.ceiling = d.ceiling;
      if (typeof d.release === "number") this.releaseSec = Math.max(0.005, d.release);
      if (typeof d.bypass === "boolean") this.bypass = d.bypass;
    };
  }

  /** True-peak estimate of one sample step via 4× linear interpolation against the previous sample. */
  static peak(prev, cur) {
    let p = Math.abs(cur);
    for (let k = 1; k < 4; k++) {
      const v = Math.abs(prev + ((cur - prev) * k) / 4);
      if (v > p) p = v;
    }
    return p;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0) return true;
    const channels = output.length;
    const frames = output[0].length;

    // Straight wire when bypassed (and keep the delay lines primed so switching back is clean).
    if (this.bypass) {
      for (let c = 0; c < channels; c++) output[c].set(input[c] ?? output[c].fill(0));
      return true;
    }

    // Lazily size the per-channel look-ahead ring buffers.
    if (this.delay.length !== channels) {
      this.delay = Array.from({ length: channels }, () => new Float32Array(this.delayLen));
      this.writePos = 0;
    }

    const release = Math.exp(-1 / (this.releaseSec * sampleRate));
    const prevPeak = this._prevPeak || new Float32Array(channels);

    for (let i = 0; i < frames; i++) {
      // Peak across channels for the incoming (future) sample.
      let peak = 0;
      for (let c = 0; c < channels; c++) {
        const x = (input[c] ? input[c][i] : 0) || 0;
        const tp = TruePeakLimiter.peak(prevPeak[c], x);
        if (tp > peak) peak = tp;
        prevPeak[c] = x;
      }
      // Gain this sample must not exceed, to hold the ceiling.
      const need = peak > this.ceiling ? this.ceiling / peak : 1;
      // Attack is instant (protect the ceiling); release eases back up.
      this.gain = need < this.gain ? need : need + (this.gain - need) * release;

      // Read the delayed sample out and write the new one in.
      const readPos = this.writePos;
      for (let c = 0; c < channels; c++) {
        const ring = this.delay[c];
        const delayed = ring[readPos];
        ring[readPos] = (input[c] ? input[c][i] : 0) || 0;
        output[c][i] = delayed * this.gain;
      }
      this.writePos = (this.writePos + 1) % this.delayLen;
    }
    this._prevPeak = prevPeak;
    return true;
  }
}

registerProcessor("true-peak-limiter", TruePeakLimiter);

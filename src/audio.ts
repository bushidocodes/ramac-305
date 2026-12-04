/**
 * A small synthesized bed: line hum, a servo hiss while the arm moves,
 * and a detent click. Off until the visitor asks for it.
 */
export interface MachineAudio {
  setEnabled(on: boolean): void;
  setPhase(phase: string): void;
  readonly enabled: boolean;
}

export function createAudio(): MachineAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let enabled = false;
  let last = "";

  function ensure(): AudioContext {
    if (ctx && master) return ctx;
    const audio = new AudioContext();
    const gain = audio.createGain();
    gain.gain.value = 0;
    gain.connect(audio.destination);
    const hum = audio.createOscillator();
    hum.type = "sine";
    hum.frequency.value = 60;
    const humGain = audio.createGain();
    humGain.gain.value = 0.35;
    hum.connect(humGain);
    humGain.connect(gain);
    const over = audio.createOscillator();
    over.type = "triangle";
    over.frequency.value = 120;
    const overGain = audio.createGain();
    overGain.gain.value = 0.08;
    over.connect(overGain);
    overGain.connect(gain);
    hum.start();
    over.start();
    ctx = audio;
    master = gain;
    return audio;
  }

  function noiseBurst(freq: number, dur: number, level: number): void {
    if (!ctx || !master) return;
    const frames = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = level;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
  }

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(on: boolean) {
      enabled = on;
      const audio = ensure();
      void audio.resume();
      master?.gain.setTargetAtTime(on ? 0.04 : 0, audio.currentTime, 0.04);
    },
    setPhase(phase: string) {
      if (!enabled || !ctx || phase === last) return;
      if (phase === "retract" || phase === "vertical" || phase === "radial") noiseBurst(420, 0.18, 0.35);
      if (phase === "settle") noiseBurst(180, 0.07, 0.6);
      if (phase === "transfer") noiseBurst(900, 0.05, 0.25);
      last = phase;
    },
  };
}

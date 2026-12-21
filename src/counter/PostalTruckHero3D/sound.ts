/**
 * sound.ts — very quiet, fully synthesised soundscape (Web Audio, no audio files).
 * Starts silent; call setEnabled(true) from a user gesture (browsers require it).
 */
export interface AudioState {
  /** 0..1 how fast the truck is moving (0 parked). */
  truck: number;
  /** Truck x on the road, roughly -30..30 (used for stereo pan). */
  truckX: number;
  /** Truck is in view (idle engine only then). */
  truckVisible: boolean;
  /** 0..1 motorbike speed; bikeX for pan. */
  bike: number;
  bikeX: number;
  bikeVisible: boolean;
  /** 1 while the side door slides. */
  door: number;
  /** Monotonic count of parcel landings / entries (a soft thud on each increase). */
  thuds: number;
}

export interface Soundscape {
  setEnabled(on: boolean): void;
  readonly enabled: boolean;
  tick(s: AudioState): void;
  blip(): void;
  dispose(): void;
}

export function createSoundscape(volume = 0.5): Soundscape {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let engine: { gain: GainNode; osc: OscillatorNode[]; pan: StereoPannerNode; filter: BiquadFilterNode };
  let bike: { gain: GainNode; osc: OscillatorNode; pan: StereoPannerNode; filter: BiquadFilterNode };
  let belt: GainNode;
  let door: GainNode;
  let noise: AudioBuffer;
  let enabled = false;
  let lastThuds = -1;

  const init = () => {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // shared noise buffer
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); // brownish
      d[i] = b * 3;
    }
    const loopNoise = () => {
      const src = ctx!.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.start();
      return src;
    };

    // engine: two low saws through a low-pass
    const eg = ctx.createGain();
    eg.gain.value = 0;
    const ef = ctx.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = 180;
    const ep = ctx.createStereoPanner();
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = 36;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = 54.5;
    o1.connect(ef);
    o2.connect(ef);
    ef.connect(eg).connect(ep).connect(master);
    o1.start();
    o2.start();
    engine = { gain: eg, osc: [o1, o2], pan: ep, filter: ef };

    // motorbike: buzzy square, higher
    const bg = ctx.createGain();
    bg.gain.value = 0;
    const bf = ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.value = 520;
    const bp = ctx.createStereoPanner();
    const bo = ctx.createOscillator();
    bo.type = 'square';
    bo.frequency.value = 70;
    bo.connect(bf).connect(bg).connect(bp).connect(master);
    bo.start();
    bike = { gain: bg, osc: bo, pan: bp, filter: bf };

    // conveyor: a faint band-passed rumble, always on
    belt = ctx.createGain();
    belt.gain.value = 0.012;
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 160;
    bpf.Q.value = 0.8;
    loopNoise().connect(bpf).connect(belt).connect(master);

    // door slide: high-passed noise, gated
    door = ctx.createGain();
    door.gain.value = 0;
    const dhf = ctx.createBiquadFilter();
    dhf.type = 'bandpass';
    dhf.frequency.value = 900;
    dhf.Q.value = 0.6;
    loopNoise().connect(dhf).connect(door).connect(master);
  };

  const thud = () => {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.2);
  };

  const ramp = (p: AudioParam, v: number, k = 0.12) => ctx && p.setTargetAtTime(v, ctx.currentTime, k);
  const clampPan = (x: number) => Math.max(-0.8, Math.min(0.8, x / 18));

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(on) {
      enabled = on;
      if (on && !ctx) init();
      if (!ctx) return;
      if (on && ctx.state === 'suspended') ctx.resume();
      ramp(master.gain, on ? volume : 0, 0.25);
    },
    tick(s) {
      if (!ctx || !enabled) return;
      // engine: idle when parked in view, louder and higher when moving
      const idle = s.truckVisible ? 0.02 : 0;
      ramp(engine.gain.gain, idle + 0.06 * s.truck);
      engine.osc[0].frequency.setTargetAtTime(36 + 38 * s.truck, ctx.currentTime, 0.2);
      engine.osc[1].frequency.setTargetAtTime(54.5 + 57 * s.truck, ctx.currentTime, 0.2);
      ramp(engine.filter.frequency, 180 + 260 * s.truck);
      ramp(engine.pan.pan, clampPan(s.truckX), 0.2);
      // bike
      ramp(bike.gain.gain, s.bikeVisible ? 0.006 + 0.022 * s.bike : 0);
      bike.osc.frequency.setTargetAtTime(62 + 90 * s.bike, ctx.currentTime, 0.15);
      ramp(bike.pan.pan, clampPan(s.bikeX), 0.2);
      // door
      ramp(door.gain, 0.05 * s.door, 0.06);
      // thuds
      if (lastThuds >= 0 && s.thuds > lastThuds) thud();
      lastThuds = s.thuds;
    },
    blip() {
      if (!ctx || !enabled) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(880, t);
      o.frequency.exponentialRampToValueAtTime(1320, t + 0.07);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.16);
    },
    dispose() {
      ctx?.close();
      ctx = null;
    },
  };
}

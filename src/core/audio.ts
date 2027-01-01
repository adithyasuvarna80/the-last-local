// Audio: procedurally synthesised ambience + one-shots routed through Howler's master gain,
// so Howler owns global volume/unlock and you can mix in real recorded Howl() files
// (see AudioEngine.playFile and public/audio/README.md) without touching the rest of the game.
import { Howl, Howler } from 'howler';
import { settings } from './state';
import { rng } from '../world/util';

export type AmbienceMode = 'none' | 'train' | 'outdoor' | 'building' | 'silence' | 'dawn';

interface AmbienceLayer {
  stop(fade: number): void;
  update?(dt: number): void;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private scareSilent = false;
  private screamBuffer: AudioBuffer | null = null;
  private screamSource: AudioBufferSourceNode | null = null;
  private screamLoading: Promise<void> | null = null;
  setScareSilence(silent: boolean): void {
    this.scareSilent = silent;
    if (this.ctx && this.out instanceof GainNode) {
      this.out.gain.cancelScheduledValues(this.ctx.currentTime);
      this.out.gain.setTargetAtTime(silent ? 0 : 1, this.ctx.currentTime, silent ? .015 : .15);
    }
    if (silent) { this.stopSteps(); this.distantSteps?.stop(); }
  }
  stopWatchmanScare(): void { this.screamSource?.stop(); this.screamSource = null; }
  /** Pre-rendered vocal shriek: irregular glottal pulses, breath and scream formants. */
  private prepareScream(): Promise<void> {
    return this.screamLoading ??= (async () => {
      const rate = 44100, length = Math.ceil(rate * 1.4);
      const offline = new OfflineAudioContext(1, length, rate);
      const raw = offline.createBuffer(1, length, rate), data = raw.getChannelData(0);
      const random = rng(817); let phase = 0;
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        phase += (330 + 170 * Math.exp(-t * 2) + 45 * Math.sin(t * 47) + 20 * (random() - .5)) / rate;
        const envelope = Math.min(1, t / .012) * Math.min(1, (1.4 - t) / .16);
        data[i] = ((2 * (phase % 1) - 1) * .65 + (random() * 2 - 1) * .35) * envelope;
      }
      const source = offline.createBufferSource(); source.buffer = raw;
      for (const [frequency, q, level] of [[850, 5, .6], [1650, 7, .35], [2850, 9, .2]]) {
        const filter = offline.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = frequency; filter.Q.value = q;
        const gain = offline.createGain(); gain.gain.value = level;
        source.connect(filter); filter.connect(gain); gain.connect(offline.destination);
      }
      source.start(); this.screamBuffer = await offline.startRendering();
      const samples = this.screamBuffer.getChannelData(0); let peak = .001;
      for (const value of samples) peak = Math.max(peak, Math.abs(value));
      for (let i = 0; i < samples.length; i++) samples[i] *= .8 / peak;
    })();
  }

  private ambience: { mode: AmbienceMode; layers: AmbienceLayer[]; gain: GainNode } | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private brownBuf: AudioBuffer | null = null;
  private listenerYaw = 0;
  private listener = { x: 0, y: 0, z: 0 };
  private upperFloor = false;
  private edgeSilent = false;
  private upperTimer = 2;
  private upperWind: { src: AudioBufferSourceNode; filter: BiquadFilterNode; g: GainNode } | null = null;
  private upperDrone: { src: AudioBufferSourceNode; filter: BiquadFilterNode; g: GainNode } | null = null;
  private upperPan: StereoPannerNode | null = null;
  setUpperFloor(active: boolean, edge: boolean): void {
    if (edge !== this.edgeSilent) {
      this.edgeSilent=edge;
      Howler.volume(edge ? 0 : settings.volume);
      if(edge) { this.distantSteps?.stop(); this.stopSteps(); }
    }
    if(active !== this.upperFloor) {
      this.upperFloor=active; this.upperTimer=2;
      if(!active) {
        this.upperWind?.src.stop(); this.upperDrone?.src.stop(); this.upperPan?.disconnect();
        this.upperWind=null; this.upperDrone=null; this.upperPan=null;
      }
    }
    if(active && !this.upperWind && this.ctx && this.out && this.brownBuf && this.noiseBuf) {
      this.upperPan=this.ctx.createStereoPanner(); this.upperPan.connect(this.out);
      this.upperWind=this.loopSource(this.noiseBuf,this.upperPan,'bandpass',420,1.2,0);
      // Non-tonal structural rumble, not a musical cue.
      this.upperDrone=this.loopSource(this.brownBuf,this.upperPan,'lowpass',75,.8,.11);
    }
    if(this.upperWind && this.upperPan && this.ctx) {
      const s=this.spatial(8,13,3);
      this.upperPan.pan.setTargetAtTime(s.pan,this.ctx.currentTime,.3);
      this.upperWind.g.gain.setTargetAtTime(.12*s.gain,this.ctx.currentTime,2.5);
    }
  }
  private groundFloor = false;
  private groundMix: 'build' | 'silence' | 'calm' = 'build';
  private groundRandom = rng(51);
  private groundTimer = 3;
  private distantSteps: Howl | null = null;

  setGroundFloor(active: boolean): void {
    if (active === this.groundFloor) return;
    this.groundFloor = active;
    this.groundTimer = 3;
    if (!active) this.distantSteps?.stop();
    this.applyGroundMix();
  }

  setGroundMix(mix: 'build' | 'silence' | 'calm'): void {
    this.groundMix = mix;
    this.groundTimer = mix === 'calm' ? 12 : 3;
    if (mix === 'silence') this.distantSteps?.stop();
    this.applyGroundMix();
  }

  private applyGroundMix(): void {
    if (!this.ctx || this.ambience?.mode !== 'building') return;
    const gain = this.ambience.gain.gain;
    const level = !this.groundFloor ? 1 : this.groundMix === 'silence' ? 0 : this.groundMix === 'calm' ? 0.18 : 0.38;
    gain.cancelScheduledValues(this.ctx.currentTime);
    gain.setValueAtTime(gain.value, this.ctx.currentTime);
    gain.linearRampToValueAtTime(level, this.ctx.currentTime + (level === 0 ? 0.12 : 1.5));
  }

  setListenerPosition(x: number, y: number, z: number): void {
    this.listener.x = x; this.listener.y = y; this.listener.z = z;
  }

  private spatial(x: number, y: number, z: number): { pan: number; gain: number } {
    const dx = x - this.listener.x, dy = y - this.listener.y, dz = z - this.listener.z;
    return { pan: this.panFor(dx, dz), gain: 1 / (1 + Math.hypot(dx, dy, dz) * 0.12) };
  }

  knockAt(x: number, y: number, z: number, volume = 0.22): void {
    const s = this.spatial(x, y, z);
    this.knock(volume * s.gain, s.pan);
  }

  footstepAt(x: number, y: number, z: number): void {
    this.distantSteps ??= new Howl({
      src: [`${import.meta.env.BASE_URL}audio/freesound_community-loud-footsteps-62038.mp3`],
      volume: 0.12, sprite: { step: [1040, 300] },
    });
    if (this.scareSilent) return;
    const s = this.spatial(x, y, z);
    const id = this.distantSteps.play('step');
    this.distantSteps.volume(0.12 * s.gain, id);
    this.distantSteps.stereo(s.pan, id);
  }
  private randomTimer = 2;
  private tickActive = false;
  private tickTimer = 0;
  private heartRate = 0;
  private heartTimer = 0;
  private files = new Map<string, Howl>();
  private trainLoop: Howl | null = null;
  private titleMusic: Howl | null = null;
  private titleMusicId: number | null = null;
  private titleMusicStop: ReturnType<typeof setTimeout> | null = null;
  private titleMix = false;
  private steps: Howl | null = null;
  started = false;

  init(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    Howler.volume(settings.volume); // forces Howler to build its AudioContext + master gain
    // Howler may rebuild its context when the first Howl enables auto-unlock.
    // Create that Howl before retaining the context and master gain.
    this.createSteps();
    this.ctx = (Howler.ctx as AudioContext) ?? null;
    if (!this.ctx) return;
    const bus = this.ctx.createGain(); bus.connect((Howler.masterGain as GainNode) ?? this.ctx.destination);
    this.out = bus; this.setScareSilence(this.scareSilent);
    this.started = true;
    void this.ctx.resume();
    this.noiseBuf = this.makeNoise(2, false);
    this.brownBuf = this.makeNoise(4, true);
  }

  private createSteps(): void {
    this.steps = new Howl({
      src: [`${import.meta.env.BASE_URL}audio/freesound_community-loud-footsteps-62038.mp3`],
      volume: 0.3,
      sprite: { step0: [520, 300], step1: [1040, 300], step2: [5480, 300], step3: [8720, 300] },
    });
  }

  async preload(): Promise<void> {
    this.init();
    await this.prepareScream();
    if (!this.steps) this.createSteps();
    const trainFile = 'arunangshubanerjee-indian-train-sound-from-vestibule-realistic-interior-noise-314562.mp3';
    if (!this.trainLoop) this.trainLoop = this.playFile(trainFile, 0.3, true);
    await Promise.all([this.steps, this.trainLoop].filter((sound): sound is Howl => !!sound).map(sound => new Promise<void>((resolve, reject) => {
      if (sound.state() === 'loaded') { resolve(); return; }
      const timer = setTimeout(() => failed(), 30000);
      const cleanup = () => { clearTimeout(timer); sound.off('load', loaded); sound.off('loaderror', failed); };
      const loaded = () => { cleanup(); resolve(); };
      const failed = () => {
        cleanup(); sound.unload();
        if (sound === this.steps) this.steps = null;
        if (sound === this.trainLoop) { this.trainLoop = null; this.files.delete(trainFile); }
        reject(new Error('Could not load train audio. Check your connection and retry.'));
      };
      sound.once('load', loaded); sound.once('loaderror', failed);
      if (sound.state() === 'unloaded') sound.load();
    })));
  }

  setVolume(v: number): void {
    Howler.volume(v);
  }

  startTitleMusic(): void {
    this.init();
    this.titleMix = true;
    this.trainLoop?.volume(0.25);
    if (this.titleMusicStop) clearTimeout(this.titleMusicStop);
    this.titleMusicStop = null;
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (this.titleMix) this.startTitleMusic();
      }).catch(() => {});
      return;
    }
    if (!this.titleMusic) {
      this.titleMusic = new Howl({
        src: [`${import.meta.env.BASE_URL}audio/Lavender.ogg`],
        volume: 0,
        loop: true,
        onloaderror: () => { this.titleMusicId = null; },
      });
    }
    if (this.titleMusicId === null) {
      this.titleMusic.volume(0);
      this.titleMusicId = this.titleMusic.play();
    }
    this.titleMusic.fade(this.titleMusic.volume(), 0.6, 2000, this.titleMusicId);
  }

  stopTitleMusic(): void {
    this.titleMix = false;
    this.trainLoop?.volume(0.3);
    if (!this.titleMusic || this.titleMusicId === null) return;
    if (this.titleMusicStop) clearTimeout(this.titleMusicStop);
    const music = this.titleMusic;
    const id = this.titleMusicId;
    music.fade(music.volume(id) as number, 0, 1500, id);
    this.titleMusicStop = setTimeout(() => {
      music.stop(id);
      if (this.titleMusicId === id) this.titleMusicId = null;
      this.titleMusicStop = null;
    }, 1500);
  }

  /** Optional: play a real recorded file from /public/audio (falls back silently if missing). */
  playFile(name: string, volume = 1, loop = false): Howl | null {
    let h = this.files.get(name);
    if (!h) {
      h = new Howl({ src: [`${import.meta.env.BASE_URL}audio/${name}`], volume, loop, onloaderror: () => {} });
      this.files.set(name, h);
    }
    h.volume(volume);
    h.play();
    return h;
  }

  setListenerYaw(yaw: number): void { this.listenerYaw = yaw; }

  private makeNoise(seconds: number, brown: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  // ---------- helpers ----------
  private pan(p: number): AudioNode {
    const ctx = this.ctx!;
    if (ctx.createStereoPanner) {
      const n = ctx.createStereoPanner();
      n.pan.value = Math.max(-1, Math.min(1, p));
      n.connect(this.out!);
      return n;
    }
    return this.out!;
  }

  /** Stereo pan for a world-space direction relative to the listener's yaw. */
  panFor(dx: number, dz: number): number {
    // listener forward = (-sin yaw, -cos yaw); right = (cos yaw, -sin yaw)
    const rx = Math.cos(this.listenerYaw), rz = -Math.sin(this.listenerYaw);
    const len = Math.hypot(dx, dz) || 1;
    return (dx * rx + dz * rz) / len;
  }

  tone(f1: number, f2: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, pan = 0, delay = 0): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g); g.connect(this.pan(pan));
    osc.start(now); osc.stop(now + dur + 0.05);
  }

  noise(dur: number, freq: number, vol = 0.15, type: BiquadFilterType = 'lowpass', pan = 0, q = 0.7, delay = 0): void {
    if (!this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + Math.min(0.03, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(f); f.connect(g); g.connect(this.pan(pan));
    src.start(now, Math.random()); src.stop(now + dur + 0.05);
  }

  // ---------- one-shots ----------
  click() { this.tone(1550, 880, 0.04, 'square', 0.08); }
  trainClack() { this.tone(110, 48, 0.09, 'triangle', 0.13); this.noise(0.07, 450, 0.06, 'bandpass'); }
  trainBrake() { this.noise(2.4, 1800, 0.12, 'bandpass', 0, 3); this.tone(920, 300, 2.2, 'sawtooth', 0.05); this.noise(2.0, 260, 0.25, 'lowpass'); }
  paChime() { this.tone(523.25, 523.25, 0.5, 'sine', 0.14); this.tone(659.25, 659.25, 0.7, 'sine', 0.14, 0, 0.26); this.noise(1.4, 2600, 0.02, 'bandpass'); }
  footstep(_surface: 'concrete' | 'mud' | 'metal' | 'wood' = 'concrete') {
    if (this.scareSilent || this.steps?.state() !== 'loaded') return;
    this.steps.stop();
    this.steps.play(`step${Math.floor(Math.random() * 4)}`);
  }
  stopSteps(): void { if (this.steps?.playing()) this.steps.stop(); }
  doorGroan() {
    this.tone(160, 112, 1.4, 'sawtooth', 0.05); this.tone(168, 118, 1.4, 'sawtooth', 0.04, 0.2);
    this.noise(1.2, 300, 0.07, 'lowpass');
    this.noise(0.9, 1500, 0.025, 'bandpass', 0, 8, 0.1);
  }
  doorSlam() { this.tone(70, 28, 0.6, 'triangle', 0.35); this.noise(0.5, 500, 0.3, 'lowpass'); this.noise(0.9, 180, 0.2, 'lowpass', 0, 0.7, 0.05); }
  knock(loud = 0.22, pan = 0) { this.tone(135, 52, 0.18, 'triangle', loud, pan); this.noise(0.12, 320, loud * 0.5, 'bandpass', pan); }
  bell(pan = 0) {
    this.tone(740, 735, 3.2, 'sine', 0.22, pan);
    this.tone(1480, 1470, 2.2, 'sine', 0.09, pan);
    this.tone(1111, 1108, 1.8, 'sine', 0.05, pan);
    this.tone(371, 370, 3.6, 'sine', 0.08, pan);
  }
  bellBreak() { this.noise(0.5, 3200, 0.3, 'highpass'); this.tone(620, 190, 0.5, 'sawtooth', 0.15); this.bell(0); }
  meeraMotif() {
    this.tone(440, 438, 1.4, 'sine', 0.1);
    this.tone(392, 390, 1.4, 'sine', 0.09, 0, 0.65);
    this.tone(329.6, 328, 2.0, 'sine', 0.1, 0, 1.3);
    this.tone(220, 219, 2.4, 'sine', 0.04, 0, 1.3);
  }
  /** A dry, close, non-theatrical voice-like sound: formant-filtered noise + a low carrier. */
  watchmanVoice(pan = 0, strength = 1) {
    if (!this.ctx || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const dur = 1.1;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.setValueAtTime(420, now); f1.frequency.linearRampToValueAtTime(260, now + dur); f1.Q.value = 9;
    const f2 = this.ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.setValueAtTime(1500, now); f2.frequency.linearRampToValueAtTime(900, now + dur); f2.Q.value = 12;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.5 * strength, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    const mix = this.ctx.createGain(); mix.gain.value = 1;
    src.connect(f1); src.connect(f2); f1.connect(g); f2.connect(g); g.connect(mix);
    mix.connect(this.pan(pan));
    src.start(now); src.stop(now + dur + 0.1);
    this.tone(104, 84, dur, 'sawtooth', 0.04 * strength, pan);
  }
  watchmanScare(): void {
    if (!this.ctx || !this.screamBuffer) return;
    this.stopWatchmanScare();
    const source = this.ctx.createBufferSource(); source.buffer = this.screamBuffer;
    source.connect((Howler.masterGain as GainNode) ?? this.ctx.destination);
    source.start(); this.screamSource = source;
  }
  clockTick() { this.tone(1200, 900, 0.025, 'square', 0.05); }
  creak(pan = 0) { this.tone(240 + Math.random() * 80, 150, 0.7, 'sawtooth', 0.03, pan); this.noise(0.6, 900, 0.025, 'bandpass', pan, 6); }
  drip(pan = 0) { this.tone(1400 + Math.random() * 500, 500, 0.12, 'sine', 0.05, pan); }
  rustle() { this.noise(0.4, 3000, 0.04, 'highpass'); }
  drawer() { this.noise(0.5, 600, 0.1, 'bandpass', 0, 2); this.tone(90, 60, 0.3, 'triangle', 0.1); }
  paper() { this.noise(0.3, 4000, 0.08, 'highpass'); }
  latch() { this.tone(900, 400, 0.08, 'square', 0.1); this.tone(300, 200, 0.2, 'triangle', 0.15, 0, 0.1); }
  staticBurst(dur = 0.6) { this.noise(dur, 4200, 0.12, 'highpass'); this.noise(dur, 800, 0.1, 'bandpass'); }
  trainPass(dur = 5) { this.noise(dur, 400, 0.18, 'lowpass', -0.6); this.noise(dur, 1500, 0.06, 'bandpass', 0.6, 2); this.tone(70, 60, dur, 'sawtooth', 0.04); }
  seatCreak() { this.tone(180, 110, 0.9, 'sawtooth', 0.04); this.noise(0.7, 700, 0.03, 'bandpass', 0.3, 5); }
  crackle() { for (let i = 0; i < 6; i++) this.noise(0.05, 5000, 0.08, 'highpass', 0, 1, i * 0.07 + Math.random() * 0.04); }

  startTicking(on: boolean) {
    this.tickActive = on;
    if (on) this.tickTimer = 0.2;
  }

  setHeartbeat(rate: number) {
    this.heartRate = Math.max(0, rate);
    if (this.heartRate > 0) this.heartTimer = 0.05;
  }

  // ---------- ambience ----------
  private loopSource(buf: AudioBuffer, target: AudioNode, filterType: BiquadFilterType, freq: number, q = 0.7, gain = 1): { src: AudioBufferSourceNode; filter: BiquadFilterNode; g: GainNode } {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.value = freq; filter.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(target);
    src.start(0, Math.random() * 1.5);
    return { src, filter, g };
  }

  setAmbience(mode: AmbienceMode): void {
    if (!this.ctx || !this.out || !this.noiseBuf || !this.brownBuf) return;
    if (this.ambience?.mode === mode) return;
    this.trainLoop?.stop();
    const ctx = this.ctx;
    const prev = this.ambience;
    if (prev) {
      prev.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.5);
      const layers = prev.layers;
      setTimeout(() => { layers.forEach((l) => l.stop(0)); prev.gain.disconnect(); }, 2200);
    }
    this.ambience = null;
    if (mode === 'none' || mode === 'silence') { return; }

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.gain.setTargetAtTime(1, ctx.currentTime, 0.7);
    master.connect(this.out);
    const layers: AmbienceLayer[] = [];
    const addOsc = (type: OscillatorType, f: number, gain: number, lpf?: number) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = gain;
      let node: AudioNode = o;
      if (lpf) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lpf; o.connect(l); node = l; }
      node.connect(g); g.connect(master); o.start();
      layers.push({ stop: () => { try { o.stop(); } catch { /* */ } } });
    };
    const addNoise = (brown: boolean, ft: BiquadFilterType, freq: number, gain: number, q = 0.7, lfo?: { rate: number; depth: number; target: 'freq' | 'gain' }) => {
      const s = this.loopSource(brown ? this.brownBuf! : this.noiseBuf!, master, ft, freq, q, gain);
      let lfoOsc: OscillatorNode | null = null;
      if (lfo) {
        lfoOsc = ctx.createOscillator(); lfoOsc.frequency.value = lfo.rate;
        const lg = ctx.createGain(); lg.gain.value = lfo.depth;
        lfoOsc.connect(lg); lg.connect(lfo.target === 'freq' ? s.filter.frequency : s.g.gain); lfoOsc.start();
      }
      layers.push({ stop: () => { try { s.src.stop(); lfoOsc?.stop(); } catch { /* */ } } });
    };

    if (mode === 'train') {
      this.trainLoop = this.playFile('arunangshubanerjee-indian-train-sound-from-vestibule-realistic-interior-noise-314562.mp3', this.titleMix ? 0.25 : 0.3, true);
    } else if (mode === 'outdoor') {
      addNoise(true, 'lowpass', 400, 1.0);
      addNoise(false, 'bandpass', 700, 0.03, 1.2, { rate: 0.07, depth: 0.025, target: 'gain' }); // wind
      addNoise(false, 'bandpass', 5200, 0.004, 6, { rate: 0.4, depth: 0.004, target: 'gain' });   // insects
      addOsc('sine', 50, 0.03, 90);                        // distant electrical hum
    } else if (mode === 'building') {
      addNoise(true, 'lowpass', 160, 0.7);
      addNoise(false, 'bandpass', 520, 0.045, 3, { rate: 0.09, depth: 0.04, target: 'gain' });     // wind through windows
      addNoise(false, 'bandpass', 900, 0.02, 5, { rate: 0.05, depth: 400, target: 'freq' });
      addOsc('sawtooth', 50, 0.006, 140);                  // electrical hum
      addOsc('sine', 100, 0.01);
    } else if (mode === 'dawn') {
      addNoise(true, 'lowpass', 300, 0.5);
      addNoise(false, 'bandpass', 3800, 0.01, 5, { rate: 0.2, depth: 0.01, target: 'gain' });      // birds-ish shimmer
      addNoise(false, 'bandpass', 600, 0.02, 1, { rate: 0.05, depth: 0.015, target: 'gain' });
    }
    this.ambience = { mode, layers, gain: master };
    this.applyGroundMix();
  }

  /** per-frame: pause-aware clock ticks, heartbeat, and random ambience one-shots */
  update(dt: number, paused = false): void {
    if (!this.ctx || paused || this.edgeSilent || this.scareSilent) return;
    if(this.upperFloor) {
      this.upperTimer-=dt;
      if(this.upperTimer<=0) {
        if(this.groundRandom()<.5) this.footstepAt(this.listener.x+Math.sin(this.listenerYaw)*3,this.listener.y+2,this.listener.z+Math.cos(this.listenerYaw)*3);
        else {const s=this.spatial(-3.8,12,-18.5);this.tone(1600,500,.12,'sine',.05*s.gain,s.pan);}
        this.upperTimer=3+this.groundRandom()*5;
      }
      return;
    }
    if (this.tickActive) {
      this.tickTimer -= dt;
      if (this.tickTimer <= 0) { this.clockTick(); this.tickTimer = 1.0; }
    }
    if (this.heartRate > 0) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.tone(55, 38, 0.14, 'sine', 0.22);
        this.tone(50, 35, 0.14, 'sine', 0.16, 0, 0.19);
        this.heartTimer = 60 / this.heartRate;
      }
    }
    if (!this.ambience) return;
    if (this.groundFloor && this.ambience.mode === 'building') {
      this.groundTimer -= dt;
      if (this.groundMix === 'silence' || this.groundTimer > 0) return;
      const drip = this.groundRandom() < 0.65;
      const source = drip ? this.spatial(-1.5, 0.2, -3.5) : this.spatial(2.3, 0.5, 2.2);
      if (drip) this.drip(source.pan); else this.creak(source.pan);
      this.groundTimer = (this.groundMix === 'calm' ? 10 : 4) + this.groundRandom() * 7;
      return;
    }
    this.randomTimer -= dt;
    if (this.randomTimer > 0) return;
    const m = this.ambience.mode;
    if (m === 'building') {
      const r = Math.random();
      const p = (Math.random() - 0.5) * 1.6;
      if (r < 0.5) this.drip(p); else if (r < 0.75) this.creak(p); else this.rustle();
      this.randomTimer = 2.5 + Math.random() * 6;
    } else if (m === 'outdoor') {
      const r = Math.random();
      if (r < 0.4) this.drip((Math.random() - 0.5) * 2);
      else if (r < 0.7) this.tone(180, 90, 1.4, 'sine', 0.02, (Math.random() - 0.5) * 2);
      else this.noise(0.8, 1800, 0.02, 'bandpass', (Math.random() - 0.5) * 2, 4);
      this.randomTimer = 3 + Math.random() * 7;
    } else if (m === 'train') {
      this.randomTimer = 99; // clacks driven by game loop
    } else {
      this.randomTimer = 5;
    }
  }
}

// ---------- Temporary voices via the browser's Web Speech API (optional, off by default) ----------
const VOICE_PITCH: Record<string, [number, number]> = {
  AARAV: [0.85, 1.0], ROHAN: [0.95, 1.1], SANA: [1.25, 1.0], KABIR: [0.75, 1.05],
  MEERA: [1.1, 0.85], 'PA ANNOUNCEMENT': [1.0, 0.95], 'THE WATCHMAN': [0.1, 0.6],
};

export function speak(speaker: string, text: string): void {
  if (!settings.tts || !('speechSynthesis' in window)) return;
  const [pitch, rate] = VOICE_PITCH[speaker] ?? [1, 1];
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  const hi = voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ?? voices.find((v) => v.lang.toLowerCase().startsWith('en-in'));
  if (hi) u.voice = hi;
  u.pitch = pitch; u.rate = rate; u.volume = Math.min(1, settings.volume);
  speechSynthesis.speak(u);
}

export function cancelSpeech(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

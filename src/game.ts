// Game runtime: renderer, environments, player controller, followers, camera director, interaction,
// effects and the per-frame loop. Story logic lives in story/director.ts.
import * as THREE from 'three';
import { WatchmanScare } from './world/watchman-scare';
import { AudioEngine, cancelSpeech } from './core/audio';
import { Input } from './core/input';
import { Physics, G, EYE_HEIGHT, type Group } from './core/physics';
import { PostFX } from './core/postfx';
import { photograph } from './core/object-inspection';
import { flags, progress, settings, type Phase } from './core/state';
import { buildMaterials, buildNightEnvMap, type Materials } from './core/textures';
import { lightCone } from './world/util';
import { UI } from './core/ui';
import { TrainEnv } from './world/train';
import { ExteriorEnv } from './world/exterior';
import { BuildingEnv, Y2 } from './world/building';
import { createCast, type CharName, type Character } from './world/characters';
import type { Interactable } from './world/util';

export type Hot = Interactable & { use: () => void };
export type EnvName = 'train' | 'ext' | 'bld';
export interface Placement { x: number; y?: number; z: number; ry?: number; pose?: 'stand' | 'sit'; light?: number; visible?: boolean }

const FOG: Record<string, { color: number; density: number }> = {
  train: { color: 0x030609, density: 0.045 },
  ext: { color: 0x121b27, density: 0.03 },
  dawn: { color: 0x9aa6b0, density: 0.018 },
  bld: { color: 0x090d11, density: 0.026 },
};

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 24));

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(68, 1, 0.06, 260);
  fx!: PostFX;
  phys!: Physics;
  audio = new AudioEngine();
  input: Input;
  ui = new UI();
  mats!: Materials;
  train!: TrainEnv;
  ext!: ExteriorEnv;
  bld!: BuildingEnv;
  cast!: Record<CharName, Character>;
  watchmanScare = new WatchmanScare();
  flashlight: THREE.SpotLight;
  private flashTarget = new THREE.Object3D();
  private flashCone: THREE.Mesh;
  private torchDistance = 2.5;
  private torchProbeTime = 0;
  private torchRay = new THREE.Raycaster();
  private torchOrigin = new THREE.Vector3();
  private torchForward = new THREE.Vector3();
  private torchRight = new THREE.Vector3();
  private torchUp = new THREE.Vector3();
  private torchDirection = new THREE.Vector3();
  private torchCandidates: THREE.Object3D[] = [];
  private torchHits: THREE.Intersection[] = [];
  private readonly torchSamples = [[0, 0], [0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]];

  phase: Phase = 'TITLE';
  env: EnvName = 'train';
  elapsed = 0;
  player = { feet: new THREE.Vector3(0, 0, 3), yaw: 0, pitch: 0, bob: 0, stepT: 0, speed: 0 };
  controlEnabled = false;
  sprintAllowed = false;
  flashOn = false;
  hots: Hot[] = [];
  currentHot: Hot | null = null;
  followOn = false;
  hold = false;
  shake = 0;
  fear = 0;
  fearTarget = 0;
  dawn = 0;
  memoryAmount = 0;
  memoryTarget = 0;
  glitch = 0;
  speaker: CharName | 'AARAV' | null = null;
  quirks = { meeraVanish: false };

  // camera director
  camMode: 'player' | 'cine' = 'player';
  private cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 68 };
  private tween: null | {
    fp: THREE.Vector3; fl: THREE.Vector3; ff: number; tp: THREE.Vector3; tl: THREE.Vector3 | (() => THREE.Vector3); tf: number;
    t: number; dur: number; ease: (x: number) => number; resolve: () => void;
  } = null;
  private titleT = 0;
  private cameraTransitionToken = 0;

  // timers
  private waits: { t: number; resolve: () => void; real: boolean }[] = [];
  private conds: { fn: () => boolean; resolve: () => void }[] = [];
  private trail: { x: number; y: number; z: number; t: number }[] = [];
  private vanishTimer = 40;
  private vanished = false;
  private vanishBack = 0;
  private resizeObs = () => this.resize();
  onUpdate: (dt: number) => void = () => {};

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.input = new Input(canvas);

    this.scene.add(this.camera);
    this.flashlight = new THREE.SpotLight(0xfff0d8, 0, 28, 0.42, 0.4, 2);
    this.flashlight.position.set(0.18, -0.16, -0.05);
    this.flashTarget.position.set(0, -0.05, -6);
    this.flashCone = lightCone(0.08, 1.35, 6.2, 0xfff0d8, 0.032);
    this.flashCone.rotation.x = Math.PI / 2;
    this.flashCone.position.set(0.18, -0.16, -3.15);
    this.flashCone.visible = false;
    this.camera.add(this.flashlight, this.flashTarget, this.flashCone);
    this.flashlight.target = this.flashTarget;
    window.addEventListener('resize', this.resizeObs);
  }

  async init(progress: (text: string, p: number) => void): Promise<void> {
    progress('Starting physics…', 0.05); await nextFrame();
    this.phys = await Physics.create();
    progress('Generating textures…', 0.15); await nextFrame();
    this.mats = buildMaterials();
    progress('Building the train…', 0.45); await nextFrame();
    this.train = new TrainEnv(this.phys, this.mats);
    await this.train.loadModel();
    progress('Building the railway and mangroves…', 0.6); await nextFrame();
    this.ext = new ExteriorEnv(this.phys, this.mats);
    await this.ext.loadModels();
    progress('Building the abandoned building…', 0.78); await nextFrame();
    this.bld = new BuildingEnv(this.phys, this.mats);
    this.bld.onSlam = () => { this.audio.doorSlam(); this.shake = 0.5; };
    this.bld.onFrameCrash = () => { this.audio.noise(0.5, 900, 0.3, 'bandpass'); this.audio.tone(200, 60, 0.3, 'triangle', 0.25); };
    progress('Casting the friends…', 0.9); await nextFrame();
    this.cast = createCast();
    this.scene.add(this.train.group, this.ext.group, this.bld.group);
    for (const c of Object.values(this.cast)) this.scene.add(c.root);
    this.fx = new PostFX(this.renderer, this.scene, this.camera);
    this.scene.environment = buildNightEnvMap(this.renderer);
    this.scene.environmentIntensity = 0.45;
    this.applyQuality();
    this.resize();
    await this.watchmanScare.preload(this);
    this.enterEnv('train');
    document.getElementById('train-dev-settings')!.classList.toggle('hidden', !import.meta.env.DEV);
    const bloomToggle = document.getElementById('set-train-bloom') as HTMLInputElement;
    const ceilingToggle = document.getElementById('set-ceiling-lights') as HTMLInputElement;
    bloomToggle.addEventListener('change', () => this.fx.setTrainBloom(bloomToggle.checked));
    ceilingToggle.addEventListener('change', () => { this.train.ceilingLightsEnabled = ceilingToggle.checked; });
    window.addEventListener('keydown', (event) => {
      if (!import.meta.env.DEV || event.repeat || this.env !== 'train' || (event.code !== 'F8' && event.code !== 'F9')) return;
      event.preventDefault();
      const toggle = event.code === 'F8' ? bloomToggle : ceilingToggle;
      toggle.checked = !toggle.checked;
      toggle.dispatchEvent(new Event('change'));
    });
    this.input.blocked = () => this.watchmanScare.locked;
    window.addEventListener('keydown', e => {
      if (import.meta.env.DEV && e.code === 'F7' && !e.repeat && !this.ui.modalOpen && this.env === 'bld' && !this.watchmanScare.locked) {
        e.preventDefault(); this.watchmanScare.debugReplay(this);
      }
    });
    this.input.onInteract = () => this.interact();
    this.input.onFlashlight = () => this.toggleFlashlight();
    this.input.canLook = () => this.controlEnabled && !this.ui.modalOpen && !this.ui.fading;
    this.ui.makePhotograph = renderer => photograph(renderer, this.ext.group, this.cast);
    this.ui.onInspectOpen = () => {
      this.input.blockForTransition();
      document.exitPointerLock();
      this.player.speed = 0; this.audio.stopSteps(); this.audio.paper();
    };
    this.ui.onInspectClose = restore => {
      this.input.blockForTransition();
      if (restore && this.controlEnabled && this.camMode === 'player' && !this.ui.modalOpen && !document.body.classList.contains('touch')) {
        try { void this.canvas.requestPointerLock()?.catch(() => {}); } catch { /* A canvas click can retry when the browser denies lock. */ }
      }
    };
    this.ui.onQuality = () => this.applyQuality();
    this.ui.onVolume = (v) => this.audio.setVolume(v);
    progress('Ready', 1);
  }

  preparing = false;

  async prepareNewGame(): Promise<void> {
    // Models and generated textures are already awaited by init; reuse them.
    await this.audio.preload();
    await this.watchmanScare.preload(this);
    const textures = new Set<THREE.Texture>();
    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      }
    });
    for (const texture of textures) this.renderer.initTexture(texture);
    const objects: [THREE.Object3D, boolean][] = [];
    this.scene.traverse(object => { objects.push([object, object.visible]); object.visible = true; });
    try { await this.renderer.compileAsync(this.scene, this.camera); }
    finally { for (const [object, visible] of objects) object.visible = visible; }
  }

  async renderReadyFrame(): Promise<void> {
    this.updateCamera(0, this.elapsed);
    await this.renderer.compileAsync(this.scene, this.camera);
    this.fx.render(0, this.elapsed);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }

  // ---------------------------------------------------------------- setup helpers
  applyQuality(): void {
    const q = settings.quality;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(0.75 * (q === 'low' ? 1 : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2)));
    this.fx?.setQuality(q);
    this.flashlight.castShadow = q !== 'low' && this.flashOn && this.camMode === 'player';
    this.flashlight.shadow.mapSize.set(q === 'high' ? 1024 : 512, q === 'high' ? 1024 : 512);
    this.flashlight.shadow.bias = -0.0006; this.flashlight.shadow.normalBias = 0.03; this.flashlight.shadow.camera.near = 0.2; this.flashlight.shadow.camera.far = 30;
    if (this.ext) {
      this.ext.moon.castShadow = q !== 'low';
      const s = q === 'high' ? 1024 : 512; this.ext.moon.shadow.mapSize.set(s, s);
      this.ext.moon.shadow.map?.dispose(); (this.ext.moon.shadow as any).map = null;
    }
    this.flashlight.shadow.map?.dispose(); (this.flashlight.shadow as any).map = null;
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.fx?.resize(w, h, this.renderer.getPixelRatio());
  }

  enterEnv(env: EnvName, mood: 'night' | 'dawn' = 'night'): void {
    this.env = env;
    this.renderer.toneMappingExposure = env === 'train' ? 0.9 : 1.15;
    this.fx.setTrainScene(env === 'train');
    this.train.group.visible = env === 'train';
    this.ext.group.visible = env === 'ext';
    this.bld.group.visible = env === 'bld';
    const f = FOG[env === 'ext' && mood === 'dawn' ? 'dawn' : env];
    this.scene.fog = new THREE.FogExp2(f.color, f.density);
    this.scene.background = new THREE.Color(env === 'ext' ? (mood === 'dawn' ? 0x7f8fa0 : 0x070b12) : f.color);
    const g: Group = env === 'train' ? G.TRAIN : env === 'ext' ? G.EXT : G.BLDG;
    this.phys.setEnvironment(g);
    this.fx.u.uDawn.value = 0; this.dawn = mood === 'dawn' ? 1 : 0;
    if (env === 'ext') this.ext.setMood(mood);
  }

  setPlayer(x: number, y: number, z: number, yaw = this.player.yaw, pitch = 0): void {
    this.player.feet.set(x, y, z); this.player.yaw = yaw; this.player.pitch = pitch;
    this.phys.teleport(x, y, z);
    this.trail = [];
  }

  eye(out = new THREE.Vector3()): THREE.Vector3 { return out.copy(this.player.feet).add(new THREE.Vector3(0, EYE_HEIGHT, 0)); }

  toggleFlashlight(): void {
    if (this.ui.fading || this.phase === 'TITLE' || this.phase === 'ENDING' || this.phase === 'TRAIN_1' || this.phase === 'TRAIN_2') return;
    this.setFlashlight(!this.flashOn);
  }
  setFlashlight(on: boolean): void { this.flashOn = on; this.audio.click(); }

  resetQuirks(): void {
    this.quirks.meeraVanish = false;
    this.vanished = false;
    this.vanishTimer = 40;
    this.vanishBack = 0;
  }

  /** Place cast members (feet positions). Missing names are hidden. */
  placeCast(p: Partial<Record<CharName, Placement>>): void {
    for (const [name, c] of Object.entries(this.cast) as [CharName, Character][]) {
      const pl = p[name];
      if (!pl) { c.root.visible = false; c.setFlashlight(false); continue; }
      c.root.visible = pl.visible !== false;
      c.pose = pl.pose ?? 'stand';
      c.setPosition(pl.x, pl.y ?? 0, pl.z, pl.ry ?? 0);
      c.setFlashlight((pl.light ?? 0) > 0, pl.light ?? 0);
      c.setOpacity(1); c.fear = 0; c.frozen = false; c.talking = false; c.lookAt = null;
    }
  }

  // ---------------------------------------------------------------- async helpers
  wait(sec: number, real = false): Promise<void> { return new Promise((resolve) => this.waits.push({ t: sec, resolve, real })); }
  until(fn: () => boolean): Promise<void> { return new Promise((resolve) => this.conds.push({ fn, resolve })); }
  clearAsync(): void {
    this.cameraTransitionToken++;
    this.waits = []; this.conds = []; this.tween = null;
    this.restorePlayerCamera();
    void this.ui.fade(false, 0);
  }

  // ---------------------------------------------------------------- camera director
  camSet(pos: THREE.Vector3, look: THREE.Vector3, fov = 68): void {
    this.camMode = 'cine'; this.tween = null;
    this.cam.pos.copy(pos); this.cam.look.copy(look); this.cam.fov = fov;
  }
  camNow(): { pos: THREE.Vector3; look: THREE.Vector3; fov: number } {
    if (this.camMode === 'cine') return { pos: this.cam.pos.clone(), look: this.cam.look.clone(), fov: this.cam.fov };
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.player.pitch, this.player.yaw, 0, 'YXZ'));
    const p = this.eye();
    return { pos: p, look: p.clone().add(dir.multiplyScalar(5)), fov: 68 };
  }
  async camTo(pos: THREE.Vector3, look: THREE.Vector3 | (() => THREE.Vector3), dur: number, fov = 68, ease: (x: number) => number = easeInOut): Promise<void> {
    if (this.camMode !== 'cine' && this.phase !== 'TITLE') {
      const token = ++this.cameraTransitionToken;
      this.input.blockForTransition();
      await this.ui.fade(true, 500);
      if (token !== this.cameraTransitionToken) return;
      const target = typeof look === 'function' ? look() : look;
      this.camSet(pos, target, fov);
      await this.ui.fade(false, 500);
      return;
    }
    const from = this.camNow();
    if (this.camMode !== 'cine') { this.camMode = 'cine'; this.cam.pos.copy(from.pos); this.cam.look.copy(from.look); this.cam.fov = from.fov; }
    return new Promise((resolve) => {
      this.tween?.resolve();
      this.tween = { fp: from.pos, fl: from.look, ff: from.fov, tp: pos.clone(), tl: typeof look === 'function' ? look : look.clone(), tf: fov, t: 0, dur: Math.max(0.01, dur), ease, resolve };
    });
  }
  /** Ease the camera back to the player's eyes and hand control back to input. */
  async camToPlayer(dur = 1.4): Promise<void> {
    const token = ++this.cameraTransitionToken;
    this.input.blockForTransition();
    if (this.camMode === 'cine') await this.ui.fade(true, 500);
    if (token !== this.cameraTransitionToken) return;
    this.restorePlayerCamera();
    await this.ui.fade(false, 500);
  }

  private restorePlayerCamera(): void {
    this.player.pitch = 0;
    this.input.syncLook();
    this.camMode = 'player';
    this.tween = null;
    this.camera.position.copy(this.eye());
    this.camera.rotation.set(0, this.player.yaw, 0, 'YXZ');
    this.camera.fov = 68;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- interaction
  setHots(list: Hot[]): void {
    this.hots = list;
    for (const h of list) for (const m of h.highlight ?? []) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!(mat as any).__hl) { const c = mat.clone(); (c as any).__hl = true; m.material = c; }
    }
  }

  private findHot(): Hot | null {
    if (!this.controlEnabled || this.ui.modalOpen || this.camMode !== 'player') return null;
    const eye = this.eye();
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.player.pitch, this.player.yaw, 0, 'YXZ'));
    let best: Hot | null = null, bestScore = 1e9;
    for (const h of this.hots) {
      if (h.enabled && !h.enabled()) continue;
      const d = eye.distanceTo(h.pos);
      if (d > (h.radius ?? 2.6)) continue;
      const to = h.pos.clone().sub(eye).normalize();
      const ang = Math.acos(THREE.MathUtils.clamp(dir.dot(to), -1, 1));
      if (ang > (h.maxAngle ?? 0.5)) continue;
      const score = ang * 3 + d * 0.3;
      if (score < bestScore) { bestScore = score; best = h; }
    }
    return best;
  }

  interact(): void {
    if (this.ui.fading) return;
    if (this.ui.isOpen('inspect-modal')) { this.ui.closeInspect(); return; }
    if (this.ui.modalOpen) return;
    const h = this.findHot();
    if (h) { this.audio.init(); h.use(); }
  }

  // ---------------------------------------------------------------- frame loop
  start(): void {
    let last = performance.now();
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
      last = now;
      try { this.update(dt); } catch (e) { console.error(e); }
    };
    requestAnimationFrame(loop);
  }

  private update(dt: number): void {
    if (this.preparing) return;
    if (this.ui.isOpen('inspect-modal')) { this.ui.renderInspection(dt); return; }
    this.elapsed += dt;
    const t = this.elapsed;
    const paused = this.ui.modalOpen || this.ui.fading;
    this.audio.setListenerYaw(Math.atan2(this.camera.matrixWorld.elements[8], this.camera.matrixWorld.elements[10]));
    this.audio.setListenerPosition(this.camera.position.x, this.camera.position.y, this.camera.position.z);
    this.audio.setGroundFloor(this.env === 'bld' && this.player.feet.y < 1);

    // async timers (paused while a modal is open)
    if (!paused) {
      for (const w of [...this.waits]) { w.t -= dt; if (w.t <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.resolve(); } }
    }
    for (const c of [...this.conds]) if (c.fn()) { this.conds.splice(this.conds.indexOf(c), 1); c.resolve(); }
    if (!this.watchmanScare.busy) this.onUpdate(paused ? 0 : dt);

    // ---- player movement
    const look = this.input.consumeLook();
    if (this.controlEnabled && !paused && this.camMode === 'player') {
      this.player.yaw += look.dyaw + this.input.turnKeys * 1.9 * dt;
      this.player.pitch = THREE.MathUtils.clamp(this.player.pitch + look.dpitch, -1.42, 1.42);
      const mv = this.input.move;
      let dx = 0, dz = 0, speed = 0;
      if (mv.f !== 0 || mv.r !== 0) {
        const len = Math.hypot(mv.f, mv.r);
        const sprint = mv.sprint && this.sprintAllowed;
        speed = sprint ? 4.1 : 2.45;
        const sY = Math.sin(this.player.yaw), cY = Math.cos(this.player.yaw);
        dx = ((-sY * mv.f + cY * mv.r) / len) * speed * dt;
        dz = ((-cY * mv.f - sY * mv.r) / len) * speed * dt;
      }
      const beforeX = this.player.feet.x, beforeZ = this.player.feet.z;
      this.phys.movePlayer(this.player.feet, dx, dz, dt);
      this.player.speed = speed;
      if (speed > 0 && this.phys.grounded) {
        this.player.bob += dt * (speed > 3 ? 11 : 7.5);
      }
      const moving = speed > 0 && this.phys.grounded &&
        Math.hypot(this.player.feet.x - beforeX, this.player.feet.z - beforeZ) > 0.001;
      if (moving) {
        this.player.stepT -= dt;
        if (this.player.stepT <= 0) {
          this.audio.footstep(this.env === 'ext' ? 'mud' : this.env === 'train' ? 'metal' : this.player.feet.y > 2 ? 'wood' : 'concrete');
          this.player.stepT = speed > 3 ? 0.33 : 0.52;
        }
      } else { this.audio.stopSteps(); this.player.stepT = 0; }
    } else {
      this.audio.stopSteps(); this.player.stepT = 0;
      this.player.speed = 0; if (!this.watchmanScare.locked) this.phys.movePlayer(this.player.feet, 0, 0, dt);
    }
    this.phys.step(dt);

    // trail for followers
    const last = this.trail[this.trail.length - 1];
    const f = this.player.feet;
    if (!last || Math.hypot(f.x - last.x, f.z - last.z) > 0.2 || Math.abs(f.y - last.y) > 0.2) {
      this.trail.push({ x: f.x, y: f.y, z: f.z, t });
      if (this.trail.length > 400) this.trail.shift();
    }

    // ---- cast
    this.updateCast(dt, t);

    // ---- environments
    if (this.train.group.visible) this.train.update(dt, t);
    if (this.ext.group.visible) { this.ext.focus.copy(this.camera.position); this.ext.update(dt, t); }
    if (this.bld.group.visible) {
      this.bld.update(dt, t, settings.reducedFlashing);
    }

    // ---- title camera / cinematic camera / player camera
    this.updateCamera(dt, t);
    this.watchmanScare.update(paused ? 0 : dt, this, !paused && this.env === 'bld');
    const upper = this.env === 'bld' && this.player.feet.y > 8.8;
    if (this.env === 'bld') {
      const mix = THREE.MathUtils.smoothstep(this.player.feet.y, 8.8, 11.6);
      const fog = this.scene.fog as THREE.FogExp2;
      fog.color.setHex(FOG.bld.color).lerp(new THREE.Color(0x101923), mix);
      fog.density = 0.026 - mix * 0.008;
      (this.scene.background as THREE.Color).copy(fog.color);
      this.bld.fourth.update(paused ? 0 : dt,t,this.camera,this.player.feet,settings.reducedFlashing,settings.cameraShake,!paused && this.camMode === 'player');
      this.bld.cullBelowRoof(this.player.feet.y > 11.7);
    }
    this.fx.u.uUpper.value = upper ? THREE.MathUtils.smoothstep(this.player.feet.y,8.8,11.6) : 0;
    const edge = upper && this.player.feet.y > 11.6 && (this.player.feet.x < -9.8 || this.player.feet.x > 10.4 || this.player.feet.z < -20.1 || this.player.feet.z > 4.9);
    this.audio.setUpperFloor(upper,edge);

    // ---- interaction prompt
    this.currentHot = this.findHot();
    const promptLabel = this.currentHot
      ? (typeof this.currentHot.label === 'function' ? this.currentHot.label() : this.currentHot.label)
      : null;
    this.ui.setPrompt(promptLabel);
    const pulse = 0.25 + (Math.sin(t * 5) * 0.5 + 0.5) * 0.45;
    for (const h of this.hots) for (const m of h.highlight ?? []) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat.emissive) continue;
      if (h === this.currentHot && m.visible) { mat.emissive.setHex(0x8a6a2a); mat.emissiveIntensity = pulse; } else mat.emissiveIntensity = 0;
    }

    // ---- hints (design doc §7.3)
    this.updateHints(dt);

    // ---- fear / memory / glitch → post-processing
    this.fear += (this.fearTarget - this.fear) * Math.min(1, dt * 2);
    this.memoryAmount += (this.memoryTarget - this.memoryAmount) * Math.min(1, dt * 1.5);
    const u = this.fx.u;
    u.uFear.value = this.fear; u.uMemory.value = this.memoryAmount; u.uGlitch.value = this.glitch;
    u.uDawn.value += (this.dawn - u.uDawn.value) * Math.min(1, dt * 0.5);
    this.audio.update(dt, paused);

    // flashlight
    const torchActive = this.flashOn && this.camMode === 'player';
    this.torchProbeTime -= dt;
    if (torchActive && this.torchProbeTime <= 0) {
      this.torchProbeTime = 0.1;
      this.sampleTorchDistance();
    }
    const base = upper ? 65 : 18;
    const proximity = Math.min(1, Math.max(this.torchDistance, 0.4) / 2.5);
    const fl = torchActive ? base * proximity * proximity : 0;
    this.flashlight.castShadow = settings.quality !== 'low' && fl > 0;
    const response = fl < this.flashlight.intensity ? 35 : 5;
    this.flashlight.intensity += (fl - this.flashlight.intensity) * (1 - Math.exp(-dt * response));
    if (this.flashOn && !settings.reducedFlashing && this.fear > 0.5 && Math.random() < 0.02) this.flashlight.intensity *= 0.2;
    const beamFade = THREE.MathUtils.smoothstep(this.torchDistance, 0.6, 2.5);
    this.flashCone.visible = torchActive && beamFade > 0.01;
    (this.flashCone.material as THREE.MeshBasicMaterial).opacity = (this.flashlight.intensity / base) * 0.002 * beamFade;

    this.fx.render(dt, t);
  }

  private sampleTorchDistance(): void {
    this.scene.updateMatrixWorld(true);
    this.flashlight.getWorldPosition(this.torchOrigin);
    this.flashTarget.getWorldPosition(this.torchForward).sub(this.torchOrigin).normalize();
    this.torchUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.torchRight.crossVectors(this.torchForward, this.torchUp).normalize();
    this.torchUp.crossVectors(this.torchRight, this.torchForward).normalize();
    this.torchCandidates.length = 0;
    // Visible world geometry and characters, excluding additive beams and particles.
    this.scene.traverseVisible(o => {
      if (!(o instanceof THREE.Mesh) || o === this.flashCone) return;
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      if (!materials.some(m => m.visible && m.depthWrite && (!m.transparent || m.opacity > 0.5))) return;
      if (o instanceof THREE.SkinnedMesh) o.computeBoundingSphere();
      this.torchCandidates.push(o);
    });
    this.torchDistance = 2.5;
    // Farther surfaces all use base intensity, so only intersect the dimming range.
    this.torchRay.far = 2.5;
    const spread = Math.tan(this.flashlight.angle);
    for (const [x, y] of this.torchSamples) {
      this.torchDirection.copy(this.torchForward).addScaledVector(this.torchRight, x * spread).addScaledVector(this.torchUp, y * spread).normalize();
      this.torchRay.set(this.torchOrigin, this.torchDirection);
      this.torchHits.length = 0;
      this.torchRay.intersectObjects(this.torchCandidates, false, this.torchHits);
      if (this.torchHits.length) this.torchDistance = Math.min(this.torchDistance, this.torchHits[0].distance);
    }
  }

  private updateCamera(dt: number, t: number): void {
    const cam = this.camera;
    if (this.phase === 'TITLE') {
      this.titleT += dt;
      cam.position.set(Math.sin(t * 0.3) * 0.12, 1.5 + Math.sin(t * 0.9) * 0.01, 2.8);
      const look = new THREE.Vector3(1.6, 1.5 + Math.sin(t * 0.2) * 0.12, 1.2 + Math.sin(t * 0.25) * 0.5);
      cam.lookAt(look); cam.fov = 62; cam.updateProjectionMatrix();
      return;
    }
    if (this.camMode === 'cine') {
      const tw = this.tween;
      if (tw) {
        tw.t += this.ui.modalOpen ? 0 : dt;
        const k = tw.ease(Math.min(1, tw.t / tw.dur));
        this.cam.pos.lerpVectors(tw.fp, tw.tp, k);
        const tl = typeof tw.tl === 'function' ? tw.tl() : tw.tl;
        this.cam.look.lerpVectors(tw.fl, tl, k);
        this.cam.fov = tw.ff + (tw.tf - tw.ff) * k;
        if (tw.t >= tw.dur) { this.tween = null; tw.resolve(); }
      }
      let sx = 0, sy = 0;
      if (settings.cameraShake) {
        sx = Math.sin(t * 1.1) * 0.008;
        sy = Math.cos(t * 0.85) * 0.006;
      }
      if (this.shake > 0 && settings.cameraShake) { sx += (Math.random() - 0.5) * 0.06 * Math.min(1, this.shake * 2); sy += (Math.random() - 0.5) * 0.06 * Math.min(1, this.shake * 2); }
      cam.position.copy(this.cam.pos).add(new THREE.Vector3(sx, sy, 0));
      cam.lookAt(this.cam.look);
      if (Math.abs(cam.fov - this.cam.fov) > 0.01) { cam.fov = this.cam.fov; cam.updateProjectionMatrix(); }
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt);
      return;
    }
    // first-person
    let sx = 0, sy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      if (settings.cameraShake) { sx = (Math.random() - 0.5) * 0.08; sy = (Math.random() - 0.5) * 0.08; }
    }
    const bob = settings.cameraShake ? Math.sin(this.player.bob) * 0.04 * (this.player.speed > 3 ? 1.4 : 1) : 0;
    const sway = settings.cameraShake && this.env === 'train' && this.train.moving ? Math.sin(t * 2.3) * 0.01 : 0;
    cam.position.set(this.player.feet.x + sx, this.player.feet.y + EYE_HEIGHT + bob + sy, this.player.feet.z);
    cam.rotation.set(this.player.pitch, this.player.yaw, sway, 'YXZ');
    if (Math.abs(cam.fov - 68) > 0.01) { cam.fov = 68; cam.updateProjectionMatrix(); }
  }

  // ---------------------------------------------------------------- cast behaviour
  private updateCast(dt: number, t: number): void {
    const eye = this.camera.position;
    const speakerChar = this.speaker && this.speaker !== 'AARAV' ? this.cast[this.speaker] : null;
    const head = new THREE.Vector3();
    for (const [name, c] of Object.entries(this.cast) as [CharName, Character][]) {
      if (name === 'AARAV') {
        c.root.visible = this.camMode === 'cine' && (c.root.userData.show ?? false);
        c.update(dt, t);
        continue;
      }
      if (!c.root.visible && !this.vanished) continue;
      c.talking = this.speaker === name;
      // gaze
      if (!c.frozen && !c.root.userData.fixedLook) {
        if (speakerChar && speakerChar !== c) c.lookAt = speakerChar.root.getWorldPosition(head).add(new THREE.Vector3(0, 1.5, 0)).clone();
        else if (this.speaker === 'AARAV' || !this.speaker) c.lookAt = c.root.position.distanceTo(eye) < 12 ? eye.clone() : null;
      }
    }

    // followers walk the player's breadcrumb trail
    if (this.followOn && !this.hold) {
      const order: CharName[] = ['ROHAN', 'SANA', 'KABIR', 'MEERA'];
      order.forEach((name, i) => {
        const c = this.cast[name];
        if (!c.root.visible || c.frozen || c.root.userData.fixedPos || c.alpha < 0.5) return;
        const delay = [0.9, 1.7, 2.6, 3.7][i];
        const stop = [1.7, 2.2, 2.7, 3.2][i];
        let tgt = this.trail[0];
        for (let k = this.trail.length - 1; k >= 0; k--) { if (this.elapsed - this.trail[k].t >= delay) { tgt = this.trail[k]; break; } }
        if (!tgt) return;
        const dPlayer = Math.hypot(c.root.position.x - this.player.feet.x, c.root.position.z - this.player.feet.z);
        const far = dPlayer > 6 ? 1.8 : 1;
        if (dPlayer > stop || Math.abs(c.root.position.y - this.player.feet.y) > 1.5) c.steer(tgt.x, tgt.y, tgt.z, 2.3 * far, dt, 0.15);
        else c.steer(c.root.position.x, this.player.feet.y, c.root.position.z, 0, dt);
        if (dPlayer > 30) c.setPosition(tgt.x, tgt.y, tgt.z);
      });
    }

    for (const [name, c] of Object.entries(this.cast) as [CharName, Character][]) if (name !== 'AARAV') c.update(dt, t);

    // Meera is sometimes missing for a few seconds, then reappears where the player already looked (§4.4)
    if (this.quirks.meeraVanish && this.env === 'bld' && this.phase === 'BUILDING') {
      const m = this.cast.MEERA;
      this.vanishTimer -= dt;
      if (!this.vanished && this.vanishTimer <= 0) {
        const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.player.pitch, this.player.yaw, 0, 'YXZ'));
        const to = m.root.position.clone().sub(this.camera.position).normalize();
        if (dir.dot(to) < 0.25 || m.root.position.distanceTo(this.camera.position) > 9) { this.vanished = true; m.setOpacity(0); this.vanishBack = 5 + Math.random() * 3; }
        else this.vanishTimer = 3;
      } else if (this.vanished) {
        this.vanishBack -= dt;
        if (this.vanishBack <= 0) {
          const old = this.trail[Math.max(0, this.trail.length - 45)];
          if (old) m.setPosition(old.x, old.y, old.z);
          m.setOpacity(1); this.vanished = false; this.vanishTimer = 45 + Math.random() * 40;
          this.audio.tone(330, 320, 1.0, 'sine', 0.03);
        }
      }
    }
  }

  private updateHints(dt: number): void {
    if (this.phase !== 'BUILDING' || !flags.knockTriggered || flags.clockSolved || this.ui.modalOpen) return;
    progress.idleSeconds += dt;
    this.onHint(progress.idleSeconds);
  }
  onHint: (idle: number) => void = () => {};

  // ---------------------------------------------------------------- misc
  fearPulse(v: number, hold = 3): void { this.fearTarget = Math.max(this.fearTarget, v); void this.wait(hold).then(() => { this.fearTarget = Math.min(this.fearTarget, this.baseFear); }); }
  baseFear = 0;
  stopSpeech(): void { cancelSpeech(); }
  get yaw(): number { return this.player.yaw; }
  playerForward(): THREE.Vector3 { return new THREE.Vector3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw)); }
  showAarav(show: boolean): void { this.cast.AARAV.root.userData.show = show; this.cast.AARAV.root.visible = show; }
  heightFloor(): number { return this.player.feet.y > Y2 + 3 ? 3 : this.player.feet.y > 2 ? 2 : 1; }
}

export const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
export const linear = (x: number) => x;
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 2.2);

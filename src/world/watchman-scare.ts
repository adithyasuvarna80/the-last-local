import * as THREE from 'three';
import type { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import type { Game } from '../game';
import { settings } from '../core/state';
import { createWatchman } from './characters';

type Beat = 'idle' | 'figure' | 'silence' | 'turn' | 'lunge' | 'hold' | 'black' | 'done';
/** Floor-three encounter. The foreground apparition has its own depth buffer: no wall/camera penetration. */
export class WatchmanScare {
  readonly figure = createWatchman();
  private close = createWatchman(true);
  private stage = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, .05, 10);
  private head = new THREE.Group();
  private morphs: THREE.Mesh[] = [];
  private pass?: RenderPass;
  private game?: Game;
  private overlay = document.createElement('div');
  private beat: Beat = 'idle';
  private time = 0;
  private yaw = 0;
  private previousTurn = 0;
  private restoreControl = false;
  private side = false;
  private ready = false;
  private used = false;
  private direction = new THREE.Vector3();
  private toward = new THREE.Vector3();
  get locked(): boolean { return this.beat === 'lunge' || this.beat === 'hold' || this.beat === 'black'; }
  get busy(): boolean { return this.beat !== 'idle' && this.beat !== 'figure' && this.beat !== 'done'; }

  constructor() {
    this.overlay.style.cssText = 'position:fixed;inset:0;background:#000;z-index:10000;display:none;pointer-events:all';
    this.overlay.setAttribute('aria-hidden', 'true'); document.body.append(this.overlay);
    this.stage.add(this.close, new THREE.HemisphereLight(0xdce7ef, 0x16151a, 1.1));
    const light = new THREE.PointLight(0xd7e6f1, .65, 5, 2);
    light.position.set(-.25, .3, .1); this.stage.add(light);
    this.figure.position.set(0, 7.6, 4.2);
  }
  async preload(g: Game): Promise<void> {
    this.game = g;
    if (this.ready) return;
    await Promise.all([this.close.userData.loaded, this.figure.userData.loaded, g.bld.watchman.userData.loaded, g.bld.shadowFigure.userData.loaded]);
    g.bld.group.add(this.figure);
    this.head.position.set(-.04, 1.98, .2); this.close.add(this.head);
    this.close.updateMatrixWorld(true);
    const parts: THREE.Object3D[] = [];
    this.close.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      if (/Head|Cap|Teeth|MouthInterior/.test(o.name)) parts.push(o);
      if (o.morphTargetDictionary?.JawOpen !== undefined) this.morphs.push(o);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) g.renderer.initTexture(v);
      }
    });
    parts.forEach(o => this.head.attach(o));
    this.pass = g.fx.addScareLayer(this.stage, this.camera);
    this.close.visible = true; this.pose(1, 0);
    this.setJaw(1); await g.renderer.compileAsync(this.stage, this.camera);
    // Upload geometry and morph textures offscreen as well as compiling shaders.
    const target = new THREE.WebGLRenderTarget(32, 32);
    const old = g.renderer.getRenderTarget();
    g.renderer.setRenderTarget(target); g.renderer.render(this.stage, this.camera);
    g.renderer.setRenderTarget(old); target.dispose();
    this.setJaw(0); this.close.visible = false; this.ready = true;
  }
  reset(): void {
    const g = this.game;
    if (g) { if (this.locked) g.controlEnabled = this.restoreControl; g.audio.setScareSilence(false); g.audio.stopWatchmanScare(); g.input.blockForTransition(); }
    this.beat = 'idle'; this.used = false; this.time = 0;
    this.figure.visible = this.close.visible = false;
    if (this.pass) this.pass.enabled = false;
    this.overlay.style.display = 'none'; this.setJaw(0);
  }
  debugReplay(g: Game): void {
    if (!import.meta.env.DEV || !this.ready) return;
    this.reset(); g.audio.init();
    // Replay the complete disappearance/turn sequence without moving the player.
    this.beat = 'figure'; this.figure.visible = true;
    this.figure.position.copy(g.player.feet).add(new THREE.Vector3(-Math.sin(g.player.yaw) * 5.9, 0, -Math.cos(g.player.yaw) * 5.9));
  }
  private setJaw(value: number): void {
    for (const mesh of this.morphs) mesh.morphTargetInfluences![mesh.morphTargetDictionary!.JawOpen] = value;
  }
  private next(beat: Beat): void { this.beat = beat; this.time = 0; }
  private start(g: Game, side: boolean): void {
    this.side = side; this.restoreControl = g.controlEnabled; g.controlEnabled = false;
    g.input.blockForTransition(); g.audio.stopSteps();
    this.close.visible = true; this.pass!.enabled = true;
    this.overlay.style.background = 'transparent'; this.overlay.style.display = 'block';
    g.audio.watchmanScare(); this.next('lunge');
  }
  private pose(rush: number, twitch: number): void {
    // Closest facial surface remains >0.30 m from the .05 m near plane.
    const eased = 1 - Math.pow(1 - rush, 3);
    this.close.position.set((this.side ? .95 : 0) * (1 - eased), -1.9, -2 + 1.1 * eased);
    this.head.rotation.set(Math.sin(twitch * 43) * .09, Math.sin(twitch * 59) * .13, Math.sin(twitch * 71) * .1);
  }
  update(dt: number, g: Game, active: boolean): void {
    if (!this.ready) return;
    if (g.env !== 'bld' || (g.phase !== 'BUILDING' && !this.locked)) {
      if (this.busy) { const consumed = this.used; this.reset(); this.used = consumed; this.beat = consumed ? 'done' : 'idle'; }
      this.figure.visible = false; return;
    }
    if (!active || g.ui.modalOpen || g.camMode !== 'player') return;
    this.time += dt;
    const f = g.player.feet;
    if (this.beat === 'idle' && !this.used && g.controlEnabled && Math.abs(f.y - 7.6) < .25 && Math.abs(f.x) < 3.1 && f.z > -7) {
      this.figure.position.set(0, 7.6, 4.2);
      g.camera.getWorldDirection(this.direction);
      this.toward.copy(this.figure.position).sub(f);
      if (this.toward.length() > 6 && this.direction.dot(this.toward.normalize()) > .65) {
        this.figure.visible = true; this.next('figure');
      }
    }
    if (this.beat === 'figure') {
      this.figure.rotation.y = Math.atan2(f.x - this.figure.position.x, f.z - this.figure.position.z);
      if (Math.abs(f.y - this.figure.position.y) < .6 && Math.hypot(f.x - this.figure.position.x, f.z - this.figure.position.z) <= 6) {
        this.figure.visible = false; this.used = true; g.audio.setScareSilence(true); this.next('silence');
      }
    } else if (this.beat === 'silence' && this.time >= 3) {
      this.yaw = g.player.yaw; this.previousTurn = 0; this.next('turn');
    } else if (this.beat === 'turn') {
      const angle = Math.abs(Math.atan2(Math.sin(g.player.yaw - this.yaw), Math.cos(g.player.yaw - this.yaw)));
      if (angle > Math.PI * 2 / 3 && this.previousTurn <= Math.PI * 2 / 3) this.start(g, false);
      else if (this.time >= 5) this.start(g, true); // Eight seconds total since vanishing.
      this.previousTurn = angle;
    } else if (this.beat === 'lunge' || this.beat === 'hold') {
      const rush = this.beat === 'lunge' ? Math.min(1, this.time / .15) : 1;
      const twitch = this.beat === 'hold' && !settings.reducedFlashing ? this.time : 0;
      this.camera.aspect = g.camera.aspect; this.camera.updateProjectionMatrix();
      this.pose(rush, twitch);
      this.setJaw(Math.min(1, rush * 1.5));
      if (settings.cameraShake && this.beat === 'hold') {
        g.camera.rotation.z += Math.sin(this.time * 67) * (settings.reducedFlashing ? .008 : .025);
      }
      if (this.beat === 'lunge' && this.time >= .15) this.next('hold');
      else if (this.beat === 'hold' && this.time >= 1.2) {
        this.close.visible = false; this.pass!.enabled = false; g.audio.stopWatchmanScare();
        this.overlay.style.background = '#000'; this.overlay.style.display = 'block'; this.next('black');
      }
    } else if (this.beat === 'black' && this.time >= .5) {
      this.overlay.style.display = 'none'; g.audio.setScareSilence(false);
      g.controlEnabled = this.restoreControl; g.input.blockForTransition(); this.setJaw(0); this.next('done');
    }
  }
}

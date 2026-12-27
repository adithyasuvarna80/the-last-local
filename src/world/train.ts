// Authentic Mumbai Local (Western Line EMU) compartment:
// curved cream ceiling, caged fans, twin fluorescent tubes, green LED destination board,
// overhead grab rails with dense D-ring straps, brushed stainless-steel vestibule partitions
// with ladder-bar grilles, transverse blue-molded benches, slatted luggage racks, barred windows
// with upper louvers, doorway center pole with hazard stripes, and scrolling night scenery.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Physics } from '../core/physics';
import { G } from '../core/physics';
import type { Materials } from '../core/textures';
import { withRepeat } from '../core/textures';
import { mkBox, wall, glowSprite, textPlane, rng, type Env, type Interactable } from './util';
import { buildRuinShell } from './exterior';

export type FlickerMode = 'steady' | 'dim' | 'flicker' | 'off';

export class TrainEnv implements Env {
  group = new THREE.Group();
  moving = true;
  flicker: FlickerMode = 'steady';
  seats = {
    L: [-3.25, -2.05, 2.05, 3.25].map(z => new THREE.Vector3(-1.15, 0, z)),
    R: [-3.25, -2.05, 2.05, 3.25].map(z => new THREE.Vector3(1.15, 0, z)),
  };
  windowInteract: Interactable;
  private fans: THREE.Object3D[] = [];
  private straps: THREE.Group[] = [];
  private scenery = new THREE.Group();
  private poles: THREE.Group[] = [];
  private mangroves: THREE.Object3D[] = [];
  private flashRuin: THREE.Mesh;
  private ruin: THREE.Group;
  private ruinGlow: THREE.Sprite;
  private ruinLight: THREE.PointLight;
  private lights: THREE.PointLight[] = [];
  private sweepLight: THREE.PointLight;
  private sweepZ = -18;
  private tubes: THREE.Mesh[] = [];
  private tubeMat: THREE.MeshBasicMaterial;
  private proceduralInterior = new THREE.Group();
  private blenderModel: THREE.Group | null = null;
  private blenderLightMats: THREE.MeshStandardMaterial[] = [];
  modelLoadError: string | null = null;
  ceilingLightsEnabled = true;

  get modelStatus() {
    return {
      model: this.blenderModel ? 'Blender GLB' : 'Procedural fallback',
      trainSceneVisible: this.group.visible,
      glbVisible: !!this.blenderModel?.visible,
      fallbackVisible: this.proceduralInterior.visible,
      error: this.modelLoadError,
    };
  }
  private t = 0;
  private flashTimer = 6;
  private ruinFlashBoost = 0;

  constructor(private phys: Physics, mats: Materials) {
    const g = this.group;
    const F = G.TRAIN;
    const paint = mats.trainPaint;
    const metal = new THREE.MeshStandardMaterial({ color: 0x6a7682, roughness: 0.4, metalness: 0.75 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x202830, roughness: 0.5, metalness: 0.75 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x174f9e, roughness: 0.52, metalness: 0.08 });
    const floorMat = withRepeat(mats.trainFloor, 1, 1);

    // floor / ceiling / bulkheads
    mkBox(g, 3.8, 0.3, 9.4, floorMat, 0, -0.15, 0, { collide: { phys, group: F }, tile: 1.5 });
    mkBox(g, 3.8, 0.15, 9.4, paint, 0, 2.7, 0, { tile: 2 });
    for (const z of [-4.7, 4.7]) {
      const endWindows = [-1, 1].map(side => ({ a0: side < 0 ? -1.45 : 0.25, a1: side < 0 ? -0.25 : 1.45, y0: 1.18, y1: 2.12 }));
      wall(g, phys, F, paint, 'x', z, -1.8, 1.8, 0, 2.7, 0.2, endWindows);
      for (const w of endWindows) {
        const cx = (w.a0 + w.a1) / 2;
        mkBox(g, 1.3, 0.045, 0.045, metal, cx, w.y0, z);
        mkBox(g, 1.3, 0.045, 0.045, metal, cx, w.y1, z);
        for (const x of [w.a0, w.a1]) mkBox(g, 0.045, 0.99, 0.045, metal, x, 1.65, z);
        for (const y of [1.4, 1.63, 1.86]) mkBox(g, 1.2, 0.012, 0.018, metal, cx, y, z);
      }
    }

    // side walls with barred window openings + central train doorway (z ∈ [-0.4, 0.4])
    const wins = [[-4.0, -2.6], [-1.8, -0.75], [0.75, 1.8], [2.6, 4.0]].map(([a0, a1]) => ({ a0, a1, y0: 1.0, y1: 2.1 }));
    const doorOp = { a0: -0.65, a1: 0.65, y0: 0.0, y1: 2.35 };
    for (const x of [-1.8, 1.8]) {
      wall(g, phys, F, paint, 'z', x, -4.6, 4.6, 0, 2.7, 0.18, [...wins, doorOp], 2);
      // doorway threshold & frame
      mkBox(g, 0.22, 0.06, 1.3, metal, x, 0.03, 0, { tile: 1 });
      const doorwayPole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.35, 8), metal);
      doorwayPole.position.set(x, 1.18, 0); doorwayPole.castShadow = true; g.add(doorwayPole);
      // invisible doorway barrier so the player doesn't fall off the moving train
      phys.addBox(x, 1.1, 0, 0.18, 2.2, 1.3, F);
      for (const w of wins) {
        for (const y of [1.18, 1.4, 1.62, 1.84, 2.04]) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w.a1 - w.a0, 6), metal);
          bar.rotation.x = Math.PI / 2; bar.position.set(x, y, (w.a0 + w.a1) / 2); g.add(bar);
        }
        mkBox(g, 0.035, 1.16, 0.035, metal, x, 1.55, w.a0);
        mkBox(g, 0.035, 1.16, 0.035, metal, x, 1.55, w.a1);
        // mist/rain beads on a thin glass pane
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(w.a1 - w.a0, 1.1), mats.glassDroplets);
        glass.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; glass.position.set(x * 0.985, 1.55, (w.a0 + w.a1) / 2);
        g.add(glass);
      }
    }

    // Facing bench pairs on each side, with a clear centre aisle.
    for (const side of [-1, 1]) {
      for (const bay of [-2.65, 2.65]) {
        for (const facing of [-1, 1]) {
          const z = bay + facing * 0.6;
          const x = side * 1.15;
          mkBox(g, 1.24, 0.08, 0.56, seatMat, x, 0.45, z, { tile: 1 });
          mkBox(g, 1.24, 0.53, 0.07, seatMat, x, 0.76, z + facing * 0.3, { tile: 1 });
          for (const legX of [side * 0.57, side * 1.73]) {
            for (const legZ of [z - 0.2, z + 0.2]) {
              mkBox(g, 0.035, 0.41, 0.035, metal, legX, 0.21, legZ);
            }
          }
          mkBox(g, 1.16, 0.035, 0.035, metal, x, 0.39, z - 0.2);
          mkBox(g, 1.16, 0.035, 0.035, metal, x, 0.39, z + 0.2);
          phys.addBox(x, 0.46, z, 1.24, 0.16, 0.56, F);
        }
      }
      // luggage rack rails
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 8.6, 6), metal);
      rail.rotation.x = Math.PI / 2; rail.position.set(side * 1.0, 2.05, 0); g.add(rail);
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.015, 8.4), metal);
      rack.position.set(side * 1.3, 2.05, 0); g.add(rack);
    }

    // overhead bar and handles above the aisle
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 8.6, 8), metal);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, 2.25, 0); g.add(bar);

    // swaying hand-straps
    for (let i = 0; i < 24; i++) {
      const z = -4 + Math.floor(i / 2) * 0.72, s = new THREE.Group();
      s.position.set(i % 2 ? 0.45 : -0.45, 2.25, z);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 4), metal); rope.position.y = -0.14; s.add(rope);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), metal); ring.position.y = -0.34; s.add(ring);
      g.add(s); this.straps.push(s);
    }

    // ceiling fans + paired diffused light panels
    for (const z of [-2.2, 2.2]) {
      const fan = new THREE.Group(); fan.position.set(0, 2.58, z);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 10), metal); fan.add(hub);
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 0.11), metal);
        const a = (i * Math.PI * 2) / 3; blade.rotation.y = -a; blade.position.set(Math.cos(a) * 0.3, -0.02, Math.sin(a) * 0.3); fan.add(blade);
      }
    }
    this.tubeMat = new THREE.MeshBasicMaterial({ color: 0xe5f5f2 });
    for (const z of [-2.2, 2.2]) {
      for (const x of [-0.58, 0.58]) {
        mkBox(g, 0.22, 0.065, 2.76, metal, x, 2.62, z);
        const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.025, 2.63), this.tubeMat);
        diffuser.position.set(x, 2.575, z); g.add(diffuser); this.tubes.push(diffuser);
        for (const end of [-1, 1]) mkBox(g, 0.23, 0.075, 0.045, metal, x, 2.59, z + end * 1.35);
        const light = new THREE.PointLight(0xd9f0eb, 15, 5.8, 1.7);
        light.position.set(x, 2.45, z); g.add(light); this.lights.push(light);
      }
    }

    // ---- Green LED Dot-Matrix Destination Board + Signage + Alarm Box -------
    mkBox(g, 0.92, 0.22, 0.1, darkSteel, 0, 2.48, -2.55, { cast: false });
    mkBox(g, 0.03, 0.35, 0.03, darkSteel, -0.35, 2.72, -2.55, { cast: false });
    mkBox(g, 0.03, 0.35, 0.03, darkSteel, 0.35, 2.72, -2.55, { cast: false });
    const ledBoard = textPlane(0.84, 0.16, (ctx, W, H) => {
      ctx.fillStyle = '#08120c'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#48ff78'; ctx.font = `bold ${H * 0.56}px monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('MIRA ROAD  23:00', W / 2, H * 0.52);
    }, 0.85);
    ledBoard.position.set(0, 2.48, -2.495); g.add(ledBoard);

    // Keep the short code-built compartment only as a fallback. Its lights stay
    // outside this group so they can illuminate the full Blender carriage.
    for (const child of [...g.children]) {
      if (!this.lights.includes(child as THREE.PointLight)) this.proceduralInterior.add(child);
    }
    g.add(this.proceduralInterior);

    // outside scenery -----------------------------------------------------
    g.add(this.scenery);
    const outsideGround = new THREE.Mesh(new THREE.PlaneGeometry(120, 160), withRepeat(mats.mud, 30, 40));
    outsideGround.rotation.x = -Math.PI / 2; outsideGround.position.y = -1.0; outsideGround.receiveShadow = true; this.scenery.add(outsideGround);
    this.sweepLight = new THREE.PointLight(0xff9838, 0, 11, 1.7);
    this.sweepLight.position.set(2.8, 2.1, this.sweepZ);
    g.add(this.sweepLight);

    const r = rng(5);
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 7, 6), new THREE.MeshStandardMaterial({ color: 0x1e2329 }));
      mast.position.y = 2.5; p.add(mast);
      const lamp = glowSprite(0xff9838, 1.6, 0.95); lamp.position.set(-0.5, 5.9, 0); p.add(lamp);
      const l = new THREE.PointLight(0xff8a30, 12, 22, 1.8); l.position.set(-0.5, 5.8, 0); p.add(l);
      p.position.set(6.2, -1, -45 + i * 15); this.scenery.add(p); this.poles.push(p);
    }
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Group();
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + r() * 2.2, 1), new THREE.MeshStandardMaterial({ color: 0x0c1710, roughness: 1 }));
      blob.scale.set(1.4, 0.9, 1.2); blob.position.y = 1.4; m.add(blob);
      m.position.set((i % 2 ? 1 : -1) * (11 + r() * 9), -1, -50 + i * 8 + r() * 4);
      this.scenery.add(m); this.mangroves.push(m);
    }
    this.flashRuin = new THREE.Mesh(new THREE.BoxGeometry(6, 18, 12), new THREE.MeshBasicMaterial({ color: 0x06090c }));
    this.flashRuin.position.set(16, 8, -90); this.scenery.add(this.flashRuin);

    this.ruin = buildRuinShell(mats);
    this.ruin.position.set(26, -1, 2); this.ruin.rotation.y = -Math.PI / 2; this.ruin.visible = false; g.add(this.ruin);
    this.ruinGlow = glowSprite(0xe6a85a, 5, 0.0); this.ruinGlow.position.set(14.5, 14.2, -1.2); g.add(this.ruinGlow);
    this.ruinLight = new THREE.PointLight(0xe6a85a, 0, 12, 2); this.ruinLight.position.set(15, 14.2, -1.2); g.add(this.ruinLight);

    this.windowInteract = { id: 'train_window', label: '[E] Look out of the window', pos: new THREE.Vector3(1.65, 1.55, 1.1), radius: 2.0, maxAngle: 1.0 };
  }

  get usesBlenderModel(): boolean { return this.blenderModel !== null; }

  seatPose(side: 'L' | 'R', z: number, position: -1 | 1): { x: number; z: number; ry: number } {
    if (!this.blenderModel) return {
      x: (side === 'L' ? -1.15 : 1.15) + position * 0.28,
      z, ry: z === -3.25 || z === 2.05 ? 0 : Math.PI,
    };
    const modelZ = z === -3.25 ? -0.53 : z === -2.05 ? 0.53 : z === 2.05 ? 4.67 : 5.73;
    return { x: (side === 'L' ? -1.25 : 1.25) + position * 0.28, z: modelZ, ry: modelZ === -0.53 || modelZ === 4.67 ? 0 : Math.PI };
  }

  async loadModel(): Promise<void> {
    try {
      const { scene } = await new GLTFLoader().loadAsync(new URL('models/mumbai_local_exterior.glb', document.baseURI).href);
      scene.rotation.y = Math.PI / 2; // Blender carriage length (X) becomes game length (Z).
      scene.position.y = -1.12; // Blender floor top becomes the playable y=0 floor.
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial && material.name.includes('ceiling_light_strip')) {
            this.blenderLightMats.push(material);
          }
        }
      });
      this.group.add(scene);
      this.blenderModel = scene;
      this.proceduralInterior.visible = false;
      this.phys.clearEnvironmentColliders(G.TRAIN);
      this.buildModelColliders();
      this.seats = {
        L: [-0.53, 0.53, 4.67, 5.73].map(z => new THREE.Vector3(-1.25, 0, z)),
        R: [-0.53, 0.53, 4.67, 5.73].map(z => new THREE.Vector3(1.25, 0, z)),
      };
      this.windowInteract.pos.set(1.65, 1.55, 0.85);
      for (const [i, light] of this.lights.entries()) {
        // Offset the light below the diffuser to avoid a near-surface hotspot.
        light.position.set(0, 2.35, [-7, -2.3, 2.3, 7][i]);
        light.distance = 5.4;
      }
    } catch (error) {
      this.modelLoadError = error instanceof Error ? error.message : String(error);
      console.warn('Could not load playable Blender train model; using code-built fallback', error);
    }
    console.info('[Train model]', this.modelStatus);
  }

  private buildModelColliders(): void {
    const F = G.TRAIN;
    this.phys.addBox(0, -0.1, 0, 3.75, 0.2, 22, F);
    for (const z of [-10.92, 10.92]) this.phys.addBox(0, 1.35, z, 3.75, 2.7, 0.14, F);
    const doors = [-7.8, -2.6, 2.6, 7.8];
    const edges = [-11, ...doors.flatMap(z => [z - 0.825, z + 0.825]), 11];
    for (const x of [-1.89, 1.89]) {
      for (let i = 0; i < edges.length - 1; i += 2) {
        const a = edges[i], b = edges[i + 1];
        this.phys.addBox(x, 1.45, (a + b) / 2, 0.12, 2.9, b - a, F);
      }
      for (const z of doors) {
        // The doors look open, but the boundary keeps the player aboard.
        this.phys.addBox(x, 1.1, z, 0.12, 2.2, 1.65, F);
        this.phys.addCylinder(x, 1.3, z, 0.04, 2.65, F);
      }
    }
    for (const side of [-1, 1]) for (const bay of [-9.65, -5.2, 0, 5.2, 9.65]) {
      for (const facing of [-1, 1]) {
        this.phys.addBox(-side * 1.25, 0.5, -(bay + facing * 0.53), 1.28, 0.12, 0.54, F);
      }
    }
  }

  private titlePresentation = false;
  setTitlePresentation(on: boolean): void {
    this.titlePresentation = on;
    // Reuse the original interior and its animated straps for the title only.
    this.proceduralInterior.visible = on || !this.blenderModel;
    if (this.blenderModel) this.blenderModel.visible = !on;
    this.tubes.forEach(tube => { tube.visible = !on; });
  }

  setMoving(m: boolean): void { this.moving = m; }
  showRuin(visible: boolean, litWindow = false): void {
    this.ruin.visible = visible;
    this.ruinGlow.material.opacity = litWindow ? 0.9 : 0;
    this.ruinLight.intensity = litWindow ? 140 : 0;
  }
  triggerRuinFlash(): void {
    this.flashRuin.position.z = -38;
    this.ruinFlashBoost = 1.6;
  }

  get ruinWindowWorld(): THREE.Vector3 { return new THREE.Vector3(18, 14.2, -1.2); }

  update(dt: number, t: number): void {
    this.t = t;
    for (const f of this.fans) f.rotation.y += dt * (this.flicker === 'off' ? 1 : 9);
    this.straps.forEach((s, i) => {
      const sway = this.moving ? Math.sin(t * 2.2 + i) * 0.1 + Math.sin(t * 5.1 + i * 2) * 0.03 : Math.sin(t * 1.1 + i) * 0.015;
      s.rotation.z = sway; s.rotation.x = this.moving ? Math.sin(t * 1.7 + i * 1.3) * 0.06 : 0;
    });
    if (this.moving) {
      const sp = 24 * dt;
      for (const p of this.poles) { p.position.z += sp; if (p.position.z > 30) p.position.z -= 105; }
      for (const m of this.mangroves) { m.position.z += sp * 0.9; if (m.position.z > 30) m.position.z -= 112; }
      this.flashTimer -= dt;
      if (this.flashTimer <= 0 && this.flashRuin.position.z > 40) { this.flashRuin.position.z = -90; this.flashTimer = 16; }
      this.flashRuin.position.z += sp * (this.ruinFlashBoost > 0 ? 1.8 : 1.1);
      if (this.ruinFlashBoost > 0) this.ruinFlashBoost = Math.max(0, this.ruinFlashBoost - dt);
      this.sweepZ += sp;
      if (this.sweepZ > 18) this.sweepZ = -18;
      this.sweepLight.position.z = this.sweepZ;
      this.sweepLight.intensity = Math.max(0, 1 - Math.abs(this.sweepZ) / 7) * 18;
    } else {
      this.sweepLight.intensity = 0;
    }
    let k = 1;
    switch (this.flicker) {
      case 'steady': k = 1; break;
      case 'dim': k = 0.55; break;
      case 'flicker': k = Math.sin(t * 31) > 0.55 || Math.sin(t * 13.7) > 0.93 ? 0.12 : 0.7; break;
      case 'off': k = 0; break;
    }
    if (this.titlePresentation) k *= 0.4;
    if (!this.ceilingLightsEnabled) k = 0;
    // Keep the existing story multiplier; the occupied bay is the brightest pool.
    this.lights.forEach((l, i) => (l.intensity = (this.blenderModel ? [2.4, 5.5, 6.5, 3.2][i] : 5.5) * k));
    this.tubeMat.color.copy(new THREE.Color(0xe5f5f2)).multiplyScalar(0.07 + 0.93 * Math.min(1, k * 1.4));
    for (const material of this.blenderLightMats) material.emissiveIntensity = 2.8 * k;
  }

  reset(): void {
    this.moving = true; this.flicker = 'steady';
    this.showRuin(false);
    this.flashTimer = 6; this.ruinFlashBoost = 0; this.flashRuin.position.z = -90;
  }
}

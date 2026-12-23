// Mumbai local compartment: metal benches, barred windows, fans, fluorescent tubes, PA speaker,
// straps that sway, and a scrolling night landscape outside the windows.
import * as THREE from 'three';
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
  /** seat positions (feet-level, bench top y≈0.45) */
  seats = {
    L: [new THREE.Vector3(-1.12, 0, -2.6), new THREE.Vector3(-1.12, 0, -1.3), new THREE.Vector3(-1.12, 0, 0.2)],
    R: [new THREE.Vector3(1.12, 0, -2.6), new THREE.Vector3(1.12, 0, -1.3), new THREE.Vector3(1.12, 0, 0.2)],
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
  private t = 0;
  private flashTimer = 6;
  private ruinFlashBoost = 0;

  constructor(private phys: Physics, mats: Materials) {
    const g = this.group;
    const F = G.TRAIN;
    const paint = mats.trainPaint;
    const metal = new THREE.MeshStandardMaterial({ color: 0x6a7682, roughness: 0.4, metalness: 0.75 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x4d5560, roughness: 0.5, metalness: 0.6 });
    const floorMat = withRepeat(mats.trainFloor, 1, 1);

    // floor / ceiling / bulkheads
    mkBox(g, 3.4, 0.3, 9.4, floorMat, 0, -0.15, 0, { collide: { phys, group: F }, tile: 1.5 });
    mkBox(g, 3.4, 0.15, 9.4, paint, 0, 2.7, 0, { tile: 2 });
    for (const z of [-4.7, 4.7]) mkBox(g, 3.4, 2.8, 0.2, paint, 0, 1.4, z, { collide: { phys, group: F } });

    // side walls with barred window openings + central train doorway (z ∈ [-0.4, 0.4])
    const wins = [[-4.0, -2.6], [-1.8, -0.4], [0.4, 1.8], [2.6, 4.0]].map(([a0, a1]) => ({ a0, a1, y0: 1.0, y1: 2.1 }));
    const doorOp = { a0: -0.4, a1: 0.4, y0: 0.0, y1: 2.15 };
    for (const x of [-1.6, 1.6]) {
      wall(g, phys, F, paint, 'z', x, -4.6, 4.6, 0, 2.7, 0.18, [...wins, doorOp], 2);
      // doorway threshold & frame
      mkBox(g, 0.22, 0.06, 0.84, metal, x, 0.03, 0, { tile: 1 });
      // invisible doorway barrier so the player doesn't fall off the moving train
      phys.addBox(x, 1.1, 0, 0.18, 2.2, 0.8, F);
      for (const w of wins) {
        for (const y of [1.28, 1.55, 1.82]) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, w.a1 - w.a0, 6), metal);
          bar.rotation.x = Math.PI / 2; bar.position.set(x, y, (w.a0 + w.a1) / 2); g.add(bar);
        }
        // mist/rain beads on a thin glass pane
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(w.a1 - w.a0, 1.1), mats.glassDroplets);
        glass.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; glass.position.set(x * 0.985, 1.55, (w.a0 + w.a1) / 2);
        g.add(glass);
      }
    }

    // benches + backrests + colliders (single collider covers each bench)
    for (const side of [-1, 1]) {
      mkBox(g, 0.62, 0.07, 7.4, seatMat, side * 1.12, 0.45, 0, { tile: 1 });
      mkBox(g, 0.58, 0.33, 7.4, paint, side * 1.12, 0.22, 0, { tile: 1 });
      phys.addBox(side * 1.12, 0.24, 0, 0.62, 0.49, 7.4, F);
      mkBox(g, 0.05, 0.55, 7.4, seatMat, side * 1.44, 0.75, 0, { tile: 1 });
      // luggage rack rails
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 8.6, 6), metal);
      rail.rotation.x = Math.PI / 2; rail.position.set(side * 1.0, 2.05, 0); g.add(rail);
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.015, 8.4), metal);
      rack.position.set(side * 1.3, 2.05, 0); g.add(rack);
    }

    // grab poles + overhead bar
    for (const z of [-2.4, 0, 2.4]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.7, 8), metal);
      pole.position.set(0, 1.35, z); pole.castShadow = true; g.add(pole);
      phys.addCylinder(0, 1.35, z, 0.05, 2.7, F);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 8.6, 8), metal);
    bar.rotation.x = Math.PI / 2; bar.position.set(0, 2.25, 0); g.add(bar);

    // swaying hand-straps
    for (let i = 0; i < 14; i++) {
      const z = -4 + i * 0.62, s = new THREE.Group();
      s.position.set(i % 2 ? 0.45 : -0.45, 2.25, z);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 4), metal); rope.position.y = -0.14; s.add(rope);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), metal); ring.position.y = -0.34; s.add(ring);
      g.add(s); this.straps.push(s);
    }

    // ceiling fans + fluorescent tubes
    for (const z of [-2.2, 2.2]) {
      const fan = new THREE.Group(); fan.position.set(0, 2.58, z);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 10), metal); fan.add(hub);
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 0.11), metal);
        const a = (i * Math.PI * 2) / 3; blade.rotation.y = -a; blade.position.set(Math.cos(a) * 0.3, -0.02, Math.sin(a) * 0.3); fan.add(blade);
      }
      g.add(fan); this.fans.push(fan);
    }
    this.tubeMat = new THREE.MeshBasicMaterial({ color: 0xe4fff4 });
    for (const z of [-2.2, 2.2]) {
      const tube = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 2.4), this.tubeMat);
      tube.position.set(0.55, 2.63, z); g.add(tube); this.tubes.push(tube);
      const tube2 = tube.clone(); tube2.position.x = -0.55; g.add(tube2);
      const l = new THREE.PointLight(0xcfeee3, 9, 7.5, 1.6); l.position.set(0, 2.3, z); g.add(l); this.lights.push(l);
    }

    // PA speaker + route board
    const spk = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.16), new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.7 }));
    spk.position.set(0, 2.4, -4.55); g.add(spk);
    const board = textPlane(1.7, 0.32, (ctx, W, H) => {
      ctx.fillStyle = '#1a2a38'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#f2e8c8'; ctx.font = `bold ${H * 0.4}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('DAHISAR  →  MIRA ROAD', W / 2, H * 0.36);
      ctx.font = `${H * 0.22}px Arial`; ctx.fillStyle = '#aac'; ctx.fillText('WESTERN LINE · LAST LOCAL 23:00', W / 2, H * 0.76);
    }, 0.35);
    board.position.set(0, 2.1, -4.59); g.add(board);
    const ladies = textPlane(0.6, 0.2, (ctx, W, H) => { ctx.fillStyle = '#7a2230'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = `bold ${H * 0.35}px Arial`; ctx.textAlign = 'center'; ctx.fillText('SECOND CLASS', W / 2, H * 0.62); });
    ladies.position.set(0, 2.1, 4.59); ladies.rotation.y = Math.PI; g.add(ladies);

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
      const l = new THREE.PointLight(0xff8a30, 70, 22, 1.8); l.position.set(-0.5, 5.8, 0); p.add(l);
      p.position.set(6.2, -1, -45 + i * 15); this.scenery.add(p); this.poles.push(p);
    }
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Group();
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + r() * 2.2, 1), new THREE.MeshStandardMaterial({ color: 0x0c1710, roughness: 1 }));
      blob.scale.set(1.4, 0.9, 1.2); blob.position.y = 1.4; m.add(blob);
      m.position.set((i % 2 ? 1 : -1) * (11 + r() * 9), -1, -50 + i * 8 + r() * 4);
      this.scenery.add(m); this.mangroves.push(m);
    }
    // a silhouette that flashes past the window during the title / first scene
    this.flashRuin = new THREE.Mesh(new THREE.BoxGeometry(6, 18, 12), new THREE.MeshBasicMaterial({ color: 0x06090c }));
    this.flashRuin.position.set(16, 8, -90); this.scenery.add(this.flashRuin);
    // the real ruin, seen from the stopped train
    this.ruin = buildRuinShell(mats);
    this.ruin.position.set(26, -1, 2); this.ruin.rotation.y = -Math.PI / 2; this.ruin.visible = false; g.add(this.ruin);
    this.ruinGlow = glowSprite(0xe6a85a, 5, 0.0); this.ruinGlow.position.set(14.5, 14.2, -1.2); g.add(this.ruinGlow);
    this.ruinLight = new THREE.PointLight(0xe6a85a, 0, 12, 2); this.ruinLight.position.set(15, 14.2, -1.2); g.add(this.ruinLight);

    this.windowInteract = { id: 'train_window', label: '[E] Look out of the window', pos: new THREE.Vector3(1.45, 1.55, 0.2), radius: 2.0, maxAngle: 1.0 };
  }

  setMoving(m: boolean): void { this.moving = m; }
  showRuin(visible: boolean, litWindow = false): void {
    this.ruin.visible = visible;
    this.ruinGlow.material.opacity = litWindow ? 0.9 : 0;
    this.ruinLight.intensity = litWindow ? 140 : 0;
  }
  /** Trigger the dark ruin silhouette to flash past the train windows during Scene 1. */
  triggerRuinFlash(): void {
    this.flashRuin.position.z = -38;
    this.ruinFlashBoost = 1.6;
  }

  get ruinWindowWorld(): THREE.Vector3 { return new THREE.Vector3(18, 14.2, -1.2); }

  update(dt: number, t: number): void {
    this.t = t;
    for (const f of this.fans) f.rotation.y += dt * (this.flicker === 'off' ? 1 : 7);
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
      // warm sodium light sweeping past the windows
      this.sweepZ += sp;
      if (this.sweepZ > 18) this.sweepZ = -18;
      this.sweepLight.position.z = this.sweepZ;
      this.sweepLight.intensity = Math.max(0, 1 - Math.abs(this.sweepZ) / 7) * 18;
    } else {
      this.sweepLight.intensity = 0;
    }
    // light behaviour
    let k = 1;
    switch (this.flicker) {
      case 'steady': k = 1; break;
      case 'dim': k = 0.55; break;
      case 'flicker': k = Math.sin(t * 31) > 0.55 || Math.sin(t * 13.7) > 0.93 ? 0.12 : 0.7; break;
      case 'off': k = 0; break;
    }
    this.lights.forEach((l) => (l.intensity = 9 * k));
    this.tubeMat.color.setScalar(0.15 + 0.85 * Math.min(1, k * 1.4));
    this.tubeMat.color.multiply(new THREE.Color(0.9, 1.0, 0.95));
  }

  reset(): void {
    this.moving = true; this.flicker = 'steady';
    this.showRuin(false);
    this.flashTimer = 6; this.ruinFlashBoost = 0; this.flashRuin.position.z = -90;
  }
}

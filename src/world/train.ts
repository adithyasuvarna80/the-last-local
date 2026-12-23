// Authentic Mumbai Local (Western Line EMU) compartment:
// curved cream ceiling, caged fans, twin fluorescent tubes, green LED destination board,
// overhead grab rails with dense D-ring straps, brushed stainless-steel vestibule partitions
// with ladder-bar grilles, transverse blue-molded benches, slatted luggage racks, barred windows
// with upper louvers, doorway center pole with hazard stripes, and scrolling night scenery.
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
  seats = {
    L: [new THREE.Vector3(-1.02, 0, -2.75), new THREE.Vector3(-1.02, 0, -1.85), new THREE.Vector3(-1.02, 0, -0.35)],
    R: [new THREE.Vector3(1.02, 0, -2.75), new THREE.Vector3(1.02, 0, -1.85), new THREE.Vector3(1.02, 0, -0.35)],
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

    // Authentic Mumbai Local material palette
    const wallCream = new THREE.MeshStandardMaterial({ color: 0xc9c6bc, roughness: 0.72, metalness: 0.08 });
    const wainscot = new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.65, metalness: 0.15 });
    const stainless = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.28, metalness: 0.88 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x262b31, roughness: 0.5, metalness: 0.75 });
    const seatBlue = new THREE.MeshStandardMaterial({ color: 0x164a96, roughness: 0.42, metalness: 0.12 });
    const floorMat = withRepeat(mats.trainFloor, 1.5, 1.5);

    // ---- Floor, Curved Ceiling & Bulkheads ----------------------------------
    mkBox(g, 3.4, 0.3, 9.6, floorMat, 0, -0.15, 0, { collide: { phys, group: F }, tile: 1.4 });
    // Arched roof shell
    const roofGeo = new THREE.CylinderGeometry(1.72, 1.72, 9.6, 20, 1, true, 0, Math.PI);
    roofGeo.rotateZ(Math.PI / 2);
    roofGeo.rotateY(Math.PI / 2);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb8b6ae, roughness: 0.75, metalness: 0.1, side: THREE.BackSide });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 2.25, 0);
    roof.scale.set(1, 0.42, 1);
    g.add(roof);
    // Central ceiling vent duct strip
    mkBox(g, 0.48, 0.04, 9.2, darkSteel, 0, 2.93, 0, { cast: false });

    // End bulkheads (north -4.75, south +4.75)
    for (const z of [-4.75, 4.75]) {
      mkBox(g, 3.4, 2.95, 0.2, wallCream, 0, 1.47, z, { collide: { phys, group: F } });
      mkBox(g, 3.36, 0.95, 0.22, wainscot, 0, 0.48, z, { cast: false });
    }
    // Twin grilled bulkhead ventilation windows at the far (-Z) end (classic ICF look)
    for (const sx of [-0.52, 0.52]) {
      mkBox(g, 0.55, 0.5, 0.06, darkSteel, sx, 1.85, -4.63, { cast: false });
      for (let b = 0; b < 5; b++) {
        mkBox(g, 0.5, 0.015, 0.02, stainless, sx, 1.67 + b * 0.09, -4.59, { cast: false });
      }
    }

    // ---- Side Walls, Barred Windows & Open Doorways -------------------------
    // Doorway vestibule at z in [0.15, 1.35]; barred windows elsewhere
    const wins = [[-4.1, -2.55], [-2.2, -0.15], [1.65, 3.9]].map(([a0, a1]) => ({ a0, a1, y0: 0.98, y1: 2.02 }));
    const doorOp = { a0: 0.15, a1: 1.35, y0: 0.0, y1: 2.18 };
    for (const x of [-1.6, 1.6]) {
      wall(g, phys, F, wallCream, 'z', x, -4.65, 4.65, 0, 2.45, 0.16, [...wins, doorOp], 2);
      // Lower wainscot trim along solid wall segments
      mkBox(g, 0.18, 0.85, 4.75, wainscot, x, 0.42, -2.25, { cast: false });
      mkBox(g, 0.18, 0.85, 3.25, wainscot, x, 0.42, 3.0, { cast: false });
      // Doorway threshold + central vertical grab pole + yellow/black hazard trim
      mkBox(g, 0.24, 0.04, 1.24, stainless, x, 0.02, 0.75, { cast: false });
      phys.addBox(x, 1.1, 0.75, 0.18, 2.2, 1.2, F); // invisible barrier so player doesn't fall out
      const doorPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.2, 10), stainless);
      doorPole.position.set(x * 0.96, 1.1, 0.75);
      doorPole.castShadow = true;
      g.add(doorPole);
      // Hazard stripes on doorway pillars
      const haz = textPlane(0.08, 1.9, (ctx, W, H) => {
        ctx.fillStyle = '#e0b020'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#1a1a1a';
        for (let y = -H; y < H * 2; y += 44) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + 26); ctx.lineTo(W, y + 48); ctx.lineTo(0, y + 22); ctx.fill();
        }
      });
      for (const dz of [0.16, 1.34]) {
        const h1 = haz.clone();
        h1.position.set(x > 0 ? x - 0.095 : x + 0.095, 1.05, dz);
        h1.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
        g.add(h1);
      }

      // Barred windows with upper louver shutter & droplet glass
      for (const w of wins) {
        const midZ = (w.a0 + w.a1) / 2;
        const winW = w.a1 - w.a0;
        // Aluminium window frame
        mkBox(g, 0.2, 0.05, winW + 0.06, stainless, x, w.y0, midZ, { cast: false });
        mkBox(g, 0.2, 0.05, winW + 0.06, stainless, x, w.y1, midZ, { cast: false });
        // 4 horizontal safety bars
        for (const y of [1.16, 1.35, 1.54, 1.73]) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, winW, 6), stainless);
          bar.rotation.x = Math.PI / 2; bar.position.set(x, y, midZ); g.add(bar);
        }
        // Half-pulled metal shutter louver at the top of the window
        mkBox(g, 0.04, 0.22, winW - 0.04, stainless, x * 0.99, 1.9, midZ, { cast: false });
        // Mist/rain droplets on glass
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW, 1.02), mats.glassDroplets);
        glass.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
        glass.position.set(x * 0.985, 1.5, midZ);
        g.add(glass);
      }

      // Ribbed stainless-steel luggage racks above windows
      for (const [z0, z1] of [[-4.4, -0.1], [1.55, 4.35]]) {
        const len = z1 - z0, mz = (z0 + z1) / 2;
        const outerBar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 8), stainless);
        outerBar.rotation.x = Math.PI / 2; outerBar.position.set(x * 0.66, 2.08, mz); g.add(outerBar);
        for (let r = 0; r < 4; r++) {
          const slat = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 6), stainless);
          slat.rotation.x = Math.PI / 2; slat.position.set(x * (0.71 + r * 0.07), 2.08, mz); g.add(slat);
        }
        for (const bz of [z0 + 0.15, mz, z1 - 0.15]) {
          mkBox(g, 0.48, 0.02, 0.03, stainless, x * 0.82, 2.08, bz, { cast: false });
        }
      }
    }

    // ---- Transverse Mumbai Local Seating Bays & Stainless Partitions -------
    const buildBench = (side: -1 | 1, seatZ: number, faceDir: 1 | -1) => {
      const bx = side * 1.04;
      // Blue molded seat cushion
      mkBox(g, 0.92, 0.06, 0.44, seatBlue, bx, 0.43, seatZ, { cast: true });
      // Under-seat support frame
      mkBox(g, 0.84, 0.04, 0.36, stainless, bx, 0.38, seatZ, { cast: false });
      for (const lx of [side * 0.64, side * 1.42]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.39, 8), stainless);
        leg.position.set(lx, 0.195, seatZ); g.add(leg);
      }
      // Blue backrest angled slightly
      const backZ = seatZ - faceDir * 0.21;
      const back = mkBox(g, 0.9, 0.48, 0.05, seatBlue, bx, 0.72, backZ, { cast: true });
      back.rotation.x = faceDir * 0.08;
      // Stainless steel seat-end grab rail
      const sideRail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.56, 8), stainless);
      sideRail.position.set(side * 0.58, 0.68, seatZ - faceDir * 0.08); g.add(sideRail);
    };

    const buildPartition = (side: -1 | 1, z: number, withLadder: boolean) => {
      const bx = side * 1.04;
      // Lower brushed stainless steel modesty panel
      mkBox(g, 0.98, 0.88, 0.05, stainless, bx, 0.54, z, { cast: true });
      // Rounded top chrome tube
      const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.98, 8), stainless);
      topTube.rotation.z = Math.PI / 2; topTube.position.set(bx, 1.0, z); g.add(topTube);
      // Vertical stanchions up to luggage rack / ceiling rail
      for (const sx of [side * 0.56, side * 1.52]) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.38, 8), stainless);
        st.position.set(sx, 1.24, z); g.add(st);
      }
      if (withLadder) {
        // Horizontal stainless ladder-bars above the partition (classic Mumbai local look!)
        for (let y = 1.12; y <= 2.18; y += 0.14) {
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.96, 6), stainless);
          rung.rotation.z = Math.PI / 2; rung.position.set(bx, y, z); g.add(rung);
        }
      }
    };

    for (const side of [-1, 1] as const) {
      // Bay 1 (main story bay): seats at z=-1.85 (facing +Z) and z=-0.35 (facing -Z)
      buildBench(side, -1.85, 1);
      buildBench(side, -0.35, -1);
      buildPartition(side, 0.04, true);   // vestibule ladder partition
      buildPartition(side, -2.35, false); // divider between Bay 1 and Bay 0

      // Bay 0 (far -Z bay): seat at z=-2.75 (facing -Z) and z=-4.15 (facing +Z)
      buildBench(side, -2.75, -1);
      buildBench(side, -4.15, 1);

      // Bay 2 (south +Z bay behind player): seat at z=1.9 (facing +Z) and z=3.45 (facing -Z)
      buildPartition(side, 1.48, true);   // south vestibule ladder partition
      buildBench(side, 1.9, 1);
      buildBench(side, 3.45, -1);

      // Clean box colliders covering each bay footprint (aisle x in [-0.54, 0.54] stays clear)
      phys.addBox(side * 1.06, 0.55, -2.25, 1.02, 1.1, 4.4, F);
      phys.addBox(side * 1.06, 0.55, 2.95, 1.02, 1.1, 2.9, F);
    }

    // ---- Overhead Grab Rails & Dense D-Ring Hand Straps --------------------
    for (const sx of [-0.48, 0.48]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 8.8, 8), stainless);
      rail.rotation.x = Math.PI / 2; rail.position.set(sx, 2.28, 0); g.add(rail);
      for (let z = -3.9; z <= 3.9; z += 0.52) {
        const s = new THREE.Group();
        s.position.set(sx, 2.28, z);
        const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.14, 4), stainless);
        drop.position.y = -0.07; s.add(drop);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.011, 6, 14), stainless);
        ring.position.y = -0.19; s.add(ring);
        g.add(s); this.straps.push(s);
      }
    }

    // ---- Caged Ceiling Fans & Twin Fluorescent Tubes ------------------------
    for (const z of [-2.8, 0.0, 2.8]) {
      for (const sx of [-0.88, 0.88]) {
        const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.14, 10), darkSteel);
        mount.position.set(sx, 2.66, z); g.add(mount);
        // Wire fan guard cage
        const cageRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.008, 6, 20), darkSteel);
        cageRing.rotation.x = Math.PI / 2; cageRing.position.set(sx, 2.55, z); g.add(cageRing);
        const cageBottom = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.006, 6, 16), darkSteel);
        cageBottom.rotation.x = Math.PI / 2; cageBottom.position.set(sx, 2.5, z); g.add(cageBottom);

        const fan = new THREE.Group(); fan.position.set(sx, 2.55, z);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10), darkSteel); fan.add(hub);
        for (let i = 0; i < 3; i++) {
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.008, 0.08), darkSteel);
          const a = (i * Math.PI * 2) / 3;
          blade.rotation.y = -a; blade.position.set(Math.cos(a) * 0.11, -0.01, Math.sin(a) * 0.11); fan.add(blade);
        }
        g.add(fan); this.fans.push(fan);
      }
    }

    this.tubeMat = new THREE.MeshBasicMaterial({ color: 0xe4fff4 });
    for (const z of [-2.4, 0.7, 3.2]) {
      for (const sx of [-0.42, 0.42]) {
        const housing = mkBox(g, 0.14, 0.04, 1.8, stainless, sx, 2.8, z, { cast: false });
        housing.rotation.z = sx > 0 ? 0.22 : -0.22;
        const tube = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 1.72), this.tubeMat);
        tube.position.set(sx, 2.78, z); tube.rotation.z = sx > 0 ? 0.22 : -0.22;
        g.add(tube); this.tubes.push(tube);
      }
      const l = new THREE.PointLight(0xcfeee3, 8.5, 7.5, 1.6);
      l.position.set(0, 2.45, z); g.add(l); this.lights.push(l);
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

    const routeSticker = textPlane(1.4, 0.26, (ctx, W, H) => {
      ctx.fillStyle = '#182b3c'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#f2e8c8'; ctx.font = `bold ${H * 0.4}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('DAHISAR  →  MIRA ROAD', W / 2, H * 0.38);
      ctx.font = `${H * 0.24}px Arial`; ctx.fillStyle = '#9bb8cf'; ctx.fillText('WESTERN LINE · II CLASS', W / 2, H * 0.76);
    }, 0.25);
    routeSticker.position.set(0, 2.38, -4.64); g.add(routeSticker);

    const secondClass = textPlane(0.65, 0.2, (ctx, W, H) => {
      ctx.fillStyle = '#7a2230'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = `bold ${H * 0.4}px Arial`; ctx.textAlign = 'center';
      ctx.fillText('SECOND CLASS', W / 2, H * 0.62);
    });
    secondClass.position.set(0, 2.25, 4.64); secondClass.rotation.y = Math.PI; g.add(secondClass);

    // Emergency alarm chain box on right pillar
    mkBox(g, 0.05, 0.24, 0.16, new THREE.MeshStandardMaterial({ color: 0x9a2020, roughness: 0.5 }), 1.5, 1.72, -0.05, { cast: false });

    // ---- Outside Night Scenery ----------------------------------------------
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
      const lamp = glowSprite(0xff9838, 1.8, 0.95); lamp.position.set(-0.5, 5.9, 0); p.add(lamp);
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

    this.windowInteract = { id: 'train_window', label: '[E] Look out of the window', pos: new THREE.Vector3(1.45, 1.55, -1.1), radius: 3.2, maxAngle: 1.2 };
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
    this.lights.forEach((l) => (l.intensity = 8.5 * k));
    this.tubeMat.color.setScalar(0.15 + 0.85 * Math.min(1, k * 1.4));
    this.tubeMat.color.multiply(new THREE.Color(0.9, 1.0, 0.95));
  }

  reset(): void {
    this.moving = true; this.flicker = 'steady';
    this.showRuin(false);
    this.flashTimer = 6; this.ruinFlashBoost = 0; this.flashRuin.position.z = -90;
  }
}

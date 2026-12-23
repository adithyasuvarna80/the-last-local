// Stylised articulated humanoids with idle / walk / sit / talk / fear animation.
// Outfits are locked to the design doc's character bible (§3) so every scene stays consistent.
// To use authored models instead, see assets.ts (GLB override hook).
import * as THREE from 'three';
import { glowSprite } from './util';

export type CharName = 'AARAV' | 'ROHAN' | 'SANA' | 'KABIR' | 'MEERA';
export type HairStyle = 'short' | 'long' | 'tied' | 'cap';
export type Extra = 'none' | 'hood' | 'kurti' | 'jacket';

export interface CharSpec {
  name: string;
  height: number;
  top: number;
  bottom: number;
  skin: number;
  hair: number;
  hairStyle: HairStyle;
  extra: Extra;
  shoes?: number;
  build?: number; // 1 = average
}

export const SPECS: Record<CharName, CharSpec> = {
  AARAV: { name: 'AARAV', height: 1.76, top: 0x15171a, bottom: 0x1b2030, skin: 0xb98763, hair: 0x100d0c, hairStyle: 'short', extra: 'none', shoes: 0x111111 }, // black shirt, dark jeans
  ROHAN: { name: 'ROHAN', height: 1.74, top: 0x6b727d, bottom: 0x28304a, skin: 0xc29372, hair: 0x161414, hairStyle: 'short', extra: 'hood', shoes: 0xcfcfcf, build: 1.08 }, // grey hoodie
  SANA: { name: 'SANA', height: 1.64, top: 0x2e5b88, bottom: 0x1d222c, skin: 0xb8896a, hair: 0x120f10, hairStyle: 'tied', extra: 'kurti', shoes: 0x5a4632, build: 0.92 }, // blue kurti, practical footwear
  KABIR: { name: 'KABIR', height: 1.79, top: 0x2a4a34, bottom: 0x232a38, skin: 0xa97c5e, hair: 0x181614, hairStyle: 'short', extra: 'jacket', shoes: 0x2a2724, build: 1.05 }, // dark green jacket
  MEERA: { name: 'MEERA', height: 1.63, top: 0x6e232d, bottom: 0x101114, skin: 0xcbb09b, hair: 0x0b090b, hairStyle: 'long', extra: 'none', shoes: 0x1a1517, build: 0.9 }, // maroon top, long black hair
};

const tmpV = new THREE.Vector3();

function limb(r0: number, r1: number, len: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r0, r1, len, 10);
  geo.translate(0, -len / 2, 0); // pivot at the top
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

export class Character {
  root = new THREE.Group();
  readonly spec: CharSpec;
  talking = false;
  fear = 0;
  frozen = false;
  pose: 'stand' | 'sit' = 'stand';
  lookAt: THREE.Vector3 | null = null;
  light: THREE.SpotLight;
  private lightTarget = new THREE.Object3D();
  private mats: THREE.MeshStandardMaterial[] = [];
  private pelvis = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private foreL = new THREE.Group();
  private foreR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private shinL = new THREE.Group();
  private shinR = new THREE.Group();
  private walkPhase = Math.random() * 6;
  private walkAmt = 0;
  private lastPos = new THREE.Vector3();
  private seed = Math.random() * 100;
  private path: THREE.Vector3[] = [];
  private pathResolve: (() => void) | null = null;
  private pathSpeed = 1.4;
  private opacity = 1;
  private hipH: number;
  private seatDrop = 0;

  constructor(spec: CharSpec) {
    this.spec = spec;
    const h = spec.height;
    const b = spec.build ?? 1;
    const mk = (color: number, rough = 0.8) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough });
      this.mats.push(m);
      return m;
    };
    const topM = mk(spec.top, 0.85), botM = mk(spec.bottom, 0.85), skinM = mk(spec.skin, 0.65), hairM = mk(spec.hair, 0.55), shoeM = mk(spec.shoes ?? 0x111111, 0.7);
    const hip = h * 0.5;
    this.hipH = hip;

    this.root.add(this.pelvis);
    this.pelvis.position.y = hip;

    // pelvis / hips
    const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * b, 0.16 * b, 0.2, 12), botM);
    hips.position.y = 0.02; hips.castShadow = true;
    this.pelvis.add(hips);

    // torso (pivot at the waist)
    this.pelvis.add(this.torso);
    this.torso.position.y = 0.08;
    const torsoLen = h * 0.3;
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.19 * b, 0.165 * b, torsoLen, 12), topM);
    chest.position.y = torsoLen / 2; chest.castShadow = true;
    this.torso.add(chest);
    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.075 * b, 0.34 * b, 4, 8), topM);
    shoulders.rotation.z = Math.PI / 2; shoulders.position.y = torsoLen - 0.03; shoulders.castShadow = true;
    this.torso.add(shoulders);

    if (spec.extra === 'kurti') {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.23, 0.5, 14, 1, true), topM);
      skirt.material.side = THREE.DoubleSide;
      skirt.position.y = -0.18; skirt.castShadow = true;
      this.pelvis.add(skirt);
    }
    if (spec.extra === 'hood') {
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.05, 8, 14, Math.PI * 1.3), topM);
      hood.position.set(0, torsoLen + 0.01, -0.04); hood.rotation.x = Math.PI / 2.4;
      this.torso.add(hood);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.05), topM);
      pocket.position.set(0, torsoLen * 0.22, 0.17); this.torso.add(pocket);
    }
    if (spec.extra === 'jacket') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 6, 12), topM);
      collar.position.set(0, torsoLen + 0.01, 0); collar.rotation.x = Math.PI / 2; this.torso.add(collar);
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, torsoLen * 0.9, 0.012), new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.4 }));
      zip.position.set(0, torsoLen / 2, 0.18 * b); this.torso.add(zip);
    }

    // neck + head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8), skinM);
    neck.position.y = torsoLen + 0.03; this.torso.add(neck);
    this.torso.add(this.head);
    this.head.position.y = torsoLen + 0.1;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 16), skinM);
    skull.scale.set(0.92, 1.08, 1); skull.position.y = 0.11; skull.castShadow = true;
    this.head.add(skull);
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x0b0908 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), eyeM);
      eye.position.set(sx * 0.04, 0.125, 0.105); this.head.add(eye);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, 0.01), hairM);
      brow.position.set(sx * 0.04, 0.15, 0.105); this.head.add(brow);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.035, 6), skinM);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.1, 0.118); this.head.add(nose);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.006, 0.008), new THREE.MeshBasicMaterial({ color: 0x4a2a28 }));
    mouth.position.set(0, 0.062, 0.108); this.head.add(mouth);

    // hair
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.123, 18, 12, 0, Math.PI * 2, 0, Math.PI * (spec.hairStyle === 'long' ? 0.62 : 0.52)), hairM);
    hairCap.position.y = 0.115; hairCap.scale.set(0.95, 1.05, 1.03); hairCap.rotation.x = -0.12; hairCap.castShadow = true;
    this.head.add(hairCap);
    if (spec.hairStyle === 'long') {
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.07, 0.46, 12, 1, true), hairM);
      back.material.side = THREE.DoubleSide;
      back.position.set(0, -0.06, -0.045); this.head.add(back);
      for (const sx of [-1, 1]) {
        const side = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.34, 4, 8), hairM);
        side.position.set(sx * 0.105, -0.03, 0.03); this.head.add(side);
      }
    } else if (spec.hairStyle === 'tied') {
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 4, 8), hairM);
      tail.position.set(0, 0.04, -0.13); tail.rotation.x = 0.35; this.head.add(tail);
    }

    // arms (pivot at shoulder)
    const armLen = h * 0.17, foreLen = h * 0.155;
    const buildArm = (arm: THREE.Group, fore: THREE.Group, side: number) => {
      this.torso.add(arm);
      arm.position.set(side * (0.215 * b + 0.01), torsoLen - 0.04, 0);
      const upper = limb(0.048 * b, 0.04 * b, armLen, topM); arm.add(upper);
      arm.add(fore); fore.position.y = -armLen;
      const lower = limb(0.04 * b, 0.032 * b, foreLen, spec.extra === 'kurti' || spec.name === 'MEERA' ? skinM : topM); fore.add(lower);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), skinM);
      hand.position.y = -foreLen - 0.01; fore.add(hand);
    };
    buildArm(this.armL, this.foreL, -1);
    buildArm(this.armR, this.foreR, 1);

    // legs (pivot at hip)
    const thighLen = hip * 0.52, shinLen = hip * 0.5;
    const buildLeg = (leg: THREE.Group, shin: THREE.Group, side: number) => {
      this.pelvis.add(leg);
      leg.position.set(side * 0.085 * b, -0.04, 0);
      leg.add(limb(0.085 * b, 0.062 * b, thighLen, botM));
      leg.add(shin); shin.position.y = -thighLen;
      shin.add(limb(0.06 * b, 0.045 * b, shinLen, botM));
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.24), shoeM);
      foot.position.set(0, -shinLen - 0.02, 0.06); foot.castShadow = true;
      shin.add(foot);
    };
    buildLeg(this.legL, this.shinL, -1);
    buildLeg(this.legR, this.shinR, 1);

    // flashlight (held in the right hand)
    this.light = new THREE.SpotLight(0xffe6b8, 0, 12, 0.5, 0.6, 1.6);
    this.foreR.add(this.light);
    this.light.position.set(0, -foreLen, 0.05);
    this.foreR.add(this.lightTarget);
    this.lightTarget.position.set(0, -foreLen, 6);
    this.light.target = this.lightTarget;
    const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.13, 8), new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.6, roughness: 0.4 }));
    torchBody.rotation.x = Math.PI / 2; torchBody.position.set(0, -foreLen, 0.07); this.foreR.add(torchBody);

    this.root.traverse((o) => { o.frustumCulled = true; });
  }

  get position(): THREE.Vector3 { return this.root.position; }

  setFlashlight(on: boolean, intensity = 40): void { this.light.intensity = on ? intensity : 0; }

  setPosition(x: number, y: number, z: number, yaw?: number): void {
    this.root.position.set(x, y, z);
    if (yaw !== undefined) this.root.rotation.y = yaw;
    this.lastPos.copy(this.root.position);
    this.path = [];
  }

  setOpacity(o: number): void {
    this.opacity = o;
    for (const m of this.mats) { m.transparent = o < 0.999; m.opacity = o; m.depthWrite = o > 0.6; }
    this.root.visible = o > 0.01;
  }
  get alpha(): number { return this.opacity; }

  /** Face a world point (yaw only). */
  faceTowards(x: number, z: number, instant = false): void {
    const target = Math.atan2(x - this.root.position.x, z - this.root.position.z);
    if (instant) this.root.rotation.y = target;
    else this.desiredYaw = target;
  }
  private desiredYaw: number | null = null;

  /** Walk along waypoints (x,z) at a speed; resolves on arrival. */
  walkTo(points: [number, number][], speed = 1.4): Promise<void> {
    this.path = points.map(([x, z]) => new THREE.Vector3(x, this.root.position.y, z));
    this.pathSpeed = speed;
    return new Promise((res) => { this.pathResolve = res; });
  }

  /** Steer toward a point; used by the follower AI. Returns the remaining distance. */
  steer(x: number, y: number, z: number, speed: number, dt: number, stopDist = 0.1): number {
    tmpV.set(x - this.root.position.x, 0, z - this.root.position.z);
    const d = tmpV.length();
    this.root.position.y += (y - this.root.position.y) * Math.min(1, dt * 8);
    if (d > stopDist) {
      tmpV.multiplyScalar(1 / d);
      const step = Math.min(d - stopDist, speed * dt);
      this.root.position.x += tmpV.x * step;
      this.root.position.z += tmpV.z * step;
      this.desiredYaw = Math.atan2(tmpV.x, tmpV.z);
    }
    return d;
  }

  update(dt: number, t: number): void {
    if (!this.root.visible) return;
    // scripted path walking
    if (this.path.length) {
      const p = this.path[0];
      const d = this.steer(p.x, this.root.position.y, p.z, this.pathSpeed, dt, 0.05);
      if (d <= 0.08) {
        this.path.shift();
        if (!this.path.length) { const r = this.pathResolve; this.pathResolve = null; r?.(); }
      }
    }
    if (this.desiredYaw !== null) {
      let diff = this.desiredYaw - this.root.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.root.rotation.y += diff * Math.min(1, dt * 6);
      if (Math.abs(diff) < 0.01) this.desiredYaw = null;
    }

    // measured speed → walk amount
    const moved = tmpV.copy(this.root.position).sub(this.lastPos).setY(0).length();
    this.lastPos.copy(this.root.position);
    const speed = dt > 0 ? moved / dt : 0;
    const target = this.pose === 'sit' ? 0 : Math.min(1, speed / 1.2);
    this.walkAmt += (target - this.walkAmt) * Math.min(1, dt * 8);
    this.walkPhase += dt * (3 + speed * 3.2);

    const sit = this.pose === 'sit';
    const idle = this.frozen ? 0 : 1;
    const ts = t + this.seed;
    const breath = Math.sin(ts * 1.8) * 0.012 * idle;

    // body height/pose
    const targetDrop = sit ? 0.0 : 0;
    this.seatDrop += (targetDrop - this.seatDrop) * Math.min(1, dt * 6);
    const sitHip = 0.5; // pelvis height on a bench (seat top ≈ 0.45)
    const hipY = sit ? sitHip : this.hipH - Math.abs(Math.sin(this.walkPhase)) * 0.025 * this.walkAmt;
    this.pelvis.position.y += (hipY - this.pelvis.position.y) * Math.min(1, dt * 10);

    const swing = Math.sin(this.walkPhase) * 0.7 * this.walkAmt;
    if (sit) {
      this.legL.rotation.x += (-Math.PI / 2 + 0.05 - this.legL.rotation.x) * Math.min(1, dt * 10);
      this.legR.rotation.x += (-Math.PI / 2 - 0.05 - this.legR.rotation.x) * Math.min(1, dt * 10);
      this.shinL.rotation.x = Math.PI / 2 - 0.12; this.shinR.rotation.x = Math.PI / 2 - 0.05;
      this.legL.rotation.z = -0.05; this.legR.rotation.z = 0.05;
    } else {
      this.legL.rotation.x = swing; this.legR.rotation.x = -swing;
      this.shinL.rotation.x = Math.max(0, -Math.sin(this.walkPhase + 0.6)) * 0.9 * this.walkAmt;
      this.shinR.rotation.x = Math.max(0, Math.sin(this.walkPhase + 0.6)) * 0.9 * this.walkAmt;
      this.legL.rotation.z = this.legR.rotation.z = 0;
    }

    // torso
    const fear = this.fear;
    this.torso.rotation.x = breath + (fear > 0.01 ? 0.12 * fear : 0) + (this.walkAmt * 0.04);
    this.torso.rotation.y = Math.sin(this.walkPhase) * 0.08 * this.walkAmt;
    const tremble = fear > 0.01 && !this.frozen ? Math.sin(ts * 38) * 0.01 * fear : 0;
    this.torso.rotation.z = tremble;

    // arms
    const talkGesture = this.talking && !this.frozen ? Math.sin(ts * 5.3) * 0.25 + Math.sin(ts * 2.1) * 0.15 : 0;
    this.armL.rotation.x = -swing * 0.8 - fear * 0.7 + (sit ? -0.25 : 0) + Math.sin(ts * 1.3) * 0.02 * idle;
    this.armR.rotation.x = swing * 0.8 - fear * 0.9 - (this.talking ? 0.7 : 0) + talkGesture + (sit ? -0.2 : 0) + Math.sin(ts * 1.1) * 0.02 * idle;
    this.armL.rotation.z = 0.08 + fear * 0.1; this.armR.rotation.z = -0.08 - fear * 0.1;
    this.foreL.rotation.x = -0.15 - fear * 1.0 - (sit ? 0.6 : 0);
    this.foreR.rotation.x = -0.15 - fear * 1.1 - (this.talking ? 0.8 : 0) - (this.light.intensity > 0 ? 0.55 : 0) - (sit ? 0.5 : 0);

    // head: look at target (or slight idle drift)
    let hy = Math.sin(ts * 0.6) * 0.05 * idle, hp = Math.sin(ts * 0.45) * 0.03 * idle;
    if (this.lookAt) {
      const hw = this.head.getWorldPosition(tmpV);
      const dx = this.lookAt.x - hw.x, dz = this.lookAt.z - hw.z, dy = this.lookAt.y - hw.y;
      const worldYaw = Math.atan2(dx, dz);
      let rel = worldYaw - this.root.rotation.y;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      hy = THREE.MathUtils.clamp(rel, -1.1, 1.1);
      hp = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.5, 0.5);
    }
    if (this.talking && !this.frozen) hp += Math.sin(ts * 7) * 0.04;
    this.head.rotation.y += (hy - this.head.rotation.y) * Math.min(1, dt * 7);
    this.head.rotation.x += (hp - this.head.rotation.x) * Math.min(1, dt * 7);
  }

  /** Resolve any pending walk immediately (used on skip / scene cancel). */
  finishPath(): void {
    if (this.path.length) {
      const last = this.path[this.path.length - 1];
      this.root.position.set(last.x, this.root.position.y, last.z);
      this.path = [];
    }
    const r = this.pathResolve; this.pathResolve = null; r?.();
  }
}

export function createCast(): Record<CharName, Character> {
  return {
    AARAV: new Character(SPECS.AARAV),
    ROHAN: new Character(SPECS.ROHAN),
    SANA: new Character(SPECS.SANA),
    KABIR: new Character(SPECS.KABIR),
    MEERA: new Character(SPECS.MEERA),
  };
}

/** An unrelated group of friends for the secret ending ("a new group is talking"). */
export function createStrangers(): Character[] {
  const base: Omit<CharSpec, 'name'>[] = [
    { height: 1.72, top: 0x8a3a2a, bottom: 0x20242c, skin: 0xc29372, hair: 0x15110f, hairStyle: 'short', extra: 'jacket', shoes: 0x222222 },
    { height: 1.66, top: 0x3a6a62, bottom: 0x1c1e25, skin: 0xb98763, hair: 0x120e0d, hairStyle: 'tied', extra: 'none', shoes: 0xdddddd, build: 0.92 },
    { height: 1.8, top: 0xb9a35a, bottom: 0x2b3042, skin: 0xa97c5e, hair: 0x1a1512, hairStyle: 'short', extra: 'hood', shoes: 0x2c2c2c },
    { height: 1.62, top: 0x5a4a8a, bottom: 0x15161c, skin: 0xcba486, hair: 0x0f0c0b, hairStyle: 'long', extra: 'none', shoes: 0x3a2f2a, build: 0.9 },
  ];
  return base.map((b, i) => new Character({ ...b, name: `STRANGER${i}` }));
}

/** Tall, thin, flat-black silhouette used for the unseen Watchman. Never lit, never detailed. */
export function createWatchman(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.92, fog: true });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 1.5, 4, 10), mat);
  body.position.y = 1.35; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), mat);
  head.scale.set(0.8, 1.25, 0.9); head.position.y = 2.35; g.add(head);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 1.3, 3, 6), mat);
    arm.position.set(s * 0.2, 1.25, 0); arm.rotation.z = s * 0.06; g.add(arm);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 1.0, 3, 6), mat);
    leg.position.set(s * 0.08, 0.55, 0); g.add(leg);
  }
  // faint cold-mist rim behind the silhouette so it reads against pitch-black walls
  const rim = glowSprite(0x2d4054, 2.3, 0.22);
  rim.position.set(0, 1.55, -0.18);
  g.add(rim);
  g.visible = false;
  return g;
}

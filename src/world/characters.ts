// Stylised articulated humanoids with idle / walk / sit / talk / fear animation.
// Outfits are locked to the design doc's character bible (§3) so every scene stays consistent.
// To use authored models instead, see assets.ts (GLB override hook).
import * as THREE from 'three';
import { glowSprite } from './util';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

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

function makeFaceTexture(skinHex: number, hairHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d')!;
  const sc = new THREE.Color(skinHex);
  const hc = new THREE.Color(hairHex);
  const rgb = (col: THREE.Color, k = 1) =>
    `rgb(${Math.min(255, Math.round(col.r * 255 * k))},${Math.min(255, Math.round(col.g * 255 * k))},${Math.min(255, Math.round(col.b * 255 * k))})`;

  ctx.fillStyle = rgb(sc, 1.0);
  ctx.fillRect(0, 0, 512, 512);

  // subtle skin warmth & shadow (center u=0.5 -> x=256 is front face)
  const faceGlow = ctx.createRadialGradient(256, 265, 20, 256, 265, 165);
  faceGlow.addColorStop(0, rgb(sc, 1.07));
  faceGlow.addColorStop(0.65, rgb(sc, 0.96));
  faceGlow.addColorStop(1, rgb(sc, 0.78));
  ctx.fillStyle = faceGlow;
  ctx.fillRect(0, 0, 512, 512);

  // subtle blush on cheeks & nose bridge
  ctx.fillStyle = 'rgba(185, 85, 78, 0.12)';
  ctx.beginPath(); ctx.ellipse(208, 286, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(304, 286, 22, 14, 0, 0, Math.PI * 2); ctx.fill();

  // eyes (almond shape, sclera + iris + subtle tired under-eye shadow)
  for (const sx of [-1, 1]) {
    const ex = 256 + sx * 34;
    const ey = 248;
    // soft eye socket / tired shadow
    const sock = ctx.createRadialGradient(ex, ey + 4, 2, ex, ey + 4, 22);
    sock.addColorStop(0, 'rgba(30, 18, 22, 0.22)');
    sock.addColorStop(1, 'rgba(30, 18, 22, 0)');
    ctx.fillStyle = sock;
    ctx.beginPath(); ctx.arc(ex, ey + 4, 22, 0, Math.PI * 2); ctx.fill();

    // sclera
    ctx.fillStyle = '#e7e2da';
    ctx.beginPath();
    ctx.moveTo(ex - 14, ey);
    ctx.quadraticCurveTo(ex, ey - 10, ex + 14, ey);
    ctx.quadraticCurveTo(ex, ey + 8, ex - 14, ey);
    ctx.fill();

    // iris + pupil + tiny catchlight
    ctx.fillStyle = '#241812';
    ctx.beginPath(); ctx.arc(ex, ey - 1, 5.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#090707';
    ctx.beginPath(); ctx.arc(ex, ey - 1, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(ex + 2, ey - 3, 1.3, 0, Math.PI * 2); ctx.fill();

    // upper lash line
    ctx.strokeStyle = '#140e0c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - 14, ey);
    ctx.quadraticCurveTo(ex, ey - 10, ex + 14, ey);
    ctx.stroke();

    // natural arched eyebrow
    ctx.strokeStyle = rgb(hc, 1.1);
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 15, ey - 14);
    ctx.quadraticCurveTo(ex + sx * 2, ey - 20, ex + 14, ey - 13);
    ctx.stroke();
  }

  // soft nose shadow (bridge + nostrils)
  ctx.strokeStyle = rgb(sc, 0.72);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(256, 248);
  ctx.quadraticCurveTo(253, 276, 256, 286);
  ctx.stroke();
  ctx.fillStyle = rgb(sc, 0.65);
  ctx.beginPath(); ctx.ellipse(251, 288, 3.2, 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(261, 288, 3.2, 2, 0, 0, Math.PI * 2); ctx.fill();

  // natural lips
  ctx.fillStyle = rgb(sc, 0.62);
  ctx.beginPath();
  ctx.moveTo(240, 314);
  ctx.quadraticCurveTo(250, 309, 256, 311);
  ctx.quadraticCurveTo(262, 309, 272, 314);
  ctx.quadraticCurveTo(256, 317, 240, 314);
  ctx.fill();
  ctx.fillStyle = 'rgba(135, 58, 56, 0.55)';
  ctx.beginPath();
  ctx.moveTo(241, 314);
  ctx.quadraticCurveTo(256, 323, 271, 314);
  ctx.quadraticCurveTo(256, 316, 241, 314);
  ctx.fill();

  // subtle hair tint at the very top crown
  const crown = ctx.createLinearGradient(0, 0, 0, 140);
  crown.addColorStop(0, rgb(hc, 1));
  crown.addColorStop(0.75, rgb(hc, 1));
  crown.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = crown;
  ctx.fillRect(0, 0, 512, 140);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSculptedHeadGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.11, 24, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // slightly narrower jaw/chin and subtle chin forward taper
    if (y < 0) {
      const k = Math.min(1, -y / 0.11);
      x *= 1 - k * 0.24;
      z *= 1 - k * 0.14;
      if (z > 0) z += k * 0.012;
    }
    pos.setXYZ(i, x, y * 1.12, z * 0.98);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeTorsoGeo(len: number, b: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.145 * b, 0.0),
    new THREE.Vector2(0.142 * b, len * 0.18),
    new THREE.Vector2(0.168 * b, len * 0.55),
    new THREE.Vector2(0.185 * b, len * 0.82),
    new THREE.Vector2(0.168 * b, len * 0.95),
    new THREE.Vector2(0.068 * b, len * 1.03),
    new THREE.Vector2(0.045, len * 1.04),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.scale(1, 1, 0.72);
  geo.computeVertexNormals();
  return geo;
}

function makeHipsGeo(b: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.138 * b, -0.08),
    new THREE.Vector2(0.165 * b, 0.0),
    new THREE.Vector2(0.152 * b, 0.09),
    new THREE.Vector2(0.142 * b, 0.12),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.scale(1, 1, 0.76);
  geo.computeVertexNormals();
  return geo;
}

function limb(r0: number, r1: number, len: number, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r0, r1, len, 12);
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
  private torchMesh!: THREE.Mesh;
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
    const topM = mk(spec.top, 0.92), botM = mk(spec.bottom, 0.92), skinM = mk(spec.skin, 0.72), hairM = mk(spec.hair, 0.84), shoeM = mk(spec.shoes ?? 0x18181a, 0.8);
    const hip = h * 0.5;
    this.hipH = hip;

    this.root.add(this.pelvis);
    this.pelvis.position.y = hip;

    // pelvis / hips (organic lathe, no flat rim)
    const hips = new THREE.Mesh(makeHipsGeo(b), botM);
    hips.castShadow = true;
    this.pelvis.add(hips);

    // torso (pivot at the waist, smooth LatheGeometry from waist to collar)
    this.pelvis.add(this.torso);
    this.torso.position.y = 0.08;
    const torsoLen = h * 0.3;
    const chest = new THREE.Mesh(makeTorsoGeo(torsoLen, b), topM);
    chest.castShadow = true;
    this.torso.add(chest);

    if (spec.extra === 'kurti') {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.148 * b, 0.215 * b, 0.48, 16, 1, true), topM);
      skirt.scale.set(1, 1, 0.78);
      skirt.material.side = THREE.DoubleSide;
      skirt.position.y = -0.15; skirt.castShadow = true;
      this.pelvis.add(skirt);
    }
    if (spec.extra === 'hood') {
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.042, 8, 16, Math.PI * 1.25), topM);
      hood.position.set(0, torsoLen - 0.01, -0.045); hood.rotation.x = Math.PI / 2.3;
      this.torso.add(hood);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.08, 0.04), topM);
      pocket.position.set(0, torsoLen * 0.22, 0.125 * b); this.torso.add(pocket);
    }
    if (spec.extra === 'jacket') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.026, 6, 14), topM);
      collar.position.set(0, torsoLen + 0.01, -0.01); collar.rotation.x = Math.PI / 2.1; this.torso.add(collar);
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.01, torsoLen * 0.85, 0.01), new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.7, roughness: 0.45 }));
      zip.position.set(0, torsoLen * 0.48, 0.132 * b); this.torso.add(zip);
    }

    // neck + sculpted head with painted face texture + ears
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.11, 12), skinM);
    neck.position.y = torsoLen + 0.04; this.torso.add(neck);
    this.torso.add(this.head);
    this.head.position.y = torsoLen + 0.11;

    const faceTex = makeFaceTexture(spec.skin, spec.hair);
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.72 });
    this.mats.push(faceMat);
    const skull = new THREE.Mesh(makeSculptedHeadGeo(), faceMat);
    skull.rotation.y = -Math.PI / 2; // aligns u=0.5 of the face texture straight forward (+Z)
    skull.position.y = 0.105; skull.castShadow = true;
    this.head.add(skull);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), skinM);
      ear.scale.set(0.35, 1.0, 0.7);
      ear.position.set(sx * 0.102, 0.105, -0.005);
      this.head.add(ear);
    }

    // natural hair (tilted BACK so the forehead/eyes are completely clear!)
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.49), hairM);
    hairCap.position.set(0, 0.112, -0.014);
    hairCap.scale.set(0.95, 1.08, 1.02);
    hairCap.rotation.x = 0.28; // tilts back off the forehead!
    hairCap.castShadow = true;
    this.head.add(hairCap);

    if (spec.hairStyle === 'long') {
      // sculpted back hair drape (behind the head, curving over shoulders)
      const backDrape = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.34, 14), hairM);
      backDrape.scale.set(1.0, 1, 0.48);
      backDrape.position.set(0, -0.04, -0.068);
      backDrape.rotation.x = 0.08;
      backDrape.castShadow = true;
      this.head.add(backDrape);
      // subtle thin side locks framing the temples/cheeks
      for (const sx of [-1, 1]) {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.22, 4, 8), hairM);
        lock.position.set(sx * 0.095, -0.01, 0.015);
        lock.rotation.x = 0.14;
        lock.rotation.z = sx * -0.08;
        this.head.add(lock);
      }
    } else if (spec.hairStyle === 'tied') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), hairM);
      bun.position.set(0, 0.085, -0.118); bun.castShadow = true;
      this.head.add(bun);
    } else {
      // short hair front fringe + back nape
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.28), hairM);
      fringe.position.set(0, 0.12, -0.002);
      fringe.scale.set(0.92, 1.0, 0.98);
      fringe.rotation.x = 0.06;
      this.head.add(fringe);
    }

    // arms (pivot at shoulder, matched joint radii so shoulders look seamless)
    const armLen = h * 0.17, foreLen = h * 0.155;
    const buildArm = (arm: THREE.Group, fore: THREE.Group, side: number) => {
      this.torso.add(arm);
      arm.position.set(side * (0.172 * b), torsoLen - 0.045, 0);
      const shoulderBall = new THREE.Mesh(new THREE.SphereGeometry(0.042 * b, 10, 8), topM);
      arm.add(shoulderBall);
      const upper = limb(0.042 * b, 0.035 * b, armLen, topM); arm.add(upper);
      const foreMat = spec.extra === 'kurti' || spec.name === 'MEERA' ? skinM : topM;
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.035 * b, 10, 8), foreMat);
      elbow.position.y = -armLen; arm.add(elbow);
      arm.add(fore); fore.position.y = -armLen;
      const lower = limb(0.035 * b, 0.027 * b, foreLen, foreMat); fore.add(lower);
      const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.028, 4, 8), skinM);
      hand.scale.set(0.85, 1, 1.1);
      hand.position.y = -foreLen - 0.02; fore.add(hand);
    };
    buildArm(this.armL, this.foreL, -1);
    buildArm(this.armR, this.foreR, 1);

    // legs (pivot at hip, matched joint radii + rounded shoes)
    const thighLen = hip * 0.52, shinLen = hip * 0.5;
    const buildLeg = (leg: THREE.Group, shin: THREE.Group, side: number) => {
      this.pelvis.add(leg);
      leg.position.set(side * 0.082 * b, -0.04, 0);
      const hipBall = new THREE.Mesh(new THREE.SphereGeometry(0.072 * b, 10, 8), botM);
      leg.add(hipBall);
      leg.add(limb(0.074 * b, 0.054 * b, thighLen, botM));
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.053 * b, 10, 8), botM);
      knee.position.y = -thighLen; leg.add(knee);
      leg.add(shin); shin.position.y = -thighLen;
      shin.add(limb(0.053 * b, 0.04 * b, shinLen, botM));
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.13, 4, 8), shoeM);
      foot.rotation.x = Math.PI / 2; foot.scale.set(1, 1, 0.72);
      foot.position.set(0, -shinLen - 0.02, 0.052); foot.castShadow = true;
      shin.add(foot);
    };
    buildLeg(this.legL, this.shinL, -1);
    buildLeg(this.legR, this.shinR, 1);

    // flashlight (held in the right hand; hidden when off)
    this.light = new THREE.SpotLight(0xffe6b8, 0, 12, 0.5, 0.6, 1.6);
    this.foreR.add(this.light);
    this.light.position.set(0, -foreLen, 0.05);
    this.foreR.add(this.lightTarget);
    this.lightTarget.position.set(0, -foreLen, 6);
    this.light.target = this.lightTarget;
    this.torchMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.023, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.6, roughness: 0.4 }));
    this.torchMesh.rotation.x = Math.PI / 2; this.torchMesh.position.set(0, -foreLen, 0.06);
    this.torchMesh.visible = false;
    this.foreR.add(this.torchMesh);

    this.root.traverse((o) => { o.frustumCulled = true; });
  }

  get position(): THREE.Vector3 { return this.root.position; }

  setFlashlight(on: boolean, intensity = 40): void {
    this.light.intensity = on ? intensity : 0;
    this.torchMesh.visible = on && intensity > 0;
  }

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

    // body height/pose + natural hip sway
    const sitHip = 0.5; // pelvis height on a bench (seat top ≈ 0.45)
    const hipY = sit ? sitHip : this.hipH - Math.abs(Math.sin(this.walkPhase)) * 0.028 * this.walkAmt;
    this.pelvis.position.y += (hipY - this.pelvis.position.y) * Math.min(1, dt * 10);
    const hipSway = sit ? 0 : (Math.sin(this.walkPhase) * 0.035 * this.walkAmt + Math.sin(ts * 0.7) * 0.018 * idle * (1 - this.walkAmt));
    this.pelvis.rotation.z += (hipSway - this.pelvis.rotation.z) * Math.min(1, dt * 8);
    this.pelvis.rotation.y += (Math.sin(this.walkPhase) * 0.06 * this.walkAmt - this.pelvis.rotation.y) * Math.min(1, dt * 8);

    const kLerp = Math.min(1, dt * 10);
    const swing = Math.sin(this.walkPhase) * 0.65 * this.walkAmt;
    if (sit) {
      this.legL.rotation.x += (-Math.PI / 2 + 0.06 - this.legL.rotation.x) * kLerp;
      this.legR.rotation.x += (-Math.PI / 2 - 0.04 - this.legR.rotation.x) * kLerp;
      this.shinL.rotation.x += (Math.PI / 2 - 0.14 - this.shinL.rotation.x) * kLerp;
      this.shinR.rotation.x += (Math.PI / 2 - 0.06 - this.shinR.rotation.x) * kLerp;
      this.legL.rotation.z += (-0.05 - this.legL.rotation.z) * kLerp;
      this.legR.rotation.z += (0.05 - this.legR.rotation.z) * kLerp;
    } else {
      this.legL.rotation.x += (swing - this.legL.rotation.x) * kLerp;
      this.legR.rotation.x += (-swing - this.legR.rotation.x) * kLerp;
      const kneeL = Math.max(0.04 * (1 - this.walkAmt), -Math.sin(this.walkPhase + 0.55) * 0.85 * this.walkAmt);
      const kneeR = Math.max(0.04 * (1 - this.walkAmt), Math.sin(this.walkPhase + 0.55) * 0.85 * this.walkAmt);
      this.shinL.rotation.x += (kneeL - this.shinL.rotation.x) * kLerp;
      this.shinR.rotation.x += (kneeR - this.shinR.rotation.x) * kLerp;
      this.legL.rotation.z += (-0.03 - this.legL.rotation.z) * kLerp;
      this.legR.rotation.z += (0.03 - this.legR.rotation.z) * kLerp;
    }

    // torso (natural breathing + counter-twist + subtle weight shift)
    const fear = this.fear;
    const talkLean = this.talking && !this.frozen ? 0.04 + Math.sin(ts * 2.4) * 0.025 : 0;
    const tx = breath + (fear > 0.01 ? 0.12 * fear : 0) + (this.walkAmt * 0.05) + talkLean;
    const ty = -Math.sin(this.walkPhase) * 0.09 * this.walkAmt + (this.talking && !this.frozen ? Math.sin(ts * 1.4) * 0.04 : 0);
    const tremble = fear > 0.01 && !this.frozen ? Math.sin(ts * 38) * 0.01 * fear : 0;
    const tz = tremble - hipSway * 0.6;
    this.torso.rotation.x += (tx - this.torso.rotation.x) * kLerp;
    this.torso.rotation.y += (ty - this.torso.rotation.y) * kLerp;
    this.torso.rotation.z += (tz - this.torso.rotation.z) * kLerp;

    // arms (relaxed natural bend at rest + asymmetric conversational gestures)
    const talkL = this.talking && !this.frozen ? (Math.sin(ts * 3.1) * 0.12 + Math.sin(ts * 1.7) * 0.08) - 0.18 : 0;
    const talkR = this.talking && !this.frozen ? (Math.sin(ts * 3.6 + 1.1) * 0.16 + Math.cos(ts * 2.0) * 0.1) - 0.28 : 0;
    const armLX = -swing * 0.72 - fear * 0.65 + (sit ? -0.22 : -0.04) + talkL + Math.sin(ts * 1.3) * 0.025 * idle;
    const armRX = swing * 0.72 - fear * 0.8 - (this.light.intensity > 0 ? 0.35 : 0) + (sit ? -0.18 : -0.04) + talkR + Math.sin(ts * 1.1) * 0.025 * idle;
    const armLZ = 0.07 + fear * 0.08 + breath * 0.6 + (this.talking && !this.frozen ? 0.05 : 0);
    const armRZ = -0.07 - fear * 0.08 - breath * 0.6 - (this.talking && !this.frozen ? 0.05 : 0);
    const foreLX = -0.22 - Math.max(0, -swing * 0.35) - fear * 0.9 - (sit ? 0.55 : 0) + (this.talking && !this.frozen ? -0.35 + Math.sin(ts * 2.9) * 0.12 : 0);
    const foreRX = -0.22 - Math.max(0, swing * 0.35) - fear * 1.0 - (this.light.intensity > 0 ? 0.45 : 0) - (sit ? 0.45 : 0) + (this.talking && !this.frozen ? -0.45 + Math.cos(ts * 3.3) * 0.14 : 0);
    this.armL.rotation.x += (armLX - this.armL.rotation.x) * kLerp;
    this.armR.rotation.x += (armRX - this.armR.rotation.x) * kLerp;
    this.armL.rotation.z += (armLZ - this.armL.rotation.z) * kLerp;
    this.armR.rotation.z += (armRZ - this.armR.rotation.z) * kLerp;
    this.foreL.rotation.x += (foreLX - this.foreL.rotation.x) * kLerp;
    this.foreR.rotation.x += (foreRX - this.foreR.rotation.x) * kLerp;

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


/** Shared authored model with independent mist materials per apparition. */
let watchmanAsset: Promise<THREE.Group> | undefined;
export function createWatchman(solid = false): THREE.Group {
  const g = new THREE.Group(); g.name = 'fog-watchman'; g.visible = false;
  watchmanAsset ??= new GLTFLoader().loadAsync(new URL('../../assets/watchman/exports/watchman-scare.glb', import.meta.url).href).then(a => a.scene);
  g.userData.loaded = watchmanAsset.then(source => {
    const model = clone(source);
    const box = new THREE.Box3().setFromObject(model);
    const scale = 2.2 / box.getSize(new THREE.Vector3()).y;
    model.scale.multiplyScalar(scale);
    model.position.set(-(box.min.x + box.max.x) * .5 * scale, -box.min.y * scale, -(box.min.z + box.max.z) * .5 * scale);
    model.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = false;
      o.morphTargetInfluences?.fill(0);
      const mist = (original: THREE.Material) => {
        const m = (original as THREE.MeshStandardMaterial).clone();
        m.transparent = !solid; m.opacity = solid ? 1 : .68; m.depthWrite = solid;
        if (!/MouthInterior|Teeth/.test(m.name)) { m.emissive.setHex(0x7294a5); m.emissiveIntensity = solid ? .045 : .22; }
        m.roughness = 1; m.metalness = 0;
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(mist) : mist(o.material);
    });
    g.add(model); g.userData.ready = true;
  });
  void g.userData.loaded.catch((error: unknown) => console.error('Watchman model failed to load', error));
  for (let i = 0; !solid && i < 5; i++) {
    const mist = glowSprite(0x7794a6, 1.15, .065);
    mist.position.set(Math.sin(i * 2.4) * .22, .25 + i * .4, -.12);
    mist.scale.y = .65; g.add(mist);
  }
  return g;
}

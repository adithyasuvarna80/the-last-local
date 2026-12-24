// Muddy trackside clearing: detailed twin railway line with overhead wires, a stalled local,
// mangrove thicket, thorny weeds, fog layers, rain, and the towering ruin with its arched entrance.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Physics } from '../core/physics';
import { G } from '../core/physics';
import type { Materials } from '../core/textures';
import { withRepeat } from '../core/textures';
import { mkBox, mergeInto, geoAt, rng, glowSprite, lightCone, type Env, type Interactable } from './util';

export const ARCH_Z = -10;           // front face of the ruin
export const TRACK1_Z = 11.6;        // stalled train
export const TRACK2_Z = 14.2;        // passing train (good ending)
const GAUGE = 1.676;

// ---------------------------------------------------------------------------
/** Low-detail but convincing ruin used for distant views (train window). */
export function buildRuinShell(mats: Materials): THREE.Group {
  const g = new THREE.Group();
  const mat = withRepeat(mats.plasterDark, 6, 8);
  const body = new THREE.Mesh(new THREE.BoxGeometry(14, 26, 24), mat);
  body.position.set(0, 13, -12); body.castShadow = false; g.add(body);
  const dark = new THREE.MeshBasicMaterial({ color: 0x030507 });
  for (let f = 0; f < 6; f++) for (let c = -2; c <= 2; c++) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.1), dark);
    w.position.set(c * 2.8, 4 + f * 3.6, 0.02); g.add(w);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 10), mats.rust);
  tank.position.set(-3, 27.4, -8); g.add(tank);
  g.rotation.y = 0;
  return g;
}

// ---------------------------------------------------------------------------
export function makeTrainCar(mats: Materials, len: number, litWindows: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(len, 3.3, 3.1), mats.trainPaint);
  body.position.y = 2.2; body.castShadow = true; body.receiveShadow = true; g.add(body);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(len + 0.02, 0.3, 3.12), new THREE.MeshStandardMaterial({ color: 0x8a2a2a, roughness: 0.6 }));
  stripe.position.y = 1.55; g.add(stripe);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, len, 12, 1, false, 0, Math.PI), mats.steel);
  roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2; roof.scale.set(0.5, 1, 1); roof.position.y = 3.85; g.add(roof);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(len - 1, 0.5, 2.6), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.9 }));
  skirt.position.y = 0.75; g.add(skirt);
  const winGeo = new THREE.PlaneGeometry(1.4, 1.0);
  const winMat = new THREE.MeshBasicMaterial({ color: litWindows ? 0xcfeee0 : 0x0a0e12 });
  const n = Math.floor(len / 2.4);
  for (let i = 0; i < n; i++) {
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(winGeo, winMat);
      w.position.set(-len / 2 + 1.4 + i * 2.4, 2.6, s * 1.56); w.rotation.y = s > 0 ? 0 : Math.PI; g.add(w);
      const bars = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: 0x222 }));
      bars.position.copy(w.position); bars.position.y += 0.1; bars.position.z += s * 0.01; g.add(bars);
    }
  }
  for (let i = 0; i < 4; i++) { // bogies
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 2.2), mats.steel);
    b.position.set(-len / 2 + 2.5 + i * ((len - 5) / 3), 0.5, 0); g.add(b);
  }
  return g;
}

// ---------------------------------------------------------------------------
function makeMangrove(mats: Materials, seed: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const bark: THREE.BufferGeometry[] = [];
  const leaf: THREE.BufferGeometry[] = [];
  const trunkH = 3.2 + r() * 2;
  const trunk = new THREE.CylinderGeometry(0.2, 0.34, trunkH, 9, 4);
  geoAt(trunk, 0, 1.6 + trunkH / 2 - 0.4, 0, (r() - 0.5) * 0.15, 0, (r() - 0.5) * 0.15);
  bark.push(trunk);
  // arching stilt roots
  const roots = 7 + Math.floor(r() * 5);
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + r() * 0.5;
    const out = 1.0 + r() * 1.7;
    const top = 1.3 + r() * 1.6;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.15, top, Math.sin(a) * 0.15),
      new THREE.Vector3(Math.cos(a) * out * 0.45, top + 0.35, Math.sin(a) * out * 0.45),
      new THREE.Vector3(Math.cos(a + 0.1) * out * 0.85, top * 0.4, Math.sin(a + 0.1) * out * 0.85),
      new THREE.Vector3(Math.cos(a + 0.12) * out, -0.15, Math.sin(a + 0.12) * out),
    ]);
    bark.push(new THREE.TubeGeometry(c, 10, 0.05 + r() * 0.05, 6, false));
  }
  // pneumatophores (breathing roots)
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, d = 0.8 + r() * 2.4;
    const h = 0.25 + r() * 0.35;
    bark.push(geoAt(new THREE.ConeGeometry(0.03, h, 5), Math.cos(a) * d, h / 2 - 0.1, Math.sin(a) * d));
  }
  // canopy
  for (let i = 0; i < 6; i++) {
    const ico = new THREE.IcosahedronGeometry(1.1 + r() * 0.9, 1);
    ico.scale(1.3, 0.75, 1.3);
    leaf.push(geoAt(ico, (r() - 0.5) * 2.2, trunkH + 1.6 + r() * 0.9, (r() - 0.5) * 2.2));
  }
  const b = mergeInto(g, bark, mats.bark);
  b.name = 'bark';
  mergeInto(g, leaf, mats.leaves, true);
  return g;
}

// ---------------------------------------------------------------------------
export class ExteriorEnv implements Env {
  group = new THREE.Group();
  moon: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  signalLight: THREE.PointLight;
  archLight: THREE.PointLight;
  upperWindowLight: THREE.PointLight;
  sparkLight: THREE.PointLight;
  focus = new THREE.Vector3(0, 1.6, 4);
  archInteract: Interactable;
  doorPivot = new THREE.Group();
  private doorTarget = 0.25;
  private doorAngle = 0.25;
  private signalMat: THREE.MeshBasicMaterial;
  private fogPlanes: THREE.Mesh[] = [];
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  rainOn = true;
  private sparks: THREE.Points;
  private sparkTimer = 0;
  private stalled: THREE.Group;
  private passing: THREE.Group;
  private proceduralTrack = new THREE.Group();
  private passingActive = false;
  private moonSprite: THREE.Sprite;
  private gust: THREE.Points;
  private gustT = -1;
  private ruinWinGlow: THREE.Mesh;
  private ripples: { m: THREE.Mesh; t: number }[] = [];

  constructor(private phys: Physics, private mats: Materials) {
    const g = this.group;
    const F = G.EXT;
    const r = rng(77);

    // ---- sky / lights
    this.hemi = new THREE.HemisphereLight(0x2a3a58, 0x0a0c0e, 0.9);
    g.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x7a98c8, 1.6);
    this.moon.position.set(-18, 34, -8);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90;
    this.moon.shadow.bias = -0.0004; this.moon.shadow.normalBias = 0.04;
    g.add(this.moon, this.moon.target);
    this.moonSprite = glowSprite(0xbfd2ff, 38, 0.8);
    this.moonSprite.position.set(-60, 85, -120);
    g.add(this.moonSprite);
    const stars = new THREE.BufferGeometry();
    const sp: number[] = [];
    for (let i = 0; i < 400; i++) { const a = r() * Math.PI * 2, e = 0.15 + r() * 1.2; sp.push(Math.cos(a) * Math.cos(e) * 180, Math.sin(e) * 180, Math.sin(a) * Math.cos(e) * 180); }
    stars.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    g.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xaab8d8, size: 1.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.6 })));

    // ---- ground
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), withRepeat(mats.mud, 34, 34));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
    for (let i = 0; i < 9; i++) { // puddles
      const w = new THREE.Mesh(new THREE.CircleGeometry(0.8 + r() * 1.6, 20), mats.water);
      w.rotation.x = -Math.PI / 2; w.position.set((r() - 0.5) * 16, 0.012, -7 + r() * 14); w.scale.y = 0.6 + r() * 0.6; g.add(w);
      this.ripples.push({ m: w, t: r() * 5 });
    }

    // ---- railway
    const embank = mkBox(g, 90, 0.35, 8.4, withRepeat(mats.ballast, 22, 2), 0, 0.17, 13.0, { tile: 4 });
    embank.scale.set(1, 1, 1);
    const slope = new THREE.Mesh(new THREE.BoxGeometry(90, 0.2, 2), withRepeat(mats.ballast, 22, 1)); slope.position.set(0, 0.05, 8.1); slope.rotation.x = 0.25; g.add(slope);
    const railProfile = new THREE.Shape();
    railProfile.moveTo(-0.065, 0); railProfile.lineTo(0.065, 0); railProfile.lineTo(0.065, 0.02); railProfile.lineTo(0.01, 0.04); railProfile.lineTo(0.01, 0.12);
    railProfile.lineTo(0.035, 0.135); railProfile.lineTo(0.035, 0.17); railProfile.lineTo(-0.035, 0.17); railProfile.lineTo(-0.035, 0.135); railProfile.lineTo(-0.01, 0.12);
    railProfile.lineTo(-0.01, 0.04); railProfile.lineTo(-0.065, 0.02); railProfile.closePath();
    const railLen = 90;
    const railGeo = new THREE.ExtrudeGeometry(railProfile, { depth: railLen, bevelEnabled: false });
    railGeo.translate(0, 0, -railLen / 2); railGeo.rotateY(Math.PI / 2);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.35, metalness: 0.9 });
    for (const tz of [TRACK1_Z, TRACK2_Z]) for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, railMat); rail.position.set(0, 0.34, tz + s * GAUGE / 2); rail.castShadow = true; this.proceduralTrack.add(rail);
    }
    const sleeperGeo = new THREE.BoxGeometry(0.26, 0.2, 2.6);
    const sleepers = new THREE.InstancedMesh(sleeperGeo, mats.sleeper, 2 * 140);
    const mtx = new THREE.Matrix4(); let si = 0;
    for (const tz of [TRACK1_Z, TRACK2_Z]) for (let i = 0; i < 140; i++) {
      mtx.makeTranslation(-45 + i * 0.65, 0.3, tz); sleepers.setMatrixAt(si++, mtx);
    }
    sleepers.castShadow = true; sleepers.receiveShadow = true; this.proceduralTrack.add(sleepers); g.add(this.proceduralTrack);
    // overhead masts, gantry beams and wires
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.6, metalness: 0.7 });
    const wirePts: number[] = [];
    const masts: number[] = [];
    for (let x = -42; x <= 42; x += 14) masts.push(x);
    masts.forEach((x) => {
      for (const z of [9.2, 17.0]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 8.5, 0.22), mastMat); m.position.set(x, 4.2, z); m.castShadow = true; g.add(m); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 8.2), mastMat); beam.position.set(x, 7.6, 13.1); g.add(beam);
    });
    for (let i = 0; i < masts.length - 1; i++) {
      for (const tz of [TRACK1_Z, TRACK2_Z]) {
        const x0 = masts[i], x1 = masts[i + 1];
        let prev = new THREE.Vector3(x0, 6.4, tz);
        for (let k = 1; k <= 8; k++) {
          const u = k / 8; const p = new THREE.Vector3(x0 + (x1 - x0) * u, 6.4 - Math.sin(u * Math.PI) * 0.35, tz);
          // snapped contact wire on track 1 between the 3rd and 4th mast
          if (tz === TRACK1_Z && i === 3) { prev = p; continue; }
          wirePts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z); prev = p;
        }
      }
    }
    const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3)), new THREE.LineBasicMaterial({ color: 0x20252a }));
    g.add(wires);
    // the failed overhead wire, dangling toward the train, sparking
    const dang = new THREE.CatmullRomCurve3([new THREE.Vector3(masts[3], 6.4, TRACK1_Z), new THREE.Vector3(masts[3] + 3, 5.9, TRACK1_Z), new THREE.Vector3(masts[3] + 5, 3.4, TRACK1_Z + 0.2), new THREE.Vector3(masts[3] + 5.6, 0.9, TRACK1_Z + 0.9)]);
    const dwire = new THREE.Mesh(new THREE.TubeGeometry(dang, 24, 0.018, 5), new THREE.MeshStandardMaterial({ color: 0x2a2f34, metalness: 0.8, roughness: 0.4 }));
    g.add(dwire);
    const dangEnd = dang.getPoint(1);
    this.sparkLight = new THREE.PointLight(0x9fc8ff, 0, 14, 2); this.sparkLight.position.copy(dangEnd).add(new THREE.Vector3(0, 0.4, 0)); g.add(this.sparkLight);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Array(30 * 3).fill(0), 3));
    this.sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ color: 0xcfe6ff, size: 0.06, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.sparks.position.copy(dangEnd); g.add(this.sparks);

    // stalled local on track 1
    this.stalled = makeTrainCar(mats, 22, true);
    this.stalled.position.set(-8, 0.35, TRACK1_Z); g.add(this.stalled);
    const tl = new THREE.PointLight(0xbfe8d8, 25, 14, 2); tl.position.set(-6, 3, TRACK1_Z - 2.4); g.add(tl);
    this.passing = makeTrainCar(mats, 26, true);
    this.passing.position.set(-80, 0.35, TRACK2_Z); this.passing.visible = false; g.add(this.passing);

    // signal pole with sodium lamp
    this.signalMat = new THREE.MeshBasicMaterial({ color: 0xff9838 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 6.2, 8), mastMat); pole.position.set(7.5, 3.1, 8.0); pole.castShadow = true; g.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), this.signalMat); lamp.position.set(7.5, 6.0, 8.0); g.add(lamp);
    const lampGlow = glowSprite(0xff9838, 3.2, 0.9); lampGlow.position.copy(lamp.position); g.add(lampGlow);
    this.signalLight = new THREE.PointLight(0xff8e2b, 160, 34, 1.7); this.signalLight.position.set(7.4, 5.8, 8.2); this.signalLight.castShadow = false; g.add(this.signalLight);
    const signalCone = lightCone(0.22, 2.7, 5.8, 0xff9838, 0.055);
    signalCone.position.set(7.5, 3.1, 8.0);
    g.add(signalCone);

    // broken boundary fence between clearing and tracks
    const postGeo = new THREE.BoxGeometry(0.1, 1.5, 0.1);
    for (let x = -10; x <= 10; x += 1.6) {
      const p = new THREE.Mesh(postGeo, mats.wood); p.position.set(x, 0.75, 8.8); p.rotation.z = (r() - 0.5) * 0.25; p.rotation.x = (r() - 0.5) * 0.15; p.castShadow = true; g.add(p);
    }
    const wireF: number[] = [];
    for (let x = -10; x < 10; x += 1.6) for (const y of [0.5, 0.95, 1.35]) if (r() > 0.2) wireF.push(x, y - 0.04 * r(), 8.8, x + 1.6, y - 0.08 * r(), 8.8);
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wireF, 3)), new THREE.LineBasicMaterial({ color: 0x4a4038 })));

    // ---- mangroves (variants cloned around the clearing)
    const variants = [1, 2, 3, 4, 5].map((s) => makeMangrove(mats, s * 31));
    const spots: [number, number, number][] = [
      [-11, 6, 1.1], [-12.5, 0, 1.3], [-11.5, -5, 1.0], [-13, -9.5, 1.4], [11, 6.5, 1.2], [12.5, 0.5, 1.2], [11.2, -4.5, 1.0], [13, -9, 1.3],
      [-18, 4, 1.5], [-20, -4, 1.6], [18, 3, 1.5], [20, -5, 1.6], [-7, -14, 1.2], [8, -14, 1.2], [-25, 10, 1.5], [24, 9, 1.5], [-4.5, 7.2, 0.7], [5.8, 7.4, 0.8],
    ];
    spots.forEach(([x, z, s], i) => {
      const m = variants[i % variants.length].clone();
      m.position.set(x, 0, z); m.rotation.y = r() * Math.PI * 2; m.scale.setScalar(s); g.add(m);
      const wp = new THREE.Mesh(new THREE.CircleGeometry(2.4 * s, 18), mats.water); wp.rotation.x = -Math.PI / 2; wp.position.set(x, 0.015, z); g.add(wp);
    });
    // thorny weeds (instanced blades)
    const bladeGeo = new THREE.ConeGeometry(0.035, 1.4, 4); bladeGeo.translate(0, 0.7, 0);
    const blades = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0x2a3d27, roughness: 0.9, side: THREE.DoubleSide }), 1400);
    const col = new THREE.Color();
    for (let i = 0; i < 1400; i++) {
      let x = (r() - 0.5) * 22, z = -9 + r() * 17.5;
      if (Math.abs(x) < 1.6 && z < 7) { x += x < 0 ? -2.5 : 2.5; } // keep a path clear
      const s = 0.6 + r() * 1.1;
      mtx.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5)), new THREE.Vector3(s, s * (0.8 + r() * 0.8), s));
      blades.setMatrixAt(i, mtx); blades.setColorAt(i, col.setHSL(0.25 + r() * 0.08, 0.35, 0.1 + r() * 0.1));
    }
    blades.castShadow = true; g.add(blades);

    // ---- the ruin
    const bld = withRepeat(mats.plaster, 1, 1);
    const front = new THREE.Shape();
    front.moveTo(-12, 0); front.lineTo(12, 0); front.lineTo(12, 26); front.lineTo(-12, 26); front.lineTo(-12, 0);
    const arch = new THREE.Path();
    arch.moveTo(-1.7, 0); arch.lineTo(-1.7, 3.4); arch.absarc(0, 3.4, 1.7, Math.PI, 0, true); arch.lineTo(1.7, 0); arch.lineTo(-1.7, 0);
    front.holes.push(arch);
    const fGeo = new THREE.ExtrudeGeometry(front, { depth: 1.4, bevelEnabled: false, curveSegments: 20 });
    const fuv = fGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) / 3, fuv.getY(i) / 3);
    const facade = new THREE.Mesh(fGeo, bld); facade.position.set(0, 0, ARCH_Z - 1.4); facade.castShadow = true; facade.receiveShadow = true; g.add(facade);
    for (const [x, w, d, h] of [[-13.5, 3, 20, 20], [13.5, 3, 20, 24]] as const) mkBox(g, w, h, d, bld, x, h / 2, ARCH_Z - 10, { tile: 3 });
    mkBox(g, 24, 26, 18, withRepeat(mats.plasterDark, 1, 1), 0, 13, ARCH_Z - 10.7, { tile: 3 });  // body behind the facade
    mkBox(g, 3.4, 4.2, 12, new THREE.MeshBasicMaterial({ color: 0x010203 }), 0, 2.1, ARCH_Z - 7, { cast: false });  // dark vestibule behind arch
    // cornice bands + pilasters
    for (let f = 0; f < 7; f++) mkBox(g, 24.6, 0.3, 0.5, mats.concrete, 0, 3.6 + f * 3.6, ARCH_Z + 0.15, { tile: 2 });
    for (const x of [-11.5, -6, 6, 11.5]) mkBox(g, 0.8, 26, 0.5, mats.concrete, x, 13, ARCH_Z + 0.1, { tile: 2 });
    // arch surround + steps
    mkBox(g, 4.4, 0.3, 0.7, mats.concrete, 0, 0.15, ARCH_Z + 0.3, { tile: 1.5 });
    for (let i = 0; i < 3; i++) mkBox(g, 4.8 + i * 0.6, 0.12, 0.5, mats.concrete, 0, 0.06 + i * 0.0, ARCH_Z + 0.9 + i * 0.5, { tile: 1.5 });
    // windows (instanced frames + dark recess; some frames are broken)
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x020304 });
    const frameGeo = new THREE.BoxGeometry(1, 1, 1);
    const frames = new THREE.InstancedMesh(frameGeo, mats.plasterDark, 600);
    let fi = 0;
    const addFrame = (x: number, y: number, z: number, sx: number, sy: number, rz = 0) => {
      mtx.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(sx, sy, 0.18));
      frames.setMatrixAt(fi++, mtx);
    };
    const recesses: THREE.BufferGeometry[] = [];
    let litPos: THREE.Vector3 | null = null;
    for (let f = 0; f < 6; f++) for (const x of [-9, -6, -3, 0, 3, 6, 9]) {
      if (f === 0 && Math.abs(x) < 3.1) continue;
      const y = 5.2 + f * 3.6, z = ARCH_Z + 0.02;
      recesses.push(geoAt(new THREE.PlaneGeometry(1.5, 2.2), x, y, z));
      addFrame(x, y + 1.15, z + 0.04, 1.8, 0.14); addFrame(x, y - 1.15, z + 0.04, 1.8, 0.14);
      if (r() > 0.2) addFrame(x - 0.82, y, z + 0.04, 0.14, 2.3, (r() - 0.5) * 0.15);
      if (r() > 0.25) addFrame(x + 0.82, y, z + 0.04, 0.14, 2.3, (r() - 0.5) * 0.15);
      if (r() > 0.5) addFrame(x, y, z + 0.04, 0.08, 2.2);
      if (f === 3 && x === 3) litPos = new THREE.Vector3(x, y, z);
    }
    frames.count = fi; frames.castShadow = true; g.add(frames);
    mergeInto(g, recesses.map((x) => x), darkMat, false);
    this.ruinWinGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.1), new THREE.MeshBasicMaterial({ color: 0xe6a85a, transparent: true, opacity: 0 }));
    this.ruinWinGlow.position.copy(litPos!).add(new THREE.Vector3(0, 0, 0.03)); g.add(this.ruinWinGlow);
    this.upperWindowLight = new THREE.PointLight(0xe6a85a, 0, 16, 2); this.upperWindowLight.position.copy(litPos!).add(new THREE.Vector3(0, 0, 1.5)); g.add(this.upperWindowLight);
    // roof water tank, parapet rubble
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 12), mats.rust); tank.position.set(-5, 27.5, ARCH_Z - 6); g.add(tank);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), mats.steel); l.position.set(-5 + dx, 26.3, ARCH_Z - 6 + dz); g.add(l); }
    // hanging vines
    const vineGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const x = -11 + r() * 22, len = 3 + r() * 9, y = 26 - r() * 4;
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, y, ARCH_Z + 0.2), new THREE.Vector3(x + (r() - 0.5), y - len * 0.5, ARCH_Z + 0.35), new THREE.Vector3(x + (r() - 0.5) * 1.4, y - len, ARCH_Z + 0.25)]);
      vineGeos.push(new THREE.TubeGeometry(c, 8, 0.025 + r() * 0.03, 4));
    }
    mergeInto(g, vineGeos, new THREE.MeshStandardMaterial({ color: 0x1a2a1a, roughness: 1 }), false);

    // door (partially ajar; swings open by itself in scene 5)
    const doorMat = withRepeat(mats.wood, 1, 1);
    this.doorPivot.position.set(-1.45, 0, ARCH_Z - 0.35);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.2, 0.14), doorMat); leaf.position.set(0.72, 1.6, 0); leaf.castShadow = true; this.doorPivot.add(leaf);
    for (const y of [0.6, 1.6, 2.6]) { const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.2), mats.steel); hinge.position.set(0.05, y, 0); this.doorPivot.add(hinge); }
    g.add(this.doorPivot);
    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.2, 0.14), doorMat); rightLeaf.position.set(0.82, 1.6, ARCH_Z - 0.35); rightLeaf.rotation.y = -0.05; g.add(rightLeaf);
    this.archLight = new THREE.PointLight(0x5b8a76, 14, 9, 2); this.archLight.position.set(0, 2.6, ARCH_Z + 1.5); g.add(this.archLight);

    // crumbling masonry pillar + rubble (Rohan stops here per §2.2)
    mkBox(g, 0.95, 3.2, 0.95, mats.brick, -2.6, 1.6, -5.8, { tile: 2 });
    const top = mkBox(g, 0.95, 0.5, 0.95, mats.brick, -2.6, 3.2, -5.8, { tile: 2 }); top.rotation.set(0.08, 0.3, 0.14);
    phys.addBox(-2.6, 1.6, -5.8, 1.0, 3.2, 1.0, F);
    const rub = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.22, 0.28), mats.brick, 60);
    for (let i = 0; i < 60; i++) {
      mtx.compose(new THREE.Vector3(-2.6 + (r() - 0.5) * 3.4, 0.1, -5.8 + (r() - 0.5) * 3.4), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(0.6 + r() * 0.9, 0.6 + r() * 0.9, 0.6 + r() * 0.9));
      rub.setMatrixAt(i, mtx);
    }
    rub.castShadow = true; g.add(rub);

    // ---- fog layers
    const fogTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const ctx = c.getContext('2d')!;
      for (let i = 0; i < 90; i++) {
        const x = r() * 256, y = r() * 256, rad = 30 + r() * 60;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gr;
        for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { ctx.save(); ctx.translate(ox, oy); ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.3); ctx.fill(); ctx.restore(); }
      }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); return t;
    })();
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshBasicMaterial({ map: fogTex.clone(), transparent: true, opacity: 0.55 - i * 0.12, color: 0x6a7f94, depthWrite: false, blending: THREE.NormalBlending }));
      p.material.map!.needsUpdate = true;
      p.rotation.x = -Math.PI / 2; p.position.y = 0.45 + i * 0.7; g.add(p); this.fogPlanes.push(p);
    }

    // ---- rain
    const N = 900;
    this.rainPos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) {
      const x = (r() - 0.5) * 36, y = r() * 16, z = (r() - 0.5) * 36;
      this.rainPos.set([x, y, z, x - 0.05, y + 0.5, z - 0.02], i * 6);
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x8fa6bf, transparent: true, opacity: 0.22, fog: false }));
    this.rain.frustumCulled = false; g.add(this.rain);

    // dust gust for the door opening
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(new Array(120 * 3).fill(0), 3));
    this.gust = new THREE.Points(gg, new THREE.PointsMaterial({ color: 0x9a9488, size: 0.09, transparent: true, opacity: 0, depthWrite: false }));
    g.add(this.gust);

    // ---- colliders (player bounds, fence, steps)
    phys.addBoxMinMax(-30, -1, -9.95, 30, 12, -12, F);      // facade (aligned with ARCH_Z = -10 so steps are reachable)
    phys.addBoxMinMax(-30, -1, 8.4, 30, 12, 12, F);          // fence / tracks side
    phys.addBoxMinMax(-12, -1, -12, -9.6, 12, 12, F);        // west thicket
    phys.addBoxMinMax(9.6, -1, -12, 12, 12, 12, F);          // east thicket
    phys.addBoxMinMax(-30, -2, -30, 30, 0, 30, F);       // ground

    this.archInteract = { id: 'enter_building', label: '[E] Examine the arched entrance', pos: new THREE.Vector3(0, 1.4, ARCH_Z + 0.5), radius: 5.5, maxAngle: 0.9 };
  }

  /** Swap exterior placeholders for the compact Blender GLBs; keep placeholders if loading fails. */
  async loadModels(): Promise<void> {
    const loader = new GLTFLoader();
    const base = document.baseURI;
    const [train, track] = await Promise.allSettled([
      loader.loadAsync(new URL('models/mumbai_local_exterior.glb', base).href),
      loader.loadAsync(new URL('models/rail_track_10m.glb', base).href),
    ]);
    if (train.status === 'fulfilled') {
      const oldStalled = this.stalled, oldPassing = this.passing;
      this.stalled = train.value.scene;
      this.stalled.position.copy(oldStalled.position);
      this.stalled.position.y = 0.5;
      this.stalled.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
      this.passing = train.value.scene.clone(true);
      this.passing.scale.x = 26 / 22;
      this.passing.position.copy(oldPassing.position);
      this.passing.position.y = 0.5;
      this.passing.visible = oldPassing.visible;
      this.group.remove(oldStalled, oldPassing);
      this.group.add(this.stalled, this.passing);
    } else console.warn('Could not load exterior train model', train.reason);
    if (track.status === 'fulfilled') {
      this.proceduralTrack.visible = false;
      const model = track.value.scene;
      for (const z of [TRACK1_Z, TRACK2_Z]) for (let i = -4; i <= 4; i++) {
        const section = model.clone(true);
        section.position.set(i * 10, -0.1, z);
        this.group.add(section);
      }
    } else console.warn('Could not load railway track model', track.reason);
  }

  /** scene 5: the heavy door swings inward without being pushed */
  openDoor(): void { this.doorTarget = 1.35; this.gustT = 0; }
  setSignal(intensity: number) { this.signalLight.intensity = intensity; }

  setMood(mood: 'night' | 'dawn'): void {
    const dawn = mood === 'dawn';
    this.hemi.color.set(dawn ? 0x9fb4c8 : 0x2a3a58); this.hemi.groundColor.set(dawn ? 0x3a3a34 : 0x0a0c0e); this.hemi.intensity = dawn ? 1.5 : 0.9;
    this.moon.color.set(dawn ? 0xffc890 : 0x7a98c8); this.moon.intensity = dawn ? 2.2 : 1.6;
    this.moon.position.set(dawn ? 40 : -18, dawn ? 12 : 34, dawn ? 10 : -8);
    this.moonSprite.material.color.set(dawn ? 0xffd9a0 : 0xbfd2ff);
    this.signalLight.intensity = dawn ? 30 : 160;
    this.rainOn = !dawn;
    this.rain.visible = !dawn;
    this.fogPlanes.forEach((p, i) => ((p.material as THREE.MeshBasicMaterial).color.set(dawn ? 0xc8d0d4 : 0x6a7f94), ((p.material as THREE.MeshBasicMaterial).opacity = (dawn ? 0.3 : 0.55) - i * 0.1)));
  }

  /** a dawn local rumbles past on the far track */
  startTrainPass(): void { this.passing.visible = true; this.passing.position.x = -70; this.passingActive = true; }
  get passingX(): number { return this.passing.position.x; }

  update(dt: number, t: number): void {
    // signal flicker
    if (this.signalLight.intensity > 50) this.signalLight.intensity = 150 + Math.sin(t * 3) * 16 + (Math.random() < 0.02 ? -70 : 0);
    // sparks from the snapped wire
    this.sparkTimer -= dt;
    if (this.sparkTimer <= 0) {
      this.sparkTimer = 0.4 + Math.random() * 2.2;
      this.sparkLight.intensity = 90;
      const pos = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, (Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6);
      pos.needsUpdate = true; (this.sparks.material as THREE.PointsMaterial).opacity = 1;
    }
    this.sparkLight.intensity *= Math.pow(0.0004, dt);
    const sm = this.sparks.material as THREE.PointsMaterial; sm.opacity = Math.max(0, sm.opacity - dt * 4);
    // fog drift
    this.fogPlanes.forEach((p, i) => { const m = (p.material as THREE.MeshBasicMaterial).map!; m.offset.x += dt * 0.004 * (i + 1); m.offset.y += dt * 0.002 * (i + 1); });
    // door
    this.doorAngle += (this.doorTarget - this.doorAngle) * Math.min(1, dt * 0.9);
    this.doorPivot.rotation.y = this.doorAngle;
    // gust
    if (this.gustT >= 0) {
      this.gustT += dt;
      const pos = this.gust.geometry.attributes.position as THREE.BufferAttribute;
      const mat = this.gust.material as THREE.PointsMaterial;
      if (this.gustT < 0.05) { for (let i = 0; i < pos.count; i++) pos.setXYZ(i, (Math.random() - 0.5) * 2.4, Math.random() * 3, ARCH_Z + 0.3); }
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + (Math.random() - 0.5) * dt, pos.getY(i) + (Math.random() - 0.4) * dt * 0.6, pos.getZ(i) + dt * (3.5 + (i % 7)));
      pos.needsUpdate = true; mat.opacity = Math.max(0, 0.7 - this.gustT * 0.3);
      if (this.gustT > 2.5) this.gustT = -1;
    }
    // rain follows the player
    if (this.rainOn) {
      const cx = this.focus.x, cz = this.focus.z;
      const p = this.rainPos;
      for (let i = 0; i < p.length; i += 6) {
        const fall = dt * 14;
        p[i + 1] -= fall; p[i + 4] -= fall;
        if (p[i + 1] < 0) { const nx = cx + (Math.random() - 0.5) * 36, nz = cz + (Math.random() - 0.5) * 36, ny = 14 + Math.random() * 3; p[i] = nx; p[i + 1] = ny; p[i + 2] = nz; p[i + 3] = nx - 0.05; p[i + 4] = ny + 0.5; p[i + 5] = nz - 0.02; }
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    // passing train
    if (this.passingActive) {
      this.passing.position.x += dt * 22;
      if (this.passing.position.x > 90) { this.passingActive = false; this.passing.visible = false; }
    }
    // subtle rain-ripple shimmer on clearing puddles
    if (this.rainOn) {
      for (const rp of this.ripples) rp.m.scale.x = 1 + Math.sin(t * 2.6 + rp.t) * 0.018;
    }
  }

  setUpperWindowLight(on: boolean): void {
    (this.ruinWinGlow.material as THREE.MeshBasicMaterial).opacity = on ? 0.95 : 0;
    this.upperWindowLight.intensity = on ? 60 : 0;
  }

  reset(): void {
    this.doorTarget = 0.25; this.doorAngle = 0.25; this.doorPivot.rotation.y = 0.25; this.gustT = -1;
    this.setMood('night'); this.setUpperWindowLight(false);
    this.passing.visible = false; this.passingActive = false;
  }
}

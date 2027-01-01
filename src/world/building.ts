// The abandoned building: ground-floor hall, twin staircases, 2nd-floor landing + records room,
// 3rd-floor hall + sealed room (clock & bell). Real colliders (Rapier) for walls, slabs and every stair step.
//
//  z ↑ (north is -Z)            Ground hall x∈[-3.5,3.5], z∈[-20.5,5.4]
//  Flight A (west)  y 0→3.8      x∈[-3.3,-0.5], z -7→-14      F2 platform + records room (west)
//  Flight B (east)  y 3.8→7.6    x∈[0.5,3.3],   z -14→-7      F3 hall (south) + sealed room (east)
import * as THREE from 'three';
import { FourthFloor } from './fourth-floor';
import type { Physics } from '../core/physics';
import { G } from '../core/physics';
import type { Materials } from '../core/textures';
import { withRepeat } from '../core/textures';
import { mkBox, wall, glowSprite, lightCone, textPlane, rng, type Env } from './util';
import { createWatchman } from './characters';
import { drawPhoto } from '../core/ui';

export const Y2 = 3.8;
export const Y3 = 7.6;
export const YT = 11.4;
const STEPS = 14;
const RISE = Y2 / STEPS;

export const POS = {
  start: new THREE.Vector3(0, 0, 3.2),
  doorInside: new THREE.Vector3(0, 1.4, 5.0),
  newspaper: new THREE.Vector3(-2.4, 0.15, -2.5),
  firstPhoto: new THREE.Vector3(-3.1, 1.6, -1.6),
  stairsFoot: new THREE.Vector3(-1.9, 0, -6.2),
  platform: new THREE.Vector3(0, Y2, -17),
  recordsDoor: new THREE.Vector3(-3.5, Y2, -17.8),
  chair: new THREE.Vector3(-9.0, Y2 + 0.4, -17.6),
  drawer: new THREE.Vector3(-9.55, Y2 + 0.8, -18.2),
  ticket: new THREE.Vector3(-9.75, Y2 + 0.8, -18.2),
  table: new THREE.Vector3(-8.2, Y2 + 0.85, -14.9),
  register: new THREE.Vector3(-6.4, Y2 + 0.9, -19.6),
  cassette: new THREE.Vector3(-5.0, Y2 + 0.15, -13.9),
  sealedDoor: new THREE.Vector3(3.5, Y3 + 1.2, -4.7),
  clock: new THREE.Vector3(10.6, Y3 + 2.0, -7.9),
  bell: new THREE.Vector3(8.6, Y3 + 1.2, -7.9),
  note: new THREE.Vector3(5.2, Y3 + 0.2, -11.3),
  hallEnd: new THREE.Vector3(0, 0, -17.5),
};

export class BuildingEnv implements Env {
  group = new THREE.Group();
  fourth: FourthFloor;
  private hiddenBelow = new Map<THREE.Object3D, boolean>();
  private belowRoof: THREE.Object3D[] | null = null;
  cullBelowRoof(above: boolean): void {
    this.belowRoof ??= this.group.children.filter(o => o !== this.fourth.group && !(o instanceof THREE.Light) && new THREE.Box3().setFromObject(o).max.y < 7.5);
    if(above) { for(const o of this.belowRoof) { if(!this.hiddenBelow.has(o)) this.hiddenBelow.set(o,o.visible); o.visible=false; } }
    else { for(const [o,v] of this.hiddenBelow) o.visible=v; this.hiddenBelow.clear(); }
    for(const l of this.lamps) l.light.visible=!above || l.light.position.y > 8.8;
    this.hemi.intensity=above?0.7:0.55;
  }
  lamps: { light: THREE.PointLight; base: number; initialBase: number; flicker: number }[] = [];
  hemi: THREE.HemisphereLight;
  exitGlow: THREE.PointLight;
  beacon: THREE.PointLight;
  doorPivot = new THREE.Group();
  sealedPivot = new THREE.Group();
  chairMesh!: THREE.Group;
  drawerMesh!: THREE.Mesh;
  ticketMesh!: THREE.Mesh;
  registerMesh!: THREE.Mesh;
  photoMesh!: THREE.Mesh;
  clothMesh!: THREE.Mesh;
  cassetteMesh!: THREE.Mesh;
  newsMesh!: THREE.Mesh;
  noteMesh!: THREE.Mesh;
  bellMesh!: THREE.Group;
  clockMesh!: THREE.Mesh;
  clockCanvas!: HTMLCanvasElement;
  watchman: THREE.Group;
  shadowFigure: THREE.Group;
  private dust: THREE.Points;
  private doorAngle = 1.0;
  private doorTarget = 1.0;
  private sealedAngle = 0;
  private sealedTarget = 0;
  private chairTarget = new THREE.Vector3();
  private drawerTarget = 0;
  private clothAnim = 0;
  private chairCollider: any = null;
  private sealedCollider: any = null;
  private shadowAnim: { path: THREE.Vector3[]; speed: number; t: number } | null = null;
  private drips: { pos: THREE.Vector3; t: number; mesh: THREE.Mesh }[] = [];
  private shafts: THREE.Mesh[] = [];
  private frameProp: THREE.Mesh | null = null;
  private frameStart = 0;
  onFrameCrash: () => void = () => {};
  private frameCrashed = false;

  constructor(private phys: Physics, private mats: Materials) {
    const g = this.group;
    const B = G.BLDG;
    const r = rng(9);
    const plaster = mats.plaster;
    const dark = mats.plasterDark;
    const floor = mats.floorTile;
    const col = { phys, group: B };

    this.hemi = new THREE.HemisphereLight(0x25344a, 0x0a0a0a, 0.55);
    g.add(this.hemi);

    // ---- slabs ----------------------------------------------------------
    mkBox(g, 7.8, 0.5, 26.6, floor, 0, -0.25, -7.7, { collide: col, tile: 2 });                  // ground
    mkBox(g, 7.0, 0.3, 6.5, floor, 0, Y2 - 0.15, -17.25, { collide: col, tile: 2 });             // F2 platform
    mkBox(g, 7.2, 0.3, 7.7, floor, -6.85, Y2 - 0.15, -16.65, { collide: col, tile: 2 });         // records room
    mkBox(g, 7.0, 0.3, 12.4, floor, 0, Y3 - 0.15, -0.8, { collide: col, tile: 2 });              // F3 hall
    mkBox(g, 7.9, 0.3, 9.8, floor, 7.15, Y3 - 0.15, -7.9, { collide: col, tile: 2 });            // sealed room
    this.fourth = new FourthFloor(phys, mats);
    g.add(this.fourth.group);
    mkBox(g, 7.4, 0.25, 8.0, dark, -6.85, Y3 + 0.12, -16.6, { tile: 3, cast: false });           // records ceiling

    // ---- outer walls ----------------------------------------------------
    wall(g, phys, B, plaster, 'x', 5.4, -3.7, 3.7, 0, YT, 0.4, [
      { a0: -1.45, a1: 1.55, y0: 0, y1: 3.3 },
      { a0: -2.7, a1: -0.9, y0: 8.8, y1: 10.5 }, { a0: 0.9, a1: 2.7, y0: 8.8, y1: 10.5 },
      { a0: -1.6, a1: 1.6, y0: 5.0, y1: 6.6 },
    ], 3);
    wall(g, phys, B, plaster, 'x', -20.5, -10.7, 3.7, 0, YT, 0.4, [], 3);                          // north
    wall(g, phys, B, plaster, 'z', -3.5, -20.7, 5.6, 0, YT, 0.4, [{ a0: -19.0, a1: -16.6, y0: Y2, y1: Y2 + 2.6 }], 3);   // west (records door)
    wall(g, phys, B, plaster, 'z', 3.5, -20.7, 5.6, 0, YT, 0.4, [{ a0: -5.8, a1: -3.6, y0: Y3, y1: Y3 + 2.7 }], 3);        // east (sealed door)
    // records room walls
    wall(g, phys, B, plaster, 'z', -10.5, -20.7, -12.8, Y2 - 0.2, Y3, 0.4, [], 3);
    wall(g, phys, B, plaster, 'x', -12.9, -10.7, -3.3, Y2 - 0.2, Y3, 0.4, [], 3);
    // sealed room walls
    wall(g, phys, B, plaster, 'z', 11.1, -13.0, -2.8, Y3 - 0.2, YT, 0.4, [], 3);
    wall(g, phys, B, plaster, 'x', -13.0, 3.3, 11.3, Y3 - 0.2, YT, 0.4, [], 3);
    wall(g, phys, B, plaster, 'x', -2.8, 3.3, 11.3, Y3 - 0.2, YT, 0.4, [], 3);

    // ---- stairs (visible discrete steps + smooth invisible ramp colliders for effortless climbing) -----
    const stairMat = withRepeat(mats.concrete, 1, 1);
    for (let i = 0; i < STEPS; i++) {
      const topA = (i + 1) * RISE;
      mkBox(g, 2.8, topA, 0.5, stairMat, -1.9, topA / 2, -7.25 - i * 0.5, { tile: 1.6 });
      const topB = Y2 + (i + 1) * RISE;
      mkBox(g, 2.8, topB, 0.5, stairMat, 1.9, topB / 2, -13.75 + i * 0.5, { tile: 1.6 });
    }
    const stairRun = 7.0;
    const rampLen = Math.hypot(stairRun, Y2);
    const rampThick = 0.2;
    const slope = Math.atan2(Y2, stairRun);
    // Flight A (west): rises going north (-Z), y 0 -> Y2. Top surface meets (z=-7,y=0) and (z=-14,y=Y2).
    phys.addRamp(
      -1.9,
      Y2 / 2 - Math.cos(slope) * (rampThick / 2),
      -10.5 - Math.sin(slope) * (rampThick / 2),
      2.8, rampThick, rampLen, slope, B,
    );
    // Block walking inside the solid underside of Flight A from the north hall.
    phys.addBox(-1.9, Y2 / 2, -14.0, 2.8, Y2, 0.25, B);
    // Flight B (east): rises going south (+Z), y Y2 -> Y3. Top surface meets (z=-14,y=Y2) and (z=-7,y=Y3).
    phys.addRamp(
      1.9,
      Y2 + Y2 / 2 - Math.cos(slope) * (rampThick / 2),
      -10.5 + Math.sin(slope) * (rampThick / 2),
      2.8, rampThick, rampLen, -slope, B,
    );
    phys.addStairWedge(-3.3, -0.5, -7, -14, 0, Y2, B);
    phys.addStairWedge(0.5, 3.3, -14, -7, Y2, Y3, B);
    // railings: invisible full-height colliders + visible rails
    const railMat = mats.rust;
    phys.addBox(-0.5, 2.8, -10.5, 0.1, 5.6, 7.0, B);                // A east side
    phys.addBox(0.5, Y2 + 2.8, -10.5, 0.1, 5.6, 7.0, B);            // B west side (above F2 level)
    phys.addBox(0.0, Y2 + 1.0, -14.0, 1.0, 2.0, 0.1, B);            // platform edge between flights
    phys.addBox(0, Y3 + 1.0, -7.0, 0.8, 2.0, 0.1, B);            // F3 north edge (trimmed slightly so Flight B exits cleanly)
    const rail = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1);
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 6), railMat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.castShadow = true; g.add(m);
      const n = Math.floor(len / 0.9);
      for (let i = 0; i <= n; i++) {
        const p = a.clone().lerp(b, i / n);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, p.y - (y0 > Y2 ? Y2 : 0) + 0.02, 5), railMat);
        post.position.set(p.x, p.y - (p.y - (y0 > Y2 ? Y2 : 0)) / 2, p.z); g.add(post);
      }
    };
    rail(-0.5, 1.0, -7.0, -0.5, Y2 + 1.0, -14.0);
    rail(0.5, Y2 + 1.0, -14.0, 0.5, Y3 + 1.0, -7.0);
    rail(-0.4, Y3 + 1.0, -7.0, 0.5, Y3 + 1.0, -7.0);
    rail(-0.5, Y2 + 1.0, -14.0, 0.5, Y2 + 1.0, -14.0);

    // ---- pilasters, beams, damage -----------------------------------------
    for (const z of [3.0, -0.5, -4.0]) for (const x of [-3.2, 3.2]) mkBox(g, 0.5, YT, 0.5, mats.concrete, x, YT / 2, z, { tile: 2 });
    for (const z of [2, -2.5]) mkBox(g, 7, 0.4, 0.5, mats.concrete, 0, Y3 - 0.3 + 3.6, z, { tile: 2, cast: false }); // high beams
    // hole in the roof: leak + moonlight shaft
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.2), new THREE.MeshBasicMaterial({ color: 0x23304a }));
    hole.rotation.x = Math.PI / 2; hole.position.set(-1.5, YT - 0.01, -3.5); g.add(hole);

    // ---- doors ---------------------------------------------------------------
    const doorMat = withRepeat(mats.wood, 1, 1);
    this.doorPivot.position.set(-1.45, 0, 5.4);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.2, 0.14), doorMat); leaf.position.set(0.72, 1.6, 0); leaf.castShadow = true; this.doorPivot.add(leaf);
    for (const y of [0.6, 1.6, 2.6]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.2), mats.steel);
      hinge.position.set(0.05, y, 0); this.doorPivot.add(hinge);
    }
    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.2, 0.14), doorMat);
    rightLeaf.position.set(0.82, 1.6, 5.4); rightLeaf.rotation.y = -0.05; rightLeaf.castShadow = true; g.add(rightLeaf);
    // Shallow plank relief follows each existing leaf, preserving its footprint and pivot.
    const iron = new THREE.MeshStandardMaterial({ color: 0x282b2c, metalness: 0.75, roughness: 0.78 });
    const plankGeo = new THREE.BoxGeometry(0.276, 3.16, 0.012);
    const strapGeo = new THREE.BoxGeometry(0.52, 0.085, 0.025);
    const handleGeo = new THREE.TorusGeometry(0.085, 0.014, 6, 12);
    for (const panel of [leaf, rightLeaf]) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const plank = new THREE.Mesh(plankGeo, doorMat);
          plank.position.set((i - 2) * 0.288, 0, side * (0.072 + (i % 2) * 0.003));
          panel.add(plank);
        }
        for (const y of [-1.0, 0, 1.0]) {
          const strap = new THREE.Mesh(strapGeo, iron);
          strap.position.set(panel === leaf ? -0.44 : 0.44, y, side * 0.095);
          panel.add(strap);
        }
        const handle = new THREE.Mesh(handleGeo, iron);
        handle.position.set(panel === leaf ? 0.48 : -0.48, -0.1, side * 0.115);
        panel.add(handle);
      }
    }
    for (const x of [-1.58, 1.68]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.42, 0.28), doorMat);
      jamb.position.set(x, 1.71, 5.4); g.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.22, 0.28), doorMat);
    lintel.position.set(0.05, 3.31, 5.4); g.add(lintel);
    g.add(this.doorPivot); this.doorPivot.rotation.y = this.doorAngle;
    phys.addBox(0.05, 1.6, 5.4, 3.0, 3.2, 0.16, B); // never lets the player leave through the doorway
    this.exitGlow = new THREE.PointLight(0x6f8fb8, 0, 10, 2); this.exitGlow.position.set(0, 1.8, 6.2); g.add(this.exitGlow);
    this.beacon = new THREE.PointLight(0xffd186, 0, 14, 1.6); this.beacon.position.set(0.2, 1.5, 4.0); g.add(this.beacon);

    this.sealedPivot.position.set(3.5, Y3, -3.6);
    const sl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 2.2), doorMat); sl.position.set(0, 1.3, -1.1); sl.castShadow = true; this.sealedPivot.add(sl);
    g.add(this.sealedPivot);
    this.sealedCollider = phys.addBox(3.5, Y3 + 1.4, -4.7, 0.3, 2.8, 2.3, B);

    // ---- hall dressing --------------------------------------------------------
    // water-stained floor, puddles
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.CircleGeometry(0.5 + r() * 0.9, 18), mats.water);
      p.rotation.x = -Math.PI / 2; p.position.set((r() - 0.5) * 5, 0.012, 3 - r() * 22); p.scale.y = 0.7; g.add(p);
    }
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.7 });
    const photoTex = (() => { const c = document.createElement('canvas'); c.width = 480; c.height = 260; drawPhoto(c, false); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    [[-3.28, 1.7, -1.6, 0.5], [-3.28, 1.5, -5.2, 0.4], [3.28, 1.6, -3.2, 0.45], [3.28, 1.55, 1.2, 0.35]].forEach(([x, y, z, s], i) => {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9 * s * 2, 1.6 * s * 2 * 0.9), frameMat);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.5 * s * 2 * 0.9 * 0.9, 0.8 * s * 2 * 0.9), new THREE.MeshStandardMaterial({ map: photoTex, roughness: 0.9, color: 0x887766 }));
      const grp = new THREE.Group(); grp.add(fr); pic.position.x = x < 0 ? 0.03 : -0.03; pic.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; grp.add(pic);
      grp.position.set(x, y, z); grp.rotation.z = (r() - 0.5) * (i === 1 ? 0.5 : 0.1); g.add(grp);
    });
    const chairs: THREE.Group[] = [];
    const makeChair = (x: number, y: number, z: number, ry: number, wrecked: boolean): THREE.Group => {
      const c = new THREE.Group();
      const w = mats.wood;
      const seat = mkBox(c, 0.45, 0.05, 0.45, w, 0, 0.45, 0, { tile: 1, cast: true }); seat.rotation.z = wrecked ? 0.1 : 0;
      for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) if (!wrecked || r() > 0.35) mkBox(c, 0.05, 0.45, 0.05, w, lx, 0.22, lz, { tile: 1 });
      const back = mkBox(c, 0.45, 0.5, 0.04, w, 0, 0.72, -0.22, { tile: 1 }); back.rotation.x = wrecked ? -0.5 : -0.08;
      c.position.set(x, y, z); c.rotation.y = ry; if (wrecked) c.rotation.z = (r() - 0.5) * 0.4;
      g.add(c); chairs.push(c); return c;
    };
    makeChair(-1.7, 0, 1.2, 0.6, true); makeChair(1.9, 0, -1.2, 2.2, true); makeChair(2.3, 0, 2.2, -0.4, false);
    const bench = mkBox(g, 2.2, 0.08, 0.5, mats.wood, 1.2, 0.35, -5.0, { tile: 1 }); bench.rotation.z = 0.5; bench.position.y = 0.45;
    this.newsMesh = mkBox(g, 0.42, 0.02, 0.34, mats.paper, POS.newspaper.x, 0.03, POS.newspaper.z, { tile: 1, cast: false });
    this.newsMesh.rotation.y = 0.4;
    // Earlier visitors: incidental traces only, never evidence or puzzle instructions.
    const visitors = new THREE.Group(); visitors.name = 'earlier-visitors'; g.add(visitors);
    const canvasBag = new THREE.MeshStandardMaterial({ color: 0x736854, roughness: 1 });
    const bag = mkBox(visitors, 0.48, 0.28, 0.32, canvasBag, 2.65, 0.16, 2.6, { name: 'abandoned-canvas-bag' });
    bag.rotation.y = -0.3;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 5, 12, Math.PI), canvasBag);
    strap.position.set(2.65, 0.3, 2.6); visitors.add(strap);
    const cups = new THREE.Group(); cups.name = 'old-tea-break'; cups.position.set(2.8, 0.04, -2.2);
    for (let i = 0; i < 3; i++) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.045, 0.13, 8, 1, true), mats.paper);
      cup.position.set((i - 1) * 0.17, 0.065, i % 2 * 0.16);
      if (i === 2) { cup.rotation.z = 1.4; cup.position.y = 0.03; }
      cups.add(cup);
    }
    visitors.add(cups);
    const scuffs = new THREE.MeshStandardMaterial({ color: 0x504538, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false });
    const tracks = new THREE.Group(); tracks.name = 'dried-visitor-footprints'; visitors.add(tracks);
    for (let i = 0; i < 6; i++) {
      const print = new THREE.Mesh(new THREE.CircleGeometry(0.13, 10), scuffs);
      print.rotation.x = -Math.PI / 2; print.scale.set(0.65, 1.5, 1);
      print.position.set(0.7 + (i % 2) * 0.27, 0.018, 3.8 - i * 0.48); tracks.add(print);
    }
    // debris
    const deb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.15, 0.2), mats.brick, 70);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 70; i++) {
      m4.compose(new THREE.Vector3((r() - 0.5) * 6.4, 0.07, 4 - r() * 24), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(0.5 + r() * 1.3, 0.5 + r(), 0.5 + r() * 1.3));
      deb.setMatrixAt(i, m4);
    }
    deb.castShadow = true; deb.receiveShadow = true; g.add(deb);
    // hanging fixtures
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x222, roughness: 0.5, emissive: 0xaaccbb, emissiveIntensity: 0.7 });
    const hang = (x: number, y: number, z: number, color: number, intensity: number, flicker: number, dist = 12) => {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.18, 10), lampMat); h.position.set(x, y + 0.2, z); g.add(h);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.8, 4), mats.steel); cord.position.set(x, y + 0.7, z); g.add(cord);
      const l = new THREE.PointLight(color, intensity, dist, 2); l.position.set(x, y, z); g.add(l);
      this.lamps.push({ light: l, base: intensity, initialBase: intensity, flicker });
      return l;
    };
    hang(0, 3.3, 3.8, 0xb8d9c4, 18, 0.2); // entrance remains readable from inside
    hang(0, 3.3, -1.5, 0xb8d9c4, 26, 1);      // hall front
    hang(0, 3.3, -11.5, 0xa9c4b6, 14, 0.4);   // hall back
    hang(0, Y2 + 3.0, -17.0, 0x9fb8c9, 14, 0.3); // F2 landing
    hang(-6.9, Y2 + 2.7, -16.8, 0xe0a958, 22, 0.8);      // records room
    hang(0, Y3 + 3.2, 0.5, 0xaec4b8, 18, 0.5);  // F3 hall
    hang(7.2, Y3 + 3.0, -7.9, 0x88b4c4, 22, 0.6);   // sealed room

    // moonlight shafts through the high south windows (3D volumetric cones)
    for (const x of [-1.8, 1.8]) {
      const s = lightCone(0.55, 1.45, 9.2, 0x4a6a96, 0.06);
      s.position.set(x, 5.4, 3.0); s.rotation.set(-0.45, 0, 0); g.add(s); this.shafts.push(s);
    }
    // the railway visible through the south windows
    const rwy = new THREE.Mesh(new THREE.BoxGeometry(60, 0.3, 3), mats.ballast); rwy.position.set(0, -0.2, 22); g.add(rwy);
    const rl = glowSprite(0xff9838, 2.2, 0.9); rl.position.set(6, 5, 20); g.add(rl);
    const farTrain = new THREE.Mesh(new THREE.BoxGeometry(18, 3, 3), new THREE.MeshBasicMaterial({ color: 0x9ecdbf })); farTrain.position.set(-6, 2.2, 21); farTrain.scale.y = 0.35; farTrain.position.y = 2.7; g.add(farTrain);

    // ---- landing: stopped wall clock (matches the 11:00 PM power failure) ---------------------
    const deco = textPlane(0.6, 0.6, (ctx, W, H) => {
      ctx.fillStyle = '#c9bb9a'; ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2a2018'; ctx.lineWidth = 8; ctx.stroke();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(a) * W * 0.38, H / 2 + Math.sin(a) * H * 0.38); ctx.lineTo(W / 2 + Math.cos(a) * W * 0.45, H / 2 + Math.sin(a) * H * 0.45); ctx.stroke(); }
      ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2 - W * 0.14, H / 2 - H * 0.24); ctx.stroke(); // 11
      ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2, H / 2 - H * 0.36); ctx.stroke(); // :00
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(W * 0.22, H * 0.18); ctx.lineTo(W * 0.52, H * 0.5); ctx.lineTo(W * 0.4, H * 0.85); ctx.stroke();
    });
    deco.position.set(0, Y2 + 2.4, -20.27); g.add(deco);

    // ---- records room (F2 west) ----------------------------------------------------
    const ry = Y2;
    // desk with register + dead lamp (single collider covers the desk volume)
    mkBox(g, 1.9, 0.08, 0.9, mats.wood, -6.6, ry + 0.78, -19.8, { tile: 1 });
    for (const [dx, dz] of [[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]]) mkBox(g, 0.07, 0.78, 0.07, mats.wood, -6.6 + dx, ry + 0.39, -19.8 + dz, { tile: 1 });
    phys.addBox(-6.6, ry + 0.41, -19.8, 1.9, 0.82, 0.9, B);
    this.registerMesh = mkBox(g, 0.42, 0.05, 0.32, new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.7 }), -6.4, ry + 0.84, -19.6, { tile: 1, cast: false });
    this.registerMesh.rotation.y = 0.3;
    const deadLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.3, 8, 1, true), mats.rust); deadLamp.position.set(-7.3, ry + 0.97, -19.9); deadLamp.rotation.z = 0.3; g.add(deadLamp);
    // table with a dusty cloth over the photograph (single collider covers the table volume)
    mkBox(g, 1.4, 0.07, 0.9, mats.wood, -8.2, ry + 0.75, -14.9, { tile: 1 });
    for (const [dx, dz] of [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]]) mkBox(g, 0.07, 0.75, 0.07, mats.wood, -8.2 + dx, ry + 0.37, -14.9 + dz, { tile: 1 });
    phys.addBox(-8.2, ry + 0.4, -14.9, 1.4, 0.8, 0.9, B);
    this.photoMesh = mkBox(g, 0.36, 0.015, 0.27, new THREE.MeshStandardMaterial({ map: photoTex, roughness: 0.9, color: 0x998877 }), -8.2, ry + 0.8, -14.9, { tile: 1, cast: false });
    this.photoMesh.rotation.y = -0.4;
    this.clothMesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.7), new THREE.MeshStandardMaterial({ color: 0x4d4a44, roughness: 1 }));
    this.clothMesh.position.set(-8.1, ry + 0.83, -14.9); this.clothMesh.rotation.y = 0.15; this.clothMesh.castShadow = true; g.add(this.clothMesh);
    // metal cabinet (half-stuck drawer) and the chair that blocks it
    const cab = mkBox(g, 0.55, 1.5, 1.4, mats.rust, -10.15, ry + 0.75, -18.2, { collide: col, tile: 1.2 });
    this.drawerMesh = mkBox(g, 0.5, 0.3, 0.55, mats.steel, -9.85, ry + 0.8, -18.2, { tile: 1, cast: true });
    this.ticketMesh = mkBox(g, 0.14, 0.012, 0.24, new THREE.MeshStandardMaterial({ color: 0xdccaa4, roughness: 0.9 }), -9.8, ry + 0.97, -18.2, { tile: 1, cast: false });
    this.ticketMesh.visible = false; this.ticketMesh.rotation.y = 0.5;
    this.chairMesh = makeChair(-9.1, ry, -17.5, 1.9, true);
    this.chairCollider = phys.addBox(-9.1, ry + 0.5, -17.5, 0.7, 1.0, 0.7, B);
    this.chairTarget.set(-8.1, ry, -16.6);
    this.cassetteMesh = mkBox(g, 0.24, 0.06, 0.16, new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.5 }), POS.cassette.x, ry + 0.04, POS.cassette.z, { tile: 1, cast: false });
    // shelves + files
    for (let i = 0; i < 3; i++) mkBox(g, 0.4, 0.03, 2.8, mats.wood, -10.15, ry + 0.9 + i * 0.7, -14.6, { tile: 1 });
    mkBox(g, 0.4, 2.2, 0.05, mats.wood, -10.15, ry + 1.1, -13.2, { tile: 1 }); mkBox(g, 0.4, 2.2, 0.05, mats.wood, -10.15, ry + 1.1, -16.0, { tile: 1 });
    for (let i = 0; i < 18; i++) mkBox(g, 0.28, 0.2 + r() * 0.12, 0.07 + r() * 0.05, new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.08 + r() * 0.05, 0.3, 0.2 + r() * 0.15), roughness: 1 }), -10.1, ry + 1.03 + Math.floor(i / 6) * 0.7, -15.9 + (i % 6) * 0.43 - 0.1, { tile: 1 });
    // paper scattered
    for (let i = 0; i < 14; i++) { const p = mkBox(g, 0.25, 0.005, 0.32, mats.paper, -9 + r() * 5, ry + 0.012, -19.8 + r() * 6.4, { tile: 1, cast: false }); p.rotation.y = r() * 6; }

    // ---- sealed room (F3 east) -------------------------------------------------------
    const sy = Y3;
    const ped = mkBox(g, 0.7, 1.0, 0.7, mats.wood, 8.6, sy + 0.5, -7.9, { collide: col, tile: 1 });
    this.bellMesh = new THREE.Group();
    const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 0.3, 20, 1, true), mats.brass); bellBody.position.y = 0.17; bellBody.material = (mats.brass.clone() as THREE.MeshStandardMaterial); (bellBody.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.brass); dome.position.y = 0.32;
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), mats.steel); clapper.position.y = 0.04;
    this.bellMesh.add(bellBody, dome, clapper); this.bellMesh.position.set(8.6, sy + 1.0, -7.9); g.add(this.bellMesh);
    // big clock on the east wall (hands redrawn by setClockTime)
    this.clockCanvas = document.createElement('canvas'); this.clockCanvas.width = this.clockCanvas.height = 256;
    const ctex = new THREE.CanvasTexture(this.clockCanvas); ctex.colorSpace = THREE.SRGBColorSpace;
    this.clockMesh = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshStandardMaterial({ map: ctex, roughness: 0.5 }));
    this.clockMesh.rotation.y = -Math.PI / 2; this.clockMesh.position.set(10.88, sy + 2.0, -7.9); g.add(this.clockMesh);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.04, 8, 32), mats.brass); ring.rotation.y = Math.PI / 2; ring.position.copy(this.clockMesh.position); ring.position.x -= 0.01; g.add(ring);
    this.setClockTime(10, 0);
    // five marks on the wall
    const marks = textPlane(2.2, 1.0, (ctx, W, H) => {
      ctx.fillStyle = '#2a2d2d'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#d7d0c0'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(60 + i * 60, 30); ctx.lineTo(60 + i * 60, H - 30); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(30, H - 50); ctx.lineTo(W * 0.62, 50); ctx.stroke();
    }, 0);
    marks.position.set(6.0, sy + 1.6, -12.78); g.add(marks);
    // framed central photograph
    const cphoto = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.45), new THREE.MeshStandardMaterial({ map: photoTex, roughness: 0.8, color: 0x998877 }));
    cphoto.rotation.y = -Math.PI / 2; cphoto.position.set(10.88, sy + 1.9, -5.4); g.add(cphoto);
    this.noteMesh = mkBox(g, 0.28, 0.01, 0.22, new THREE.MeshStandardMaterial({ color: 0xe8d9b8, roughness: 0.9 }), POS.note.x, sy + 0.02, POS.note.z, { tile: 1, cast: false });
    this.noteMesh.rotation.y = 1.0;
    // old table + stools in the sealed room (single collider)
    mkBox(g, 1.6, 0.07, 0.8, mats.wood, 6.2, sy + 0.72, -4.6, { tile: 1 }); phys.addBox(6.2, sy + 0.4, -4.6, 1.6, 0.8, 0.8, B);

    // ---- the unseen ----------------------------------------------------------------------
    this.watchman = createWatchman(); g.add(this.watchman);
    this.shadowFigure = createWatchman(); g.add(this.shadowFigure);

    // ---- dust motes + drips -------------------------------------------------------------------
    const dg = new THREE.BufferGeometry(); const dp: number[] = [];
    for (let i = 0; i < 380; i++) dp.push((r() - 0.5) * 6.4, r() * 9, 5 - r() * 25);
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
    const dustCanvas = document.createElement('canvas'); dustCanvas.width = dustCanvas.height = 32;
    const dustCtx = dustCanvas.getContext('2d')!;
    const dustGradient = dustCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    dustGradient.addColorStop(0, 'rgba(255,255,255,0.7)');
    dustGradient.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    dustGradient.addColorStop(1, 'rgba(255,255,255,0)');
    dustCtx.fillStyle = dustGradient; dustCtx.fillRect(0, 0, 32, 32);
    const dustMap = new THREE.CanvasTexture(dustCanvas); dustMap.colorSpace = THREE.SRGBColorSpace;
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dustMap, color: 0x9ba5ab, size: 0.035, transparent: true, opacity: 0.2, depthWrite: false }));
    g.add(this.dust);
    for (const [x, z] of [[-1.5, -3.5], [2.2, -9], [-2.4, -13]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), new THREE.MeshBasicMaterial({ color: 0x8fb0c8 }));
      m.visible = false; g.add(m); this.drips.push({ pos: new THREE.Vector3(x, YT, z), t: r() * 3, mesh: m });
    }
  }

  // ---- state changes --------------------------------------------------------------------
  setClockTime(h: number, m: number): void {
    const ctx = this.clockCanvas.getContext('2d')!;
    const W = 256, c = W / 2;
    ctx.fillStyle = '#d6c8a4'; ctx.fillRect(0, 0, W, W);
    ctx.strokeStyle = '#2a2018'; ctx.fillStyle = '#2a2018'; ctx.lineWidth = 5;
    ctx.font = 'bold 26px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2 - Math.PI / 2; ctx.fillText(String(i), c + Math.cos(a) * 92, c + Math.sin(a) * 92); }
    const ha = (((h % 12) + m / 60) / 12) * Math.PI * 2 - Math.PI / 2, ma = (m / 60) * Math.PI * 2 - Math.PI / 2;
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.cos(ha) * 60, c + Math.sin(ha) * 60); ctx.stroke();
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.cos(ma) * 90, c + Math.sin(ma) * 90); ctx.stroke();
    // crack
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(40, 30); ctx.lineTo(120, 130); ctx.lineTo(90, 220); ctx.stroke();
    (this.clockMesh.material as THREE.MeshStandardMaterial).map!.needsUpdate = true;
  }

  moveChair(): void { phys_remove(this.phys, this.chairCollider); this.chairCollider = null; this.chairAnim = 1; }
  private chairAnim = 0;
  openDrawer(): void { this.drawerTarget = 0.32; this.ticketMesh.visible = true; }
  liftCloth(): void { this.clothAnim = 1; }
  openEntrance(angle = 1.0): void { this.doorTarget = angle; }
  slamEntrance(): void { this.doorTarget = 0; this.doorAngle = Math.min(this.doorAngle, 0.9); this.slamming = true; }
  private slamming = false;
  unlockSealed(): void { this.sealedTarget = 1.5; phys_remove(this.phys, this.sealedCollider); this.sealedCollider = null; }
  takeBell(): void { this.bellMesh.visible = false; }
  setBellVisible(v: boolean): void { this.bellMesh.visible = v; }

  /** scene 6: human-shaped shadow on the landing that withdraws behind the wall */
  playShadowFigure(): void {
    const s = this.shadowFigure;
    s.position.set(0.6, Y2, -17.4); s.visible = true; s.rotation.y = 0;
    this.shadowAnim = { path: [new THREE.Vector3(-2.2, Y2, -18.0), new THREE.Vector3(-4.6, Y2, -17.8)], speed: 1.5, t: 0 };
  }

  dropFrame(): void {
    if (this.frameProp) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.8), new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.7 }));
    m.position.set(-3.1, 2.3, -9.0); m.castShadow = true; this.group.add(m);
    this.frameProp = m; this.frameCrashed = false; this.frameStart = performance.now();
    this.phys.spawnDynamicBox(m, new THREE.Vector3(0.06, 0.55, 0.8), G.BLDG, new THREE.Vector3(0.05, 0, 0.02));
  }

  setWatchman(x: number, y: number, z: number, visible: boolean, faceX?: number, faceZ?: number): void {
    this.watchman.position.set(x, y, z); this.watchman.visible = visible;
    if (faceX !== undefined) this.watchman.rotation.y = Math.atan2(faceX - x, (faceZ ?? 0) - z);
  }

  setLampMode(mode: 'steady' | 'flicker' | 'dim' | 'off'): void { this.lampMode = mode; }
  lampMode: 'steady' | 'flicker' | 'dim' | 'off' = 'flicker';

  update(dt: number, t: number, reducedFlashing = false): void {
    // lamps
    for (const l of this.lamps) {
      let k = 1;
      if (this.lampMode === 'off') k = 0;
      else if (this.lampMode === 'dim') k = 0.35;
      else if (this.lampMode === 'flicker' && !reducedFlashing) {
        const f = Math.sin(t * 17 + l.base) > 0.9 - l.flicker * 0.15 ? 0.25 : 1;
        k = f * (0.92 + Math.sin(t * 3 + l.base) * 0.08);
      }
      l.light.intensity += (l.base * k - l.light.intensity) * Math.min(1, dt * 30);
    }
    // doors
    this.doorAngle += (this.doorTarget - this.doorAngle) * Math.min(1, dt * (this.slamming ? 14 : 1.5));
    this.doorPivot.rotation.y = this.doorAngle;
    if (this.slamming && this.doorAngle < 0.03) { this.slamming = false; this.doorAngle = 0; this.doorPivot.rotation.y = 0; this.onSlam(); }
    this.sealedAngle += (this.sealedTarget - this.sealedAngle) * Math.min(1, dt * 2.2);
    this.sealedPivot.rotation.y = -this.sealedAngle;
    // props
    if (this.chairAnim > 0) {
      const target = new THREE.Vector3(this.chairTarget.x, this.chairTarget.y, this.chairTarget.z);
      this.chairMesh.position.lerp(target, Math.min(1, dt * 2.2));
      this.chairMesh.rotation.y += dt * 0.6;
      if (this.chairMesh.position.distanceTo(target) < 0.02) {
        this.chairMesh.position.copy(target);
        this.chairAnim = 0;
      }
    }
    this.drawerMesh.position.x += ((-9.85 + this.drawerTarget) - this.drawerMesh.position.x) * Math.min(1, dt * 3);
    if (this.drawerTarget > 0) this.ticketMesh.position.x = this.drawerMesh.position.x + 0.05;
    if (this.clothAnim > 0) {
      this.clothMesh.position.y += dt * 1.4; this.clothMesh.rotation.z += dt * 2; this.clothMesh.rotation.x += dt * 1.5;
      (this.clothMesh.material as THREE.MeshStandardMaterial).transparent = true;
      (this.clothMesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, (this.clothMesh.material as THREE.MeshStandardMaterial).opacity - dt * 1.6);
      if ((this.clothMesh.material as THREE.MeshStandardMaterial).opacity <= 0) { this.clothMesh.visible = false; this.clothAnim = 0; }
    }
    // shadow figure walking off
    if (this.shadowAnim) {
      const a = this.shadowAnim;
      const tgt = a.path[0];
      const d = tgt.clone().sub(this.shadowFigure.position); d.y = 0;
      const dist = d.length();
      if (dist < 0.1) { a.path.shift(); if (!a.path.length) { this.shadowFigure.visible = false; this.shadowAnim = null; } }
      else { d.normalize().multiplyScalar(a.speed * dt); this.shadowFigure.position.add(d); this.shadowFigure.rotation.y = Math.atan2(d.x, d.z); }
    }
    // frame crash sound once it hits the floor
    if (this.frameProp && !this.frameCrashed && performance.now() - this.frameStart > 750) { this.frameCrashed = true; this.onFrameCrash(); }
    // dust
    const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, pos.getY(i) - dt * 0.03 + Math.sin(t * 0.3 + i) * dt * 0.02);
      pos.setX(i, pos.getX(i) + Math.sin(t * 0.2 + i * 1.7) * dt * 0.02);
      if (pos.getY(i) < 0) pos.setY(i, 9);
    }
    pos.needsUpdate = true;
    // drips
    for (const d of this.drips) {
      d.t -= dt;
      if (d.t <= 0) { d.mesh.visible = true; d.mesh.position.copy(d.pos); d.t = 2 + Math.random() * 4; (d as any).fall = 0; }
      if (d.mesh.visible) {
        (d as any).fall = ((d as any).fall ?? 0) + dt;
        d.mesh.position.y = d.pos.y - 4.9 * (d as any).fall ** 2;
        if (d.mesh.position.y < 0) d.mesh.visible = false;
      }
    }
    // moonlight shafts breathing subtly
    for (let i = 0; i < this.shafts.length; i++) {
      (this.shafts[i].material as THREE.MeshBasicMaterial).opacity = 0.055 + Math.sin(t * 0.65 + i * 1.4) * 0.015;
    }
  }

  onSlam: () => void = () => {};

  /** Re-apply persisted progress flags (used when resuming from a checkpoint). */
  applyFlags(f: { chairMoved: boolean; drawerOpened: boolean; clothLifted: boolean; hasBell: boolean; sealedUnlocked: boolean }): void {
    if (f.chairMoved) { this.moveChair(); this.chairAnim = 1; this.chairMesh.position.copy(this.chairTarget); }
    if (f.drawerOpened) { this.openDrawer(); this.drawerMesh.position.x = -9.85 + 0.32; }
    if (f.clothLifted) { this.clothMesh.visible = false; }
    if (f.hasBell) this.takeBell();
    if (f.sealedUnlocked) { this.unlockSealed(); this.sealedAngle = 1.5; }
    this.doorAngle = 0; this.doorTarget = 0; this.doorPivot.rotation.y = 0; // entrance already slammed shut by this point
  }

  reset(): void {
    this.cullBelowRoof(false); this.fourth.reset();
    this.doorAngle = 1.0; this.doorTarget = 1.0; this.slamming = false; this.doorPivot.rotation.y = 1.0;
    this.sealedAngle = 0; this.sealedTarget = 0;
    if (!this.sealedCollider) this.sealedCollider = this.phys.addBox(3.5, Y3 + 1.4, -4.7, 0.3, 2.8, 2.3, G.BLDG);
    this.chairAnim = 0; this.chairMesh.position.set(-9.1, Y2, -17.5); this.chairMesh.rotation.y = 1.9;
    if (!this.chairCollider) this.chairCollider = this.phys.addBox(-9.1, Y2 + 0.5, -17.5, 0.7, 1.0, 0.7, G.BLDG);
    this.drawerTarget = 0; this.drawerMesh.position.x = -9.85; this.ticketMesh.visible = false;
    this.clothMesh.visible = true; this.clothAnim = 0; this.clothMesh.position.set(-8.1, Y2 + 0.83, -14.9); this.clothMesh.rotation.set(0, 0.15, 0);
    (this.clothMesh.material as THREE.MeshStandardMaterial).opacity = 1; (this.clothMesh.material as THREE.MeshStandardMaterial).transparent = false;
    this.bellMesh.visible = true; this.setClockTime(10, 0);
    this.watchman.visible = false; this.shadowFigure.visible = false; this.shadowAnim = null;
    this.beacon.intensity = 0; this.exitGlow.intensity = 0; this.lampMode = 'flicker';
    for (const l of this.lamps) { l.base = l.initialBase; l.light.intensity = l.initialBase; }
    if (this.frameProp) { this.group.remove(this.frameProp); this.frameProp = null; this.phys.clearDynamics(); }
  }
}

function phys_remove(phys: Physics, c: any) { if (c) phys.removeCollider(c); }

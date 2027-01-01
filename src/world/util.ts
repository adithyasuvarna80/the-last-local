import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Physics, Group } from '../core/physics';
import { worldScaleBoxUVs } from '../core/textures';

export interface Interactable {
  id: string;
  label: string | (() => string);
  pos: THREE.Vector3;
  radius?: number;      // max distance (m)
  maxAngle?: number;    // max angle between look dir and target (rad)
  enabled?: () => boolean;
  highlight?: THREE.Mesh[];
}

export interface Env {
  group: THREE.Group;
  update(dt: number, t: number): void;
  reset(): void;
}

export interface BoxOpts {
  cast?: boolean;
  receive?: boolean;
  tile?: number;
  collide?: { phys: Physics; group: Group };
  name?: string;
}

/** World-scaled-UV box (textures keep a constant real-world size). */
export function mkBox(
  parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material,
  x: number, y: number, z: number, o: BoxOpts = {},
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  worldScaleBoxUVs(geo, w, h, d, o.tile ?? 2.5);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  if (o.name) m.name = o.name;
  parent.add(m);
  if (o.collide) o.collide.phys.addBox(x, y, z, w, h, d, o.collide.group);
  return m;
}

export interface Opening { a0: number; a1: number; y0: number; y1: number }

/**
 * Axis-aligned wall with rectangular openings, built from boxes (with colliders).
 * axis 'z': wall runs along Z at x = c. axis 'x': runs along X at z = c.
 */
export function wall(
  parent: THREE.Object3D, phys: Physics, group: Group, mat: THREE.Material,
  axis: 'x' | 'z', c: number, a0: number, a1: number, y0: number, y1: number,
  thick: number, openings: Opening[] = [], tile = 2.5,
): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const add = (b0: number, b1: number, v0: number, v1: number) => {
    if (b1 - b0 < 0.01 || v1 - v0 < 0.01) return;
    const len = b1 - b0, hh = v1 - v0;
    const mid = (b0 + b1) / 2, vy = (v0 + v1) / 2;
    const [cx, cz, w, d] = axis === 'z' ? [c, mid, thick, len] : [mid, c, len, thick];
    out.push(mkBox(parent, w, hh, d, mat, cx, vy, cz, { collide: { phys, group }, tile }));
  };
  // Subtract the union of openings, including vertically stacked windows/doors.
  const ops = openings.filter(o => o.a1 > a0 && o.a0 < a1 && o.y1 > y0 && o.y0 < y1);
  const cuts = [...new Set([a0, a1, ...ops.flatMap(o => [Math.max(a0, o.a0), Math.min(a1, o.a1)])])].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) {
    const left = cuts[i], right = cuts[i + 1];
    let bottom = y0;
    for (const o of ops.filter(o => o.a0 < right && o.a1 > left).sort((a, b) => a.y0 - b.y0)) {
      add(left, right, bottom, Math.max(y0, o.y0));
      bottom = Math.max(bottom, Math.min(y1, o.y1));
    }
    add(left, right, bottom, y1);
  }
  return out;
}

/** Merge many geometries (all must share attributes) into a single mesh to cut draw calls. */
export function mergeInto(parent: THREE.Object3D, geos: THREE.BufferGeometry[], mat: THREE.Material, cast = true): THREE.Mesh {
  const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  const m = new THREE.Mesh(merged, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function geoAt(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(s, s, s),
  );
  g.applyMatrix4(m);
  return g;
}

export function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Soft radial glow sprite texture */
export function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let glowTex: THREE.CanvasTexture | null = null;
export function glowSprite(color: number, size: number, opacity = 0.8): THREE.Sprite {
  glowTex ??= glowTexture();
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.set(size, size, 1);
  return s;
}

let beamTex: THREE.CanvasTexture | null = null;
/** Soft vertical-fade volumetric light cone (additive, no depth write). */
export function lightCone(topR: number, botR: number, h: number, color: number, opacity = 0.06): THREE.Mesh {
  if (!beamTex) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 128);
    beamTex = new THREE.CanvasTexture(c);
    beamTex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.MeshBasicMaterial({
    map: beamTex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  return new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, h, 20, 1, true), mat);
}

/** Canvas-text plane (signage, notes) */
export function textPlane(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, W: number, H: number) => void, emissive = 0): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.max(64, Math.round(512 * (h / w)));
  draw(c.getContext('2d')!, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, emissive: emissive ? 0xffffff : 0x000000, emissiveMap: emissive ? t : null, emissiveIntensity: emissive });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

export function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
  });
}

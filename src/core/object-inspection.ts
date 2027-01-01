import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Character, CharName } from '../world/characters';
export type InspectionKind = 'photo' | 'newspaper' | 'note' | 'ticket' | 'register' | 'cassette';

/** Isolated object stage; the world canvas remains frozen behind the blurred overlay. */
export class ObjectInspection {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.1, 10);
  private object: THREE.Mesh | null = null;
  private target = new THREE.Vector2(-0.06, -0.12);
  private zoom = 2.5;
  private drag: { id: number; x: number; y: number } | null = null;
  private backSeen = false;
  private onBack = () => {};
  private normal = new THREE.Vector3();
  private textures: THREE.Texture[] = [];
  private size = new THREE.Vector2();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.add(new THREE.HemisphereLight(0xfff3df, 0x5c646c, 2.2));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.2); key.position.set(-2, 3, 4); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xb6c8dc, 1.2); rim.position.set(2, 1, -3); this.scene.add(rim);
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      this.target.y += (e.clientX - this.drag.x) * 0.009;
      this.target.x += (e.clientY - this.drag.y) * 0.009;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
    });
    const stop = () => { this.drag = null; };
    canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop); canvas.addEventListener('lostpointercapture', stop);
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.zoom = THREE.MathUtils.clamp(this.zoom + e.deltaY * 0.0015, 1.8, 3.4); }, { passive: false });
  }

  open(front: HTMLCanvasElement, back: HTMLCanvasElement, onBack: () => void, kind: InspectionKind = 'photo'): void {
    this.close(); this.onBack = onBack; this.backSeen = false;
    this.target.set(-0.06, -0.12); this.zoom = 2.5;
    this.textures = [front, back].map(c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
    const edge = new THREE.MeshStandardMaterial({ color: kind === 'cassette' ? 0x252525 : 0x8b785c, roughness: 1 });
    const faces = this.textures.map(map => new THREE.MeshStandardMaterial({ map, roughness: 0.88 }));
    const paper = kind === 'note' || kind === 'newspaper' || kind === 'register';
    const width = paper ? 1.12 : 1.5;
    const height = kind === 'note' ? 0.8 : kind === 'newspaper' ? 1.1 : kind === 'register' ? 1.42 : kind === 'ticket' ? 0.65 : 0.94;
    const geometry = new THREE.BoxGeometry(width, height, kind === 'cassette' ? 0.12 : paper ? 0.004 : 0.009, 32, 24, 1);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      if (kind !== 'cassette') {
        p.setZ(i, p.getZ(i) + (paper ? 0.07 * Math.abs(x) + 0.018 * Math.sin(y * 8) : 0.025 * x * x + 0.008 * Math.sin(y * 8 + x * 3)));
        const wear = paper ? 0.015 : 0.003;
        const nick = (v: number) => { const n = Math.sin(Math.round(v * 1000) * 127.1) * 43758.5453; return n - Math.floor(n); };
        if (Math.abs(x) > width / 2 - 0.001) p.setX(i, x - Math.sign(x) * wear * nick(y));
        if (Math.abs(y) > height / 2 - 0.001) p.setY(i, y - Math.sign(y) * wear * nick(x));
      }
    }
    geometry.computeVertexNormals();
    this.object = new THREE.Mesh(geometry, [edge, edge, edge, edge, faces[0], faces[1]]);
    this.object.rotation.set(this.target.x, this.target.y, -0.025); this.scene.add(this.object);
    this.render(1);
  }

  render(dt: number): void {
    if (!this.object) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const size = this.renderer.getSize(this.size);
    if (size.x !== w || size.y !== h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    const blend = 1 - Math.exp(-dt * 18);
    this.object.rotation.x += (this.target.x - this.object.rotation.x) * blend;
    this.object.rotation.y += (this.target.y - this.object.rotation.y) * blend;
    this.camera.position.z += (this.zoom * Math.max(1, 1 / this.camera.aspect) - this.camera.position.z) * blend;
    this.normal.set(0, 0, 1).applyQuaternion(this.object.quaternion);
    // An edge-on glimpse is not a flip: the reverse must actually face the player.
    if (!this.backSeen && this.normal.z < -0.55) { this.backSeen = true; this.onBack(); }
    this.renderer.render(this.scene, this.camera);
  }

  close(): void {
    if (this.drag && this.canvas.hasPointerCapture(this.drag.id)) this.canvas.releasePointerCapture(this.drag.id);
    this.drag = null;
    if (!this.object) return;
    this.scene.remove(this.object); this.object.geometry.dispose();
    new Set(this.object.material as THREE.Material[]).forEach(m => m.dispose());
    this.textures.forEach(t => t.dispose()); this.textures = []; this.object = null;
  }
}

/** Printed surfaces use the existing clue wording; the Read view keeps the same source text. */
export function documentArt(title: string, body: string, kind: InspectionKind, reverse = false): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 900; c.height = kind === 'ticket' ? 390 : kind === 'cassette' ? 564 : kind === 'note' ? 640 : kind === 'newspaper' ? 884 : 1140;
  const ctx = c.getContext('2d')!, w = c.width, h = c.height;
  ctx.fillStyle = kind === 'cassette' ? '#292b29' : '#b9aa8a'; ctx.fillRect(0, 0, w, h);
  if (kind === 'cassette') {
    ctx.fillStyle = '#a99c7d'; ctx.fillRect(50, 35, 800, 160);
    ctx.fillStyle = '#24231d'; ctx.font = '30px Georgia'; ctx.fillText(title, 75, 95);
    ctx.font = '20px monospace'; ctx.fillText(reverse ? 'B' : 'A', 80, 150);
    ctx.fillStyle = '#10120f'; ctx.fillRect(130, 225, 640, 190);
    for (const x of [255, 645]) {
      ctx.strokeStyle = '#b8b5a8'; ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(x, 320, 64, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#74766c'; ctx.lineWidth = 7;
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 32, 320 + Math.sin(a) * 32); ctx.lineTo(x + Math.cos(a) * 58, 320 + Math.sin(a) * 58); ctx.stroke(); }
    }
    ctx.strokeStyle = '#6d7166'; ctx.lineWidth = 3; ctx.strokeRect(25, 20, w - 50, h - 40);
    return c;
  }
  // Low-contrast stains and fibres stay on the physical paper, not the UI.
  for (let i = 0; i < 16; i++) {
    const x = (i * 173 + 39) % w, y = (i * 317 + 71) % h, radius = 50 + i * 5;
    const stain = ctx.createRadialGradient(x, y, 0, x, y, radius);
    stain.addColorStop(0, '#50391440'); stain.addColorStop(.65, '#50391420'); stain.addColorStop(1, '#50391400');
    ctx.fillStyle = stain; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  for (let i = 0; i < 3000; i++) { ctx.fillStyle = i % 2 ? '#3d2d1710' : '#fff5cf18'; ctx.fillRect((i * 317) % w, (i * 193) % h, 1, 3); }
  const edgeAge = ctx.createRadialGradient(w * .48, h * .48, w * .18, w * .5, h * .5, Math.hypot(w, h) * .52);
  edgeAge.addColorStop(0, '#3b281000'); edgeAge.addColorStop(.7, '#3b28100a'); edgeAge.addColorStop(1, '#3b28106b');
  ctx.fillStyle = edgeAge; ctx.fillRect(0, 0, w, h);
  if (kind === 'register') {
    ctx.strokeStyle = '#5b544b22'; ctx.lineWidth = 1;
    for (let y = 205; y < h - 60; y += 55) { ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(w - 50, y); ctx.stroke(); }
  }
  ctx.fillStyle = '#30291f';
  if (!reverse) {
    ctx.font = kind === 'newspaper' ? 'bold 42px Georgia' : 'italic 38px Georgia';
    const lines = (text: string, max: number): string[] => {
      const result: string[] = []; let line = '';
      for (const word of text.split(/\s+/)) { const next = line ? line + ' ' + word : word; if (ctx.measureText(next).width > max && line) { result.push(line); line = word; } else line = next; }
      if (line) result.push(line); return result;
    };
    let y = 80;
    for (const line of lines(title, w - 120)) { ctx.fillText(line, 60, y); y += 52; }
    ctx.strokeStyle = '#514330'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(60, y); ctx.lineTo(w - 60, y); ctx.stroke(); y += 65;
    ctx.font = kind === 'note' ? 'italic 37px Georgia' : '32px Georgia';
    const text = body.replace(/\s*\(Added to Journal\)\s*$/, '');
    const wrapped = lines(text, kind === 'newspaper' ? 350 : w - 120);
    if (kind === 'newspaper') {
      const split = Math.ceil(wrapped.length / 2);
      wrapped.forEach((line, i) => ctx.fillText(line, i < split ? 60 : 490, y + (i % split) * 48));
      ctx.strokeStyle = '#57442c55'; ctx.beginPath(); ctx.moveTo(450, y - 28); ctx.lineTo(450, h - 90); ctx.stroke();
    } else wrapped.forEach((line, i) => ctx.fillText(line, 60, y + i * (kind === 'ticket' ? 39 : 55)));
  }
  const crease = ctx.createLinearGradient(w / 2 - 12, 0, w / 2 + 12, 0);
  crease.addColorStop(0, '#33291800'); crease.addColorStop(.45, '#33291830'); crease.addColorStop(.55, '#fff4d740'); crease.addColorStop(1, '#fff4d700');
  ctx.fillStyle = crease; ctx.fillRect(w / 2 - 12, 0, 24, h);
  ctx.strokeStyle = '#4a382121'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, h * .64); ctx.lineTo(w, h * .61); ctx.stroke();
  return c;
}

/** Photograph uses the game's real environment and character meshes, without moving live actors. */
export function photograph(renderer: THREE.WebGLRenderer, exterior: THREE.Group, cast: Record<CharName, Character>): HTMLCanvasElement {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8b918c);
  const ruin = exterior.clone(true); ruin.visible = true;
  ruin.traverse(o => {
    if (o instanceof THREE.Light || o instanceof THREE.Points) o.visible = false;
    if (o instanceof THREE.Mesh) {
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      if (materials.some(m => m.transparent && !m.depthWrite)) o.visible = false;
    }
  });
  scene.add(ruin, new THREE.HemisphereLight(0xfff5e7, 0x77776e, 3));
  const key = new THREE.DirectionalLight(0xffedcc, 3); key.position.set(-4, 8, 5); scene.add(key);
  const names: CharName[] = ['ROHAN', 'SANA', 'MEERA', 'KABIR', 'AARAV'];
  names.forEach((name, i) => {
    const actor = clone(cast[name].root); actor.visible = true;
    actor.position.set((i - 2) * 0.65, 0, -6.6); actor.rotation.set(0, 0, 0);
    actor.traverse(o => { if (o instanceof THREE.Light) o.visible = false; }); scene.add(actor);
  });
  const camera = new THREE.PerspectiveCamera(48, 1024 / 640, 0.1, 120);
  camera.position.set(0, 2.1, -1.3); camera.lookAt(0, 1.7, -7);
  const target = new THREE.WebGLRenderTarget(1024, 640); target.texture.colorSpace = THREE.SRGBColorSpace;
  const previous = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(scene, camera);
  const pixels = new Uint8Array(1024 * 640 * 4); renderer.readRenderTargetPixels(target, 0, 0, 1024, 640, pixels);
  renderer.setRenderTarget(previous); target.dispose();
  const raw = document.createElement('canvas'); raw.width = 1024; raw.height = 640;
  const ctx = raw.getContext('2d')!, data = ctx.createImageData(1024, 640);
  for (let y = 0; y < 640; y++) data.data.set(pixels.subarray((639 - y) * 4096, (640 - y) * 4096), y * 4096);
  ctx.putImageData(data, 0, 0);
  const card = document.createElement('canvas'); card.width = 1024; card.height = 640;
  const c = card.getContext('2d')!; c.fillStyle = '#b9a78a'; c.fillRect(0, 0, 1024, 640);
  c.filter = 'sepia(0.9) contrast(0.9)'; c.drawImage(raw, 30, 25, 964, 570); c.filter = 'none';
  c.fillStyle = '#51463a'; c.font = 'italic 17px Georgia'; c.fillText('Five friends outside the old building', 36, 620);
  // Repeatable print wear, without changing gameplay randomness.
  for (let i = 0; i < 850; i++) { c.fillStyle = i % 3 ? '#291c1010' : '#fff6df24'; c.fillRect((i * 317) % 1024, (i * 193) % 640, 2, 2); }
  c.strokeStyle = '#e7d5b538'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 430); c.lineTo(1024, 390); c.stroke();
  return card;
}

// Post-processing: bloom → film grain / vignette / chromatic aberration / colour grade → output.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Quality } from './state';

const GradeShader = {
  name: 'HorrorGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrain: { value: 0.07 },
    uVignette: { value: 0.55 },
    uFear: { value: 0 },      // 0..1 – chromatic aberration, desaturation, tighter vignette
    uMemory: { value: 0 },    // 0..1 – sepia/blue memory tint
    uGlitch: { value: 0 },    // 0..1 – horizontal tearing
    uDawn: { value: 0 },      // 0..1 – warm lift for the good ending
    uUpper: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uGrain, uVignette, uFear, uMemory, uGlitch, uDawn, uAspect, uUpper;
    varying vec2 vUv;

    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

    void main() {
      vec2 uv = vUv;
      // glitch tearing
      if (uGlitch > 0.001) {
        float band = floor(uv.y * 38.0 + uTime * 24.0);
        float r = hash(vec2(band, floor(uTime * 12.0)));
        if (r > 1.0 - uGlitch * 0.5) uv.x += (hash(vec2(band, uTime)) - 0.5) * 0.12 * uGlitch;
      }
      vec2 d = uv - 0.5;
      float r2 = dot(d, d);
      float ca = (0.0012 + uFear * 0.006 + uGlitch * 0.01) * (0.4 + r2 * 4.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + d * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - d * ca).b;

      // cold, slightly green-shifted grade with lifted-but-crushed shadows
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 cool = vec3(0.92, 1.0, 1.04);
      col = mix(vec3(luma), col, 1.0 - uFear * 0.45) * mix(vec3(1.0), cool, 0.55);
      col = pow(max(col, 0.0), vec3(1.06));

      col *= mix(vec3(1.0), vec3(0.78, 0.88, 1.0), uUpper);

      // memory tint (blue-sepia)
      vec3 sepia = vec3(luma) * vec3(1.05, 0.95, 0.82) + vec3(0.0, 0.015, 0.04);
      col = mix(col, sepia, uMemory * 0.75);

      // dawn warmth
      col = mix(col, col * vec3(1.12, 1.02, 0.9) + vec3(0.03, 0.02, 0.0), uDawn);

      // vignette
      float vig = smoothstep(0.85 - uFear * 0.25, 0.25, length(d * vec2(uAspect, 1.0) * 1.05));
      col *= mix(1.0, vig, uVignette + uFear * 0.3);

      // film grain (animated, stronger in shadows)
      float g = hash(uv * vec2(1920.0, 1080.0) + fract(uTime) * 100.0) - 0.5;
      col *= 1.0 + g * uGrain * 2.2;           // multiplicative so dark scenes stay readable
      col += g * 0.0025;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFX {
  composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private quality: Quality = 'high';
  private trainScene = false;
  trainBloomEnabled = true;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.32, 0.7, 2.0);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  get u() { return this.grade.uniforms as typeof GradeShader.uniforms; }

  addScareLayer(scene: THREE.Scene, camera: THREE.Camera): RenderPass {
    const pass = new RenderPass(scene, camera); pass.clear = false; pass.clearDepth = true; pass.enabled = false;
    this.composer.insertPass(pass, 1); return pass;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.updateBloom();
  }

  setTrainScene(active: boolean): void {
    this.trainScene = active;
    this.updateBloom();
  }

  setTrainBloom(enabled: boolean): void {
    this.trainBloomEnabled = enabled;
    this.updateBloom();
  }

  private updateBloom(): void {
    this.bloom.enabled = this.quality !== 'low' && (!this.trainScene || this.trainBloomEnabled);
    this.bloom.strength = this.trainScene ? 0.08 : this.quality === 'high' ? 0.4 : 0.3;
    this.bloom.threshold = this.trainScene ? 1.3 : 2.0;
    this.bloom.radius = this.trainScene ? 0 : 0.7;
  }

  resize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.u.uAspect.value = w / h;
  }

  render(dt: number, t: number): void {
    this.u.uTime.value = t;
    this.composer.render(dt);
  }
}

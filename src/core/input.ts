// Keyboard / mouse (pointer lock + drag fallback) / touch input.
import { settings } from './state';

export class Input {
  keys: Record<string, boolean> = {};
  enabled = false;
  blocked: () => boolean = () => false;
  touch = { up: false, down: false, left: false, right: false };
  private dyaw = 0;
  private dpitch = 0;
  private dragging = false;
  private ignoreNextMove = false;
  private lx = 0;
  private ly = 0;
  private touchId: number | null = null;
  private tx = 0;
  private ty = 0;

  onInteract: () => void = () => {};
  onFlashlight: () => void = () => {};
  onJournal: () => void = () => {};
  onEscape: () => void = () => {};
  onSkip: () => void = () => {};
  /** returns true if the game currently wants gameplay input (no modal etc.) */
  canLook: () => boolean = () => true;
  onFirstGesture: () => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      this.onFirstGesture();
      if (this.blocked()) { e.preventDefault(); return; }
      const target = e.target as HTMLElement;
      if (target.closest('#inspect-modal')) return;
      if (target.closest('#settings-modal, #loading, #title-buttons, #choice-modal')) {
        if (e.code === 'Escape') this.onEscape();
        return;
      }
      if (e.code === 'Tab') e.preventDefault();
      if (e.repeat) { this.keys[e.code] = true; return; }
      this.keys[e.code] = true;
      switch (e.code) {
        case 'KeyE': this.onInteract(); break;
        case 'KeyF': this.onFlashlight(); break;
        case 'Tab': this.onJournal(); break;
        case 'Escape': this.onEscape(); break;
        case 'Enter': case 'Space': if (e.code === 'Enter') this.onSkip(); break;
        default: break;
      }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });

    canvas.addEventListener('mousedown', (e) => {
      this.onFirstGesture();
      if (!this.canLook()) return;
      if (document.pointerLockElement !== canvas) {
        try {
          const p = (canvas as any).requestPointerLock?.({ unadjustedMovement: true });
          if (p && typeof p.catch === 'function') p.catch(() => { try { void canvas.requestPointerLock(); } catch { /* unsupported */ } });
        } catch {
          try { void canvas.requestPointerLock(); } catch { /* unsupported */ }
        }
        this.dragging = true; this.lx = e.clientX; this.ly = e.clientY;
      } else {
        this.onInteract();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.dragging = false;
      if (document.pointerLockElement === canvas) this.ignoreNextMove = true;
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.canLook()) return;
      const s = settings.sensitivity;
      if (document.pointerLockElement === canvas) {
        if (this.ignoreNextMove) { this.ignoreNextMove = false; return; }
        // discard OS cursor-warp spikes on pointer lock transitions
        if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
        this.dyaw -= e.movementX * 0.0022 * s;
        this.dpitch -= e.movementY * 0.0022 * s;
      } else if (this.dragging) {
        this.dyaw -= (e.clientX - this.lx) * 0.0032 * s;
        this.dpitch -= (e.clientY - this.ly) * 0.0032 * s;
        this.lx = e.clientX; this.ly = e.clientY;
      }
    });

    canvas.addEventListener('touchstart', (e) => {
      document.body.classList.add('touch');
      this.onFirstGesture();
      if (!this.canLook()) return;
      const t = e.changedTouches[0]; this.touchId = t.identifier; this.tx = t.clientX; this.ty = t.clientY;
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      if (!this.canLook()) return;
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchId) {
          this.dyaw -= (t.clientX - this.tx) * 0.005 * settings.sensitivity;
          this.dpitch -= (t.clientY - this.ty) * 0.004 * settings.sensitivity;
          this.tx = t.clientX; this.ty = t.clientY;
        }
      }
    }, { passive: true });
    canvas.addEventListener('touchend', () => { this.touchId = null; }, { passive: true });

    const hold = (id: string, k: keyof typeof this.touch) => {
      const el = document.getElementById(id)!;
      const on = (e: Event) => { e.preventDefault(); this.touch[k] = true; };
      const off = (e: Event) => { e.preventDefault(); this.touch[k] = false; };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    hold('t-up', 'up'); hold('t-down', 'down'); hold('t-left', 'left'); hold('t-right', 'right');
    document.getElementById('t-interact')!.addEventListener('click', () => { if (!this.blocked()) this.onInteract(); });
    document.getElementById('t-flash')!.addEventListener('click', () => { if (!this.blocked()) this.onFlashlight(); });
    document.getElementById('t-journal')!.addEventListener('click', () => { if (!this.blocked()) this.onJournal(); });
    if ('ontouchstart' in window && window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  }

  consumeLook(): { dyaw: number; dpitch: number } {
    const r = { dyaw: this.dyaw, dpitch: this.dpitch };
    this.dyaw = 0; this.dpitch = 0;
    return r;
  }

  syncLook(): void {
    this.dyaw = this.dpitch = 0;
    this.dragging = false;
    this.ignoreNextMove = true;
  }

  blockForTransition(): void {
    this.keys = {};
    this.touch = { up: false, down: false, left: false, right: false };
    this.syncLook();
  }

  releasePointer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
    this.dragging = false;
  }

  stopForChoice(): void {
    this.releasePointer();
    this.keys = {};
    this.dyaw = this.dpitch = 0;
    this.touch = { up: false, down: false, left: false, right: false };
  }

  get move(): { f: number; r: number; sprint: boolean } {
    const k = this.keys;
    let f = 0, r = 0;
    if (k['KeyW'] || k['ArrowUp'] || this.touch.up) f += 1;
    if (k['KeyS'] || k['ArrowDown'] || this.touch.down) f -= 1;
    if (k['KeyD'] || this.touch.right) r += 1;
    if (k['KeyA'] || this.touch.left) r -= 1;
    return { f, r, sprint: !!(k['ShiftLeft'] || k['ShiftRight']) };
  }

  get turnKeys(): number {
    return (this.keys['ArrowLeft'] ? 1 : 0) - (this.keys['ArrowRight'] ? 1 : 0);
  }
}

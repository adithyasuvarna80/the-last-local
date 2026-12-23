// DOM UI layer: HUD, subtitles, prompts, choices, inspect cards, clock puzzle, journal, settings, endings.
import { flags, settings, saveSettings, readSave, type ClueId, type OptionalId } from './state';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export const SPEAKER_COLORS: Record<string, string> = {
  AARAV: '#e8c47a',
  ROHAN: '#8ecae6',
  SANA: '#a8dadc',
  KABIR: '#95d5b2',
  MEERA: '#e5989b',
  'PA ANNOUNCEMENT': '#c9d4e0',
  'THE WATCHMAN': '#d64545',
};

export interface ChoiceOption {
  label: string;
  sub?: string;
  disabled?: boolean;
}

export interface InspectOptions {
  title: string;
  body: string;
  photo?: boolean;
  /** called when the reverse side is shown (returns replacement body text) */
  onFlip?: () => string;
}

export const JOURNAL_ENTRIES: [ClueId | OptionalId, string, string][] = [
  ['ticket', 'Old train ticket', 'Dahisar → Mira Road, same route as ours. Margin note: delayed ~11:00 PM.'],
  ['register', "Watchman's register", '"Power failed at 11:00 PM. Five entered the old quarters. Second bell rang thirty minutes later."'],
  ['photo_back', 'Photograph (reverse)', 'Meera stands in the centre. "Five came in. Four came back. Do not answer when the bell calls."'],
  ['news', 'Optional · newspaper clipping', 'A young woman vanished near the Dahisar–Mira Road tracks fifteen years ago.'],
  ['cassette', 'Optional · audio cassette', 'Five friends laughing in an empty room… then a single brass bell.'],
  ['note', "Optional · Meera's note", '"If you can hear me, do not let him count you."'],
];

export class UI {
  modalOpen = false;
  private openModals = new Set<string>();
  private promptText: string | null = null;
  private subtitleTimer: number | null = null;
  private toastTimer: number | null = null;
  private clockState = { h: 10, m: 0 };
  private clockResolve: ((r: { ring: boolean } | null) => void) | null = null;
  private inspectResolve: (() => void) | null = null;
  private photoFlipped = false;
  private currentInspect: InspectOptions | null = null;

  onRestart: () => void = () => { };
  onToTitle: () => void = () => { };
  onJournalToggle: () => void = () => { };
  onFlashlightToggle: () => void = () => { };

  constructor() {
    $('btn-journal').addEventListener('click', () => this.toggleJournal());
    $('btn-flash-hud').addEventListener('click', () => this.onFlashlightToggle());
    $('btn-close-journal').addEventListener('click', () => this.toggleJournal());
    $('btn-settings-hud').addEventListener('click', () => this.toggleSettings());
    $('btn-resume-settings').addEventListener('click', () => this.toggleSettings());
    $('btn-restart-game').addEventListener('click', () => { this.closeModal('settings-modal'); this.onRestart(); });
    $('btn-to-title').addEventListener('click', () => { this.closeModal('settings-modal'); this.onToTitle(); });
    $('btn-title-settings').addEventListener('click', () => this.toggleSettings());

    $('btn-flip-photo').addEventListener('click', () => this.flipPhoto());
    $('btn-close-inspect').addEventListener('click', () => this.closeInspect());

    $('btn-hr-minus').addEventListener('click', () => this.stepClock(-1, 0));
    $('btn-hr-plus').addEventListener('click', () => this.stepClock(1, 0));
    $('btn-min-minus').addEventListener('click', () => this.stepClock(0, -15));
    $('btn-min-plus').addEventListener('click', () => this.stepClock(0, 15));
    $('btn-clock-silent').addEventListener('click', () => this.finishClock({ ring: false }));
    $('btn-clock-ring').addEventListener('click', () => this.finishClock({ ring: true }));
    $('btn-clock-cancel').addEventListener('click', () => this.finishClock(null));
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen('clock-modal')) return;
      if (e.code === 'ArrowUp') { e.preventDefault(); this.stepClock(1, 0); }
      else if (e.code === 'ArrowDown') { e.preventDefault(); this.stepClock(-1, 0); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); this.stepClock(0, 15); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); this.stepClock(0, -15); }
      else if (e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); this.finishClock({ ring: false }); }
    });

    // settings bindings
    const vol = $<HTMLInputElement>('set-vol'), sens = $<HTMLInputElement>('set-sens'), subs = $<HTMLInputElement>('set-subs');
    const subsize = $<HTMLInputElement>('set-subsize'), flash = $<HTMLInputElement>('set-flash'), shake = $<HTMLInputElement>('set-shake');
    const tts = $<HTMLInputElement>('set-tts'), quality = $<HTMLSelectElement>('set-quality');
    vol.value = String(settings.volume); sens.value = String(settings.sensitivity); subs.checked = settings.subtitles;
    subsize.value = String(settings.subtitleSize); flash.checked = settings.reducedFlashing; shake.checked = settings.cameraShake;
    tts.checked = settings.tts; quality.value = settings.quality;
    this.applySubtitleSize();
    vol.addEventListener('input', () => { settings.volume = parseFloat(vol.value); this.onVolume(settings.volume); saveSettings(); });
    sens.addEventListener('input', () => { settings.sensitivity = parseFloat(sens.value); saveSettings(); });
    subs.addEventListener('change', () => { settings.subtitles = subs.checked; saveSettings(); });
    subsize.addEventListener('input', () => { settings.subtitleSize = parseFloat(subsize.value); this.applySubtitleSize(); saveSettings(); });
    flash.addEventListener('change', () => { settings.reducedFlashing = flash.checked; saveSettings(); });
    shake.addEventListener('change', () => { settings.cameraShake = shake.checked; saveSettings(); });
    tts.addEventListener('change', () => { settings.tts = tts.checked; saveSettings(); });
    quality.addEventListener('change', () => { settings.quality = quality.value as any; saveSettings(); this.onQuality(); });
  }

  onVolume: (v: number) => void = () => { };
  onQuality: () => void = () => { };

  private applySubtitleSize(): void {
    $('subtitle-box').style.setProperty('--sub-scale', String(settings.subtitleSize));
  }

  // ---------- generic modal handling ----------
  private openModal(id: string): void {
    $(id).classList.remove('hidden');
    this.openModals.add(id);
    this.modalOpen = true;
  }
  private closeModal(id: string): void {
    $(id).classList.add('hidden');
    this.openModals.delete(id);
    this.modalOpen = this.openModals.size > 0;
  }
  isOpen(id: string): boolean { return this.openModals.has(id); }
  closeAllModals(): void { for (const id of [...this.openModals]) this.closeModal(id); }

  // ---------- screens ----------
  showLoading(text: string, pct: number): void {
    $('loading-text').textContent = text;
    $('loading-fill').style.width = `${Math.round(pct * 100)}%`;
  }
  hideLoading(): void { $('loading').classList.add('hidden'); }

  showTitle(): void {
    $('title-screen').classList.remove('hidden');
    $('hud').style.display = 'none';
    $('reticle').style.display = 'none';
    const save = readSave();
    ($('btn-continue') as HTMLButtonElement).disabled = !save.checkpoint;
    const names: Record<string, string> = { GOOD: 'The Last Train', BAD: 'Five Again', SECRET: 'The Fifth Voice' };
    $('endings-seen').textContent = save.endings.length ? `Endings found: ${save.endings.map((e) => names[e]).join(' · ')} (${save.endings.length}/3)` : '';
    this.setTitleVisible(false);
  }
  /** title copy fades in after the "distant metallic knock" (§6 scene 0) */
  setTitleVisible(v: boolean): void {
    for (const id of ['title-heading', 'title-sub', 'title-lead', 'title-buttons']) {
      const el = $(id);
      el.style.transition = 'opacity 2.4s ease';
      el.style.opacity = v ? '1' : '0';
      el.style.pointerEvents = v ? 'auto' : 'none';
    }
  }
  hideTitle(): void { $('title-screen').classList.add('hidden'); }
  showHud(on: boolean): void {
    $('hud').style.display = on ? 'block' : 'none';
    $('reticle').style.display = on ? 'block' : 'none';
  }

  fade(toBlack: boolean, ms = 700): Promise<void> {
    const f = $('fx-fade');
    f.style.transition = `opacity ${ms}ms ease`;
    f.style.opacity = toBlack ? '1' : '0';
    return new Promise((r) => setTimeout(r, ms));
  }
  setCinematic(on: boolean): void { document.body.classList.toggle('cinematic', on); }

  setMemoryTint(on: boolean): void {
    $('fx-memory').style.opacity = on ? '1' : '0';
    $('memory-canvas').style.opacity = on ? '1' : '0';
  }
  get memoryCanvas(): HTMLCanvasElement { return $<HTMLCanvasElement>('memory-canvas'); }

  // ---------- HUD ----------
  setObjective(tag: string, text: string): void {
    $('scene-tag').textContent = tag;
    $('objective-text').textContent = text;
    $('objective-box').style.opacity = '1';
  }
  fadeObjective(): void { $('objective-box').style.opacity = '0.0'; }
  showObjective(): void { $('objective-box').style.opacity = '1'; }

  setPrompt(text: string | null): void {
    if (text === this.promptText) return;
    this.promptText = text;
    const el = $('prompt-pill');
    if (text) { el.textContent = text; el.style.display = 'block'; } else el.style.display = 'none';
    $('reticle').classList.toggle('hot', !!text);
  }

  toast(text: string, ms = 2600): void {
    const t = $('toast');
    t.textContent = text; t.style.opacity = '1';
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { t.style.opacity = '0'; this.toastTimer = null; }, ms);
  }

  setFlashButtonVisible(on: boolean): void { $('btn-flash-hud').style.display = on ? 'inline-block' : 'none'; }
  setBellBadge(on: boolean): void { $('bell-badge').style.display = on ? 'block' : 'none'; }
  updateClueCount(): void { $('clue-count').textContent = String(flags.CLUES.size); }

  showSubtitle(speaker: string, text: string): void {
    const box = $('subtitle-box');
    if (!settings.subtitles) { box.style.opacity = '0'; return; }
    const sp = $('sub-speaker');
    sp.textContent = speaker;
    sp.style.color = SPEAKER_COLORS[speaker] ?? '#e6dfd4';
    $('sub-text').textContent = text;
    box.style.opacity = '1';
    if (this.subtitleTimer) { clearTimeout(this.subtitleTimer); this.subtitleTimer = null; }
  }
  hideSubtitle(): void { $('subtitle-box').style.opacity = '0'; }

  // ---------- choices ----------
  choice(title: string, options: ChoiceOption[]): Promise<number> {
    return new Promise((resolve) => {
      $('choice-title').textContent = title;
      const list = $('choice-list');
      list.innerHTML = '';
      options.forEach((opt, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'choice-opt';
        b.disabled = !!opt.disabled;
        const lab = document.createElement('span'); lab.textContent = opt.label; b.appendChild(lab);
        if (opt.sub) { const s = document.createElement('small'); s.textContent = opt.sub; b.appendChild(s); }
        b.addEventListener('click', () => { this.closeModal('choice-modal'); resolve(i); });
        list.appendChild(b);
      });
      this.openModal('choice-modal');
    });
  }

  // ---------- inspect ----------
  inspect(opts: InspectOptions): Promise<void> {
    return new Promise((resolve) => {
      this.currentInspect = opts;
      this.photoFlipped = false;
      $('inspect-title').textContent = opts.title;
      $('inspect-body').textContent = opts.body;
      const cv = $<HTMLCanvasElement>('photo-canvas');
      const flip = $('btn-flip-photo');
      if (opts.photo) {
        cv.style.display = 'block';
        drawPhoto(cv, false);
        flip.style.display = 'inline-block';
        flip.textContent = 'Flip photograph';
      } else { cv.style.display = 'none'; flip.style.display = 'none'; }
      this.inspectResolve = resolve;
      this.openModal('inspect-modal');
    });
  }
  private flipPhoto(): void {
    this.photoFlipped = !this.photoFlipped;
    drawPhoto($<HTMLCanvasElement>('photo-canvas'), this.photoFlipped);
    $('btn-flip-photo').textContent = this.photoFlipped ? 'Turn it back over' : 'Flip photograph';
    if (this.photoFlipped && this.currentInspect?.onFlip) $('inspect-body').textContent = this.currentInspect.onFlip();
  }
  closeInspect(): void {
    if (!this.isOpen('inspect-modal')) return;
    this.closeModal('inspect-modal');
    const r = this.inspectResolve; this.inspectResolve = null; r?.();
  }

  // ---------- clock puzzle ----------
  clockPuzzle(): Promise<{ ring: boolean; h: number; m: number } | null> {
    return new Promise((resolve) => {
      this.clockResolve = (r) => resolve(r ? { ...r, h: this.clockState.h, m: this.clockState.m } : null);
      this.drawClock();
      this.openModal('clock-modal');
    });
  }
  resetClock(): void { this.clockState = { h: 10, m: 0 }; }
  private stepClock(dh: number, dm: number): void {
    if (dh !== 0) this.clockState.h = ((this.clockState.h - 1 + dh + 12) % 12) + 1;
    if (dm !== 0) this.clockState.m = (this.clockState.m + dm + 60) % 60;
    this.drawClock();
  }
  private finishClock(r: { ring: boolean } | null): void {
    this.closeModal('clock-modal');
    const cb = this.clockResolve; this.clockResolve = null; cb?.(r);
  }
  private drawClock(): void {
    const c = $<HTMLCanvasElement>('clock-canvas');
    const ctx = c.getContext('2d')!;
    const r = c.width / 2;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#221c17'; ctx.beginPath(); ctx.arc(r, r, r - 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b8965c'; ctx.lineWidth = 2;
    ctx.fillStyle = '#b8965c'; ctx.font = '13px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(r + Math.cos(a) * (r - 18), r + Math.sin(a) * (r - 18));
      ctx.lineTo(r + Math.cos(a) * (r - 8), r + Math.sin(a) * (r - 8));
      ctx.stroke();
      ctx.fillText(String(i === 0 ? 12 : i), r + Math.cos(a) * (r - 30), r + Math.sin(a) * (r - 30));
    }
    const { h, m } = this.clockState;
    const ha = (((h % 12) + m / 60) / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = '#f0e2c8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(r, r); ctx.lineTo(r + Math.cos(ha) * 46, r + Math.sin(ha) * 46); ctx.stroke();
    const ma = (m / 60) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = '#d49b4b'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(r, r); ctx.lineTo(r + Math.cos(ma) * 70, r + Math.sin(ma) * 70); ctx.stroke();
    ctx.fillStyle = '#d49b4b'; ctx.beginPath(); ctx.arc(r, r, 4, 0, Math.PI * 2); ctx.fill();
    $('clock-readout').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // ---------- journal ----------
  toggleJournal(): void {
    if (this.isOpen('journal-modal')) { this.closeModal('journal-modal'); return; }
    if (this.modalOpen) return;
    this.renderJournal();
    this.openModal('journal-modal');
  }
  private renderJournal(): void {
    $('j-key-count').textContent = String(flags.CLUES.size);
    $('j-opt-count').textContent = String(flags.OPTIONALS.size);
    const list = $('journal-list');
    list.innerHTML = '';
    let any = false;
    for (const [key, title, desc] of JOURNAL_ENTRIES) {
      if (flags.CLUES.has(key as ClueId) || flags.OPTIONALS.has(key as OptionalId)) {
        any = true;
        const div = document.createElement('div'); div.className = 'clue-item';
        const st = document.createElement('strong'); st.textContent = title;
        div.appendChild(st); div.appendChild(document.createTextNode(desc));
        list.appendChild(div);
      }
    }
    if (!any) {
      const div = document.createElement('div'); div.className = 'clue-item';
      div.textContent = 'No clues yet. Explore and inspect objects with [E].';
      list.appendChild(div);
    }
    const sk = $<HTMLCanvasElement>('journal-sketch');
    if (flags.CLUES.size >= 3) { sk.style.display = 'block'; drawClockSketch(sk); } else sk.style.display = 'none';
  }

  // ---------- settings ----------
  toggleSettings(): void {
    if (this.isOpen('settings-modal')) { this.closeModal('settings-modal'); return; }
    if (this.modalOpen && !this.isOpen('journal-modal')) return;
    if (this.isOpen('journal-modal')) this.closeModal('journal-modal');
    this.openModal('settings-modal');
  }

  /** Esc closes whichever panel is open; otherwise opens the pause menu */
  escape(canOpenPause: boolean): void {
    if (this.isOpen('journal-modal')) { this.closeModal('journal-modal'); return; }
    if (this.isOpen('settings-modal')) { this.closeModal('settings-modal'); return; }
    if (this.isOpen('inspect-modal')) { this.closeInspect(); return; }
    if (this.isOpen('clock-modal')) { this.finishClock(null); return; }
    if (canOpenPause && !this.modalOpen) this.openModal('settings-modal');
  }

  // ---------- ending ----------
  showEnding(badge: string, badgeColor: string, title: string, desc: string, quote: string, postCredit?: string): void {
    const b = $('ending-badge'); b.textContent = badge; b.style.color = badgeColor;
    $('ending-title').textContent = title;
    $('ending-desc').textContent = desc;
    $('ending-quote').textContent = quote;
    const pc = $('post-credit-box');
    if (postCredit) { pc.style.display = 'block'; pc.textContent = postCredit; } else pc.style.display = 'none';
    this.openModal('ending-screen');
  }
  hideEnding(): void { this.closeModal('ending-screen'); }
  onReplay(cb: () => void): void { $('btn-replay').addEventListener('click', cb); }
}

// ---------- 2D art: the old photograph, journal sketch ----------
export function drawPhoto(c: HTMLCanvasElement, back: boolean): void {
  const ctx = c.getContext('2d')!;
  const W = c.width, H = c.height;
  if (!back) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#5a4d40'); g.addColorStop(1, '#2a221b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // building
    ctx.fillStyle = '#3a3128'; ctx.fillRect(110, 14, 260, 170);
    ctx.fillStyle = '#1a1511';
    for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) ctx.fillRect(126 + i * 48, 28 + r * 38, 22, 26);
    // arched entrance
    ctx.fillStyle = '#0e0b09';
    ctx.beginPath(); ctx.moveTo(214, 184); ctx.lineTo(214, 150); ctx.arc(240, 150, 26, Math.PI, 0); ctx.lineTo(266, 184); ctx.fill();
    // ground
    ctx.fillStyle = '#2d251d'; ctx.fillRect(0, 184, W, H - 184);
    // five friends
    const xs = [150, 195, 240, 285, 330];
    xs.forEach((x, i) => {
      const meera = i === 2;
      ctx.fillStyle = meera ? '#7a5648' : '#8d7c6b';
      ctx.fillRect(x - 11, 160, 22, 64); // body
      ctx.fillStyle = meera ? '#3a2a20' : '#a6917a';
      ctx.beginPath(); ctx.arc(x, 150, 11, 0, Math.PI * 2); ctx.fill();
      if (meera) { // long dark hair framing the face
        ctx.fillStyle = '#120d0b';
        ctx.beginPath(); ctx.arc(x, 148, 12.5, Math.PI, 0); ctx.fill();
        ctx.fillRect(x - 13, 148, 5, 44); ctx.fillRect(x + 8, 148, 5, 44);
        ctx.fillStyle = '#c9b49a';
        ctx.beginPath(); ctx.arc(x, 152, 8, 0, Math.PI * 2); ctx.fill();
      } else { ctx.fillStyle = '#1a1411'; ctx.beginPath(); ctx.arc(x, 146, 11, Math.PI, 0); ctx.fill(); }
    });
    // damage: scratches, grain, vignette, crease
    for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(255,240,220,${Math.random() * 0.08})`; ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
    ctx.strokeStyle = 'rgba(230,220,200,0.18)';
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(Math.random() * W, 0); ctx.lineTo(Math.random() * W, H); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.moveTo(0, H * 0.6); ctx.lineTo(W, H * 0.58); ctx.stroke();
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.65);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#d9c8ae'; ctx.font = '12px Georgia'; ctx.textAlign = 'left';
    ctx.fillText('Five friends outside the old building', 14, H - 10);
  } else {
    ctx.fillStyle = '#cdbd9c'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(90,70,40,${Math.random() * 0.06})`; ctx.fillRect(Math.random() * W, Math.random() * H, 3, 3); }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3a291e'; ctx.font = 'italic 20px Georgia'; ctx.fillText('19 November — fifteen years ago', 34, 64);
    ctx.font = 'bold 21px Georgia'; ctx.fillText('"Five came in. Four came back."', 34, 118);
    ctx.fillStyle = '#7a1f24'; ctx.font = 'italic 20px Georgia'; ctx.fillText('"Do not answer when the bell calls."', 34, 170);
  }
}

function drawClockSketch(c: HTMLCanvasElement): void {
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d9ccb2'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#3a2a1c'; ctx.fillStyle = '#3a2a1c'; ctx.lineWidth = 2; ctx.font = 'italic 15px Georgia'; ctx.textAlign = 'center';
  const marks: [number, number, string][] = [[11, 0, '11:00 — power failed'], [11, 30, '+30 min — bell rings'], [12, 0, '"do not answer"']];
  marks.forEach(([h, m, label], i) => {
    const cx = 110 + i * 210, cy = 62, r = 42;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke(); }
    const ha = (((h % 12) + m / 60) / 12) * Math.PI * 2 - Math.PI / 2, ma = (m / 60) * Math.PI * 2 - Math.PI / 2;
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ha) * 22, cy + Math.sin(ha) * 22); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ma) * 34, cy + Math.sin(ma) * 34); ctx.stroke();
    ctx.fillText(label, cx, cy + r + 24);
  });
  ctx.fillStyle = '#7a1f24'; ctx.font = 'italic 13px Georgia';
  ctx.fillText('Sketch: the wall clock in the sealed room — three marked times', c.width / 2, 14);
}

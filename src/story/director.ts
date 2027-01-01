// Story director: runs scenes 0–11 of the design document as async flows over the Game runtime.
import * as THREE from 'three';
import { Game, linear, easeOut, type Hot } from '../game';
import {
  flags, progress, settings, resetFlags, restoreFlags, saveCheckpoint, clearCheckpoint, readSave, recordEnding,
  type ClueId, type OptionalId, type EndingId, type Checkpoint,
} from '../core/state';
import { createStrangers, type Character, type CharName } from '../world/characters';
import { POS, Y2, Y3 } from '../world/building';
import { ARCH_Z } from '../world/exterior';
import { Dialogue } from './dialogue';
import { MemoryAnim } from './memory';
import * as S from './script';
import type { Line, FxName } from './script';

class Cancelled extends Error {}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export class Director {
  private run = 0;
  readonly dialogue: Dialogue;
  private memory: MemoryAnim;
  private triggers: { id: string; test: () => boolean; fn: () => void; done: boolean }[] = [];
  private gaze: Partial<Record<CharName, number>> = {};
  private gazeOn = false;
  private clackT = 0.5;
  private calls = { friends: 5, watchman: 9, ping: 3, strong: false };
  private wm = { visible: false, life: 0, cool: 5 };
  private wmGlitch = false;
  private slammed = false;
  private whispered = false;
  private photoSeen = false;
  private scene8Played = false;
  private hint = { explore: 0, clock: 0 };
  private clockDeferred: { resolve: () => void } | null = null;
  private strangers: Character[] | null = null;
  private kabirSweep = false;
  private titleTimer = 0;
  private titleRevealed = false;
  private lastObj = '';

  constructor(private g: Game) {
    this.dialogue = new Dialogue(g);
    this.memory = new MemoryAnim(g.ui.memoryCanvas);
    this.dialogue.onFx = (n) => this.fx(n);
    g.onUpdate = (dt) => this.update(dt);
    g.onHint = (idle) => this.hints(idle);

    const ui = g.ui, input = g.input;
    document.getElementById('btn-new-game')!.addEventListener('click', () => void this.newGame());
    document.getElementById('btn-continue')!.addEventListener('click', () => void this.continueGame());
    ui.onReplay(() => void this.newGame());
    document.getElementById('btn-ending-title')!.addEventListener('click', () => this.toTitle());
    ui.onRestart = () => void this.newGame();
    ui.onToTitle = () => this.toTitle();
    ui.onFlashlightToggle = () => g.toggleFlashlight();
    ui.onChoiceOpen = () => input.stopForChoice();
    ui.onChoiceTick = () => g.audio.tone(1100, 650, 0.018, 'square', 0.012);
    input.onJournal = () => { if (this.playing) ui.toggleJournal(); };
    input.onEscape = () => ui.escape(this.playing);
    input.onSkip = () => this.dialogue.skip();
    input.onFirstGesture = () => {
      g.audio.init();
      if (g.phase === 'TITLE' && !this.boarding) {
        g.audio.setAmbience('train');
        g.audio.startTitleMusic();
      }
    };
    // The title overlay intercepts clicks before they reach the game canvas.
    document.getElementById('title-screen')!.addEventListener('pointerdown', () => {
      if (g.phase === 'TITLE') input.onFirstGesture();
    });
  }

  private get playing(): boolean { return this.g.phase !== 'TITLE' && this.g.phase !== 'ENDING'; }

  // ------------------------------------------------------------------ plumbing
  private guard() {
    const id = this.run;
    return async <T>(p: Promise<T>): Promise<T> => { const v = await p; if (id !== this.run) throw new Cancelled(); return v; };
  }
  private fire(fn: () => Promise<void>): void {
    fn().catch((e) => { if (!(e instanceof Cancelled)) console.error(e); });
  }
  private cancel(): void {
    this.run++;
    this.dialogue.clear();
    this.g.clearAsync();
    this.g.ui.closeAllModals();
    this.memory.stop();
    this.g.hots = []; this.triggers = [];
    this.g.audio.startTicking(false); this.g.audio.setHeartbeat(0);
    this.g.audio.setGroundMix('build');
    this.g.ui.setMemoryTint(false); this.g.ui.setCinematic(false); this.g.ui.setBellBadge(false);
    this.g.memoryTarget = 0; this.g.memoryAmount = 0; this.g.glitch = 0; this.g.fearTarget = 0; this.g.baseFear = 0; this.g.fear = 0;
    this.g.camMode = 'player'; this.g.hold = false; this.g.followOn = false; this.g.resetQuirks();
    this.g.watchmanScare.reset();
    this.g.setFlashlight(false); this.g.flashOn = false;
    this.g.controlEnabled = false; this.g.sprintAllowed = false;
    this.g.shake = 0; this.g.showAarav(false);
    this.bellResolve = null;
    this.wm = { visible: false, life: 0, cool: 5 }; this.wmGlitch = false; this.gazeOn = false;
    for (const c of Object.values(this.g.cast)) { c.root.userData.fixedLook = false; c.root.userData.fixedPos = false; c.frozen = false; c.fear = 0; c.setOpacity(1); }
    this.strangers?.forEach((s) => (s.root.visible = false));
  }

  private setObj(tag: string, text: string): void {
    const key = `${tag}|${text}`;
    if (key === this.lastObj) return;
    this.lastObj = key;
    this.g.ui.setObjective(tag, text);
  }

  private facePoint(p: THREE.Vector3): void {
    const e = this.g.eye();
    const d = p.clone().sub(e);
    this.g.player.yaw = Math.atan2(-d.x, -d.z);
    this.g.player.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  }

  // ------------------------------------------------------------------ title
  toTitle(): void {
    this.cancel();
    const g = this.g;
    g.phase = 'TITLE';
    g.enterEnv('train'); g.train.reset(); g.train.setMoving(true);
    g.train.setTitlePresentation(true);
    g.placeCast({});
    g.ui.hideEnding(); g.ui.showTitle(); g.ui.setFlashButtonVisible(false);
    g.audio.init();
    g.audio.setAmbience('train');
    g.audio.startTitleMusic();
    g.ui.fade(false, 900);
    this.titleTimer = 0; this.titleRevealed = false;
    document.getElementById('title-heading')!.classList.remove('scratched');
  }

  // ------------------------------------------------------------------ new / continue
  private beginPlay(): void {
    const g = this.g;
    g.train.setTitlePresentation(false);
    g.audio.init();
    g.ui.hideTitle(); g.ui.hideEnding(); g.ui.showHud(true); g.ui.updateClueCount();
    g.ui.setBellBadge(false);
    progress.idleSeconds = 0; progress.hintLevel = 0; this.hint = { explore: 0, clock: 0 };
    this.bellResolve = null;
    this.slammed = false; this.whispered = false; this.photoSeen = false; this.scene8Played = false;
    this.calls = { friends: 5, watchman: 9, ping: 3, strong: false };
    g.train.reset(); g.ext.reset(); g.bld.reset(); g.phys.clearDynamics();
  }

  private boarding = false;
  async newGame(): Promise<void> {
    if (this.boarding) return;
    this.boarding = true;
    const g = this.g;
    g.audio.stopTitleMusic();
    g.preparing = true;
    try {
      await g.ui.fade(true, 500);
      this.cancel();
      await g.ui.showBoarding();
      await g.prepareNewGame();
    } catch (error) {
      console.error('Boarding failed', error);
      this.boarding = false;
      g.ui.loadingFailed(() => void this.newGame());
      return;
    }
    resetFlags(); clearCheckpoint();
    this.beginPlay();
    const w = this.guard();
    try {
      await this.sceneTrain(w, true);
      if (g.phase === 'ENDING') return;
      await this.sceneExterior(w);
      await this.sceneEnterBuilding(w);
      await this.buildingAct(w);
    } catch (e) { if (!(e instanceof Cancelled)) console.error(e); }
  }

  async continueGame(): Promise<void> {
    const cp = readSave().checkpoint;
    if (!cp) return this.newGame();
    this.g.audio.stopTitleMusic();
    this.cancel();
    restoreFlags(cp.flags);
    this.beginPlay();
    const w = this.guard();
    try {
      if (cp.id === 'exterior') {
        await this.sceneExterior(w, true);
        await this.sceneEnterBuilding(w);
        await this.buildingAct(w);
      } else if (cp.id === 'building') {
        await this.resumeBuilding(w, 'building');
        await this.buildingAct(w, true);
      } else {
        await this.resumeBuilding(w, 'escape');
        await this.escape(w);
      }
    } catch (e) { if (!(e instanceof Cancelled)) console.error(e); }
  }

  // ------------------------------------------------------------------ Scenes 1–3 (train)
  private seat(side: 'L' | 'R', z: number, position: -1 | 1): { x: number; y: number; z: number; ry: number; pose: 'sit' } {
    return { ...this.g.train.seatPose(side, z, position), y: 0.1, pose: 'sit' };
  }

  private async sceneTrain(w: ReturnType<Director['guard']>, boarding = false): Promise<void> {
    const g = this.g;
    // ---- Scene 1 — The Night Journey
    g.phase = 'TRAIN_1';
    g.ui.setFlashButtonVisible(false);
    g.enterEnv('train');
    g.train.reset(); g.train.setMoving(true);
    g.audio.setAmbience('train');
    g.placeCast({
      ROHAN: this.seat('L', -3.25, -1), KABIR: this.seat('L', -3.25, 1),
      SANA: this.seat('R', -2.05, -1), MEERA: this.seat('R', -2.05, 1),
    });
    g.setPlayer(0, 0, 3.4, 0, 0);
    g.controlEnabled = true; g.followOn = false; g.sprintAllowed = false;
    this.setObj('SCENE 1 — THE NIGHT JOURNEY', 'Look at your friends and listen. You are Aarav, on the 11:00 PM Dahisar–Mira Road local.');
    this.gaze = {}; this.gazeOn = true;
    if (boarding) {
      try { await g.renderReadyFrame(); }
      catch (error) {
        this.boarding = false;
        g.ui.loadingFailed(() => void this.newGame());
        throw error;
      }
      g.ui.hideLoading();
      g.preparing = false;
      this.boarding = false;
    }
    await w(g.ui.fade(false, 1200));
    const t0 = g.elapsed;
    await w(g.until(() => Object.values(this.gaze).filter((v) => (v ?? 0) > 0.7).length >= 2 || g.elapsed - t0 > 14));
    this.gazeOn = false;
    await w(this.dialogue.play(S.SCENE1));
    await w(g.wait(0.8));

    // ---- Scene 2 — The Unexpected Stop
    g.phase = 'TRAIN_2';
    g.train.setMoving(false);
    g.audio.trainBrake();
    g.shake = 1.6;
    g.train.flicker = 'flicker';
    g.audio.setAmbience('outdoor');
    g.train.showRuin(true, false);
    for (const n of ['ROHAN', 'SANA', 'KABIR', 'MEERA'] as CharName[]) g.cast[n].fear = 0.15;
    await w(g.wait(1.6));
    g.train.flicker = 'dim';
    this.setObj('SCENE 2 — THE UNEXPECTED STOP', 'The train has stopped. Walk down the aisle and press [E] at the right-hand window.');
    await w(this.dialogue.play(S.SCENE2_PA));
    // the player can inspect the window (auto-advances if they don't)
    let looked = false;
    g.setHots([{ ...g.train.windowInteract, use: () => { looked = true; } }]);
    const t1 = g.elapsed;
    await w(g.until(() => looked || g.elapsed - t1 > 40));
    g.hots = [];
    g.controlEnabled = false;
    g.ui.setCinematic(true);
    const rw = g.train.ruinWindowWorld;
    await w(g.camTo(v3(1.38, 1.55, -1.1), v3(rw.x, 5.2, rw.z), 2.4, 54));
    await w(this.dialogue.play(S.SCENE2_WINDOW));
    this.facePoint(v3(rw.x, 11, rw.z));
    await w(g.camToPlayer(1.2));
    g.ui.setCinematic(false);
    g.controlEnabled = true;

    // ---- Scene 3 — The Decision
    const choice = await w(g.ui.choice('What should the group do?', [
      { label: 'A. "Let\'s just wait."' },
      { label: 'B. "Let\'s take a closer look."' },
      { label: 'C. "Meera, tell us what you know."' },
    ]));
    g.controlEnabled = false;
    if (choice === 0) { await this.leftBehind(w); return; }
    else if (choice === 1) { await w(this.dialogue.play(S.SCENE3_B)); }
    else { flags.MEERA_TRUST = true; await w(this.dialogue.play(S.SCENE3_C)); }
    await w(this.dialogue.play(S.SCENE3_END));
    await w(g.wait(1.2));
    await w(g.ui.fade(true, 900));
    g.audio.startTicking(false);
  }

  private async leftBehind(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.input.releasePointer();
    await w(this.dialogue.play(S.LEFT_BEHIND_WAIT));
    await w(g.ui.fade(true, 700));
    const timeCard = document.getElementById('story-time-card')!;
    timeCard.textContent = 'One hour later';
    timeCard.classList.remove('hidden');
    await w(g.wait(2.1));
    timeCard.classList.add('hidden');
    g.train.setMoving(true);
    g.train.flicker = 'steady';
    g.train.showRuin(true, true);
    g.train.triggerRuinFlash();
    g.audio.setAmbience('train');
    await w(g.camTo(v3(0.6, 1.5, 1.5), v3(15, 4, -3), 1.1, 60));
    await w(g.ui.fade(false, 900));
    await w(g.wait(2.2));
    g.train.showRuin(false);
    g.train.flicker = 'dim';
    await w(g.wait(0.3));
    g.train.flicker = 'steady';
    g.cast.MEERA.root.visible = false;
    const empty = g.train.seats.R[1];
    await w(g.camTo(v3(0, 1.5, 1), v3(empty.x, 0.8, empty.z), 1.3, 56));
    await w(this.dialogue.play(S.LEFT_BEHIND_MISSING));
    await w(g.ui.inspect({ title: 'Birthday photograph', body: 'Aarav counts again. Five plates on the table. Four friends in the frame.', photo: 'birthday' }));
    const phone = document.getElementById('story-phone')!;
    phone.classList.remove('hidden');
    g.audio.tone(720, 650, 0.35, 'sine', 0.08);
    await w(g.wait(0.55));
    g.audio.tone(920, 720, 0.35, 'sine', 0.08);
    await w(g.wait(1.1));
    await w(g.ui.fade(true, 350));
    phone.classList.add('hidden');
    g.phase = 'ENDING'; g.controlEnabled = false;
    g.ui.showHud(false); g.input.releasePointer();
    g.audio.setAmbience('silence');
    g.ui.showLeftBehindEnding();
    await w(g.ui.fade(false, 700));
  }

  // ------------------------------------------------------------------ Scene 4 — muddy clearing (cinematic) + control
  private async sceneExterior(w: ReturnType<Director['guard']>, resume = false): Promise<void> {
    const g = this.g;
    g.phase = 'EXTERIOR';
    g.ui.setFlashButtonVisible(true);
    g.enterEnv('ext');
    g.ext.reset(); g.ext.setUpperWindowLight(true);
    g.audio.setAmbience('outdoor');
    g.flashOn = false;
    g.ui.setCinematic(false);
    const finals = {
      ROHAN: { x: -2.0, z: -5.3, ry: 0.5 }, SANA: { x: -1.2, z: -4.9, ry: 0.3 },
      KABIR: { x: 3.4, z: -3.4, ry: -0.6 }, MEERA: { x: 0.9, z: -2.0, ry: 0 },
    };
    if (!resume) {
      g.controlEnabled = false;
      g.setPlayer(0, 0, -6.8, 0, 0);
      g.placeCast({
        AARAV: { x: 0, z: 6.6, ry: Math.PI }, ROHAN: { x: -1.4, z: 7.6, ry: Math.PI }, SANA: { x: -0.6, z: 8.0, ry: Math.PI },
        KABIR: { x: 1.5, z: 7.4, ry: Math.PI }, MEERA: { x: 0.5, z: 8.3, ry: Math.PI },
      });
      g.showAarav(true);
      g.ui.setCinematic(true);
      g.camSet(v3(0.5, 1.45, 3.4), v3(0, 1.4, 6.6), 60);
      await w(g.ui.fade(false, 1000));
      void this.dialogue.play(S.SCENE4);
      const A = g.cast.AARAV;
      const aaravWalk = A.walkTo([[0, -6.8]], 1.55);
      void g.cast.ROHAN.walkTo([[-1.6, 0], [finals.ROHAN.x, finals.ROHAN.z]], 1.45);
      void g.cast.SANA.walkTo([[-0.8, 1], [finals.SANA.x, finals.SANA.z]], 1.45);
      void g.cast.KABIR.walkTo([[1.8, 0], [finals.KABIR.x, finals.KABIR.z]], 1.4);
      void g.cast.MEERA.walkTo([[0.5, 2], [finals.MEERA.x, finals.MEERA.z]], 1.35);
      // shot 1: the camera tracks backward ahead of the group (matches Aarav's speed)
      await w(g.camTo(v3(0.5, 1.45, -5.3), () => A.root.position.clone().add(v3(0, 1.35, 0)), 5.6, 60, linear));
      // shot 2: low angle, the ruin towering in the upper frame while the group closes in
      await w(g.camTo(v3(4.6, 0.7, -3.2), () => v3(A.root.position.x * 0.5, 8.5, -9), 3.2, 58));
      await w(aaravWalk);
      // Aarav pauses, glances back over his shoulder — then smoothly turns back toward the arch
      g.player.yaw = Math.PI; g.player.pitch = 0.03;
      A.faceTowards(0, 99, false);
      await w(g.camTo(g.eye(), g.eye().add(v3(0, 0, 5)), 1.6, 68));
      g.showAarav(false);
      await w(g.wait(0.6));
      this.facePoint(v3(0, 1.6, ARCH_Z));
      await w(g.camToPlayer(1.0));
      g.ui.setCinematic(false);
    } else {
      g.setPlayer(0, 0, -6.8, 0, 0);
      g.placeCast({ ROHAN: { ...finals.ROHAN }, SANA: { ...finals.SANA }, KABIR: { ...finals.KABIR }, MEERA: { ...finals.MEERA } });
      await w(g.ui.fade(false, 800));
    }
    g.camMode = 'player';
    g.controlEnabled = true;
    // §2.2 staging: Rohan looks up at the window frames, Kabir checks the flank, Meera stares at the doorway
    const R = g.cast.ROHAN, K = g.cast.KABIR, M = g.cast.MEERA;
    R.root.userData.fixedLook = true; R.lookAt = v3(-2.6, 9, ARCH_Z - 2);
    M.root.userData.fixedLook = true; M.lookAt = v3(0, 1.6, ARCH_Z);
    K.root.userData.fixedLook = true; this.kabirSweep = true;
    saveCheckpoint('exterior');
    this.setObj('SCENE 4 — THE MUDDY CLEARING', 'Examine the entrance.');
    let go = false;
    g.setHots([{ ...g.ext.archInteract, use: () => { go = true; } }]);
    await w(g.until(() => go));
    g.hots = [];
    this.kabirSweep = false;
  }

  // ------------------------------------------------------------------ Scene 5 — entering
  private async sceneEnterBuilding(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.controlEnabled = false;
    g.ui.setCinematic(true);
    // the heavy door moves inward without a push
    const eyeNow = g.eye();
    await w(g.camTo(eyeNow, v3(0, 1.4, ARCH_Z), 1.2, 62));
    g.ext.openDoor(); g.audio.doorGroan();
    g.fearTarget = 0.25;
    await w(g.wait(3.2));
    await w(g.ui.fade(true, 800));

    g.phase = 'BUILDING';
    g.ui.setFlashButtonVisible(true);
    g.enterEnv('bld'); g.bld.reset();
    g.audio.setAmbience('building');
    g.setPlayer(0, 0, 3.0, 0, 0);
    g.camMode = 'player';
    g.flashOn = true;
    g.fearTarget = 0.12; g.baseFear = 0.12;
    const out = (n: number) => ({ x: 0.5 + n * 0.5, z: 8.0 + n * 0.8, ry: Math.PI });
    g.placeCast({
      ROHAN: { ...out(0), light: 40 }, SANA: { ...out(1), light: 40 }, KABIR: { ...out(2), light: 40 }, MEERA: { ...out(3) },
    });
    for (const n of ['ROHAN', 'SANA', 'KABIR', 'MEERA'] as CharName[]) { const c = g.cast[n]; c.root.userData.fixedLook = false; c.root.userData.fixedPos = true; }
    this.kabirSweep = false;
    g.ui.setCinematic(false);
    g.controlEnabled = false; g.followOn = false;
    this.setObj('SCENE 5 — INSIDE THE BUILDING', 'Explore the hall. Press F to use your flashlight. The staircase is at the far end.');
    g.ui.toast('F — flashlight   ·   Shift — jog   ·   E — interact');
    await w(g.ui.fade(false, 900));
    // the group enters one by one, spreading slightly but staying in view
    void g.cast.ROHAN.walkTo([[-0.4, 5.0], [-1.2, 2.3]], 1.5);
    await w(g.wait(0.9));
    g.audio.footstepAt(-0.4, 0, 5);
    void g.cast.SANA.walkTo([[-0.4, 5.0], [1.3, 2.0]], 1.5);
    await w(g.wait(0.9));
    g.audio.footstepAt(-0.4, 0, 5);
    void g.cast.KABIR.walkTo([[-0.4, 5.0], [-0.3, 0.9]], 1.5);
    await w(g.wait(0.9));
    g.audio.footstepAt(-0.4, 0, 5);
    await w(g.cast.MEERA.walkTo([[-0.4, 5.0], [0.9, 1.6]], 1.3));
    await w(g.until(() => ['ROHAN', 'SANA', 'KABIR', 'MEERA'].every(n => g.cast[n as CharName].root.position.z < 3)));
    g.ui.setCinematic(true);
    await w(g.camTo(v3(0, 1.65, 1.0), v3(0, 1.6, 5.4), 0.7, 62));
    // Let the last creak decay, then hold silence before the existing scare.
    g.audio.setGroundMix('silence');
    await w(g.wait(1.8));
    this.slammed = true;
    g.bld.slamEntrance(); g.fearPulse(0.5, 2.5);
    await w(g.wait(0.5));
    g.audio.setGroundMix('calm');
    g.fearTarget = 0.08; g.baseFear = 0.08;
    await w(this.dialogue.play(S.SCENE5_SLAM));
    await w(g.camToPlayer(0.6));
    g.ui.setCinematic(false); g.controlEnabled = true;
    void this.dialogue.play(S.SCENE5);
    for (const n of ['SANA', 'KABIR', 'MEERA'] as CharName[]) g.cast[n].root.userData.fixedPos = false;
    g.followOn = true;
    // Rohan leads ahead to the foot of the west staircase and shines his torch up the steps
    void g.cast.ROHAN.walkTo([[-1.8, -5.2]], 1.7).then(() => {
      g.cast.ROHAN.root.userData.fixedLook = true;
      g.cast.ROHAN.lookAt = v3(-1.9, 3.2, -11.5);
      g.cast.ROHAN.setFlashlight(true, 65);
    });
  }

  private async resumeBuilding(w: ReturnType<Director['guard']>, at: Checkpoint): Promise<void> {
    const g = this.g;
    g.phase = at === 'escape' ? 'ESCAPE' : 'BUILDING';
    g.ui.setFlashButtonVisible(true);
    g.enterEnv('bld'); g.bld.reset();
    g.bld.applyFlags(flags);
    g.audio.setGroundMix('calm');
    g.audio.setAmbience('building');
    g.flashOn = true; g.fearTarget = 0.15; g.baseFear = 0.15;
    this.slammed = true; this.whispered = true; this.photoSeen = flags.clothLifted; this.scene8Played = flags.sealedUnlocked;
    g.ui.setBellBadge(flags.hasBell);
    if (at === 'building') {
      g.setPlayer(0, 0, -3.5, 0, 0);
      g.placeCast({ ROHAN: { x: -1.2, z: -1.5, light: 40 }, SANA: { x: 1.2, z: -1.0, light: 40 }, KABIR: { x: -0.6, z: 0.2, light: 40 }, MEERA: { x: 0.8, z: 0.4 } });
      g.followOn = true; g.quirks.meeraVanish = true;
      if (flags.sealedUnlocked && !flags.clockSolved) this.stageSealedGuides();
      else if (flags.knockTriggered) this.stageRecordsGuides();
    } else {
      g.setPlayer(1.5, Y3, 2.5, Math.PI, 0);
    }
    g.controlEnabled = true;
    await w(g.ui.fade(false, 900));
  }

  // ------------------------------------------------------------------ Building: hots, triggers, Scenes 6–9
  private async buildingAct(w: ReturnType<Director['guard']>, resumed = false): Promise<void> {
    const g = this.g;
    this.registerBuildingHots();
    this.triggers = [
      { id: 'meera', done: this.whispered, test: () => g.phase === 'BUILDING' && Math.hypot(g.player.feet.x + 2.4, g.player.feet.z + 1.6) < 2.1 && g.player.feet.y < 1, fn: () => { this.whispered = true; void this.dialogue.play(S.SCENE5_MEERA); } },
    ];
    if (!resumed || !flags.knockTriggered) {
      this.fire(async () => { await w(g.wait(75)); if (!flags.knockTriggered) void this.dialogue.play(S.HINT_STAIRS); });
      // Recovery time prevents rushing straight from the slam into the next story beat.
      await w(Promise.all([g.wait(12), g.until(() => g.player.feet.y < 1 && g.player.feet.z < -6.2)]));
      await this.scene6(w);
    } else {
      g.quirks.meeraVanish = true;
    }
    this.setObj('SCENES 7–8 — RECORDS ROOM', flags.sealedUnlocked ? 'Reach the sealed room on the 3rd floor.' : 'Climb to the 2nd floor. Search the records room for the evidence.');
    progress.idleSeconds = 0; progress.hintLevel = 0;
    saveCheckpoint('building');
    if (flags.CLUES.size >= 3 && !flags.clockSolved) this.checkClues();
    // wait for the clock puzzle (handled by hot) → Scene 9 → bell → escape
    const solved = new Promise<void>((resolve) => { this.clockDeferred = { resolve }; });
    if (flags.clockSolved) this.clockDeferred!.resolve();
    await w(solved);
    await this.scene9(w);
    await this.escape(w);
  }

  private async scene6(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    flags.knockTriggered = true;
    this.setObj('SCENE 6 — THE KNOCKING ABOVE', 'Something is above you. Find the source — the stairs are the obvious way.');
    for (const n of ['ROHAN', 'SANA', 'KABIR', 'MEERA'] as CharName[]) g.cast[n].frozen = true;   // all idle animation stops at once
    g.audio.startTicking(false);
    g.audio.knockAt(-1.9, Y2, -14, 0.16); g.bld.dropFrame();
    await w(g.wait(1.5));
    g.audio.knockAt(-1.9, Y2, -14, 0.26); g.fearTarget = 0.35;
    await w(g.wait(1.5));
    g.audio.knockAt(-1.9, Y2, -14, 0.4); g.shake = 0.3; g.fearTarget = 0.5;
    await w(g.wait(1.2));
    await w(this.dialogue.play(S.SCENE6_A));
    for (const n of ['ROHAN', 'SANA', 'KABIR', 'MEERA'] as CharName[]) g.cast[n].frozen = false;
    g.cast.KABIR.root.userData.fixedLook = false;
    await w(this.dialogue.play(S.SCENE6_B));
    // a distant whisper repeats one friend's name (random for replay variety)
    const nm = pick(['Rohan', 'Sana', 'Kabir', 'Aarav']);
    await w(this.dialogue.play([{ s: 'THE WATCHMAN', t: `(a distant whisper)  “${nm}…”`, d: 3.2, fx: 'watchmanC' }]));
    g.fearTarget = 0.2; g.baseFear = 0.2;
    g.quirks.meeraVanish = true;
    this.stageRecordsGuides();
  }

  /** Position Sana and Kabir on the 2nd floor to light the Records Room doorway & clues. */
  private stageRecordsGuides(): void {
    const g = this.g;
    if (flags.sealedUnlocked || flags.clockSolved) return;
    const R = g.cast.ROHAN, S_ = g.cast.SANA, K = g.cast.KABIR;
    R.root.userData.fixedPos = true; R.root.userData.fixedLook = true;
    R.setPosition(0.2, Y2, -16.2, -0.8); R.lookAt = v3(-3.5, Y2 + 1.3, -17.8); R.setFlashlight(true, 55);
    S_.root.userData.fixedPos = true; S_.root.userData.fixedLook = true;
    S_.setPosition(-2.8, Y2, -17.8, -Math.PI / 2); S_.lookAt = v3(-7.5, Y2 + 1.0, -17.5); S_.setFlashlight(true, 60);
    K.root.userData.fixedPos = true; K.root.userData.fixedLook = true;
    K.setPosition(-5.4, Y2, -16.6, -Math.PI * 0.75); K.lookAt = v3(-8.5, Y2 + 0.9, -18.0); K.setFlashlight(true, 60);
  }

  /** Position Rohan and Sana on the 3rd floor to light the open Sealed Room. */
  private stageSealedGuides(): void {
    const g = this.g;
    const R = g.cast.ROHAN, S_ = g.cast.SANA;
    R.root.userData.fixedPos = true; R.root.userData.fixedLook = true;
    R.setPosition(2.4, Y3, -4.7, Math.PI / 2); R.lookAt = v3(7.0, Y3 + 1.4, -5.2); R.setFlashlight(true, 70);
    S_.root.userData.fixedPos = true; S_.root.userData.fixedLook = true;
    S_.setPosition(1.8, Y3, -6.5, 0.25); S_.lookAt = v3(3.5, Y3 + 1.3, -4.7); S_.setFlashlight(true, 60);
  }

  // ---- hots (interactables) -------------------------------------------------
  private registerBuildingHots(): void {
    const g = this.g, b = g.bld;
    const hot = (id: string, label: string | (() => string), pos: THREE.Vector3, use: () => void, enabled?: () => boolean, hl: THREE.Mesh[] = [], radius = 2.5, maxAngle = 0.6): Hot =>
      ({ id, label, pos, radius, maxAngle, enabled, highlight: hl, use: () => this.fire(async () => use()) });
    const list: Hot[] = [
      hot('news', '[E] Read the damp newspaper clipping', POS.newspaper, () => this.examineOptional('news', 'Damp newspaper clipping', 'A torn local column: a young woman vanished near the Dahisar–Mira Road railway tracks fifteen years ago. The photograph is too water-stained to read.'), () => !flags.OPTIONALS.has('news'), [b.newsMesh], 2.8, 1.0),
      hot('chair', '[E] Move the broken chair', POS.chair, () => { flags.chairMoved = true; b.moveChair(); g.audio.creak(); g.audio.rustle(); g.ui.toast('Chair moved — you can reach the cabinet drawer now.'); }, () => !flags.chairMoved, [], 2.9, 1.0),
      hot('drawer', '[E] Pull the half-stuck drawer', POS.drawer, () => this.useDrawer(), () => flags.chairMoved && !flags.drawerOpened, [b.drawerMesh], 2.8, 1.0),
      hot('ticket', '[E] Inspect the old train ticket', POS.ticket, () => this.examineClue('ticket', 'Old Western Line train ticket',
        'Stamped Dahisar → Mira Road, fifteen years ago. In the margin someone has scribbled the delay: “~11:00 PM”.'), () => flags.drawerOpened && !flags.CLUES.has('ticket'), [b.ticketMesh], 2.8, 1.0),
      hot('photo', () => (flags.clothLifted ? '[E] Examine the old photograph' : '[E] Lift the dusty cloth'), POS.table, () => this.usePhoto(), () => !flags.CLUES.has('photo_back') || !this.photoSeen, [b.photoMesh, b.clothMesh], 3.0, 1.0),
      hot('register', "[E] Read the watchman's register", POS.register, () => this.examineClue('register', "Watchman's register",
        'A damp ink entry, dated fifteen years ago: “Power failed at 11:00 PM. Five entered the old quarters. Second bell rang thirty minutes later.”'), () => !flags.CLUES.has('register'), [b.registerMesh], 3.0, 1.0),
      hot('cassette', '[E] Play the old audio cassette', POS.cassette, () => { g.audio.bell(0.3); this.examineOptional('cassette', 'Old audio cassette', 'You press play: a few seconds of five friends laughing softly in an empty room… followed by a single brass bell.'); }, () => !flags.OPTIONALS.has('cassette'), [b.cassetteMesh], 2.8, 1.0),
      hot('note', "[E] Read Meera's handwritten note", POS.note, () => this.examineOptional('note', "Meera's handwritten note", '“If you can hear me, do not let him count you.”'), () => !flags.OPTIONALS.has('note') && flags.sealedUnlocked, [b.noteMesh], 2.8, 1.0),
      hot('sealed', '[E] Try the sealed door', POS.sealedDoor, () => { g.audio.knock(0.1); g.ui.toast('Locked. A latch inside is waiting for evidence — search the records room.'); }, () => !flags.sealedUnlocked, [], 3.2, 1.0),
      hot('clock', '[E] Inspect the stopped clock & brass bell', POS.clock, () => this.useClock(), () => flags.sealedUnlocked && !flags.clockSolved, [b.clockMesh], 4.4, 0.9),
      hot('bell', '[E] Take the brass bell', POS.bell, () => this.takeBell(), () => flags.clockSolved && !flags.hasBell && g.phase === 'BUILDING' && g.controlEnabled && this.bellResolve !== null, [], 3.4, 1.0),
      hot('door_locked', '[E] Try the jammed entrance door', POS.doorInside, () => { g.audio.knockAt(0, 1.4, 5.0, 0.18); g.audio.latch(); g.ui.toast('Jammed shut from the outside. It will not budge.'); }, () => g.phase === 'BUILDING' && this.slammed, [], 2.8, 0.9),
      hot('exit', '[E] Reach the entrance door', POS.doorInside, () => this.fire(() => this.scene11()), () => g.phase === 'ESCAPE', [], 4.2, 1.1),
    ];
    g.setHots(list);
  }

  private async examineClue(id: ClueId, title: string, body: string): Promise<void> {
    const g = this.g;
    this.addClue(id);
    await g.ui.inspect({ title, body: `${body}\n\n(Added to Journal)`, kind: id === 'ticket' ? 'ticket' : 'register' });
    this.checkClues();
  }
  private async examineOptional(id: OptionalId, title: string, body: string): Promise<void> {
    const g = this.g;
    const isNew = !flags.OPTIONALS.has(id);
    flags.OPTIONALS.add(id);
    progress.idleSeconds = 0;
    if (isNew) {
      g.ui.toast(`Journal updated — memory ${flags.OPTIONALS.size}/3`);
      saveCheckpoint('building');
    }
    await g.ui.inspect({ title, body: `${body}\n\n(Added to Journal)`, kind: id === 'news' ? 'newspaper' : id });
    if (isNew) {
      const react = id === 'news' ? S.OPT_NEWS_REACT : id === 'cassette' ? S.OPT_CASSETTE_REACT : S.OPT_NOTE_REACT;
      void this.dialogue.play(react);
    }
  }
  private addClue(id: ClueId): void {
    if (flags.CLUES.has(id)) return;
    flags.CLUES.add(id);
    this.g.ui.updateClueCount();
    this.g.ui.toast(`Journal updated — evidence ${flags.CLUES.size}/3`);
    progress.idleSeconds = 0; progress.hintLevel = 0; this.hint.explore = 0;
    saveCheckpoint('building');
  }

  private async useDrawer(): Promise<void> {
    const g = this.g;
    flags.drawerOpened = true;
    g.audio.drawer(); g.shake = 0.15;
    await g.wait(0.2); g.audio.drawer(); g.bld.openDrawer();
    g.ui.toast('The drawer scrapes open. Something is inside.');
  }

  private async usePhoto(): Promise<void> {
    const g = this.g;
    if (!flags.clothLifted) {
      flags.clothLifted = true; g.bld.liftCloth(); g.audio.paper();
      await g.wait(0.8);
    }
    const first = !this.photoSeen;
    this.photoSeen = true;
    g.audio.setAmbience('silence');            // silence after the photo reveal (§9.2)
    await g.ui.inspect({
      title: 'Dusty black-and-white photograph',
      body: 'Five young friends stand outside this exact building. The girl in the centre looks unmistakably like Meera.',
      photo: true,
      onFlip: () => { this.addClue('photo_back'); return 'On the faded reverse side, in a shaky hand: “Five came in. Four came back.”  And beneath it: “Do not answer when the bell calls.”  (Added to Journal)'; },
    });
    g.audio.setAmbience('building');
    if (first) await this.dialogue.play(S.SCENE7);
    this.checkClues();
  }

  private checkClues(): void {
    if (flags.CLUES.size < 3 || this.scene8Played || flags.clockSolved) return;
    this.scene8Played = true;
    this.fire(async () => {
      const g = this.g, w = this.guard();
      await w(this.dialogue.play(S.SCENE8));
      flags.sealedUnlocked = true;
      g.audio.latch(); g.bld.unlockSealed(); g.audio.creak(0.5);
      g.ui.toast('A latch releases on the 3rd floor…');
      this.stageSealedGuides();
      this.setObj('SCENE 8 — THE SEALED ROOM', 'Leave the Records Room and climb the east staircase to the 3rd floor.');
      progress.idleSeconds = 0; this.hint.clock = 0;
      saveCheckpoint('building');
    });
  }

  private async useClock(): Promise<void> {
    const g = this.g;
    const r = await g.ui.clockPuzzle();
    if (!r) return;
    if (r.h === 11 && r.m === 30) {
      g.bld.setClockTime(11, 30); g.audio.latch(); flags.clockSolved = true;
      if (r.ring) {
        flags.WATCHMAN_ANSWERED = true;
        g.audio.bell(0); g.shake = 0.9; g.fearTarget = 0.7;
        await this.dialogue.play(S.BELL_RUNG_EARLY);
      } else {
        g.audio.click();
      }
      this.clockDeferred?.resolve();
    } else {
      g.audio.knock(0.34); g.shake = 0.5; g.fearPulse(0.6, 2.0);
      g.bld.setLampMode('off'); await g.wait(0.45); g.bld.setLampMode('flicker');
      g.ui.resetClock();
      await this.dialogue.play(S.SANA_WRONG_TIME);
    }
  }

  // ---- Scene 9
  private async scene9(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.controlEnabled = false; g.followOn = false; g.quirks.meeraVanish = false;
    g.hots = [];
    this.setObj("SCENE 9 — MEERA'S MEMORY", 'Listen to Meera.');
    g.placeCast({
      ROHAN: { x: 6.0, y: Y3, z: -6.3, ry: -0.9, light: 30 }, SANA: { x: 6.1, y: Y3, z: -9.6, ry: -2.0, light: 30 },
      KABIR: { x: 7.3, y: Y3, z: -10.7, ry: -2.6 }, MEERA: { x: 7.6, y: Y3, z: -5.9, ry: -1.4 },
    });
    g.cast.MEERA.setFlashlight(false);
    g.ui.setCinematic(true);
    await w(g.camTo(g.eye(), v3(10.9, Y3 + 1.9, -7.9), 1.4, 62));
    g.audio.setAmbience('silence');
    await w(g.wait(0.6));
    g.audio.meeraMotif();
    g.ui.setMemoryTint(true); g.memoryTarget = 1; this.memory.start();
    g.camTo(v3(9.6, Y3 + 1.75, -7.9), v3(10.9, Y3 + 1.95, -7.9), 22, 50, linear);
    const lines = [...S.SCENE9];
    if (flags.MEERA_TRUST) lines.push(...S.SCENE9_TRUST);
    await w(this.dialogue.play(lines));
    this.memory.stop(); g.ui.setMemoryTint(false); g.memoryTarget = 0;
    g.audio.setAmbience('building');
    this.facePoint(v3(8.6, Y3 + 1.2, -7.9));
    await w(g.camToPlayer(1.4));
    g.ui.setCinematic(false);
    g.controlEnabled = true;
    this.setObj('SCENE 9 — MEERA\'S MEMORY', 'Take the brass bell from the pedestal.');
    this.registerBuildingHots();
    const bellTaken = new Promise<void>((resolve) => { this.bellResolve = resolve; });
    if (!flags.hasBell) await w(bellTaken);
  }
  private bellResolve: (() => void) | null = null;

  private async takeBell(): Promise<void> {
    const g = this.g;
    if (flags.hasBell) return;
    flags.hasBell = true; g.bld.takeBell(); g.ui.setBellBadge(true);
    g.audio.bell(0.2); g.shake = 0.3;
    g.ui.toast('You take the brass bell. It is cold — and it hums.');
    this.bellResolve?.(); this.bellResolve = null;
  }

  // ---- Scene 10
  private async escape(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.phase = 'ESCAPE';
    g.sprintAllowed = true; g.followOn = false;
    g.bld.setLampMode('flicker');
    g.bld.beacon.intensity = flags.SANA_TRUST ? 85 : 55; g.bld.exitGlow.intensity = 10;
    g.fearTarget = 0.35; g.baseFear = 0.3;
    saveCheckpoint('escape');
    g.placeCast({
      ROHAN: { x: -0.9, z: 4.3, ry: Math.PI, light: 60 }, SANA: { x: 0.9, z: 4.4, ry: Math.PI, light: flags.SANA_TRUST ? 80 : 60 },
      KABIR: { x: -0.1, z: 4.7, ry: Math.PI, light: 60 }, MEERA: { x: 1.3, z: 3.0, ry: Math.PI },
    });
    for (const n of ['ROHAN', 'SANA', 'KABIR', 'MEERA'] as CharName[]) { g.cast[n].root.userData.fixedPos = true; g.cast[n].root.userData.fixedLook = true; g.cast[n].lookAt = v3(0, 1.6, -8); }
    this.setObj('SCENE 10 — THE WATCHMAN CALLS', 'Reach the entrance together. Follow your friends’ calls and flashlight — not the voice from the walls. (Shift: jog)');
    this.registerBuildingHots();
    this.calls = { friends: 3, watchman: 6, ping: 2, strong: flags.SANA_TRUST };
    this.triggers = [{ id: 'loop', done: false, test: () => g.phase === 'ESCAPE' && g.player.feet.y < 1 && g.player.feet.z < -14.6 && Math.abs(g.player.feet.x) < 3.2, fn: () => this.fire(() => this.loopBack()) }];
    void this.dialogue.play(flags.SANA_TRUST ? [...S.SCENE10, ...S.SCENE10_SANA_TRUST] : S.SCENE10);
    await w(g.until(() => g.phase !== 'ESCAPE'));
  }

  private async loopBack(): Promise<void> {
    const g = this.g, w = this.guard();
    const repeat = flags.corridorLooped;
    flags.corridorLooped = true;
    g.audio.watchmanVoice(0, repeat ? 1.2 : 1); g.fearPulse(0.85, 3); g.shake = 0.4;
    if (repeat) g.glitch = 0.35;
    await w(g.ui.fade(true, 500));
    g.glitch = 0;
    g.setPlayer(-6.3, Y3 - 3.8, -16.6, Math.PI / 2, 0);
    g.audio.staticBurst(0.8);
    await w(g.ui.fade(false, 700));
    this.calls.strong = true; this.calls.friends = 2.5; this.calls.ping = 1.2;
    g.bld.beacon.intensity = 110;
    await w(this.dialogue.play(S.LOOPED));
    const loopTrig = this.triggers.find((t) => t.id === 'loop');
    if (loopTrig && g.phase === 'ESCAPE') loopTrig.done = false;
  }

  // ---- Scene 11
  private async scene11(): Promise<void> {
    const g = this.g, w = this.guard();
    if (g.phase !== 'ESCAPE') return;
    g.phase = 'ENDING'; // blocks further interaction; ending flows set the final state
    g.controlEnabled = false; g.hots = []; g.audio.setHeartbeat(0);
    this.wm.visible = false; g.bld.watchman.visible = false;
    g.bld.openEntrance(1.0); g.bld.exitGlow.intensity = 20;
    g.ui.setCinematic(true);
    this.setObj('SCENE 11 — FINAL CHOICE', 'The main door is open. Meera stands just inside.');
    const meera = g.cast.MEERA;
    meera.setPosition(0.9, 0, 2.6, Math.PI);
    g.cast.ROHAN.setPosition(-0.6, 0, 4.2, Math.PI); g.cast.SANA.setPosition(0.6, 0, 4.4, Math.PI); g.cast.KABIR.setPosition(0, 0, 4.7, Math.PI);
    g.cast.ROHAN.lookAt = null; g.cast.SANA.lookAt = null; g.cast.KABIR.lookAt = null;
    await w(g.camTo(g.eye(), meera.root.position.clone().add(v3(0, 1.4, 0)), 1.6, 55));
    await w(this.dialogue.play(S.SCENE11));
    const canGood = flags.CLUES.size >= 3 && flags.hasBell && !flags.WATCHMAN_ANSWERED;
    const goodSub = canGood ? 'You have all three clues. The Watchman’s count can be broken.'
      : flags.WATCHMAN_ANSWERED ? 'Locked — the bell already counted you.' : 'Locked — find all three records-room clues first.';
    const c = await w(g.ui.choice('What will Aarav do?', [
      { label: 'Break the brass bell', sub: goodSub, disabled: !canGood },
      { label: 'Run through the open entrance immediately', sub: 'Escape with Rohan, Sana and Kabir — and leave Meera behind.' },
      { label: 'Answer the Watchman and ring the bell', sub: 'Step back toward the dark and call out.' },
    ]));
    await this.ending(c === 0 ? 'GOOD' : c === 1 ? 'BAD' : 'SECRET', w);
  }

  // ------------------------------------------------------------------ endings
  private async ending(type: EndingId, w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.fearTarget = 0; g.baseFear = 0;
    try {
      if (type === 'GOOD') await this.endGood(w);
      else if (type === 'BAD') await this.endBad(w);
      else await this.endSecret(w);
    } catch (e) { if (e instanceof Cancelled) return; throw e; }
    this.finishEnding(type);
  }

  private async endGood(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.audio.setAmbience('silence');
    g.bld.takeBell(); g.ui.setBellBadge(false);
    g.audio.bellBreak(); g.shake = 0.9; g.glitch = 0.5;
    await w(g.wait(0.5)); g.glitch = 0;
    g.audio.setAmbience('silence');
    await w(g.wait(1.2));
    // the lights go out one by one; the exit remains visible
    for (let i = 0; i < g.bld.lamps.length; i++) { g.bld.lamps[i].base = 0; g.audio.click(); await w(g.wait(0.45)); }
    g.bld.setLampMode('steady');
    const m = g.cast.MEERA;
    m.fear = 0; m.root.userData.fixedLook = true; m.lookAt = g.eye();
    g.audio.meeraMotif();
    await w(this.dialogue.play([S.GOOD_DAWN_STING[0]]));
    await w(g.ui.fade(true, 1400));
    // dawn at the railway line
    g.enterEnv('ext', 'dawn'); g.ext.reset(); g.ext.setMood('dawn'); g.ext.setUpperWindowLight(false);
    g.dawn = 1;
    g.audio.setAmbience('dawn');
    g.ui.setCinematic(true);
    g.placeCast({
      AARAV: { x: 0.4, z: 0.4, ry: Math.PI * 0.85 }, ROHAN: { x: -1.0, z: 0.8, ry: Math.PI }, SANA: { x: 0.9, z: 1.1, ry: Math.PI }, KABIR: { x: -0.2, z: 1.7, ry: Math.PI },
      MEERA: { x: 0, z: -8.2, ry: 0 },
    });
    g.showAarav(true);
    for (const n of ['AARAV', 'ROHAN', 'SANA', 'KABIR'] as CharName[]) g.cast[n].root.userData.fixedLook = false;
    g.cast.AARAV.lookAt = v3(0, 1.8, 14);
    g.cast.MEERA.root.userData.fixedLook = true; g.cast.MEERA.lookAt = v3(0, 1.6, 3); g.cast.MEERA.setOpacity(0.55);
    g.camSet(v3(2.4, 1.35, 5.2), v3(-0.4, 1.5, 0.5), 54);
    await w(g.ui.fade(false, 1600));
    void this.dialogue.play([S.GOOD_DAWN_STING[1]]);
    await w(g.camTo(v3(1.0, 1.5, 4.0), v3(-0.2, 2.0, 8), 6, 54, easeOut));
    g.ext.startTrainPass(); g.audio.trainPass(7);
    void g.camTo(v3(0.2, 1.5, 3.0), v3(-4 + 0, 2.4, 13.5), 8, 50, linear);
    for (let i = 0; i <= 20; i++) { g.cast.MEERA.setOpacity(0.55 * (1 - i / 20)); await w(g.wait(0.3)); }
    await w(g.wait(1.5));
    g.audio.setAmbience('silence');
    await w(g.ui.fade(true, 1800));
  }

  private async endBad(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.audio.setAmbience('silence');
    g.bld.setLampMode('steady');
    await w(g.ui.fade(true, 900));
    g.enterEnv('train'); g.train.reset(); g.train.setMoving(false); g.train.flicker = 'steady';
    g.audio.setAmbience('train');
    g.ui.setCinematic(true);
    g.placeCast({
      AARAV: { ...this.seat('R', 2.05, -1) }, ROHAN: { ...this.seat('L', -3.25, -1) }, KABIR: { ...this.seat('L', -3.25, 1) }, SANA: { ...this.seat('R', -2.05, -1) },
    });
    g.showAarav(true);
    for (const n of ['AARAV', 'ROHAN', 'KABIR', 'SANA'] as CharName[]) { g.cast[n].root.userData.fixedLook = false; g.cast[n].fear = 0; g.cast[n].frozen = false; }
    g.cast.AARAV.root.visible = true;
    g.camSet(v3(0, 1.45, 3.3), v3(0, 1.1, -1), 62);
    await w(g.ui.fade(false, 900));
    // relief: laughter around the aisle
    let laugh = true;
    this.fire(async () => { while (laugh) { for (const n of ['ROHAN', 'KABIR', 'SANA'] as CharName[]) { g.speaker = n; await w(g.wait(0.9)); } } });
    await w(g.camTo(v3(0, 1.4, 1.6), v3(0, 1.1, -1.5), 5, 60, linear));
    laugh = false; g.speaker = null;
    // the announcement repeats; the lights flicker
    g.train.flicker = 'flicker';
    await w(this.dialogue.play([{ s: 'PA ANNOUNCEMENT', t: 'Attention passengers. Due to an overhead wire failure, train services are temporarily delayed. We regret the inconvenience.', d: 5.0, fx: 'pa' }]));
    for (const n of ['AARAV', 'ROHAN', 'KABIR', 'SANA'] as CharName[]) g.cast[n].fear = 0.8;
    g.fearTarget = 0.7;
    // the camera turns to the empty fifth seat
    g.audio.seatCreak();
    const emptySeat = g.train.seatPose('R', -3.25, 1);
    await w(g.camTo(v3(0.2, 1.4, 0.6), v3(emptySeat.x, 0.7, emptySeat.z), 3.2, 52));
    g.audio.seatCreak();
    await w(this.dialogue.play([{ s: 'THE WATCHMAN', t: 'Agli baar... paanch poore hone chahiye.', d: 4.0, fx: 'watchmanC' }]));
    g.train.flicker = 'off';
    await w(g.wait(1.4));
    await w(g.ui.fade(true, 600));
  }

  private async endSecret(w: ReturnType<Director['guard']>): Promise<void> {
    const g = this.g;
    g.audio.setAmbience('silence');
    g.bld.setLampMode('flicker');
    g.audio.bell(0);
    await w(g.wait(0.6));
    g.audio.watchmanVoice(0, 1.2);
    g.fearTarget = 1;
    // footsteps: five, then ten, then many — as the picture comes apart
    let gap = 0.5, n = 0;
    while (n < 38) {
      g.audio.footstep('concrete'); if (n > 5) g.audio.footstep('wood'); if (n > 12) { g.audio.footstep('concrete'); g.audio.footstep('metal'); }
      g.glitch = Math.min(1, n / 28);
      gap = Math.max(0.09, gap * 0.9); n++;
      await w(g.wait(gap));
    }
    g.audio.staticBurst(1.2);
    await w(g.ui.fade(true, 700));
    g.glitch = 0; g.fearTarget = 0;
    // back to the opening compartment — a new group, and Aarav's voice outside the glass
    g.enterEnv('train'); g.train.reset(); g.train.setMoving(true); g.audio.setAmbience('train');
    g.placeCast({});
    this.strangers ??= createStrangers().map((s) => { g.scene.add(s.root); return s; });
    const seats: ['L' | 'R', number, -1 | 1][] = [['L', -3.25, -1], ['L', -3.25, 1], ['R', -2.05, -1], ['R', -2.05, 1]];
    this.strangers.forEach((s, i) => {
      const [side, z, position] = seats[i];
      const seat = this.seat(side, z, position);
      s.root.visible = true; s.pose = 'sit'; s.setPosition(seat.x, seat.y, seat.z, seat.ry); s.fear = 0; s.frozen = false; s.talking = false; s.setOpacity(1);
    });
    g.ui.setCinematic(true);
    g.camSet(v3(0, 1.45, 3.0), v3(0, 1.2, -1), 62);
    await w(g.ui.fade(false, 1000));
    const myRun = this.run;
    this.fire(async () => { let k = 0; while (this.run === myRun && this.strangers?.[0].root.visible) { this.strangers.forEach((s, i) => (s.talking = i === k % 4)); k++; await w(g.wait(1.1)); } });
    await w(g.wait(2.5));
    await w(g.camTo(v3(-0.4, 1.5, 0.0), v3(1.6, 1.5, 0.4), 4, 58));
    g.audio.setAmbience('silence');
    g.audio.watchmanVoice(0.8, 0.5);
    g.ui.showSubtitle('AARAV', 'Tum paanchon... phir aa gaye?');
    g.glitch = 0.25;
    await w(g.wait(3.5));
    g.ui.hideSubtitle(); g.glitch = 0;
    await w(g.ui.fade(true, 900));
    this.strangers.forEach((s) => (s.root.visible = false));
  }

  private finishEnding(type: EndingId): void {
    const g = this.g;
    g.phase = 'ENDING';
    g.controlEnabled = false; g.hots = [];
    g.ui.setCinematic(false); g.ui.showHud(false); g.ui.setBellBadge(false);
    g.showAarav(false); g.camMode = 'player'; g.glitch = 0; g.fearTarget = 0; g.dawn = 0;
    g.input.releasePointer();
    recordEnding(type);
    const e = S.ENDINGS[type];
    const pc = type === 'GOOD' && flags.OPTIONALS.size >= 3 ? S.POST_CREDIT : undefined;
    document.getElementById('ending-title')!.classList.toggle('scratched', type === 'SECRET');
    g.ui.showEnding(e.badge, e.color, e.title, e.desc, e.quote, pc);
    g.ui.fade(false, 800);
    g.audio.setAmbience(type === 'GOOD' ? 'dawn' : 'silence');
  }

  // ------------------------------------------------------------------ per-frame
  private fx(name: FxName): void {
    const g = this.g, a = g.audio;
    switch (name) {
      case 'ruinFlash': g.train.triggerRuinFlash(); a.knock(0.06, 0.7); break;
      case 'meeraMotif': a.meeraMotif(); break;
      case 'pa': a.paChime(); break;
      case 'ticking': a.startTicking(true); break;
      case 'strangeSound': g.train.showRuin(true, true); a.knock(0.14, 0.7); a.tone(90, 60, 1.6, 'sawtooth', 0.06, 0.7); break;
      case 'whisperCue': a.noise(1.2, 900, 0.03, 'bandpass', 0, 6); break;
      case 'torchUp': g.cast.KABIR.root.userData.fixedLook = true; g.cast.KABIR.lookAt = v3(0, Y2 + 1.6, -17); g.cast.KABIR.setFlashlight(true, 90); g.bld.playShadowFigure(); g.fearTarget = 0.6; break;
      case 'whisperName': a.watchmanVoice(-0.6, 0.35); break;
      case 'watchmanL': a.watchmanVoice(-0.8, 1); g.shake = 0.2; break;
      case 'watchmanC': a.watchmanVoice(0, 1); break;
      case 'watchmanR': a.watchmanVoice(0.8, 1); break;
      case 'friendsCall': {
        const bx = g.bld.beacon.position.x, bz = g.bld.beacon.position.z;
        const pan = a.panFor(bx - g.player.feet.x, bz - g.player.feet.z);
        a.tone(660, 520, 0.22, 'triangle', 0.1, pan);
        break;
      }
    }
  }

  private update(dt: number): void {
    const g = this.g;
    this.dialogue.update(dt);
    this.memory.update(dt);

    // title: after a distant metallic knock, the title appears
    if (g.phase === 'TITLE') {
      this.titleTimer += dt;
      if (!this.titleRevealed && this.titleTimer > 3.2) {
        this.titleRevealed = true;
        g.audio.knock(0.09, 0.8);
        g.ui.setTitleVisible(true);
      }
      this.trainClacks(dt);
      return;
    }
    if (g.phase === 'TRAIN_1') this.trainClacks(dt);
    if (g.ui.modalOpen) return;

    // who is the player looking at in Scene 1?
    if (this.gazeOn) {
      const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(g.player.pitch, g.player.yaw, 0, 'YXZ'));
      for (const n of ['ROHAN', 'SANA', 'KABIR', 'MEERA'] as CharName[]) {
        const c = g.cast[n];
        const to = c.root.position.clone().add(v3(0, 1.2, 0)).sub(g.camera.position).normalize();
        if (dir.angleTo(to) < 0.3) this.gaze[n] = (this.gaze[n] ?? 0) + dt;
      }
    }
    if (this.kabirSweep) {
      const K = g.cast.KABIR;
      K.lookAt = v3(K.root.position.x + Math.sin(g.elapsed * 0.9) * 2.4, 0.3, K.root.position.z - 1.2 + Math.cos(g.elapsed * 0.7));
    }
    // story triggers & live step-by-step objective guidance
    if (g.phase === 'BUILDING' || g.phase === 'ESCAPE') {
      for (const t of this.triggers) if (!t.done && t.test()) { t.done = true; t.fn(); }
      this.updateDynamicObjective();
      if (g.phase === 'ESCAPE') this.escapeTick(dt);
    }
    if (g.phase === 'BUILDING' && flags.knockTriggered) this.watchmanTick(dt, false);
    else if (g.phase === 'ESCAPE') this.watchmanTick(dt, true);
  }

  private trainClacks(dt: number): void {
    const g = this.g;
    if (!g.train.moving) return;
    this.clackT -= dt;
    if (this.clackT <= 0) { g.audio.trainClack(); this.clackT = 0.62 + Math.random() * 0.08; }
  }

  /** friends' calls (to follow) and the Watchman's (to ignore), with directional audio */
  private escapeTick(dt: number): void {
    const g = this.g, c = this.calls;
    const px = g.player.feet.x, pz = g.player.feet.z;
    c.friends -= dt; c.watchman -= dt; c.ping -= dt;
    if (c.ping <= 0) {  // a torch-click signal from the true exit
      c.ping = c.strong ? 1.2 : 3.2;
      const bx = g.bld.beacon.position.x, bz = g.bld.beacon.position.z;
      const d = Math.hypot(bx - px, bz - pz);
      const pan = g.audio.panFor(bx - px, bz - pz);
      g.audio.tone(1500, 900, 0.05, 'square', Math.max(0.03, 0.12 - d * 0.004), pan);
      g.audio.tone(760, 620, 0.2, 'triangle', Math.max(0.02, 0.1 - d * 0.003), pan, 0.08);
    }
    if (c.friends <= 0 && !this.dialogue.busy) {
      c.friends = c.strong ? 4 : 7;
      const who = pick(['ROHAN', 'SANA', 'KABIR']) as 'ROHAN' | 'SANA' | 'KABIR';
      const text = who === 'ROHAN' ? 'Aarav! Idhar! Jaldi!' : who === 'SANA' ? 'Aarav, hum yahan hain — torch dekho!' : 'Entrance pe aa, Aarav!';
      void this.dialogue.play([{ s: who, t: text, d: 2.2 }]);
      const bx = g.bld.beacon.position.x, bz = g.bld.beacon.position.z;
      g.audio.tone(430, 380, 0.5, 'triangle', 0.08, g.audio.panFor(bx - px, bz - pz));
    }
    if (c.watchman <= 0 && !this.dialogue.busy) {
      c.watchman = 10 + Math.random() * 5;
      const wx = 0, wz = -18;   // the wrong direction: north, under the landing
      g.audio.watchmanVoice(g.audio.panFor(wx - px, wz - pz), 0.9);
      void this.dialogue.play([{ s: 'THE WATCHMAN', t: 'Aarav...', d: 2.0 }]);
    }
  }

  /** the Watchman is only ever a silhouette at the end of a long sightline */
  private watchmanTick(dt: number, escaping: boolean): void {
    const g = this.g, wm = this.wm, m = g.bld.watchman;
    if (!escaping && g.player.feet.y > Y3 - .4) {
      if (wm.visible) { g.audio.setHeartbeat(0); g.fearTarget = g.baseFear; }
      if (this.wmGlitch) { g.glitch = 0; this.wmGlitch = false; }
      wm.visible = false; m.visible = false; return;
    }
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(g.player.pitch, g.player.yaw, 0, 'YXZ'));
    if (wm.visible) {
      wm.life -= dt;
      const to = m.position.clone().add(v3(0, 1.4, 0)).sub(g.camera.position);
      const dist = to.length();
      const facing = dir.dot(to.normalize());
      m.visible = true;
      if (facing > 0.94 && !settings.reducedFlashing) { g.glitch = 0.08; this.wmGlitch = true; }
      else if (this.wmGlitch) { g.glitch = 0; this.wmGlitch = false; }
      if (wm.life <= 0 || dist < 5.5 || facing < 0.25) {
        wm.visible = false; m.visible = false; wm.cool = (escaping ? 5 : 9) + Math.random() * 6;
        if (this.wmGlitch) { g.glitch = 0; this.wmGlitch = false; }
        g.audio.setHeartbeat(0); g.fearTarget = Math.max(g.baseFear, 0);
      }
    } else {
      wm.cool -= dt;
      if (wm.cool <= 0 && !g.ui.modalOpen && g.camMode === 'player') {
        const fy = g.player.feet.y;
        if (fy > Y3 + 1) return;
        const spots: THREE.Vector3[] = fy > Y3 - 1 ? [v3(0, Y3, 4.2), v3(1.4, Y3, 3.5), v3(9.8, Y3, -11.8)]
          : fy > Y2 - 1 ? [v3(0, Y2, -19.6), v3(-6.2, Y2, -19.4)] : [v3(0, 0, -18.6), v3(-1.6, 0, -17.8), v3(1.5, 0, 4.6)];
        const eye = g.camera.position;
        const cand = spots.filter((s) => { const d = s.distanceTo(g.player.feet); return d > 7 && d < 24 && dir.dot(s.clone().add(v3(0, 1.4, 0)).sub(eye).normalize()) > 0.82; });
        if (cand.length) {
          const s = pick(cand);
          g.bld.setWatchman(s.x, s.y, s.z, true, eye.x, eye.z);
          wm.visible = true; wm.life = 2.6;
          g.audio.setHeartbeat(escaping ? 100 : 82); g.fearTarget = Math.max(g.baseFear, escaping ? 0.75 : 0.55);
          if (!settings.reducedFlashing && g.flashOn) g.flashlight.intensity = 18;
          g.audio.creak(g.audio.panFor(s.x - g.player.feet.x, s.z - g.player.feet.z));
        } else wm.cool = 1.5;
      }
    }
  }

  private updateDynamicObjective(): void {
    const g = this.g;
    if (!g.controlEnabled) return;
    const f = g.player.feet;
    if (g.phase === 'ESCAPE') {
      if (f.y >= 6.0) this.setObj('SCENE 10 — ESCAPE', 'Run down the east staircase to the 2nd floor! Follow your friends’ calls.');
      else if (f.y >= 2.2) this.setObj('SCENE 10 — ESCAPE', 'Run down the west staircase to the ground floor!');
      else this.setObj('SCENE 10 — ESCAPE', 'Follow your friends’ flashlights south to the main entrance! (Shift: jog)');
      return;
    }
    if (!flags.knockTriggered) {
      this.setObj('SCENE 5 — INSIDE THE BUILDING', 'Follow Rohan’s flashlight to the west staircase at the far left end of the hall.');
      return;
    }
    if (!flags.sealedUnlocked) {
      if (f.y < 2.2) {
        this.setObj('SCENE 7 — THE RECORDS ROOM', 'Climb the west staircase (left side) up to the 2nd floor.');
      } else if (f.x > -3.5) {
        this.setObj('SCENE 7 — THE RECORDS ROOM', 'Follow Sana’s flashlight into the Records Room on the west wall.');
      } else if (flags.chairMoved && !flags.drawerOpened) {
        this.setObj('SCENE 7 — THE RECORDS ROOM', 'Pull open the cabinet drawer behind the moved chair.');
      } else if (flags.drawerOpened && !flags.CLUES.has('ticket')) {
        this.setObj('SCENE 7 — THE RECORDS ROOM', 'Inspect the old train ticket inside the open drawer.');
      } else {
        this.setObj('SCENE 7 — THE RECORDS ROOM', `Search the desk, dusty table, and cabinet (${flags.CLUES.size}/3 clues found).`);
      }
      return;
    }
    if (!flags.clockSolved) {
      if (f.y < 6.0) {
        this.setObj('SCENE 8 — THE SEALED ROOM', 'Go back out to the 2nd-floor landing and climb the east staircase to the 3rd floor.');
      } else if (f.x < 3.5) {
        this.setObj('SCENE 8 — THE SEALED ROOM', 'Follow Rohan’s flashlight into the open Sealed Room on the east wall.');
      } else {
        this.setObj('SCENE 8 — THE SEALED ROOM', 'Inspect the wall clock and set it to 11:30 using your clues (Tab: Journal).');
      }
    }
  }

  private hints(idle: number): void {
    const g = this.g;
    if (this.dialogue.busy || g.ui.modalOpen) return;
    if (flags.sealedUnlocked && !flags.clockSolved) {                    // §7.3 puzzle hints
      if (idle > 60 && this.hint.clock === 0) { this.hint.clock = 1; void this.dialogue.play(S.HINT_KABIR); }
      else if (idle > 90 && this.hint.clock === 1) { this.hint.clock = 2; void this.dialogue.play(S.HINT_SANA); }
      else if (idle > 120 && this.hint.clock === 2) { this.hint.clock = 3; void this.dialogue.play(S.HINT_AARAV); g.ui.showObjective(); }
    } else if (flags.CLUES.size < 3 && idle > 80 && this.hint.explore === 0) {
      this.hint.explore = 1;
      g.ui.showObjective();
      void this.dialogue.play(g.player.feet.y > 2 ? S.HINT_EXPLORE : S.HINT_STAIRS);
    }
  }
}

// Subtitled dialogue queue with speaker animation, optional TTS, and fx callbacks.
// Time only advances while no modal (inspect/journal/pause) is open — so reading a clue pauses chatter (§4.3).
import { speak, cancelSpeech } from '../core/audio';
import type { Game } from '../game';
import type { Line, FxName } from './script';

interface Job { lines: Line[]; resolve: () => void }

export class Dialogue {
  private queue: Job[] = [];
  private current: Job | null = null;
  private idx = 0;
  private timer = 0;
  private gap = 0;
  onFx: (name: FxName) => void = () => {};

  constructor(private game: Game) {}

  get busy(): boolean { return !!this.current || this.queue.length > 0; }

  /** Queue lines; the promise resolves after the last one has been shown. */
  play(lines: Line[]): Promise<void> {
    return new Promise((resolve) => {
      this.queue.push({ lines, resolve });
      if (!this.current) this.next();
    });
  }

  private next(): void {
    const job = this.queue.shift();
    if (!job) { this.current = null; this.game.ui.hideSubtitle(); this.game.speaker = null; return; }
    this.current = job; this.idx = 0; this.startLine();
  }

  private startLine(): void {
    const job = this.current!;
    const line = job.lines[this.idx];
    if (!line) { const r = job.resolve; this.current = null; r(); this.next(); return; }
    this.game.ui.showSubtitle(line.s, line.t);
    this.game.speaker = line.s === 'PA ANNOUNCEMENT' || line.s === 'THE WATCHMAN' ? null : line.s;
    speak(line.s, line.t);
    if (line.fx) this.onFx(line.fx);
    this.timer = line.d ?? Math.max(2.6, Math.min(5.4, line.t.length * 0.055));
    this.gap = 0;
  }

  update(dt: number): void {
    if (!this.current) return;
    if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0) { this.game.speaker = null; this.gap = 0.3; }
    } else if (this.gap > 0) {
      this.gap -= dt;
      if (this.gap <= 0) { this.idx++; this.startLine(); }
    }
  }

  /** Enter: finish the current line immediately */
  skip(): void { if (this.current && this.timer > 0) this.timer = 0.001; }

  clear(): void {
    const pending = [...this.queue, ...(this.current ? [this.current] : [])];
    this.queue = []; this.current = null; this.timer = 0; this.gap = 0;
    this.game.ui.hideSubtitle(); this.game.speaker = null; cancelSpeech();
    pending.forEach((j) => j.resolve());
  }
}

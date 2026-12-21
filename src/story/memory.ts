// Fragmented flashback (Scene 9): the same room fifteen years earlier, five friends entering,
// and a girl turning back towards the camera. Drawn live on a 2D canvas over the 3D view.
export class MemoryAnim {
  private t = 0;
  active = false;
  constructor(private canvas: HTMLCanvasElement) {}

  start(): void { this.t = 0; this.active = true; }
  stop(): void {
    this.active = false;
    const ctx = this.canvas.getContext('2d');
    ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  update(dt: number): void {
    if (!this.active) return;
    this.t += dt;
    const c = this.canvas;
    if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; }
    const W = c.width, H = c.height;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    const t = this.t;
    // vertical band in the centre of the screen: a doorway of cold light
    const bw = Math.min(W * 0.46, H * 0.9), bh = H * 0.62;
    const bx = W / 2 - bw / 2, by = H * 0.2;
    ctx.save();
    ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    const g = ctx.createLinearGradient(0, by, 0, by + bh);
    g.addColorStop(0, 'rgba(40,60,80,0.55)'); g.addColorStop(1, 'rgba(10,14,20,0.8)');
    ctx.fillStyle = g; ctx.fillRect(bx, by, bw, bh);
    // floor perspective lines
    ctx.strokeStyle = 'rgba(170,190,210,0.18)'; ctx.lineWidth = 1;
    for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * bw * 0.02, by + bh * 0.55); ctx.lineTo(W / 2 + i * bw * 0.16, by + bh); ctx.stroke(); }
    for (let i = 0; i < 6; i++) { const y = by + bh * (0.55 + 0.45 * (i / 6) ** 1.6); ctx.beginPath(); ctx.moveTo(bx, y); ctx.lineTo(bx + bw, y); ctx.stroke(); }
    // five friends walk in from the left, one after another
    for (let i = 0; i < 5; i++) {
      const start = i * 1.5;
      const p = Math.max(0, Math.min(1, (t - start) / 5.5));
      if (p <= 0) continue;
      const x = bx - 40 + p * (bw * 0.28 + i * bw * 0.11);
      const baseY = by + bh * 0.92 - Math.sin(p * 10 + i) * 2;
      const h = bh * 0.46 * (0.97 + i * 0.01);
      const alpha = 0.85 * Math.min(1, p * 3);
      const girl = i === 4 && t > 8; // the last one turns back towards us
      ctx.fillStyle = `rgba(8,10,14,${alpha})`;
      ctx.beginPath(); ctx.ellipse(x, baseY - h * 0.55, h * 0.13, h * 0.32, 0, 0, Math.PI * 2); ctx.fill();    // body
      ctx.beginPath(); ctx.arc(x, baseY - h * 0.93, h * 0.09, 0, Math.PI * 2); ctx.fill();                        // head
      if (girl) {
        const k = Math.min(1, (t - 8) / 2.5);
        ctx.fillStyle = `rgba(230,215,200,${0.7 * k})`;
        ctx.beginPath(); ctx.ellipse(x, baseY - h * 0.93, h * 0.07 * k, h * 0.085, 0, 0, Math.PI * 2); ctx.fill();   // face
        ctx.fillStyle = `rgba(5,4,6,${0.9})`;
        ctx.fillRect(x - h * 0.1, baseY - h * 0.95, h * 0.03, h * 0.35); ctx.fillRect(x + h * 0.07, baseY - h * 0.95, h * 0.03, h * 0.35); // long hair
      }
    }
    // the bell: a pale shape that glints at 11:30
    const bellA = Math.max(0, Math.sin(t * 1.8)) * (t > 6 ? 1 : 0.3);
    ctx.fillStyle = `rgba(230,200,120,${0.25 + 0.4 * bellA})`;
    ctx.beginPath(); ctx.moveTo(bx + bw * 0.82, by + bh * 0.4); ctx.quadraticCurveTo(bx + bw * 0.8, by + bh * 0.52, bx + bw * 0.76, by + bh * 0.54); ctx.lineTo(bx + bw * 0.88, by + bh * 0.54); ctx.quadraticCurveTo(bx + bw * 0.84, by + bh * 0.52, bx + bw * 0.82, by + bh * 0.4); ctx.fill();
    ctx.restore();
    // frame, glitch bars, flicker, scratch lines
    ctx.strokeStyle = 'rgba(210,225,240,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
    for (let i = 0; i < 4; i++) {
      if (Math.random() < 0.25) { ctx.fillStyle = `rgba(200,220,255,${Math.random() * 0.12})`; ctx.fillRect(bx - 20, by + Math.random() * bh, bw + 40, 2 + Math.random() * 5); }
    }
    ctx.fillStyle = 'rgba(230,220,200,0.6)'; ctx.font = `italic ${Math.max(14, H * 0.024)}px Georgia`; ctx.textAlign = 'center';
    ctx.fillText('11:30 PM — fifteen years ago', W / 2, by + bh + H * 0.05);
  }
}

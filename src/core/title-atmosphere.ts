import { settings } from './state';

/** Transparent title effects over the original animated train scene. */
export function initTitleAtmosphere(): void {
  const canvas = document.getElementById('title-coach') as HTMLCanvasElement;
  const screen = document.getElementById('title-screen')!;
  const ctx = canvas.getContext('2d')!;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let nextDip = performance.now() + 6500, dipUntil = 0;
  let nextFigure = performance.now() + 17000, figureUntil = 0;
  const dust = Array.from({ length: 65 }, () => ({ x: Math.random() * 1600, y: Math.random() * 900, r: Math.random() + .25 }));
  const poly = (points: number[], fill: string, stroke?: string) => {
    ctx.beginPath(); ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  };
  function draw(now: number): void {
    requestAnimationFrame(draw);
    if (screen.classList.contains('hidden') || document.hidden) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(canvas.width / 1600, 0, 0, canvas.height / 900, 0, 0);
    const still = settings.reducedFlashing || reducedMotion.matches;
    if (now > nextDip) { dipUntil = now + 900; nextDip = now + 5500 + Math.random() * 9000; }
    if (now > nextFigure) { figureUntil = now + 240; nextFigure = now + 18000 + Math.random() * 23000; }
    const light = !still && now < dipUntil ? 1 - .22 * Math.sin((dipUntil - now) / 900 * Math.PI) : 1;
    ctx.clearRect(0, 0, 1600, 900);
    // Only one luminous tube. Its halo dims gently, never switches off.
    ctx.save(); ctx.globalAlpha = light;
    const halo = ctx.createRadialGradient(1260,181,5,1260,181,440);
    halo.addColorStop(0,'rgba(143,184,184,.13)'); halo.addColorStop(1,'rgba(90,140,145,0)');
    ctx.fillStyle = halo; ctx.fillRect(800,0,800,750);
    ctx.shadowColor = '#a0d5d9'; ctx.shadowBlur = 24;
    poly([1110,250,1435,98,1440,104,1113,255], '#9db7b7');
    ctx.shadowBlur = 5;
    poly([1111,250,1435,99,1437,102,1113,253], '#d1ded9');
    ctx.restore();
    if (!still && now < figureUntil) {
      ctx.fillStyle = '#222b2b'; ctx.globalAlpha = .45;
      ctx.beginPath(); ctx.ellipse(943,451,9,12,0,0,Math.PI*2); ctx.fill();
      poly([931,465,954,465,960,520,951,520,949,569,941,569,938,520,928,520], '#222b2b');
      ctx.fillRect(930,442,25,4); ctx.globalAlpha = 1;
    }
    for (const p of dust) {
      const y = still ? p.y : (p.y + now*.002*p.r)%900;
      ctx.fillStyle = `rgba(170,189,185,${p.x > 1000 ? .14 : .045})`;
      ctx.beginPath(); ctx.arc(p.x,y,p.r,0,Math.PI*2); ctx.fill();
    }
    const shade = ctx.createLinearGradient(0,0,1600,0);
    shade.addColorStop(0,'rgba(0,0,0,.78)'); shade.addColorStop(.43,'rgba(0,0,0,.35)'); shade.addColorStop(1,'rgba(0,0,0,.12)');
    ctx.fillStyle = shade; ctx.fillRect(0,0,1600,900);
    const vignette = ctx.createRadialGradient(1000,420,130,900,430,1000);
    vignette.addColorStop(0,'transparent'); vignette.addColorStop(1,'rgba(0,0,0,.8)');
    ctx.fillStyle = vignette; ctx.fillRect(0,0,1600,900);
  }
  requestAnimationFrame(draw);

  let audio: AudioContext | undefined;
  let lastTick = 0;
  const unlock = () => { audio ??= new AudioContext(); void audio.resume().catch(() => {}); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  for (const button of document.querySelectorAll<HTMLButtonElement>('#title-buttons button')) {
    const tick = () => {
      if (button.disabled || !audio || audio.state !== 'running' || performance.now()-lastTick < 80) return;
      lastTick = performance.now();
      const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate*.018), audio.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i=0;i<data.length;i++) data[i] = (Math.random()*2-1)*Math.exp(-i/(data.length*.12));
      const source = audio.createBufferSource(), gain = audio.createGain();
      source.buffer = buffer; gain.gain.value = settings.volume*.035;
      source.connect(gain); gain.connect(audio.destination); source.start();
      source.onended = () => { source.disconnect(); gain.disconnect(); };
    };
    button.addEventListener('pointerenter', tick); button.addEventListener('focus', tick);
  }
}

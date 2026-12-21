import './styles.css';
import { Game } from './game';
import { Director } from './story/director';
import { readSave } from './core/state';

async function boot(): Promise<void> {
  const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
  const game = new Game(canvas);
  await game.init((text, p) => game.ui.showLoading(text, p));
  const director = new Director(game);
  game.start();
  game.ui.hideLoading();
  director.toTitle();
  (window as unknown as Record<string, unknown>).__game = { game, director, save: readSave };
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = 'Failed to start: ' + (err instanceof Error ? err.message : String(err));
});

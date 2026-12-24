import { startCorners } from './corners.ts';
import { startBook } from './book.ts';
import { startFutures } from './futures.ts';
import { get } from './dom.ts';
import type { SceneHandle } from './scene.ts';

const root = document.documentElement;
const hero = get('inicio');
const motionButton = get<HTMLButtonElement>('motion');
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
let motion = !prefersStill.matches;
let scene: SceneHandle | null = null;
const press = matchMedia('(hover: hover)').matches ? 'Segure o clique' : 'Segure o dedo';

function setMotion(on: boolean) {
  motion = on;
  motionButton.textContent = on ? 'Pausar movimento' : 'Ativar movimento';
  get('hint').textContent = on ? `${press} no olho para acender a luz. Role para entrar nele.` : 'Role para entrar no olho.';
  scene?.setMotion(on);
}
motionButton.addEventListener('click', () => setMotion(!motion));
prefersStill.addEventListener('change', () => setMotion(!prefersStill.matches));
setMotion(motion);

function onScroll() {
  const fade = 1 - window.scrollY / (window.innerHeight * 0.55);
  hero.style.setProperty('--hero', String(Math.min(1, Math.max(0, fade))));
  root.classList.toggle('scrolled', window.scrollY > window.innerHeight * 0.5);
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

startCorners();
startBook();
startFutures();

// A cena 3D vem por último: a página já funciona sem ela.
import('./scene.ts')
  .then(({ startScene }) => {
    const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
    scene = startScene(get<HTMLCanvasElement>('scene'), all('[data-stage]'), all('[data-cover]'), motion);
  })
  .catch((error: unknown) => {
    console.warn('Sem WebGL, a página usa um fundo estático.', error);
    root.classList.add('no-scene');
  });

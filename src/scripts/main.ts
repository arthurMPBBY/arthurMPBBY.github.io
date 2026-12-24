import { startBook } from './book.ts';
import { startCorners } from './corners.ts';
import { startFutures } from './futures.ts';
import { startInflation } from './inflation.ts';
import { startLuck } from './luck.ts';
import { get } from './dom.ts';
import type { SceneHandle } from '../scene/index.ts';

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

const mail = get('mail');
const copyMail = get<HTMLButtonElement>('copy-mail');
copyMail.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(mail.textContent!);
    copyMail.textContent = 'Copiado';
    get('copy-status').textContent = 'E-mail copiado';
    setTimeout(() => {
      copyMail.textContent = 'Copiar e-mail';
      get('copy-status').textContent = '';
    }, 2500);
  } catch {
    // Sem permissão para copiar, o endereço fica selecionado para a pessoa copiar.
    getSelection()?.selectAllChildren(mail);
  }
});

const menu = get('menu');
menu.addEventListener('click', (event) => {
  if ((event.target as Element).closest('a')) menu.hidePopover();
});

startInflation();
startBook();
startLuck();
startFutures();
startCorners();

// A cena 3D vem por último: a página já funciona sem ela.
import('../scene/index.ts')
  .then(async ({ startScene }) => {
    const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
    scene = await startScene({
      canvas: get<HTMLCanvasElement>('scene'),
      sections: all('[data-stage]'),
      covers: all('[data-cover]'),
      titles: all('[data-mirror]'),
      motion,
      onTooSlow: () => setMotion(false),
    });
    scene.setMotion(motion);
    root.classList.add('scene-on');
  })
  .catch((error: unknown) => {
    console.warn('Sem WebGL, a página usa um fundo estático.', error);
    root.classList.add('no-scene');
  });

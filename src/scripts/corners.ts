import { CornerDetector } from '../lib/corner.ts';
import { get } from './dom.ts';

export function startCorners(): void {
  const screen = get('desk').querySelector<HTMLElement>('.desk-screen')!;
  const overview = get('overview');
  const filter = get<HTMLInputElement>('overview-filter');
  const list = get('overview-windows');
  const hint = get('desk-hint');
  const brightness = get<HTMLInputElement>('brightness');
  const windows = [...screen.querySelectorAll<HTMLElement>('[data-window]')];
  // A tela da demonstração é menor que um monitor, por isso o alvo é maior que os 2 px do programa.
  const detector = new CornerDetector({ triggerSize: 14, dwellMs: 120, rearmDistance: 40, cooldownMs: 700 });
  let position: { x: number; y: number } | null = null;
  let timer = 0;
  let highest = windows.length;
  let returnTo: HTMLElement | null = null;

  function fillThumbnails() {
    const text = filter.value.trim().toLowerCase();
    const found = windows.filter((w) => w.querySelector('.win-bar')!.textContent!.toLowerCase().includes(text));
    list.replaceChildren(
      ...found.map((original) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'thumb';
        const copy = original.cloneNode(true) as HTMLElement;
        copy.removeAttribute('data-window');
        copy.removeAttribute('style');
        button.append(copy);
        button.addEventListener('click', () => {
          original.style.zIndex = String(++highest);
          close();
        });
        return button;
      }),
    );
    if (found.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'Nenhuma janela com esse nome.';
      list.append(empty);
    }
  }

  function open(from: HTMLElement | null) {
    if (!overview.hidden) return;
    returnTo = from;
    filter.value = '';
    fillThumbnails();
    overview.hidden = false;
    hint.hidden = true;
    // No toque, focar o campo abriria o teclado por cima da demonstração.
    if (matchMedia('(hover: hover)').matches) filter.focus({ preventScroll: true });
  }

  function close() {
    overview.hidden = true;
    (returnTo ?? (document.activeElement as HTMLElement | null))?.focus({ preventScroll: true });
    returnTo = null;
  }

  function look() {
    if (!position) return;
    const { width, height } = screen.getBoundingClientRect();
    if (detector.update(position.x, position.y, width, height, performance.now())) open(null);
  }

  screen.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const box = screen.getBoundingClientRect();
    position = { x: event.clientX - box.left, y: event.clientY - box.top };
    look();
    // Parado no canto não chegam mais eventos, então alguém precisa olhar o relógio.
    if (!timer) timer = window.setInterval(look, 30);
  });
  screen.addEventListener('pointerleave', () => {
    position = null;
    detector.leave();
    clearInterval(timer);
    timer = 0;
  });
  for (const corner of screen.querySelectorAll<HTMLElement>('[data-corner]')) corner.addEventListener('click', () => open(corner));
  for (const element of windows) element.addEventListener('click', () => (element.style.zIndex = String(++highest)));

  filter.addEventListener('input', fillThumbnails);
  filter.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') list.querySelector<HTMLButtonElement>('.thumb')?.click();
  });
  get('overview-close').addEventListener('click', close);
  overview.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  brightness.addEventListener('input', () => {
    get('brightness-value').textContent = `${brightness.value}%`;
    // Não escurece tudo: abaixo disso a própria barra sumiria.
    screen.style.setProperty('--brightness', String(0.35 + 0.65 * (Number(brightness.value) / 100)));
  });
}

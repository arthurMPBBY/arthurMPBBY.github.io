/** Busca um elemento que precisa existir na página. */
export function get<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Falta o elemento #${id}`);
  return element as T;
}

/** Avisa quando o elemento entra e sai da tela. */
export function whenVisible(element: Element, change: (visible: boolean) => void): void {
  new IntersectionObserver((entries) => change(entries.at(-1)!.isIntersecting), { rootMargin: '10%' }).observe(element);
}

export const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const roundMoney = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const integer = new Intl.NumberFormat('pt-BR');

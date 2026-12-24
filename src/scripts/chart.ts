/** Cores dos gráficos. As três de dado passaram no teste de daltonismo e contraste sobre o fundo do painel. */
export const INK = { text: '#eceee8', muted: '#a4ada8', quiet: '#6d7773', grid: '#1e2524', surface: '#0a0e10', accent: '#cf7d33' };

interface Margins {
  top: number;
  right: number;
  bottom: number;
}

/** Um canvas que acompanha o tamanho do elemento e sabe para que ponto a pessoa aponta. */
export class Chart {
  width = 0;
  height = 0;
  /** Quantos pontos existem no eixo horizontal. */
  points = 2;
  readonly context: CanvasRenderingContext2D;
  private at: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly margin: Margins,
    private readonly draw: () => void,
  ) {
    this.context = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointermove', (event) => {
      const box = canvas.getBoundingClientRect();
      this.point((event.clientX - box.left) / (box.width - margin.right));
    });
    canvas.addEventListener('pointerleave', () => this.point(null));
    canvas.addEventListener('blur', () => this.point(null));
    canvas.addEventListener('keydown', (event) => this.onKey(event));
  }

  /** O ponto apontado, ou null. */
  get index(): number | null {
    return this.at === null ? null : Math.round(this.at * (this.points - 1));
  }

  get ready(): boolean {
    return this.width > 0;
  }

  x(index: number): number {
    return (index / (this.points - 1)) * (this.width - this.margin.right);
  }

  /** `level` vai de 0, na base, a 1, no topo. */
  y(level: number): number {
    return this.margin.top + (1 - level) * (this.height - this.margin.top - this.margin.bottom);
  }

  clear(): void {
    this.context.clearRect(0, 0, this.width, this.height);
    this.context.font = '13px "Mona Sans Variable", sans-serif';
    this.context.textAlign = 'left';
  }

  /** Linhas de grade com o valor na margem direita. */
  grid(low: number, high: number, format: (value: number) => string): void {
    const { context } = this;
    const gap = niceStep((high - low) / 4);
    context.lineWidth = 1;
    for (let value = Math.ceil(low / gap) * gap; value <= high + gap * 1e-6; value += gap) {
      const y = this.y((value - low) / (high - low));
      context.strokeStyle = INK.grid;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(this.width - this.margin.right, y);
      context.stroke();
      context.fillStyle = INK.muted;
      context.fillText(format(value), this.width - this.margin.right + 8, Math.max(y + 4, 12));
    }
  }

  /** Texto embaixo do gráfico, preso às bordas para nunca sair do canvas. */
  tick(index: number, text: string): void {
    const { context } = this;
    const half = context.measureText(text).width / 2;
    context.fillStyle = INK.muted;
    context.fillText(text, Math.min(Math.max(this.x(index) - half, 0), this.width - this.margin.right - half * 2), this.height - 5);
  }

  /** Uma linha com contorno da cor do fundo, para continuar legível quando cruza outra. */
  line(series: ArrayLike<number>, level: (value: number) => number, color: string, thickness: number): void {
    const { context } = this;
    context.lineJoin = 'round';
    for (const [style, width] of [[INK.surface, thickness + 3], [color, thickness]] as const) {
      context.strokeStyle = style;
      context.lineWidth = width;
      context.beginPath();
      for (let i = 0; i < series.length; i++) context.lineTo(this.x(i), this.y(level(series[i]!)));
      context.stroke();
    }
  }

  /** Fio vertical no ponto apontado. */
  crosshair(index: number): void {
    const { context } = this;
    context.strokeStyle = INK.muted;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(this.x(index), 0);
    context.lineTo(this.x(index), this.height - this.margin.bottom);
    context.stroke();
  }

  dot(index: number, level: number, color: string): void {
    const { context } = this;
    for (const [style, radius] of [[INK.surface, 6], [color, 4]] as const) {
      context.fillStyle = style;
      context.beginPath();
      context.arc(this.x(index), this.y(level), radius, 0, Math.PI * 2);
      context.fill();
    }
  }

  private point(at: number | null): void {
    this.at = at === null ? null : Math.min(1, Math.max(0, at));
    this.draw();
  }

  private onKey(event: KeyboardEvent): void {
    const last = this.points - 1;
    // Em séries longas, cada toque anda um pouco mais.
    const step = Math.max(1, Math.round(last / 80));
    const now = this.index ?? last;
    const goal = { ArrowLeft: now - step, ArrowRight: now + step, Home: 0, End: last }[event.key];
    if (goal === undefined) return;
    event.preventDefault();
    this.point(goal / last);
  }

  private resize(): void {
    const ratio = Math.min(devicePixelRatio, 2);
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = this.width * ratio;
    this.canvas.height = this.height * ratio;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.draw();
  }
}

/** Arredonda um intervalo para 1, 2, 2,5 ou 5 vezes uma potência de dez. */
export function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = rough / power;
  return (unit > 5 ? 10 : unit > 2.5 ? 5 : unit > 2 ? 2.5 : unit > 1 ? 2 : 1) * power;
}

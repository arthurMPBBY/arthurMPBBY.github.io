import { CanvasTexture, LinearFilter } from 'three';

const WIDTH = 640;

/** Miniatura dos títulos que estão na tela, para o olho ter o que refletir. */
export class PageMirror {
  readonly texture: CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private readonly context = this.canvas.getContext('2d')!;
  private drawn = '';

  constructor(private readonly titles: HTMLElement[]) {
    this.canvas.width = WIDTH;
    this.canvas.height = 400;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
  }

  update(width: number, height: number): void {
    const visible = this.titles
      .map((title) => ({ title, box: title.getBoundingClientRect() }))
      .filter(({ box }) => box.bottom > 0 && box.top < height);
    const key = visible.map(({ box }) => `${Math.round(box.left)},${Math.round(box.top)}`).join('|') + `@${width}x${height} ${document.fonts.status}`;
    if (key === this.drawn) return;
    this.drawn = key;

    const { canvas, context } = this;
    const scale = WIDTH / width;
    const rows = Math.round(height * scale);
    if (canvas.height !== rows) {
      canvas.height = rows;
      // Uma textura já enviada não aceita outro tamanho.
      this.texture.dispose();
    }
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#fff';
    context.textBaseline = 'middle';
    for (const { title, box } of visible) {
      const style = getComputedStyle(title);
      context.font = `${style.fontWeight} ${parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
      context.fontStretch = 'expanded';
      context.letterSpacing = `${parseFloat(style.letterSpacing) * scale || 0}px`;
      const lines = title.innerText.split('\n').flatMap((line) => this.wrap(line.trim(), box.width * scale));
      lines.forEach((line, i) => context.fillText(line, box.left * scale, (box.top + (box.height * (i + 0.5)) / lines.length) * scale));
    }
    this.texture.needsUpdate = true;
  }

  /** Quebra a linha onde a página quebrou, com folga para o arredondamento. */
  private wrap(text: string, width: number): string[] {
    const lines: string[] = [];
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const longer = `${lines.at(-1)} ${word}`;
      if (lines.length > 0 && this.context.measureText(longer).width <= width * 1.02) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  }
}

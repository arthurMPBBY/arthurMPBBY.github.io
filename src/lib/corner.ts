/** Mesma ideia do detector do YAHCW: espera no canto, dispara uma vez e só rearma longe dele. */
export interface CornerOptions {
  triggerSize: number;
  dwellMs: number;
  rearmDistance: number;
  cooldownMs: number;
}

export type Corner = 'top-left' | 'bottom-right';

export class CornerDetector {
  private enteredAt: number | null = null;
  private current: Corner | null = null;
  private armed = true;
  private firedAt = -Infinity;
  private readonly options: CornerOptions;

  constructor(options: CornerOptions) {
    this.options = options;
  }

  /** Recebe a posição do cursor e devolve o canto no instante em que ele dispara. */
  update(x: number, y: number, width: number, height: number, now: number): Corner | null {
    const { triggerSize, dwellMs, rearmDistance, cooldownMs } = this.options;
    const fromTopLeft = Math.max(x, y);
    const fromBottomRight = Math.max(width - x, height - y);
    const corner = fromTopLeft <= triggerSize ? 'top-left' : fromBottomRight <= triggerSize ? 'bottom-right' : null;

    if (Math.min(fromTopLeft, fromBottomRight) >= rearmDistance) this.armed = true;
    if (corner !== this.current) {
      this.current = corner;
      this.enteredAt = corner ? now : null;
    }
    if (!corner || !this.armed || this.enteredAt === null) return null;
    if (now - this.enteredAt < dwellMs || now - this.firedAt < cooldownMs) return null;
    this.armed = false;
    this.firedAt = now;
    return corner;
  }

  /** O cursor saiu da tela: a espera recomeça do zero. */
  leave(): void {
    this.current = null;
    this.enteredAt = null;
    this.armed = true;
  }
}

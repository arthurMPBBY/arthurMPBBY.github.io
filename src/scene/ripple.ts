import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';

const COLUMNS = 64;
const ROWS = 40;
/** Passo máximo que mantém a conta estável. */
const MAX_STEP = 1 / 90;

/**
 * Uma superfície elástica do tamanho da tela. O cursor empurra, a onda se espalha e morre.
 * Cada célula guarda altura e velocidade; a equação é a da onda, com amortecimento.
 */
export class Ripple {
  readonly texture: DataTexture;
  readonly height = new Float32Array(COLUMNS * ROWS);
  private readonly speed = new Float32Array(COLUMNS * ROWS);
  private readonly pixels = new Uint16Array(COLUMNS * ROWS * 4);
  private aspect = 1.6;

  constructor() {
    this.texture = new DataTexture(this.pixels, COLUMNS, ROWS, RGBAFormat, HalfFloatType);
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.wrapS = ClampToEdgeWrapping;
    this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  setAspect(aspect: number): void {
    this.aspect = aspect;
  }

  /** Empurra a superfície em volta de um ponto. x e y vão de 0 a 1, com y para cima. */
  press(x: number, y: number, radius: number, force: number): void {
    for (let row = 0; row < ROWS; row++) {
      const dy = (row + 0.5) / ROWS - y;
      for (let column = 0; column < COLUMNS; column++) {
        const dx = ((column + 0.5) / COLUMNS - x) * this.aspect;
        const near = (dx * dx + dy * dy) / (radius * radius);
        if (near < 6) this.speed[row * COLUMNS + column]! += force * Math.exp(-near);
      }
    }
  }

  step(seconds: number): void {
    const steps = Math.max(1, Math.ceil(seconds / MAX_STEP));
    for (let i = 0; i < steps; i++) this.advance(seconds / steps);
    this.upload();
  }

  private advance(dt: number): void {
    const { height, speed } = this;
    // As células não são quadradas: a força vertical é corrigida pela proporção da tela.
    const across = 340;
    const down = across * (ROWS / COLUMNS) ** 2 * this.aspect ** 2;
    const damping = Math.exp(-2.6 * dt);
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const at = row * COLUMNS + column;
        const here = height[at]!;
        const left = column > 0 ? height[at - 1]! : here;
        const right = column < COLUMNS - 1 ? height[at + 1]! : here;
        const below = row > 0 ? height[at - COLUMNS]! : here;
        const above = row < ROWS - 1 ? height[at + COLUMNS]! : here;
        const pull = across * (left + right - 2 * here) + down * (below + above - 2 * here) - 14 * here;
        speed[at] = (speed[at]! + pull * dt) * damping;
      }
    }
    for (let at = 0; at < height.length; at++) height[at] = clamp(height[at]! + speed[at]! * dt);
  }

  /** Vermelho e verde levam a inclinação, azul leva a altura. */
  private upload(): void {
    const { height, pixels } = this;
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const at = row * COLUMNS + column;
        const left = height[at - (column > 0 ? 1 : 0)]!;
        const right = height[at + (column < COLUMNS - 1 ? 1 : 0)]!;
        const below = height[at - (row > 0 ? COLUMNS : 0)]!;
        const above = height[at + (row < ROWS - 1 ? COLUMNS : 0)]!;
        pixels[at * 4] = DataUtils.toHalfFloat(left - right);
        pixels[at * 4 + 1] = DataUtils.toHalfFloat(below - above);
        pixels[at * 4 + 2] = DataUtils.toHalfFloat(height[at]!);
      }
    }
    this.texture.needsUpdate = true;
  }
}

const clamp = (value: number) => Math.min(2, Math.max(-2, value));

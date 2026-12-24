import {
  BufferGeometry,
  Camera,
  DepthTexture,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  NormalBlending,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';

const GLOW_LEVELS = 5;

const cover = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Metade da resolução, contendo pontos muito claros para eles não piscarem no brilho. */
const shrink = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
void main() {
  vec3 sum = vec3(0.0);
  float weights = 0.0, coc = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 corner = vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0);
    // Um pixel inválido viraria uma mancha preta depois do desfoque. max() com zero o descarta.
    vec4 s = clamp(max(texture2D(uSource, vUv + corner * uTexel * 0.5), 0.0), 0.0, 60.0);
    float weight = 1.0 / (1.0 + 0.35 * max(s.r, max(s.g, s.b)));
    sum += s.rgb * weight;
    weights += weight;
    coc += s.a * 0.25;
  }
  gl_FragColor = vec4(sum / weights, coc);
}
`;

/**
 * Desfoque de lente: cada vizinho só entra se o disco dele alcança este ponto.
 * Quem está atrás de algo em foco não vaza para a frente.
 */
const lens = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uRadius;
uniform int uTaps;
void main() {
  vec4 center = texture2D(uSource, vUv);
  float centerCoc = center.a * 2.0 - 1.0;
  float centerSize = abs(centerCoc) * uRadius;
  vec3 color = center.rgb;
  float total = 1.0, spill = 0.0;
  for (int i = 0; i < uTaps; i++) {
    float r = sqrt((float(i) + 0.5) / float(uTaps)) * uRadius;
    float a = float(i) * 2.39996323;
    vec4 s = texture2D(uSource, vUv + vec2(cos(a), sin(a)) * r * uTexel);
    float coc = s.a * 2.0 - 1.0;
    float size = abs(coc) * uRadius;
    if (coc > centerCoc) size = min(size, centerSize * 2.0);
    float reach = smoothstep(r - 0.75, r + 0.75, size);
    color += mix(color / total, s.rgb, reach);
    total += 1.0;
    spill += reach * step(coc, centerCoc - 0.04);
  }
  // O alfa diz quanto desta mancha veio de algo à frente, que cobre até o que está em foco.
  gl_FragColor = vec4(color / total, max(abs(centerCoc), spill / float(uTaps) * 1.6));
}
`;

const spread = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
void main() {
  vec3 c = texture2D(uSource, vUv).rgb * 4.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    if (x == 0 && y == 0) continue;
    float weight = x == 0 || y == 0 ? 2.0 : 1.0;
    c += texture2D(uSource, vUv + vec2(float(x), float(y)) * uTexel).rgb * weight;
  }
  gl_FragColor = vec4(c / 16.0, 0.62);
}
`;

const develop = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSharp, uSoft, uGlow;
uniform float uExposure, uVeil, uGrain;
uniform vec3 uGround;

vec3 film(vec3 x) {
  // Curva de filme por canal, misturada com a versão por luminância para o cobre não virar amarelo.
  vec3 each = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  float light = dot(x, vec3(0.2126, 0.7152, 0.0722));
  float mapped = (light * (2.51 * light + 0.03)) / (light * (2.43 * light + 0.59) + 0.14);
  return clamp(mix(x * mapped / max(light, 1e-4), each, 0.72), 0.0, 1.0);
}

void main() {
  vec4 sharp = max(texture2D(uSharp, vUv), 0.0);
  vec4 soft = texture2D(uSoft, vUv);
  vec3 c = mix(sharp.rgb, soft.rgb, smoothstep(0.08, 0.40, max(abs(sharp.a * 2.0 - 1.0), soft.a)));
  c = mix(c, texture2D(uGlow, vUv).rgb, 0.13);
  vec2 away = vUv - 0.5;
  c *= uExposure * (1.0 - 0.55 * dot(away, away)) * mix(1.0, 0.075, uVeil);
  c = pow(film(c), vec3(1.0 / 2.2));
  // O preto da cena é a cor de fundo da página, para não haver emenda entre as duas.
  c = uGround + c * (1.0 - uGround);
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uGrain * 61.0, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor = vec4(c + noise * (1.0 / 255.0 + 0.022 * dot(c, vec3(0.333)) * (1.0 - uVeil)), 1.0);
}
`;

class Pass {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private static readonly camera = new Camera();
  private static readonly triangle = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

  constructor(fragmentShader: string, readonly uniforms: Record<string, IUniform>, blend = false) {
    this.mesh = new Mesh(
      Pass.triangle,
      new ShaderMaterial({ vertexShader: cover, fragmentShader, uniforms, depthTest: false, depthWrite: false, transparent: blend, blending: blend ? NormalBlending : NoBlending }),
    );
    this.mesh.frustumCulled = false;
  }

  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, Pass.camera);
  }

}

const source = () => ({ uSource: { value: null as Texture | null }, uTexel: { value: new Vector2() } });

/** Mapa de sombra: só a profundidade importa. */
export function createShadowTarget(size: number): WebGLRenderTarget & { depthTexture: DepthTexture } {
  const depthTexture = new DepthTexture(size, size, UnsignedIntType);
  depthTexture.minFilter = NearestFilter;
  depthTexture.magFilter = NearestFilter;
  return new WebGLRenderTarget(size, size, { depthTexture, generateMipmaps: false }) as WebGLRenderTarget & { depthTexture: DepthTexture };
}

/** A câmera fotográfica: foco, brilho e revelação. */
export class Post {
  readonly scene: WebGLRenderTarget;
  private readonly half: WebGLRenderTarget;
  private readonly soft: WebGLRenderTarget;
  private readonly glow: WebGLRenderTarget[];
  private readonly shrink = new Pass(shrink, source());
  private readonly lens = new Pass(lens, { ...source(), uRadius: { value: 12 }, uTaps: { value: 40 } });
  private readonly spread = new Pass(spread, source(), true);
  private readonly develop: Pass;

  constructor(renderer: WebGLRenderer, ground: [number, number, number]) {
    const { extensions } = renderer;
    const type = extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float') ? HalfFloatType : UnsignedByteType;
    const options = { type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false };
    this.scene = new WebGLRenderTarget(1, 1, { ...options, depthBuffer: true, samples: 4 });
    this.half = new WebGLRenderTarget(1, 1, options);
    this.soft = new WebGLRenderTarget(1, 1, options);
    this.glow = Array.from({ length: GLOW_LEVELS }, () => new WebGLRenderTarget(1, 1, options));
    this.develop = new Pass(develop, {
      uSharp: { value: this.scene.texture },
      uSoft: { value: this.soft.texture },
      uGlow: { value: this.glow[0]!.texture },
      uExposure: { value: 1 },
      uVeil: { value: 0 },
      uGrain: { value: 0 },
      uGround: { value: ground },
    });
  }

  resize(width: number, height: number): void {
    const at = (scale: number) => [Math.max(1, Math.round(width / scale)), Math.max(1, Math.round(height / scale))] as const;
    this.scene.setSize(width, height);
    this.half.setSize(...at(2));
    this.soft.setSize(...at(2));
    this.glow.forEach((target, i) => target.setSize(...at(4 * 2 ** i)));
    // O raio acompanha a altura para o desfoque ter o mesmo tamanho em qualquer tela.
    this.lens.uniforms.uRadius!.value = Math.min(20, height * 0.0125);
  }

  /** O quadro anterior. É isso que o olho reflete. */
  get echoTarget(): WebGLRenderTarget {
    return this.soft;
  }

  set taps(value: number) {
    this.lens.uniforms.uTaps!.value = value;
  }

  render(renderer: WebGLRenderer, look: { exposure: number; veil: number; grain: number }): void {
    this.run(renderer, this.shrink, this.scene, this.half);
    this.run(renderer, this.lens, this.half, this.soft);
    this.run(renderer, this.shrink, this.soft, this.glow[0]!);
    for (let i = 1; i < GLOW_LEVELS; i++) this.run(renderer, this.shrink, this.glow[i - 1]!, this.glow[i]!);
    for (let i = GLOW_LEVELS - 1; i > 0; i--) this.run(renderer, this.spread, this.glow[i]!, this.glow[i - 1]!);
    const { uniforms } = this.develop;
    uniforms.uExposure!.value = look.exposure;
    uniforms.uVeil!.value = look.veil;
    uniforms.uGrain!.value = look.grain;
    this.develop.render(renderer, null);
  }

  private run(renderer: WebGLRenderer, pass: Pass, from: WebGLRenderTarget, to: WebGLRenderTarget): void {
    pass.uniforms.uSource!.value = from.texture;
    pass.uniforms.uTexel!.value.set(1 / from.width, 1 / from.height);
    pass.render(renderer, to);
  }
}

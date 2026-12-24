import {
  DataTexture,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Line,
  Matrix3,
  Matrix4,
  Mesh,
  ShaderMaterial,
  DoubleSide,
  Vector3,
  type Texture,
} from 'three';
import { createRandom } from '../lib/random.ts';
import { ballDepth, ballOf, shapes, transition, TRANSITIONS } from './shapes.glsl.ts';

export const createUniforms = () => ({
  // Forma
  uTime: { value: 0 },
  uPupil: { value: 0.3 },
  uGrow: { value: 1 },
  uMix: { value: 0 },
  uSwirl: { value: 0 },
  uFit: { value: 1 },
  uWide: { value: 1 },
  uGaze: { value: new Matrix3() },
  uTurn: { value: new Matrix3() },
  uFar: { value: new Vector3() },
  // Cesta: cursor nas medidas dela e a força do toque
  uTouch: { value: new Vector3() },
  // Dados: giro e lugar de cada um
  uDiceTurn: { value: [new Matrix3(), new Matrix3()] },
  uDicePlace: { value: [new Vector3(), new Vector3()] },
  // YAHCW: visão geral aberta (0 a 1), tempo desde o disparo e canto que disparou
  uOverview: { value: 0 },
  uWave: { value: 9 },
  uWaveSide: { value: 1 },
  // Mil futuros: instante apontado pelo cursor
  uSlice: { value: 0 },
  uSlicePower: { value: 0 },
  // Luz
  uLamp: { value: new Vector3() },
  uKeyPower: { value: 1 },
  uTorch: { value: new Vector3() },
  uTorchPower: { value: 0 },
  uNerve: { value: 0 },
  uShadow: { value: 1 },
  uShadowMap: { value: null as Texture | null },
  uShadowMatrix: { value: new Matrix4() },
  // Toque e lente
  uRipple: { value: null as DataTexture | null },
  uPixel: { value: 0.001 },
  uFocus: { value: 5 },
  uFocusRange: { value: 1 },
  uVeil: { value: 0 },
});
export type ThreadUniforms = ReturnType<typeof createUniforms>;

const paint = /* glsl */ `
// Cores em luz linear. body reflete a luz da cena; glow brilha sozinho.
const vec3 COPPER = vec3(0.66, 0.150, 0.018);
const vec3 STRAW = vec3(0.37, 0.200, 0.042);
const vec3 SEA = vec3(0.018, 0.118, 0.130);
const vec3 NIGHT = vec3(0.003, 0.010, 0.026);

void paintIris(float t, vec4 s, out vec3 body, out vec3 glow) {
  float a = s.x * TAU;
  glow = vec3(0.0);
  if (s.w < TUNNEL) {
    float back = pow(1.0 - t, 1.5);
    body = vec3(0.17, 0.040, 0.008) * (0.25 + 0.75 * s.y) * mix(1.0, 0.25, back) * smoothstep(1.0, 0.86, t);
    // Sinal que corre pelo nervo para dentro, com a cauda atrás.
    float run = 1.0 - fract(t * 1.3 + uTime * (0.22 + 0.16 * s.z) + s.y * 7.0);
    vec3 tone = s.z < 0.62 ? vec3(1.0, 0.42, 0.10) : vec3(0.16, 0.75, 0.80);
    glow = tone * (pow(run, 30.0) * 7.0 + pow(run, 5.0) * 0.35) * uNerve * smoothstep(1.0, 0.8, t);
    return;
  }
  if (s.w < RUFF) { body = vec3(0.16, 0.045, 0.012) * (0.5 + s.z); return; }
  if (s.w < WISP) { body = mix(SEA, NIGHT, t) * 0.55 * pow(1.0 - t, 2.2) * (0.2 + 0.8 * s.z); return; }

  bool stroma = s.w >= DEEP;
  float u = s.w < INNER ? t * (0.29 + 0.17 * s.y) : stroma ? 0.04 + 0.12 * s.y + (0.96 - 0.12 * s.y) * t : t;
  // O cobre avança em chamas irregulares sobre o verde.
  float v = u + 0.075 * sin(a * 5.0 + 2.0 * sin(a * 2.0)) + 0.050 * sin(a * 17.0 + 1.0) + 0.07 * (s.z - 0.5);
  vec3 c = mix(COPPER, STRAW, smoothstep(0.12, 0.36, v));
  c = mix(c, SEA, smoothstep(0.32, 0.58, v));
  c = mix(c, NIGHT, smoothstep(0.76, 1.0, u));
  c *= 0.50 + 0.95 * s.y;
  if (stroma) {
    c = mix(c, vec3(0.55, 0.66, 0.58), 0.34 * step(0.80, s.z) * (1.0 - smoothstep(0.62, 0.95, u)));
    // A ponta nasce da cor da zona da pupila, senão parece um fiapo solto.
    c = mix(COPPER * 0.45, c, smoothstep(0.02, 0.24, t));
  }
  if (!stroma && s.w >= INNER) c *= 0.34;
  body = c * (0.12 + 0.88 * smoothstep(0.0, 0.07, u));
}

// Uma cor por novelo, na ordem dos grupos do IPCA.
const vec3 YARN[9] = vec3[9](
  vec3(0.62, 0.150, 0.018), vec3(0.016, 0.170, 0.175), vec3(0.40, 0.230, 0.050),
  vec3(0.46, 0.048, 0.026), vec3(0.010, 0.062, 0.105), vec3(0.40, 0.440, 0.370),
  vec3(0.66, 0.290, 0.035), vec3(0.045, 0.300, 0.240), vec3(0.25, 0.038, 0.022));

void paintBasket(float t, vec4 s, out vec3 body, out vec3 glow) {
  glow = vec3(0.0);
  if (s.w < WEAVE) {
    float row = floor(s.y * ROWS);
    body = mix(vec3(0.200, 0.098, 0.030), vec3(0.310, 0.170, 0.058), hash(row + floor(s.x * 9.0) * 3.0)) * (0.55 + 0.8 * s.z);
  } else if (s.w < STAKE) {
    body = vec3(0.130, 0.056, 0.016) * (0.6 + 0.8 * s.z);
  } else if (s.w < RIM) {
    body = vec3(0.330, 0.175, 0.055) * (0.5 + 0.8 * s.z);
  } else {
    int k = s.w < LOOSE ? 1 : ballAt(s.x);
    body = YARN[k] * (0.45 + 0.85 * fract(s.z * 7.0)) * (s.w < LOOSE ? 1.0 : 0.80 + 0.30 * hash(floor(s.y * 9.0) + float(k) * 5.0));
    if (s.w >= LOOSE) glow = body * 0.9 * touching(BALLS[k]);
  }
}

void paintDice(float t, vec4 s, out vec3 body, out vec3 glow) {
  glow = vec3(0.0);
  if (s.w >= PIPS) {
    // A mesa some no escuro longe dos dados.
    vec2 away = vec2(mix(-6.5, 6.5, t) - 0.1, mix(-3.4, 4.2, s.y) + 0.1) / vec2(3.6, 1.9);
    body = vec3(0.020, 0.062, 0.066) * (0.5 + 0.8 * s.z) * exp(-dot(away, away));
    return;
  }
  bool first = s.x < 0.5;
  vec3 pale = vec3(0.50, 0.420, 0.310);
  if (s.w < CLOTH) {
    float tone = 0.62 + 0.30 * hash(floor(s.y * STRIPS) + (s.z < 0.5 ? 0.0 : 31.0)) + 0.35 * fract(s.z * 13.0);
    body = (first ? vec3(0.014, 0.130, 0.128) : pale) * tone;
  } else {
    body = (first ? pale * 1.25 : vec3(0.52, 0.070, 0.022)) * (0.65 + 0.6 * s.z);
  }
}

void paintMonitor(float t, vec4 s, out vec3 body, out vec3 glow) {
  glow = vec3(0.0);
  if (s.w < FRAME) { body = vec3(0.10, 0.15, 0.165) * (0.4 + 0.6 * s.y); return; }
  if (s.w < PANES) {
    float k = floor(s.x * 4.0);
    vec3 ink = k < 1.0 ? vec3(0.035, 0.30, 0.235) : k < 2.0 ? vec3(0.62, 0.20, 0.030)
             : k < 3.0 ? (hash(floor(fract(s.x * 4.0) * 10.0) + 4.0) < 0.35 ? vec3(0.60, 0.27, 0.05) : vec3(0.045, 0.30, 0.32)) : vec3(0.15, 0.24, 0.26);
    body = s.y < 0.34 ? vec3(0.19, 0.26, 0.275) : ink;
    body *= 0.55 + 0.7 * s.z;
    glow = body * (0.12 + 0.30 * uOverview);
    return;
  }
  float side = s.x < 0.5 ? 1.0 : -1.0;
  float r = pow(fract(s.x * 2.0), 1.35);
  body = mix(vec3(0.72, 0.22, 0.03), vec3(0.012, 0.085, 0.105), smoothstep(0.0, 0.42, r)) * (0.55 + 0.9 * s.y) * (1.0 - 0.55 * r);
  float ring = step(0.0, side * uWaveSide) * bump(r * 3.1, uWave * 3.4, 0.16) * exp(-uWave * 1.1);
  glow = vec3(1.0, 0.45, 0.12) * (0.9 * exp(-r * 26.0) + 2.6 * ring);
}

void paintValley(float t, vec4 s, out vec3 body, out vec3 glow) {
  glow = vec3(0.0);
  float away = (1.0 - smoothstep(0.55, 0.98, t)) * smoothstep(0.02, 0.22, t);
  if (s.w < RIVER) {
    body = vec3(1.0, 0.62, 0.22);
    float run = 1.0 - fract(uTime * 0.18 + s.y * 5.0 - t * 1.6);
    glow = vec3(1.0, 0.50, 0.13) * (0.45 + 4.5 * pow(run, 18.0)) * away;
    body *= away;
    return;
  }
  if (s.w < TRADES) {
    body = vec3(0.0);
    glow = mix(vec3(0.07, 0.62, 0.46), vec3(0.95, 0.20, 0.06), t) * 2.4 * tradeFlash(s);
    return;
  }
  float level = abs(s.x * 2.0 - 1.0);
  vec3 c = s.x < 0.5 ? vec3(0.016, 0.190, 0.165) : vec3(0.40, 0.058, 0.020);
  c = mix(vec3(0.80, 0.42, 0.13), c, smoothstep(0.0, 0.10, level));
  // A quina de cada degrau pega mais luz.
  float edge = smoothstep(0.62, 0.80, fract(level * 24.0)) * (1.0 - smoothstep(0.80, 0.92, fract(level * 24.0)));
  body = c * (0.45 + 0.7 * s.z + 1.3 * edge) * (1.0 - 0.30 * level) * away;
}

void paintFan(float t, vec4 s, out vec3 body, out vec3 glow) {
  glow = vec3(0.0);
  float cut = uSlicePower * bump(t, uSlice, 0.0075);
  if (s.w < GUIDES) {
    bool middle = abs(s.x - 0.5) < 0.1667;
    body = middle ? vec3(1.0, 0.86, 0.62) : vec3(0.50, 0.56, 0.54);
    body *= smoothstep(0.0, 0.10, t);
    glow = body * ((middle ? 0.50 : 0.10) + 2.0 * cut);
    return;
  }
  float w = probit(s.x);
  vec3 c = mix(vec3(0.46, 0.045, 0.022), vec3(0.62, 0.27, 0.050), smoothstep(-1.5, -0.1, w));
  c = mix(c, vec3(0.020, 0.215, 0.220), smoothstep(0.1, 1.5, w));
  body = c * (0.12 + 1.0 * s.y * s.y) * smoothstep(1.0, 0.93, t);
  glow = c * cut * 9.0;
}
`;
/** Quem pinta cada forma, na ordem das seções. */
const painters = ['paintIris', 'paintBasket', 'paintValley', 'paintDice', 'paintFan', 'paintMonitor', 'paintIris'];

const ribbonVertex = (from: number) => /* glsl */ `
${shapes}
${transition(from)}
uniform float uGrow, uSlice, uSlicePower;
uniform vec3 uLamp, uTorch;
uniform float uKeyPower, uTorchPower, uNerve, uShadow;
uniform sampler2D uShadowMap, uRipple;
uniform mat4 uShadowMatrix;
uniform float uPixel, uFocus, uFocusRange, uVeil;
attribute vec4 aSeed;
varying vec3 vBody, vGloss, vEdge;
varying vec2 vTwist;
varying float vCoc;
${paint}

// Quanto da luz principal chega ao ponto, segundo o mapa de sombra.
float lightAt(vec3 p) {
  vec3 c = (uShadowMatrix * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  float blocked = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 2.4 + aSeed.z * TAU;
    vec2 around = vec2(cos(a), sin(a)) * (0.5 + 0.55 * float(i)) / 1024.0;
    blocked += smoothstep(0.0026, 0.019, c.z - texture2D(uShadowMap, c.xy + around).r);
  }
  return 1.0 - uShadow * blocked / 6.0;
}

void main() {
  // Na abertura os fios crescem a partir da pupila.
  float grow = clamp(uGrow * 1.7 - 0.7 * aSeed.y, 0.0, 1.0);
  float t = position.x * grow;
  float m = progress(aSeed);
  const float NEXT = 0.010;
  bool atEnd = position.x > 0.985;
  vec3 p = thread(t, aSeed, m);
  vec3 q = thread(atEnd ? t - NEXT : t + NEXT, aSeed, m);
  vec3 tangent = normalize((atEnd ? p - q : q - p) + 1e-6);

  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec4 clip = projectionMatrix * mv;
  // O toque vive na tela: a mesma onda empurra qualquer forma que estiver embaixo dela.
  vec3 wave = texture2D(uRipple, clip.xy / max(clip.w, 0.05) * 0.5 + 0.5).xyz * (1.0 - uVeil);
  mv.xy += wave.xy * 0.030 * -mv.z;
  mv.z += wave.z * 0.060 * -mv.z;

  vec3 tv = normalize(mat3(viewMatrix) * tangent);
  vec3 view = normalize(-mv.xyz);
  vec3 across = normalize(cross(tv, view) + 1e-6);
  vec3 facing = cross(across, tv);
  facing *= sign(dot(facing, view));

  float depth = max(-mv.z, 0.0);
  float width = heft * mix(0.0036, 0.0098, aSeed.z * aSeed.z) * (0.5 + 0.5 * sin(PI * clamp(position.x, 0.03, 0.97)));
  float shown = max(width, uPixel * depth * 0.75);
  mv.xyz += across * position.y * shown;

  vec3 body = vec3(0.0), glow = vec3(0.0), bodyAfter = vec3(0.0), glowAfter = vec3(0.0);
  if (m < 1.0) ${painters[from]}(t, aSeed, body, glow);
  if (m > 0.0) ${painters[from + 1]}(t, aSeed, bodyAfter, glowAfter);
  // A cor muda depois da forma: no caminho o fio ainda é da forma de onde saiu.
  float dyed = smoothstep(0.45, 1.0, m);
  body = mix(body, bodyAfter, dyed);
  glow = mix(glow, glowAfter, dyed);

  // Luz de fio (Kajiya-Kay): o brilho corre pelo comprimento, como em seda.
  vec3 toLamp = uLamp - p;
  vec3 l = normalize(mat3(viewMatrix) * toLamp);
  float along = dot(tv, l);
  float halfway = dot(tv, normalize(l + view));
  float shine = sqrt(max(0.0, 1.0 - halfway * halfway));
  float key = uKeyPower * lightAt(p) / (1.0 + 0.030 * dot(toLamp, toLamp));
  vec3 warm = vec3(1.0, 0.92, 0.82) * key;

  vec3 toTorch = uTorch - p;
  vec3 lt = normalize(mat3(viewMatrix) * toTorch);
  float alongTorch = dot(tv, lt);
  float torch = uTorchPower / (0.35 + 1.6 * dot(toTorch, toTorch));

  vec3 light = vec3(0.060, 0.090, 0.130)
             + warm * sqrt(max(0.0, 1.0 - along * along)) * 1.75
             + vec3(1.0, 0.80, 0.58) * torch * sqrt(max(0.0, 1.0 - alongTorch * alongTorch));
  light *= 1.0 + 0.9 * clamp(wave.z, -0.6, 1.5);

  float thin = mix(1.0, clamp(width / shown, 0.0, 1.0), 0.6);
  float fade = thin * smoothstep(18.0, 7.0, depth) * smoothstep(0.10, 0.9, depth);
  vBody = (body * light + glow) * fade;
  float silk = dot(body, vec3(0.5));
  vGloss = (warm * (pow(shine, 120.0) * 0.62 * smoothstep(0.01, 0.20, silk)) + body * warm * pow(shine, 14.0) * 1.7) * fade;
  vEdge = vec3(position.y, dot(l, across), dot(l, facing));
  vTwist = vec2(t * 190.0 + aSeed.y * 40.0, smoothstep(2.5, 7.0, shown / (uPixel * max(depth, 0.05))));

  float blur = (depth - uFocus) / uFocusRange;
  blur = sign(blur) * max(0.0, abs(blur) - 0.07);
  vCoc = mix(clamp(blur, -1.0, 1.0), 1.0, uVeil);
  gl_Position = projectionMatrix * mv;
}
`;

const fragmentShader = /* glsl */ `
varying vec3 vBody, vGloss, vEdge;
varying vec2 vTwist;
varying float vCoc;

void main() {
  float side = vEdge.x;
  float facing = sqrt(max(0.0, 1.0 - side * side));
  float lit = max(0.0, side * vEdge.y + facing * vEdge.z);
  // De perto aparece a torção do fio.
  float ply = mix(1.0, 0.80 + 0.30 * sin(vTwist.x + side * 2.6), vTwist.y);
  vec3 c = vBody * (0.34 + 0.90 * lit) * ply + vGloss * facing * facing * ply;
  // O alfa leva a distância até o foco para o passe da lente.
  gl_FragColor = vec4(c, 0.5 + 0.5 * vCoc);
}
`;

const wireVertex = (from: number) => /* glsl */ `
${shapes}
${transition(from)}
uniform mat4 uShadowMatrix;
uniform float uGrow;
attribute vec4 aSeed;
void main() {
  float grow = clamp(uGrow * 1.7 - 0.7 * aSeed.y, 0.0, 1.0);
  gl_Position = uShadowMatrix * vec4(thread(position.x * grow, aSeed, progress(aSeed)), 1.0);
}
`;

/**
 * Altura aproximada do fio em cada forma. Desenhar de cima para baixo deixa a placa descartar
 * o que ficaria coberto, em vez de pintar várias vezes o mesmo pixel.
 */
type Seed = [number, number, number, number];
const basketHeight = ([x, , , w]: Seed) => (w < 0.475 ? 2 * Math.sin(x * 2 * Math.PI) : ballDepth(ballOf(x)));
const diceHeight = ([x, , , w]: Seed) => (w >= 0.8 ? 0 : (x < 0.5 ? 2 : 1) + (w >= 0.68 ? 0.5 : 0));
const irisHeight = ([, y, , w]: Seed) => (w >= 0.6 ? 3 + y : w >= 0.4 ? 1 - y : w >= 0.18 ? 2 : w >= 0.14 ? 0.2 : w >= 0.1 ? 1.5 : 0);
const paneHeight = ([x, , z, w]: Seed) => (w < 0.08 ? 2 : w < 0.52 ? 3 + Math.floor(x * 4) : z);
const fanHeight = ([, , z, w]: Seed) => (w < 0.07 ? 2 : z);
const heights = [irisHeight, basketHeight, diceHeight, fanHeight, paneHeight, irisHeight];

export interface Threads {
  /** Fitas viradas para a câmera, com luz. */
  ribbons: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** Os mesmos fios como linhas de um pixel, só para o mapa de sombra. */
  wires: Line<InstancedBufferGeometry, ShaderMaterial>;
  setCount(count: number): void;
  /** Escolhe a troca de forma em andamento. */
  show(transition: number): void;
}

export function createThreads(count: number, segments: number, uniforms: ThreadUniforms): Threads {
  const random = createRandom(20261224);
  const seeds = Array.from({ length: count }, (): Seed => [random(), random(), random(), random()]);
  const attribute = new InstancedBufferAttribute(new Float32Array(count * 4), 4);

  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    positions.push(i / segments, -1, 0, i / segments, 1, 0);
    if (i < segments) {
      const at = i * 2;
      indices.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
  }
  const ribbon = new InstancedBufferGeometry();
  ribbon.setAttribute('position', new Float32BufferAttribute(positions, 3));
  ribbon.setAttribute('aSeed', attribute);
  ribbon.setIndex(indices);

  const coarse = Math.round(segments * 0.7);
  const wire = new InstancedBufferGeometry();
  wire.setAttribute('position', new Float32BufferAttribute(Array.from({ length: coarse + 1 }, (_, i) => [i / coarse, 0, 0]).flat(), 3));
  wire.setAttribute('aSeed', attribute);

  const each = Array.from({ length: TRANSITIONS }, (_, from) => from);
  const ribbonMaterials = each.map((from) => new ShaderMaterial({ vertexShader: ribbonVertex(from), fragmentShader, uniforms, side: DoubleSide }));
  const wireMaterials = each.map((from) => new ShaderMaterial({ vertexShader: wireVertex(from), fragmentShader: 'void main() {}', uniforms, colorWrite: false }));
  const ribbons = new Mesh(ribbon, ribbonMaterials[0]!);
  const wires = new Line(wire, wireMaterials[0]!);
  ribbons.frustumCulled = false;
  wires.frustumCulled = false;

  let shown = -1;
  let used = count;
  const sort = (transition: number) => {
    const height = heights[transition]!;
    // Qualquer começo da lista sorteada já é uma amostra uniforme dos fios.
    const ordered = seeds.slice(0, used).sort((a, b) => height(b) - height(a));
    (attribute.array as Float32Array).set(ordered.flat());
    attribute.needsUpdate = true;
    ribbon.instanceCount = used;
    wire.instanceCount = used;
  };
  return {
    ribbons,
    wires,
    setCount(value) {
      used = value;
      if (shown >= 0) sort(shown);
    },
    show(transition) {
      if (transition === shown) return;
      shown = transition;
      ribbons.material = ribbonMaterials[transition]!;
      wires.material = wireMaterials[transition]!;
      sort(transition);
    },
  };
}

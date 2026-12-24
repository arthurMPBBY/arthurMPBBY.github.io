import ipca from '../data/ipca.json' with { type: 'json' };

/** Novelos da cesta: centro e raio. O volume de cada um é o peso do grupo no IPCA. */
const BALL_CENTERS = [
  [-0.68, 0.0, 0.94], // comida
  [0.80, -0.06, 0.97], // casa
  [-0.42, 0.68, -0.28], // móveis
  [0.10, 0.60, 0.72], // roupa
  [-0.06, 0.02, -1.14], // transporte
  [1.12, -0.02, -0.40], // saúde
  [-1.20, -0.12, -0.36], // lazer
  [0.30, 0.42, -0.10], // estudo
  [0.66, 0.62, -0.62], // celular
] as const;
const balls = ipca.groups.map((group, i) => ({ center: BALL_CENTERS[i]!, radius: 0.26 * Math.cbrt(group.weight) }));
const area = balls.reduce((sum, ball) => sum + ball.radius ** 2, 0);
const float = (value: number) => value.toFixed(4);
/** Cada novelo recebe fios na proporção da própria superfície. */
const shares = balls.map((_, i) => balls.slice(0, i + 1).reduce((sum, ball) => sum + ball.radius ** 2, 0) / area);
export const ballOf = (order: number) => Math.max(0, shares.findIndex((share) => order <= share));
export const ballDepth = (index: number) => balls[index]!.center[2] + balls[index]!.radius;

/**
 * Um só conjunto de fios desenha a página inteira.
 * Cada forma diz onde fica o ponto `t` (0 a 1) de um fio. As sementes `s` decidem o resto:
 *
 *   s.x  a ordem do fio ao redor do olho. Todas as formas usam a mesma ordem, então
 *        vizinhos continuam vizinhos e a troca de forma parece um tecido se abrindo.
 *   s.y  a altura ou a camada
 *   s.z  a variação própria do fio
 *   s.w  o papel do fio dentro da forma
 */
export const shapes = /* glsl */ `
uniform float uTime, uPupil, uMix, uSwirl, uFit, uWide;
uniform float uOverview, uWave, uWaveSide;
uniform mat3 uGaze, uTurn, uDiceTurn[2];
uniform vec3 uFar, uTouch, uDicePlace[2];

const float PI = 3.14159265;
const float TAU = 6.28318531;

// Grossura do fio na forma atual. Cada forma ajusta a sua; 1 é o fio da íris.
float heft = 1.0;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float gauss(float n) { return (hash(n) + hash(n + 1.7) + hash(n + 3.1) + hash(n + 5.3) - 2.0) * 1.73; }
float bump(float x, float center, float width) { float d = (x - center) / width; return exp(-d * d); }
vec2 spin(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec3 polar(float a, float r, float z) { return vec3(cos(a) * r, sin(a) * r, z); }

// ---------- o olho, no começo e no fim ----------
const float RADIUS = 2.4;
const float TUNNEL = 0.10, RUFF = 0.14, WISP = 0.18, INNER = 0.40, DEEP = 0.60;
const float BUNDLES = 46.0;

// Os feixes têm larguras irregulares: ondas periódicas esticam a ordem dos fios.
float bundleAt(float x) {
  return x * BUNDLES + 0.36 * sin(TAU * 3.0 * x + 1.0) + 0.15 * sin(TAU * 7.0 * x + 4.0) + 0.07 * sin(TAU * 13.0 * x + 2.0);
}
float bundleSlope(float x) {
  return BUNDLES + TAU * (1.08 * cos(TAU * 3.0 * x + 1.0) + 1.05 * cos(TAU * 7.0 * x + 4.0) + 0.91 * cos(TAU * 13.0 * x + 2.0));
}

// Relevo comum às camadas: mergulha na pupila, sobe no colarete e dobra em sulcos perto da borda.
float relief(float u, float a) {
  float z = 0.42 * bump(u, 0.33 + 0.025 * sin(a * 5.0 + 1.0) + 0.015 * sin(a * 11.0), 0.15);
  z += 0.20 * sin(clamp(u, 0.0, 1.0) * PI);
  z -= 0.55 * pow(1.0 - smoothstep(0.0, 0.22, u), 2.0);
  z -= 0.85 * pow(smoothstep(0.74, 1.0, u), 1.6);
  float fold = 0.03 + 0.10 * uPupil;
  z -= fold * (bump(u, 0.60 + 0.015 * sin(a * 3.0), 0.026) + bump(u, 0.72 + 0.015 * sin(a * 4.0 + 2.0), 0.026) + bump(u, 0.83, 0.026));
  return z;
}

vec3 iris(float t, vec4 s) {
  float a0 = s.x * TAU;
  float a = a0;
  float inner = uPupil * RADIUS;

  if (s.w < TUNNEL) {
    // Da borda da pupila para o fundo, como o nervo óptico.
    float back = pow(1.0 - t, 1.5);
    float r = inner * mix(0.985, 0.70 + 0.36 * s.y, smoothstep(0.0, 0.5, back));
    r += 0.07 * back * sin(back * 13.0 + s.z * 30.0 + uTime * 0.4);
    return polar(a + back * (1.3 + 0.6 * (s.z - 0.5)), r, -0.62 - back * 8.0);
  }
  if (s.w < RUFF) {
    // Cordão enrolado na margem da pupila.
    float turns = t * TAU * 5.0 + s.y * TAU;
    float tube = 0.020 + 0.022 * s.z;
    return polar(a + (t - 0.5) * 0.20, inner + 0.012 + tube * cos(turns), -0.53 + tube * sin(turns));
  }
  if (s.w < WISP) {
    // Fios soltos que escapam da borda e somem no escuro.
    float drift = t * sin(t * 2.6 + s.z * 20.0 + uTime * 0.12);
    return polar(a + 0.30 * drift + 0.3 * t * (s.z - 0.5), RADIUS * (0.97 + t * (0.4 + 1.5 * s.y)), -0.85 + 0.9 * t * (s.z - 0.35) + 0.3 * drift);
  }

  float u, layer;
  if (s.w < INNER) {
    // Zona da pupila: fibras curtas e finas.
    u = t * (0.29 + 0.17 * s.y);
    layer = -0.03 + 0.10 * s.z;
    a += 0.05 * u * sin(a0 * 31.0) + 0.10 * u * sin(a0 * 6.0 + 1.0);
  } else if (s.w < DEEP) {
    u = t;
    layer = -0.15 - 0.36 * s.y;
  } else {
    // Estroma: feixes que se apertam em nós e se abrem de novo, deixando buracos entre eles.
    u = 0.04 + 0.12 * s.y + (0.96 - 0.12 * s.y) * t;
    float cell = bundleAt(s.x);
    float id = mod(floor(cell), BUNDLES);
    float slope = bundleSlope(s.x);
    float toWidth = TAU / slope;
    float toCenter = (0.5 + 0.3 * (hash(id) - 0.5) - fract(cell)) * toWidth;
    float knotA = 0.29 + 0.11 * hash(id + 3.0);
    float knotB = 0.60 + 0.20 * hash(id + 7.0);
    float tight = 0.90 * bump(u, knotA, 0.09 + 0.05 * hash(id + 11.0));
    tight = max(tight, 0.82 * step(0.28, hash(id + 13.0)) * bump(u, knotB, 0.07 + 0.09 * hash(id + 17.0)));
    a += toCenter * tight;
    layer = 0.02 + 0.24 * s.y * (1.0 - 0.45 * tight);
    if (s.z < 0.20 && slope > 50.0) {
      // Alguns trocam de feixe no caminho e passam por cima dos outros. Só onde os feixes são
      // estreitos: nos largos a travessia sai quase de lado e vira um risco escuro.
      float cross_ = smoothstep(knotA, knotB, u);
      a += (s.z < 0.10 ? 1.0 : -1.0) * cross_ * toWidth;
      layer += 0.13 * sin(cross_ * PI);
    }
  }

  // Ondulação comum aos vizinhos. Quanto mais a pupila abre, mais o fio sobra e enruga.
  float slack = smoothstep(0.0, 0.2, u) * (0.45 + 1.6 * uPupil);
  a += slack * (0.026 * sin(a0 * 7.0 + u * 8.0 + uTime * 0.16)
              + 0.015 * sin(a0 * 19.0 - u * 14.0 - uTime * 0.21)
              + 0.012 * (s.z - 0.5) * sin(u * 30.0 + s.y * 40.0));
  return polar(a, mix(inner, RADIUS * (0.975 + 0.04 * s.z), u), relief(u, a0) + layer);
}

// ---------- sua inflação: uma cesta de vime com nove novelos ----------
const float WEAVE = 0.27, STAKE = 0.40, RIM = 0.46, LOOSE = 0.475;
const float STAKES = 44.0, ROWS = 17.0, LEAN = 0.44;
const vec4 BALLS[9] = vec4[9](${balls.map(({ center, radius }) => `vec4(${[...center, radius].map(float).join(', ')})`).join(', ')});
const float SHARES[9] = float[9](${shares.map(float).join(', ')});

int ballAt(float x) {
  int k = 0;
  for (int i = 0; i < 8; i++) if (x > SHARES[i]) k = i + 1;
  return k;
}

// Raio e altura da parede, do centro do fundo (0) até a borda (1).
vec2 wall(float v) {
  float up = clamp((v - 0.36) / 0.64, 0.0, 1.0);
  return vec2(1.42 * smoothstep(0.0, 0.40, v) + 0.62 * pow(up, 0.8), -1.12 + 1.34 * pow(up, 1.25));
}

// Quanto o cursor toca um novelo, já com a inclinação da cesta.
float touching(vec4 ball) {
  vec2 away = vec2(ball.x, spin(ball.yz, LEAN).x) - uTouch.xy;
  return uTouch.z * exp(-dot(away, away) * 2.6);
}

vec3 around(float a, float r, float y) { return vec3(cos(a) * r, y, sin(a) * r); }

vec3 basket(float t, vec4 s) {
  vec3 p;
  if (s.w < WEAVE) {
    // Trama: cada volta passa por fora de uma vara e por dentro da seguinte.
    heft = 1.5;
    float row = floor(s.y * ROWS);
    float a = (s.x + (t - 0.5) * 0.16) * TAU;
    vec2 w = wall(mix(0.37, 0.965, (row + 0.5 + 0.86 * (s.z - 0.5)) / ROWS));
    p = around(a, w.x + 0.062 * sin(a * STAKES * 0.5 + row * PI) + 0.018 * cos((s.z - 0.5) * PI), w.y);
  } else if (s.w < STAKE) {
    heft = 1.6;
    float j = floor(s.x * STAKES);
    vec2 w = wall(t);
    p = around((j + 0.5 + 0.34 * (s.y - 0.5)) / STAKES * TAU, w.x + 0.02 * (s.z - 0.5), w.y);
  } else if (s.w < RIM) {
    // Borda trançada em três cordões.
    float a = (s.x + (t - 0.5) * 0.2) * TAU;
    float phase = a * 24.0 + floor(s.y * 3.0) * TAU / 3.0;
    float fiber = 0.030 * (s.z - 0.5);
    p = around(a, 2.05 + 0.075 * cos(phase) + fiber, 0.25 + 0.060 * sin(phase) + fiber);
  } else if (s.w < LOOSE) {
    // A ponta solta de um novelo desce pela borda e se enrola na mesa.
    float u = t * 1.25;
    float down = smoothstep(0.10, 0.62, u);
    float curl = max(0.0, u - 0.42);
    p = vec3(1.05 + 1.15 * smoothstep(0.0, 0.55, u), 0.45 + 0.42 * sin(min(u * 3.4, PI * 0.5)) - 1.95 * down * down, 1.25 + 0.65 * min(u * 1.8, 1.0));
    p += vec3(1.7 * curl + 0.34 * sin(curl * 11.0), 0.0, 0.34 * cos(curl * 11.0) - 0.34) * smoothstep(0.0, 0.12, curl);
    p += 0.026 * vec3(cos(s.y * TAU + u * 40.0), sin(s.y * TAU + u * 40.0), sin(s.z * TAU));
  } else {
    heft = 1.25;
    // Novelo: faixas paralelas enroladas em várias direções, uma por cima da outra.
    int k = ballAt(s.x);
    vec4 ball = BALLS[k];
    float id = float(k) * 17.0;
    float band = floor(s.y * 9.0);
    float tilt = acos(2.0 * fract((band + 0.5) * 0.618034 + hash(id)) - 1.0);
    float turn = (band * 2.399963 + id);
    vec3 axis = vec3(sin(tilt) * cos(turn), cos(tilt), sin(tilt) * sin(turn));
    vec3 u = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 w = cross(axis, u);
    float a = t * TAU * 0.8 + s.w * 60.0 + uTime * 0.05;
    float off = (s.z - 0.5) * (0.75 + 0.6 * hash(band + id));
    float r = ball.w * (0.93 + 0.012 * band + 0.018 * cos((fract(s.z * 7.0) - 0.5) * PI));
    // Respira de leve e infla com o cursor em cima.
    r *= 1.0 + 0.020 * sin(uTime * 0.8 + id) + 0.22 * touching(ball);
    p = ball.xyz + r * (cos(off) * (cos(a) * u + sin(a) * w) + sin(off) * axis);
  }
  // A cesta se inclina para mostrar o que tem dentro.
  p.yz = spin(p.yz, LEAN);
  return p;
}

// ---------- sorte ou estratégia: dois dados de pano, com os pontos bordados ----------
const float CLOTH = 0.68, PIPS = 0.80;
const float HALF = 0.92, CORNER = 0.24, STRIPS = 20.0, TABLE = -1.05;

// Leva um ponto da face do cubo para uma superfície de quinas redondas, com lift de altura acima dela.
vec3 onDie(vec3 p, float lift) {
  vec3 core = clamp(p, -(HALF - CORNER), HALF - CORNER);
  return core + normalize(p - core + 1e-6) * (CORNER + lift);
}
// Faces na ordem 1, 6, 2, 5, 3, 4: as opostas somam sete.
vec3 onFace(int face, vec2 q) {
  float side = face % 2 == 0 ? HALF : -HALF;
  return face < 2 ? vec3(q.x, side, q.y) : face < 4 ? vec3(q, side) : vec3(side, q);
}
vec2 pipAt(int count, int k) {
  const float G = 0.46;
  if (count % 2 == 1 && k == count - 1) return vec2(0.0);
  vec2 corner = vec2(k % 2 == 0 ? -G : G);
  if (k >= 4) return vec2(corner.x, 0.0);
  return k < 2 ? corner : vec2(corner.x, -corner.y);
}

vec3 dice(float t, vec4 s) {
  if (s.w >= PIPS) {
    // O pano da mesa, que segura as sombras.
    heft = 1.5;
    float x = mix(-6.5, 6.5, t);
    float z = mix(-3.4, 4.2, s.y);
    return vec3(x, TABLE - 0.01 + 0.022 * sin(x * 1.1 + z * 2.0) + 0.012 * sin(x * 5.0 + s.z * 40.0), z + 0.05 * sin(x * 1.7 + s.z * 9.0));
  }
  int die = s.x < 0.5 ? 0 : 1;
  float inside = fract(s.x * 2.0);
  vec3 p;
  if (s.w < CLOTH) {
    // Trama: cada tira passa por cima de uma e por baixo da seguinte.
    heft = 1.35;
    int face = int(inside * 6.0);
    bool weft = s.z < 0.5;
    float strip = floor(s.y * STRIPS);
    float fiber = s.w / CLOTH;
    float along = mix(-HALF, HALF, t);
    float across = ((strip + 0.5 + 0.94 * (fiber - 0.5)) / STRIPS * 2.0 - 1.0) * HALF;
    float crossing = cos(PI * (t * STRIPS - 0.5)) * (mod(strip, 2.0) < 1.0 ? 1.0 : -1.0);
    float lift = 0.020 * (weft ? crossing : -crossing) + 0.014 * cos((fiber - 0.5) * PI);
    p = onDie(onFace(face, weft ? vec2(along, across) : vec2(across, along)), lift);
  } else {
    // Ponto bordado: voltas que sobem para o meio.
    heft = 1.2;
    int q = int(s.y * 21.0);
    int face = q < 1 ? 0 : q < 7 ? 1 : q < 9 ? 2 : q < 14 ? 3 : q < 17 ? 4 : 5;
    int count = face == 0 ? 1 : face == 1 ? 6 : face == 2 ? 2 : face == 3 ? 5 : face == 4 ? 3 : 4;
    int k = q - (face == 0 ? 0 : face == 1 ? 1 : face == 2 ? 7 : face == 3 ? 9 : face == 4 ? 14 : 17);
    float ring = sqrt((s.w - CLOTH) / (PIPS - CLOTH));
    float a = t * TAU + s.z * TAU;
    p = onDie(onFace(face, pipAt(count, k) + 0.165 * ring * vec2(cos(a), sin(a))), 0.030 + 0.050 * sqrt(1.0 - ring * ring));
  }
  return uDiceTurn[die] * p + uDicePlace[die];
}

// ---------- YAHCW: um monitor com janelas e os dois cantos ativos ----------
const vec2 SCREEN = vec2(3.6, 2.1);
const float FRAME = 0.08, PANES = 0.52;

vec2 onBox(float p, vec2 h) {
  float d = fract(p) * 4.0 * (h.x + h.y);
  if (d < 2.0 * h.x) return vec2(d - h.x, h.y);
  d -= 2.0 * h.x;
  if (d < 2.0 * h.y) return vec2(h.x, h.y - d);
  d -= 2.0 * h.y;
  if (d < 2.0 * h.x) return vec2(h.x - d, -h.y);
  return vec2(-h.x, d - 2.0 * h.x - h.y);
}

// Janelas bagunçadas que se arrumam em grade quando a visão geral abre.
vec3 pane(float t, vec4 s) {
  float k = floor(s.x * 4.0);
  float x = fract(s.x * 4.0);
  float open = smoothstep(0.0, 1.0, clamp(uOverview * 1.5 - k * 0.16, 0.0, 1.0));
  vec4 messy = k < 1.0 ? vec4(-1.35, 0.55, 1.25, 0.82) : k < 2.0 ? vec4(1.45, 0.85, 1.05, 0.62)
             : k < 3.0 ? vec4(-0.25, -0.72, 1.30, 0.80) : vec4(1.85, -0.60, 1.00, 0.88);
  vec4 tidy = vec4((mod(k, 2.0) - 0.5) * 3.3, (0.5 - floor(k * 0.5)) * 1.94, 1.52, 0.86);
  vec4 box = mix(messy, tidy, open);
  vec2 h = box.zw;
  float thick = fract(s.w * 61.0) - 0.5;
  float depth = mix(0.10 + 0.36 * k, 0.55, open) + 0.06 * sin(uTime * 0.7 + k * 1.9);
  vec2 p;

  if (s.y < 0.26) {
    p = onBox(x + t * 0.4, h + 0.03 * thick);
  } else if (s.y < 0.34) {
    p = vec2(mix(-h.x, h.x, t), h.y * 0.72 + 0.014 * thick);
  } else if (k < 1.0) {
    // Planilha
    p = x < 0.42
      ? vec2(mix(-0.86, 0.86, floor(x / 0.42 * 6.0) / 5.0), mix(-0.84, 0.54, t))
      : vec2(mix(-0.86, 0.86, t), mix(-0.84, 0.54, floor((x - 0.42) / 0.58 * 8.0) / 7.0));
    p = p * h + 0.022 * thick;
  } else if (k < 2.0) {
    // Música
    float i = floor(x * 20.0);
    float beat = 0.10 + 0.52 * abs(sin(i * 1.9 + uTime * 1.9) * sin(i * 0.7 - uTime * 1.2));
    p = vec2(mix(-0.82, 0.82, i / 19.0), mix(-beat, beat, t) - 0.14) * h + vec2(0.045 * thick, 0.0);
  } else if (k < 3.0) {
    // Código
    float i = floor(x * 10.0);
    float left = -0.86 + 0.15 * floor(hash(i + 2.0) * 4.0);
    p = vec2(min(left + (0.35 + 0.95 * hash(i + 9.0)) * t, 0.88), mix(0.50, -0.80, i / 9.0)) * h + vec2(0.0, 0.040 * thick);
  } else {
    // Navegador
    p = x < 0.16
      ? vec2(mix(-0.80, 0.80, t) * h.x, 0.48 * h.y + 0.07 * thick)
      : vec2((floor((x - 0.16) / 0.84 * 3.0) - 1.0) * 0.56 * h.x, -0.26 * h.y) + onBox(t, vec2(0.22 * h.x, 0.44 * h.y) * (0.35 + 0.65 * s.z));
  }
  return vec3(box.xy + p, depth + 0.10 * thick);
}

vec3 monitor(float t, vec4 s) {
  if (s.w < FRAME) {
    float layer = s.w / FRAME - 0.5;
    return vec3(onBox(s.x + t * 0.27, SCREEN + 0.05 * (s.y - 0.5)), layer * 0.5);
  }
  if (s.w < PANES) return pane(t, s);
  // Ondas que saem dos cantos.
  float side = s.x < 0.5 ? 1.0 : -1.0;
  float r = 0.04 + 3.1 * pow(fract(s.x * 2.0), 1.35) + 0.03 * (s.y - 0.5);
  float a = t * PI * 0.5;
  float z = -0.5 + 0.20 * exp(-r * 0.45) * sin(r * 6.5 - uTime * 1.7) + 0.10 * (s.z - 0.5);
  z += step(0.0, side * uWaveSide) * 0.6 * bump(r, uWave * 3.4, 0.32) * exp(-uWave * 1.1);
  return vec3(side * vec2(r * cos(a) - SCREEN.x, SCREEN.y - r * sin(a)), z);
}

// ---------- livro de ofertas: um vale com o preço correndo no fundo ----------
const float RIVER = 0.05, TRADES = 0.064;
const float NEAR_END = 5.6, LENGTH = 13.5, STRETCH = 8.8;

float middlePrice(float along) { return 0.40 * sin(along * 0.9) + 0.20 * sin(along * 2.1 + 1.0); }
float swell(vec2 p) {
  return 0.5 + 0.25 * sin(p.x * 1.7 + 1.3 * sin(p.y * 0.9)) + 0.25 * sin(p.y * 1.3 + 1.7 * sin(p.x * 1.1 + 2.0));
}
float bank(float level, float side, float along) {
  return -1.70 + 2.7 * pow(level, 0.60) + 1.05 * swell(vec2(level * 5.0 + side * 3.0, along * 0.8)) * smoothstep(0.0, 0.25, level);
}

// Cada negócio acende por um instante e se recolhe para dentro do rio.
float tradeFlash(vec4 s) { return smoothstep(0.72, 1.0, sin(uTime * 1.1 + s.y * 97.0)); }

vec3 valley(float t, vec4 s) {
  float side = s.x < 0.5 ? -1.0 : 1.0;
  float level = abs(s.x * 2.0 - 1.0);
  float flow = uTime * 0.14;
  if (s.w < RIVER) {
    float along = t * STRETCH + flow;
    return vec3(middlePrice(along) + (s.x - 0.5) * 0.17, -1.72 + 0.05 * sin(along * 3.0 + s.y * 6.0), NEAR_END - t * LENGTH);
  }
  if (s.w < TRADES) {
    // Um negócio: o fio salta da compra para a venda.
    float place_ = 0.10 + 0.55 * s.y;
    float reach = (0.16 + 0.70 * s.z) * tradeFlash(s);
    float x = mix(-reach, reach, t);
    float along = place_ * STRETCH + flow;
    float ground = mix(bank(reach / 3.9, -1.0, along), bank(reach / 3.9, 1.0, along), t);
    return vec3(middlePrice(along) + x, ground + 0.95 * reach * sin(t * PI), NEAR_END - place_ * LENGTH);
  }
  // Degraus: cada patamar é um preço.
  float steps = level * 24.0;
  float terrace = (floor(steps) + smoothstep(0.80, 1.0, fract(steps))) / 24.0;
  float along = t * STRETCH + flow;
  return vec3(middlePrice(along) + side * (0.10 + level * 3.9), bank(terrace, side, along) - 0.03 * s.y, NEAR_END - t * LENGTH);
}

// ---------- mil futuros: um leque de caminhos ----------
const float GUIDES = 0.07;

// Quantil da normal (aproximação de Tukey): põe os caminhos em ordem pelo valor final.
float probit(float p) { p = clamp(p, 0.003, 0.997); return 4.91 * (pow(p, 0.14) - pow(1.0 - p, 0.14)); }

vec3 fan(float t, vec4 s) {
  float w;
  float z = (s.z - 0.5) * 2.4 * t;
  if (s.w < GUIDES) {
    // Três guias: 5%, meio e 95% dos casos.
    w = (floor(s.x * 3.0) - 1.0) * 1.645 * sqrt(t) + 0.035 * (s.y - 0.5);
    z = 0.05 * (s.z - 0.5) + 1.30 * t;
  } else {
    // Ponte browniana até o valor final do fio.
    w = probit(s.x) * t;
    for (int k = 1; k <= 6; k++) {
      float f = float(k) * PI;
      w += gauss(s.y * 91.0 + s.z * 37.0 + float(k) * 13.0) * 1.414 * sin(f * t) / f;
    }
    w += 0.035 * t * sin(uTime * 0.7 + s.y * TAU);
  }
  return vec3(-3.7 + 7.6 * t, -0.50 + 0.75 * t + w * 1.02, z);
}
`;

/** A ordem das formas é a ordem das seções da página. */
export const STAGE = { eye: 0, basket: 1, valley: 2, dice: 3, fan: 4, monitor: 5, end: 6 } as const;

/** Em tela larga estas formas vão para a direita e deixam espaço para o texto. `narrow` é a escala em tela de pé. */
export const ASIDE = {
  basket: { narrow: 1.5, scale: 1.12, x: 1.78, y: 0.2 },
  dice: { narrow: 1.45, scale: 1, x: 1.75, y: 0 },
  fan: { narrow: 1, scale: 0.84, x: 1.42, y: 0.55 },
  monitor: { narrow: 1, scale: 0.8, x: 1.55, y: 0.5 },
};
const aside = (shape: string, { narrow, scale, x, y }: (typeof ASIDE)[keyof typeof ASIDE]) =>
  `uFar + uFit * (uTurn * ${shape} * mix(${float(narrow)}, ${float(scale)}, uWide) + vec3(${float(x)}, ${float(y)}, 0.0) * uWide)`;

/** Onde cada forma fica no mundo. */
const places = [
  'uGaze * iris(t, s)',
  aside('basket(t, s)', ASIDE.basket),
  'uFar + uTurn * (uFit * valley(t, s))',
  aside('dice(t, s)', ASIDE.dice),
  aside('fan(t, s)', ASIDE.fan),
  aside('monitor(t, s)', ASIDE.monitor),
  'uFar + uGaze * iris(t, s)',
];
export const TRANSITIONS = places.length - 1;

/**
 * Código da troca entre uma forma e a seguinte. Cada troca vira um programa próprio, só com as
 * duas formas que usa: com todas juntas a compilação levava dezenas de segundos no Windows.
 */
export const transition = (from: number) => /* glsl */ `
// A mudança corre ao redor do olho, com pouco sorteio, para a frente da onda ser visível.
float progress(vec4 s) {
  float delay = 0.80 * (0.5 - 0.5 * cos(TAU * s.x)) + 0.20 * s.y;
  float m = clamp(uMix * 1.6 - delay * 0.6, 0.0, 1.0);
  return m * m * (3.0 - 2.0 * m);
}

vec3 thread(float t, vec4 s, float m) {
  vec3 before = vec3(0.0), after = vec3(0.0);
  heft = 1.0;
  if (m < 1.0) before = ${places[from]};
  float heftBefore = heft;
  heft = 1.0;
  if (m > 0.0) after = ${places[from + 1]};
  heft = mix(heftBefore, heft, m);
  vec3 p = mix(before, after, m);
  // No meio do caminho os fios giram e abrem, em vez de cruzar em linha reta.
  float arc = sin(PI * m);
  p.xy = spin(p.xy, uSwirl * arc);
  p.z += 0.5 * arc * sin(s.x * TAU * 2.0 + t * 3.0);
  return p;
}
`;

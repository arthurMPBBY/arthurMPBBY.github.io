/**
 * Um só conjunto de fios desenha a página inteira.
 * Cada função de forma diz onde fica o ponto `t` (0 a 1) de um fio com sementes `s`.
 */
export const threadVertex = /* glsl */ `
precision highp float;

uniform float uTime, uPupil, uMix, uFit, uWide, uPulse, uPixel, uDim, uLight, uPush;
uniform int uFrom, uTo;
uniform mat3 uGaze;
uniform vec3 uPointer, uLamp, uFarOrigin;

attribute vec4 aSeed;

varying vec3 vColor;
varying float vSide;
varying float vGloss;

const float PI = 3.14159265;
const float RADIUS = 2.4;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float gauss(float n) { return (hash(n) + hash(n + 1.7) + hash(n + 3.1) + hash(n + 5.3) - 2.0) * 1.73; }

bool isTunnel(vec4 s) { return s.w < 0.12; }
bool isUpper(vec4 s) { return s.w > 0.55; }

// ---------- 0: a íris ----------
vec3 iris(float t, vec4 s) {
  float a0 = s.x * 2.0 * PI;
  float inner = uPupil * RADIUS;

  if (isTunnel(s)) {
    // Fios que somem para dentro da pupila e dão fundo a ela.
    float back = pow(1.0 - t, 1.4);
    float r = inner * (1.02 + 0.25 * back * (s.y - 0.4));
    float a = a0 + back * 0.9 * (s.z - 0.5);
    return vec3(cos(a) * r, sin(a) * r, -0.18 - back * 7.5);
  }

  bool upper = isUpper(s);
  float start = upper ? 0.02 + 0.16 * s.y : 0.0;
  float u = start + (1.0 - start) * t;
  float r = mix(inner, RADIUS * (0.985 + 0.03 * s.z), u);

  // Feixes: fios vizinhos se juntam perto do colarete e se abrem de novo, deixando buracos.
  float bundles = upper ? 46.0 : 90.0;
  float cell = s.x * bundles;
  float center = (floor(cell) + 0.5 + 0.35 * (hash(floor(cell)) - 0.5)) / bundles * 2.0 * PI;
  float gather = upper
    ? 0.82 * exp(-pow((u - 0.34) / 0.12, 2.0)) + 0.6 * exp(-pow((u - 0.72) / 0.14, 2.0)) * step(0.4, hash(floor(cell) + 9.0))
    : 0.35 * exp(-pow((u - 0.5) / 0.25, 2.0));
  float a = mix(a0, center, gather);

  // Ondulação comum aos vizinhos. Quanto mais a pupila abre, mais o fio sobra e enruga.
  float slack = 0.5 + 1.7 * uPupil;
  float calm = smoothstep(0.0, 0.18, u);
  a += calm * slack * (0.030 * sin(a0 * 7.0 + u * 9.0 + uTime * 0.17)
                     + 0.017 * sin(a0 * 19.0 - u * 15.0 - uTime * 0.23)
                     + 0.011 * (s.z - 0.5) * sin(u * 34.0 + s.y * 40.0));

  // Relevo: a borda da pupila mergulha, o colarete sobe, o limbo desce.
  float z = 0.42 * exp(-pow((u - 0.32) / 0.17, 2.0)) + 0.18 * sin(u * PI);
  z -= 0.55 * pow(1.0 - smoothstep(0.0, 0.2, u), 2.0);
  z -= 0.5 * smoothstep(0.82, 1.0, u);
  z += upper ? 0.05 + 0.20 * s.y : -0.12 - 0.32 * s.y;
  z += 0.05 * sin(a0 * 5.0 + u * 6.0);

  // Onda de choque que sai do clique.
  float wave = uPulse * 1.7;
  z += 0.32 * exp(-pow((u - wave) / 0.08, 2.0)) * exp(-uPulse * 2.2);
  return vec3(cos(a) * r, sin(a) * r, z);
}

// ---------- 1: YAHCW, os dois cantos ativos e as janelas ----------
vec2 onBox(float t, vec2 h) {
  float p = fract(t) * 4.0;
  float f = fract(p);
  if (p < 1.0) return vec2(mix(-h.x, h.x, f), h.y);
  if (p < 2.0) return vec2(h.x, mix(h.y, -h.y, f));
  if (p < 3.0) return vec2(mix(h.x, -h.x, f), -h.y);
  return vec2(-h.x, mix(-h.y, h.y, f));
}

vec3 corners(float t, vec4 s) {
  vec2 h = vec2(3.6, 2.15);
  if (s.y < 0.3) {
    float k = floor(s.z * 5.0);
    float layer = s.w - 0.5;
    if (k < 1.0) return vec3(onBox(t, h + layer * 0.03), layer * 0.5);
    vec2 c = vec2(k < 2.0 ? -1.15 : k < 3.0 ? 0.75 : k < 4.0 ? -0.35 : 1.7,
                  k < 2.0 ? 0.35 : k < 3.0 ? 0.65 : k < 4.0 ? -0.75 : -0.55);
    vec2 size = k < 2.0 ? vec2(0.95, 0.6) : k < 3.0 ? vec2(0.7, 0.5) : k < 4.0 ? vec2(0.85, 0.42) : vec2(0.75, 0.5);
    float z = 0.35 * k + layer * 0.16 + 0.08 * sin(uTime * 0.6 + k * 1.9);
    return vec3(c + onBox(t, size + layer * 0.03), z);
  }
  float side = s.x < 0.5 ? 1.0 : -1.0;
  float r = 0.06 + 3.0 * pow(s.z, 1.5);
  float a = t * PI * 0.5;
  float ripple = sin(r * 7.0 - uTime * 1.8);
  vec2 p = vec2(-h.x + r * cos(a), h.y - r * sin(a));
  float z = -0.4 + 0.3 * ripple * exp(-r * 0.5) + 0.12 * (s.w - 0.5);
  return vec3(p * side, z);
}

// ---------- 2: livro de ofertas, um vale com o preço correndo no fundo ----------
float middlePrice(float t) {
  float x = t * 6.0 + uTime * 0.12;
  return 0.42 * sin(x * 0.9) + 0.22 * sin(x * 2.1 + 1.0);
}

vec3 valley(float t, vec4 s) {
  float side = s.x < 0.5 ? -1.0 : 1.0;
  float level = floor(pow(s.y, 0.8) * 26.0) / 26.0;
  float away = 0.10 + level * 3.9 + s.z * 0.15;
  float along = t * 6.0 + uTime * 0.12;
  float volume = 0.5 + 0.5 * sin(level * 8.0 + side * 1.4 + along * 0.9) * sin(level * 3.0 - along * 1.7 + side);
  float y = -1.5 + 2.2 * pow(level, 0.65) + 0.95 * volume * smoothstep(0.0, 0.3, level);
  return vec3(middlePrice(t) + side * away, y, 2.6 - t * 9.0);
}

// ---------- 3: mil futuros, movimento browniano pela série de Karhunen-Loève ----------
float endValue(vec4 s) {
  float w = 0.0;
  for (int k = 1; k <= 7; k++) {
    float f = (float(k) - 0.5) * PI;
    w += gauss(s.x * 71.0 + float(k) * 13.0) * 1.414 * sin(f) / f;
  }
  return w;
}

vec3 fan(float t, vec4 s) {
  float w = 0.0;
  for (int k = 1; k <= 7; k++) {
    float f = (float(k) - 0.5) * PI;
    w += gauss(s.x * 71.0 + float(k) * 13.0) * 1.414 * sin(f * t) / f;
  }
  w += 0.035 * sin(uTime * 0.7 + s.y * 6.28) * t;
  return vec3(-3.7 + 7.6 * t, -0.55 + 0.75 * t + w * 1.05, (s.z - 0.5) * 2.4 * t);
}

vec3 place(int k, float t, vec4 s) {
  if (k == 0) return uGaze * iris(t, s);
  if (k == 4) return uFarOrigin + uGaze * iris(t, s);
  // Em tela larga o monitor vai para a direita e deixa espaço para o texto.
  vec3 p = k == 1 ? corners(t, s) * mix(1.0, 0.80, uWide) + vec3(1.45, 0.55, 0.0) * uWide : k == 2 ? valley(t, s) : fan(t, s);
  return uFarOrigin + p * uFit;
}

vec3 paint(int k, float t, vec4 s) {
  if (k == 0 || k == 4) {
    if (isTunnel(s)) return vec3(0.42, 0.23, 0.11) * pow(t, 2.6) * (0.55 - 0.4 * smoothstep(0.8, 1.0, t));
    bool upper = isUpper(s);
    float u = t + 0.05 * sin(s.x * 88.0) + 0.05 * (s.z - 0.5);
    vec3 copper = vec3(0.90, 0.46, 0.15);
    vec3 straw = vec3(0.80, 0.70, 0.40);
    vec3 sea = vec3(0.20, 0.49, 0.50);
    vec3 night = vec3(0.05, 0.11, 0.19);
    vec3 c = mix(copper, straw, smoothstep(0.10, 0.36, u));
    c = mix(c, sea, smoothstep(0.30, 0.58, u));
    c = mix(c, night, smoothstep(0.74, 0.98, u));
    c *= 0.62 + 0.75 * s.y;
    if (upper) c = mix(c, vec3(0.83, 0.90, 0.84), 0.30 * step(0.7, s.z) * (1.0 - smoothstep(0.7, 0.95, u)));
    else c *= 0.42;
    c *= smoothstep(0.0, 0.10, t) * 0.9 + 0.1;
    float ring = exp(-pow((t - uPulse * 1.7) / 0.10, 2.0)) * exp(-uPulse * 2.0);
    return c * (1.0 + 2.2 * ring);
  }
  if (k == 1) {
    if (s.y < 0.3) return vec3(0.62, 0.74, 0.74) * (0.45 + 0.5 * s.w);
    float r = pow(s.z, 1.5);
    vec3 c = mix(vec3(1.0, 0.62, 0.27), vec3(0.12, 0.33, 0.37), smoothstep(0.0, 0.55, r));
    return c * (0.6 + 0.9 * s.w) * (1.0 - 0.6 * r);
  }
  if (k == 2) {
    float level = pow(s.y, 0.8);
    vec3 c = s.x < 0.5 ? vec3(0.22, 0.68, 0.60) : vec3(0.92, 0.40, 0.27);
    c = mix(vec3(1.0, 0.86, 0.62), c, smoothstep(0.0, 0.10, level));
    return c * (0.65 + 0.75 * s.w) * (1.0 - 0.45 * level) * (1.0 - smoothstep(0.55, 1.0, t));
  }
  float w = endValue(s);
  vec3 c = mix(vec3(0.86, 0.36, 0.27), vec3(0.95, 0.78, 0.45), smoothstep(-1.5, -0.1, w));
  c = mix(c, vec3(0.27, 0.68, 0.66), smoothstep(0.1, 1.5, w));
  return c * (0.22 + 0.7 * s.w);
}

vec3 thread(float t, float m) {
  if (m <= 0.0) return place(uFrom, t, aSeed);
  if (m >= 1.0) return place(uTo, t, aSeed);
  return mix(place(uFrom, t, aSeed), place(uTo, t, aSeed), m);
}

void main() {
  float t = position.x;
  // Cada fio parte num momento diferente, então a troca de forma corre como uma onda.
  float m = clamp(uMix * 1.7 - aSeed.y * 0.7, 0.0, 1.0);
  m = m * m * (3.0 - 2.0 * m);

  float step_ = 0.012;
  vec3 p = thread(t, m);
  vec3 q = thread(t < 0.98 ? t + step_ : t - step_, m);
  vec3 tangent = normalize((t < 0.98 ? q - p : p - q) + 1e-6);

  // O cursor abre os fios como um dedo.
  vec3 d = p - uPointer;
  float near = exp(-dot(d.xy, d.xy) * 5.0) * exp(-d.z * d.z * 0.35) * uPush;
  p.xy += normalize(d.xy + 1e-4) * near * 0.16;
  p.z += near * (0.22 + 0.05 * sin(uTime * 22.0 + aSeed.x * 400.0));

  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec3 tv = normalize(mat3(viewMatrix) * tangent);
  vec3 view = normalize(-mv.xyz);
  vec3 across = normalize(cross(tv, view) + 1e-6);

  float width = mix(0.0036, 0.0095, aSeed.z * aSeed.z) * (0.55 + 0.45 * sin(PI * clamp(t, 0.02, 0.98)));
  float smallest = uPixel * max(-mv.z, 0.0) * 0.55;
  float shown = max(width, smallest);
  mv.xyz += across * position.y * shown;

  // Brilho de fio (Kajiya-Kay): a luz corre pelo comprimento, como em seda.
  vec3 toLamp = uLamp - p;
  float lampDistance = dot(toLamp, toLamp);
  vec3 l = normalize(mat3(viewMatrix) * toLamp);
  float tl = dot(tv, l);
  float th = dot(tv, normalize(l + view));
  float diffuse = sqrt(max(0.0, 1.0 - tl * tl));
  float gloss = pow(sqrt(max(0.0, 1.0 - th * th)), 70.0);
  float reach = uLight / (1.0 + 0.16 * lampDistance);

  vec3 base = mix(paint(uFrom, t, aSeed), paint(uTo, t, aSeed), m);
  float thin = mix(1.0, clamp(width / shown, 0.0, 1.0), 0.65);
  float fog = smoothstep(17.0, 6.0, -mv.z);
  float veil = smoothstep(0.15, 1.1, -mv.z);
  vColor = base * (0.28 + 1.25 * diffuse * reach + 0.8 * near) * thin * fog * veil * uDim;
  vGloss = gloss * reach * 0.55 * thin * fog * veil * uDim * smoothstep(0.02, 0.3, dot(base, vec3(0.5)));
  vSide = position.y;
  gl_Position = projectionMatrix * mv;
}
`;

export const threadFragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vSide;
varying float vGloss;

void main() {
  float round_ = sqrt(max(0.0, 1.0 - vSide * vSide));
  vec3 c = vColor * (0.35 + 0.8 * round_) + (vColor * 1.4 + vec3(0.30, 0.31, 0.29)) * vGloss * round_;
  c = c / (1.0 + max(c.r, max(c.g, c.b)) * 0.35);
  // Nunca mais escuro que o fundo, senão o fio apagado vira silhueta.
  gl_FragColor = vec4(max(pow(c, vec3(0.80)), vec3(6.0, 8.0, 10.0) / 255.0), 1.0);
}
`;

export const corneaVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

export const corneaFragment = /* glsl */ `
precision highp float;
uniform vec3 uLampDir;
uniform float uAlpha;
varying vec3 vNormal;
varying vec3 vView;

float pane(vec2 p, vec2 size) {
  vec2 d = smoothstep(size, size - 0.035, abs(p));
  return d.x * d.y;
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 r = reflect(-normalize(vView), n);
  // Reflexo de janela dividida em quatro vidros.
  vec3 x = normalize(cross(vec3(0.12, 1.0, 0.0), uLampDir));
  vec3 y = cross(uLampDir, x);
  vec2 p = vec2(dot(r, x), dot(r, y));
  float front = step(0.0, dot(r, uLampDir));
  vec2 q = abs(p) - vec2(0.105, 0.15);
  float window = pane(q, vec2(0.092, 0.137)) * front;
  float soft = exp(-dot(p, p) * 5.0) * front;
  float rim = pow(1.0 - max(0.0, dot(n, normalize(vView))), 3.0);
  vec3 c = vec3(0.93, 0.97, 1.0) * window * 0.50 + vec3(0.45, 0.58, 0.62) * soft * 0.07 + vec3(0.25, 0.42, 0.50) * rim * 0.20;
  gl_FragColor = vec4(c * uAlpha, 1.0);
}
`;

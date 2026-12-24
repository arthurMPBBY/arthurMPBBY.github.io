import { ConstantAlphaFactor, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, Vector2, Vector3, type Texture } from 'three';

const vertexShader = /* glsl */ `
varying vec3 vNormal, vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uLampDir;
uniform vec2 uCursor;
uniform float uAlpha, uAspect, uPageLight, uPageSize;
uniform sampler2D uEcho, uPage;
varying vec3 vNormal, vView;

float panel(vec2 p, vec2 size, float soft) {
  vec2 d = smoothstep(size, size - soft, abs(p));
  return d.x * d.y;
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 view = normalize(vView);
  vec3 r = reflect(-view, n);
  vec3 c = vec3(0.0);
  float crisp = 0.0;

  // Janela dividida em quatro vidros, com o céu mais claro em cima.
  vec3 x = normalize(cross(vec3(0.10, 1.0, 0.0), uLampDir));
  vec3 y = cross(uLampDir, x);
  float front = dot(r, uLampDir);
  if (front > 0.05) {
    vec2 p = vec2(dot(r, x), dot(r, y)) / front;
    float glass = panel(abs(p) - vec2(0.125, 0.175), vec2(0.112, 0.162), 0.022);
    c += vec3(0.80, 0.91, 1.0) * glass * mix(0.30, 1.15, smoothstep(-0.36, 0.36, p.y + 0.25 * p.x)) * 0.62;
    crisp = max(crisp, glass);
    c += vec3(0.40, 0.55, 0.66) * exp(-dot(p, p) * 5.0) * 0.030;
  }

  // Uma luminária quente embaixo, fora de quadro.
  vec3 low = normalize(vec3(0.62, -0.66, 0.42));
  c += vec3(1.0, 0.52, 0.22) * pow(max(0.0, dot(r, low)), 60.0) * 0.16;

  // O olho está diante desta página: ela aparece espelhada nele, com o cursor de quem visita.
  if (r.z > 0.1) {
    vec2 q = r.xy / r.z / vec2(uPageSize * uAspect, uPageSize);
    float inside = panel(q, vec2(1.0), 0.05);
    vec2 uv = vec2(0.5 - 0.5 * q.x, 0.5 + 0.5 * q.y);
    vec3 page = texture2D(uEcho, uv).rgb * 0.8 + vec3(0.85, 0.92, 0.95) * texture2D(uPage, uv).r * 0.8 + vec3(0.020, 0.030, 0.036);
    vec2 toCursor = (uv - uCursor) * vec2(uAspect, 1.0);
    page += vec3(1.0, 0.85, 0.65) * exp(-dot(toCursor, toCursor) * 900.0) * 1.6;
    c += page * inside * uPageLight * 0.7;
    crisp = max(crisp, inside * uPageLight);
  }

  // De frente, o arredondamento passa de 1 por um fio, e potência de número negativo não existe.
  float rim = pow(clamp(1.0 - dot(n, view), 0.0, 1.0), 3.5);
  c += vec3(0.12, 0.24, 0.32) * rim * 0.16;
  // O reflexo fica nítido mesmo quando o fundo atrás dele está fora de foco.
  gl_FragColor = vec4(c * uAlpha, 0.9 * crisp * uAlpha);
}
`;

export const createCorneaUniforms = (page: Texture) => ({
  uLampDir: { value: new Vector3(0, 0, 1) },
  uCursor: { value: new Vector2(-1, -1) },
  uAlpha: { value: 1 },
  uAspect: { value: 1.6 },
  uPageLight: { value: 1 },
  /** Tamanho da página refletida. */
  uPageSize: { value: 0.17 },
  uEcho: { value: null as Texture | null },
  uPage: { value: page },
});

/** A lente transparente do olho. Só soma reflexos ao que está atrás. */
export function createCornea(uniforms: ReturnType<typeof createCorneaUniforms>): Mesh<SphereGeometry, ShaderMaterial> {
  const cap = new SphereGeometry(2.95, 64, 32, 0, Math.PI * 2, 0, 0.94).rotateX(Math.PI / 2);
  return new Mesh(
    cap,
    new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      // Soma a cor. O alfa da cena guarda o foco, e 0,5 é "em foco": o reflexo puxa para lá.
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      blendSrcAlpha: ConstantAlphaFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      blendAlpha: 0.5,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }),
  );
}

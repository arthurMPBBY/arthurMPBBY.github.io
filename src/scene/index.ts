import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { createCornea, createCorneaUniforms } from './cornea.ts';
import { Director, FOV, type Pointer } from './director.ts';
import { clamp, smooth } from './math.ts';
import { PageMirror } from './mirror.ts';
import { createShadowTarget, Post } from './post.ts';
import { Ripple } from './ripple.ts';
import { TRANSITIONS } from './shapes.glsl.ts';
import { createThreads, createUniforms } from './threads.ts';

/** Em monitor rápido não vale a pena desenhar todos os quadros: 240 Hz vira 60, 144 Hz vira 72. */
const MIN_FRAME_MS = 12.8;
const GROUND: [number, number, number] = [6 / 255, 8 / 255, 10 / 255];
/**
 * Do mais bonito ao mais leve. Se a máquina não acompanha, desce um degrau.
 * Fios finos pontilham em tela pequena, então a cena é desenhada maior que a tela (detail) e
 * reduzida depois, até o teto de pixels do degrau.
 */
const QUALITY = [
  { pixels: 3.7e6, detail: 1.5, threads: 1, taps: 44 },
  { pixels: 2.2e6, detail: 1.25, threads: 1, taps: 30 },
  { pixels: 1.3e6, detail: 1, threads: 0.75, taps: 22 },
  { pixels: 0.7e6, detail: 1, threads: 0.5, taps: 14 },
];

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  /** Uma por forma, na ordem da página. */
  sections: HTMLElement[];
  /** Blocos que ficam na frente da cena. */
  covers: HTMLElement[];
  /** Títulos que o olho reflete. */
  titles: HTMLElement[];
  motion: boolean;
  /** A máquina não dá conta nem do degrau mais leve. */
  onTooSlow(): void;
}

export interface SceneHandle {
  setMotion(on: boolean): void;
}

/**
 * Degrau de partida pelo nome da placa. Vídeo integrado começa leve, para a primeira impressão
 * não ser um engasgo; placa dedicada começa no máximo.
 */
function firstLevel(renderer: WebGLRenderer, small: boolean): number {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (small || /mali|adreno|powervr/i.test(name)) return 2;
  if (/geforce|nvidia|rtx|radeon (rx|pro)|\barc\b/i.test(name)) return 0;
  return /intel|radeon|vega/i.test(name) ? 2 : 1;
}

export async function startScene({ canvas, sections, covers, titles, ...options }: SceneOptions): Promise<SceneHandle> {
  const renderer = new WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.autoClear = false;
  // Alfa 1 quer dizer "longe do foco" para o passe da lente.
  renderer.setClearColor(0x000000, 1);

  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const total = small ? 6900 : 9000;
  const uniforms = createUniforms();
  const threads = createThreads(total, small ? 48 : 68, uniforms);
  const ripple = new Ripple();
  const mirror = new PageMirror(titles);
  const post = new Post(renderer, GROUND);
  const shadow = createShadowTarget(1024);
  uniforms.uShadowMap.value = shadow.depthTexture;
  uniforms.uRipple.value = ripple.texture;

  const corneaUniforms = createCorneaUniforms(mirror.texture);
  corneaUniforms.uEcho.value = post.echoTarget.texture;
  const cornea = createCornea(corneaUniforms);
  const scene = new Scene().add(threads.ribbons, cornea);
  const shadowScene = new Scene().add(threads.wires);
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 60);
  const director = new Director(camera, uniforms, cornea, corneaUniforms, ripple);
  const pointer: Pointer = { x: 0.2, y: 0.1, seen: false, down: false, lastMove: -9999, overLink: false };

  let motion = options.motion;
  let width = 0;
  let height = 0;
  let level = firstLevel(renderer, small);
  let frame = 0;
  let last = 0;
  let slowFrames = 0;
  let timedFrames = 0;
  let timed = 0;
  let stale = true;

  function resize() {
    width = window.innerWidth;
    // No celular a barra do navegador muda innerHeight; a altura do canvas não muda.
    height = canvas.clientHeight || window.innerHeight;
    const quality = QUALITY[level]!;
    const density = Math.min(Math.max(window.devicePixelRatio, quality.detail), Math.sqrt(quality.pixels / (width * height)));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, density));
    renderer.setSize(width, height, false);
    threads.setCount(Math.round(total * quality.threads));
    post.taps = quality.taps;
    post.resize(Math.round(width * density), Math.round(height * density));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    director.resize(height * density);
    stale = true;
    wake();
  }

  function readStage(): number {
    const first = sections[1]!;
    let stage = clamp(1 - first.getBoundingClientRect().top / first.offsetTop);
    for (const section of sections.slice(2)) stage += clamp(1 - section.getBoundingClientRect().top / height);
    return stage;
  }

  /** Fração da tela coberta por uma demonstração. */
  function readCover(): number {
    return covers.reduce((most, cover) => {
      const box = cover.getBoundingClientRect();
      return Math.max(most, (Math.min(box.bottom, height) - Math.max(box.top, 0)) / height);
    }, 0);
  }

  function wake() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const elapsed = now - last;
    if (elapsed < MIN_FRAME_MS) {
      wake();
      return;
    }
    last = now;
    const covered = readCover();
    const stage = readStage();
    // Atrás de uma demonstração o último quadro, já desfocado, fica parado: custo zero.
    const resting = covered > 0.995 && director.look.veil > 0.99 && Math.abs(director.stage - stage) < 0.01 && !stale;
    if (!resting) {
      director.update({ now, dt: Math.min(elapsed / 1000, 0.05), real: Math.min(elapsed / 1000, 1), motion, stage, veil: smooth(0.1, 0.72, covered) }, pointer);
      draw();
      // Parada, a cena só desenha uma vez, e o olho reflete o quadro anterior: o segundo acerta o reflexo.
      if (!motion) draw();
      stale = false;
      if (motion) adapt(elapsed);
    }
    if (motion) wake();
  }

  function draw() {
    threads.show(director.transition);
    if (cornea.visible) mirror.update(width, height);
    renderer.setRenderTarget(shadow);
    renderer.clear(true, true, false);
    renderer.render(shadowScene, camera);
    renderer.setRenderTarget(post.scene);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    post.render(renderer, director.look);
  }

  function adapt(elapsed: number) {
    // Aba sem foco pode ser desacelerada pelo navegador; isso não diz nada sobre a máquina.
    if (elapsed > 250 || !document.hasFocus()) return;
    timedFrames++;
    timed += elapsed;
    if (elapsed > 24) slowFrames++;
    if (timedFrames < 30) return;
    const lightest = QUALITY.length - 1;
    if (slowFrames > 15) {
      const mean = timed / timedFrames;
      if (level < lightest) {
        level = Math.min(lightest, level + (mean > 55 ? 2 : 1));
        resize();
      } else if (mean > 60) {
        options.onTooSlow();
      }
    }
    timedFrames = 0;
    slowFrames = 0;
    timed = 0;
  }

  function onMove(event: PointerEvent) {
    pointer.x = (event.clientX / width) * 2 - 1;
    pointer.y = 1 - (event.clientY / height) * 2;
    pointer.seen = true;
    pointer.lastMove = performance.now();
  }
  function onDown(event: PointerEvent) {
    onMove(event);
    if ((event.target as Element).closest('a, button, input, [data-demo]')) return;
    pointer.down = true;
    if (motion) director.drop(pointer, performance.now());
  }
  const onUp = () => {
    pointer.down = false;
  };
  const onScroll = () => {
    if (!motion) stale = true;
    wake();
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onUp);
  window.addEventListener('pointerover', (event) => {
    pointer.overLink = event.pointerType === 'mouse' && !!(event.target as Element).closest('a, button');
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
  });
  canvas.addEventListener('webglcontextrestored', resize);

  // Compilar em segundo plano evita travar a página no carregamento.
  const prepare = (transition: number) => {
    threads.show(transition);
    renderer.setRenderTarget(shadow);
    const shadowReady = renderer.compileAsync(shadowScene, camera);
    renderer.setRenderTarget(post.scene);
    const sceneReady = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    return Promise.all([shadowReady, sceneReady]);
  };
  director.stage = readStage();
  const first = Math.min(Math.floor(director.stage), TRANSITIONS - 1);
  await prepare(first);
  resize();
  for (let i = 0; i < TRANSITIONS; i++) if (i !== first) void prepare(i);

  if (import.meta.env.DEV) {
    // Só no desenvolvimento: desenha um instante qualquer, para comparar quadros.
    Object.assign(window, {
      __scene: {
        still(shot: { stage: number; veil?: number; x?: number; y?: number; seen?: boolean; down?: boolean; steps?: number; time?: number }) {
          cancelAnimationFrame(frame);
          frame = -1;
          Object.assign(pointer, { x: shot.x ?? 0.2, y: shot.y ?? 0.1, seen: shot.seen ?? true, down: shot.down ?? false });
          if (shot.time !== undefined) uniforms.uTime.value = shot.time;
          for (let i = 0; i < (shot.steps ?? 150); i++) {
            const now = performance.now();
            pointer.lastMove = now;
            director.update({ now, dt: 1 / 60, real: 1 / 60, motion, stage: shot.stage, veil: shot.veil ?? 0 }, pointer);
          }
          draw();
          draw();
        },
        /** Tempo de placa de vídeo por quadro, em milissegundos. */
        async measure(frames = 40, part = 'all') {
          const parts: Record<string, () => void> = {
            all: draw,
            shadow: () => { renderer.setRenderTarget(shadow); renderer.clear(true, true, false); renderer.render(shadowScene, camera); },
            scene: () => { renderer.setRenderTarget(post.scene); renderer.clear(true, true, false); renderer.render(scene, camera); },
            post: () => post.render(renderer, director.look),
          };
          const gl = renderer.getContext() as WebGL2RenderingContext;
          const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
          if (!timer) return null;
          const query = gl.createQuery()!;
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          for (let i = 0; i < frames; i++) parts[part]!();
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) await new Promise((done) => setTimeout(done, 5));
          return gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 / frames;
        },
        /** Quantos valores do último quadro não são números. */
        broken(): number {
          const { width: w, height: h } = post.echoTarget;
          const pixels = new Uint16Array(w * h * 4);
          renderer.readRenderTargetPixels(post.echoTarget, 0, 0, w, h, pixels);
          return pixels.reduce((count, bits) => count + ((bits & 0x7c00) === 0x7c00 ? 1 : 0), 0);
        },
        setLevel(value: number) {
          level = value;
          resize();
        },
      },
    });
  }

  return {
    setMotion(on) {
      motion = on;
      stale = true;
      wake();
    },
  };
}

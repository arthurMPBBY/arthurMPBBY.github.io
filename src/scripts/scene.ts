import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix3,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { createRandom } from '../lib/random.ts';
import { corneaFragment, corneaVertex, threadFragment, threadVertex } from './threads.glsl.ts';

const FAR = -9;
const FOV = 38;
/** Em monitor de 180 Hz não vale a pena desenhar todos os quadros. */
const MIN_FRAME_MS = 1000 / 75;
const PUPIL_REST = 0.3;
const PUPIL_LIT = 0.14;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Aproximação que não depende da taxa de quadros. */
const follow = (current: number, target: number, rate: number, dt: number) => mix(current, target, 1 - Math.exp(-rate * dt));

export interface SceneHandle {
  setMotion(on: boolean): void;
}

export function startScene(canvas: HTMLCanvasElement, sections: HTMLElement[], covers: HTMLElement[], motionOn: boolean): SceneHandle {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(new Color('#06080a'));
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const threadCount = small ? 4200 : 8500;
  const geometry = createThreads(threadCount, small ? 44 : 64);

  const uniforms = {
    uTime: { value: 0 },
    uPupil: { value: PUPIL_REST },
    uMix: { value: 0 },
    uFrom: { value: 0 },
    uTo: { value: 1 },
    uFit: { value: 1 },
    uWide: { value: 1 },
    uPulse: { value: 9 },
    uPixel: { value: 0.001 },
    uDim: { value: 1 },
    uLight: { value: 1 },
    uPush: { value: 0 },
    uGaze: { value: new Matrix3() },
    uPointer: { value: new Vector3(99, 99, 0) },
    uLamp: { value: new Vector3() },
    uFarOrigin: { value: new Vector3(0, 0, FAR) },
  };
  const threads = new Mesh(geometry, new ShaderMaterial({ vertexShader: threadVertex, fragmentShader: threadFragment, uniforms, side: 2 }));
  threads.frustumCulled = false;

  const corneaUniforms = { uLampDir: { value: new Vector3() }, uAlpha: { value: 1 } };
  const cornea = new Mesh(
    new SphereGeometry(2.95, 64, 32, 0, Math.PI * 2, 0, 0.94).rotateX(Math.PI / 2),
    new ShaderMaterial({
      vertexShader: corneaVertex,
      fragmentShader: corneaFragment,
      uniforms: corneaUniforms,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    }),
  );
  const scene = new Scene();
  scene.add(threads, cornea);
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 60);

  let motion = motionOn;
  let width = 0;
  let height = 0;
  let ratio = Math.min(window.devicePixelRatio, small ? 1.75 : 2);
  let frame = 0;
  let last = 0;
  let slowFrames = 0;
  let timedFrames = 0;

  const pointer = { x: 0.25, y: 0.2, seen: false, down: false, lastMove: -9999 };
  const eased = { x: 0.25, y: 0.2, push: 0, light: 1, stage: 0 };
  const pupil = { value: PUPIL_REST, speed: 0 };
  const glance = { x: 0, y: 0, next: 0 };

  function resize() {
    width = window.innerWidth;
    // No celular a barra do navegador muda innerHeight; a altura do canvas não muda.
    height = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const visible = 2 * Math.tan((FOV * Math.PI) / 360);
    uniforms.uPixel.value = visible / (height * ratio);
    uniforms.uWide.value = clamp((camera.aspect - 0.9) / 0.6);
    uniforms.uFit.value = clamp((visible * 9 * camera.aspect) / 8.6, 0.42, 1);
    wake();
  }

  /** 0 é o olho; cada seção seguinte soma 1 enquanto entra na tela. */
  function readStage(): number {
    const first = sections[1]!.getBoundingClientRect().top;
    const start = sections[1]!.offsetTop;
    let stage = clamp(1 - first / start);
    for (let i = 2; i < sections.length; i++) stage += clamp(1 - sections[i]!.getBoundingClientRect().top / height);
    return stage;
  }

  function isCovered(): boolean {
    return covers.some((cover) => {
      const box = cover.getBoundingClientRect();
      return box.top <= 0 && box.bottom >= height;
    });
  }

  function wake() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    const elapsed = now - last;
    if (elapsed < MIN_FRAME_MS - 1.5) {
      wake();
      return;
    }
    last = now;
    const dt = Math.min(elapsed / 1000, 0.05);
    if (!isCovered()) {
      update(dt, now, Math.min(elapsed / 1000, 1));
      renderer.render(scene, camera);
      if (motion) adapt(elapsed);
    }
    if (motion || Math.abs(readStage() - eased.stage) > 0.0005) wake();
  }

  /** Se a máquina não acompanha, baixa a resolução e depois a quantidade de fios. */
  function adapt(elapsed: number) {
    // Aba sem foco pode ser desacelerada pelo navegador; isso não diz nada sobre a máquina.
    if (elapsed > 250 || !document.hasFocus()) return;
    timedFrames++;
    if (elapsed > 24) slowFrames++;
    if (timedFrames < 90) return;
    if (slowFrames > 45) {
      if (ratio > 1) {
        ratio = Math.max(1, ratio - 0.5);
        resize();
      } else if (geometry.instanceCount > 2500) {
        geometry.instanceCount = Math.round(geometry.instanceCount * 0.7);
      }
    }
    timedFrames = 0;
    slowFrames = 0;
  }

  /** `dt` é limitado para a mola não explodir; `real` deixa a rolagem alcançar a página após uma pausa. */
  function update(dt: number, now: number, real: number) {
    if (motion) uniforms.uTime.value += dt;
    eased.stage = motion ? follow(eased.stage, readStage(), 9, real) : readStage();
    const stage = eased.stage;
    const dive = clamp(stage);
    const wide = clamp((camera.aspect - 0.7) / 0.8);

    // Sem cursor por perto, o olho procura sozinho.
    if (motion && now > glance.next) {
      glance.x = (Math.random() - 0.5) * 0.9;
      glance.y = (Math.random() - 0.5) * 0.6;
      glance.next = now + 1400 + Math.random() * 2600;
    }
    const idle = !pointer.seen || now - pointer.lastMove > 5000;
    const targetX = motion ? (idle ? glance.x : pointer.x) : 0.25;
    const targetY = motion ? (idle ? glance.y : pointer.y) : 0.2;
    eased.x = follow(eased.x, targetX, 7, dt);
    eased.y = follow(eased.y, targetY, 7, dt);

    // Mola da pupila: fecha rápido com luz, abre com um pequeno balanço.
    const lit = pointer.down && motion;
    const breath = motion ? 0.012 * Math.sin(now * 0.0011) + 0.006 * Math.sin(now * 0.0031) : 0;
    const goal = mix(lit ? PUPIL_LIT : PUPIL_REST + breath, 0.66, smooth(0.08, 0.5, dive) * (1 - smooth(3.0, 3.6, stage)));
    if (motion) {
      pupil.speed += ((goal - pupil.value) * (lit ? 130 : 48) - pupil.speed * (lit ? 17 : 8.5)) * dt;
      pupil.value = clamp(pupil.value + pupil.speed * dt, 0.09, 0.8);
    } else {
      pupil.value = goal;
    }
    uniforms.uPupil.value = pupil.value;
    eased.light = follow(eased.light, lit ? 2.1 : 1, lit ? 10 : 4, dt);
    uniforms.uLight.value = eased.light * 1.15;
    uniforms.uPulse.value += dt;

    // Forma atual e próxima.
    const index = Math.min(Math.floor(stage), sections.length - 2);
    const local = stage - index;
    uniforms.uFrom.value = index;
    uniforms.uTo.value = index + 1;
    uniforms.uMix.value = index === 0 ? smooth(0.5, 0.96, local) : smooth(0.12, 0.95, local);

    // Câmera: de frente para o olho, por dentro da pupila, e depois diante das formas.
    const side = mix(0, -1.15, wide);
    const lift = mix(-0.55, 0, wide);
    const start = mix(8.2, 5.7, wide);
    const last_ = smooth(3.05, 4, stage);
    camera.position.set(
      side * (1 - smooth(0, 0.42, dive)) - last_ * mix(0, 1.35, wide) + eased.x * 0.22 * smooth(0.7, 1, dive),
      lift * (1 - smooth(0, 0.42, dive)) + eased.y * 0.16 * smooth(0.7, 1, dive) + hump(stage, 2) * 1.5,
      mix(start, 0, smooth(0.02, 0.72, dive)) + last_ * (FAR + mix(8.6, 6.4, wide)),
    );
    camera.rotation.set(-hump(stage, 2) * 0.24, 0, 0);

    const inFinal = stage > 2.5;
    const turn = inFinal ? 0.5 : 0.36;
    const pitch = -eased.y * 0.26 + (inFinal ? 0.1 : 0);
    const yaw = eased.x * turn + (inFinal ? -0.28 * wide : 0);
    const rotation = new Matrix4().makeRotationFromEuler(new Euler(pitch, yaw, 0));
    uniforms.uGaze.value.setFromMatrix4(rotation);

    // Cursor projetado no plano onde está a forma.
    const planeZ = dive < 0.6 ? 0.15 : FAR;
    const distance = Math.max(camera.position.z - planeZ, 0.2);
    const halfHeight = Math.tan((FOV * Math.PI) / 360) * distance;
    uniforms.uPointer.value.set(
      camera.position.x + pointer.x * halfHeight * camera.aspect,
      camera.position.y + pointer.y * halfHeight,
      planeZ,
    );
    eased.push = follow(eased.push, motion && pointer.seen && now - pointer.lastMove < 900 ? 1 : 0, 6, dt);
    uniforms.uPush.value = eased.push;

    const lampX = camera.position.x + (idle ? eased.x : pointer.x) * halfHeight * camera.aspect * 0.9;
    const lampY = camera.position.y + (idle ? eased.y : pointer.y) * halfHeight * 0.9 + 0.7;
    const lamp = uniforms.uLamp.value;
    const lampGoal = new Vector3(lampX, lampY, planeZ + 2.3);
    if (motion && lamp.lengthSq() > 0) lamp.lerp(lampGoal, 1 - Math.exp(-6 * dt));
    else lamp.copy(lampGoal);

    cornea.visible = dive < 0.4 || stage > 3.5;
    corneaUniforms.uAlpha.value = dive < 0.4 ? 1 - smooth(0.04, 0.3, dive) : smooth(3.6, 4, stage);
    const center = new Vector3(0, 0, stage > 3.5 ? FAR : 0);
    cornea.position.copy(new Vector3(0, 0, -1.55).applyMatrix4(rotation).add(center));
    cornea.rotation.setFromRotationMatrix(rotation);
    corneaUniforms.uLampDir.value.set(-0.42 + eased.x * 0.12, 0.62 + eased.y * 0.1, 0.72).normalize();
  }

  /** Vale 1 na etapa pedida e cai a 0 nas vizinhas. */
  function hump(stage: number, at: number) {
    return smooth(at - 1, at, stage) * (1 - smooth(at, at + 1, stage));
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
    uniforms.uPulse.value = 0;
  }
  const onUp = () => {
    pointer.down = false;
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', onUp);
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
  });
  canvas.addEventListener('webglcontextrestored', wake);

  eased.stage = readStage();
  resize();
  return {
    setMotion(on) {
      motion = on;
      wake();
    },
  };
}

function createThreads(count: number, segments: number): InstancedBufferGeometry {
  const base = new BufferGeometry();
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    positions.push(i / segments, -1, 0, i / segments, 1, 0);
    if (i < segments) {
      const at = i * 2;
      indices.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
    }
  }
  base.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setIndex(indices);
  const random = createRandom(20261224);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  return geometry;
}

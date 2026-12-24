import { Euler, Matrix4, OrthographicCamera, Vector3, type Mesh, type PerspectiveCamera } from 'three';
import { CornerDetector } from '../lib/corner.ts';
import type { createCorneaUniforms } from './cornea.ts';
import { clamp, follow, hump, mix, smooth } from './math.ts';
import { Dice } from './dice.ts';
import type { Ripple } from './ripple.ts';
import { ASIDE, STAGE } from './shapes.glsl.ts';
import type { ThreadUniforms } from './threads.ts';

/** Onde ficam todas as formas depois do mergulho na pupila. */
const FAR = -9;
export const FOV = 38;
const HALF_VIEW = Math.tan((FOV * Math.PI) / 360);
const RADIUS = 2.4;
const PUPIL_REST = 0.3;
const PUPIL_LIT = 0.13;
const PUPIL_OPEN = 0.66;
/** Meio monitor da forma do YAHCW, igual a SCREEN em shapes.glsl.ts. */
const SCREEN = { x: 3.6, y: 2.1 };

/** Como a câmera vê cada forma, na ordem de STAGE. */
interface View {
  /** Altura e inclinação da câmera. */
  y: number;
  pitch: number;
  /** Quanto a forma sobe em tela de pé, para o texto caber embaixo dela. */
  lift: number;
  /** Posição da luz em relação à forma. */
  lamp: [x: number, y: number, z: number];
  /** Meia largura coberta pelo mapa de sombra. */
  shadow: number;
  focus: number;
  range: number;
  /** Giro dos fios ao sair desta forma para a próxima. */
  swirl: number;
}
const VIEWS: View[] = [
  { y: 0, pitch: 0, lift: 1.25, lamp: [-2.1, 2.3, 2.5], shadow: 2.8, focus: 5, range: 1.45, swirl: 1.7 },
  { y: 0.75, pitch: -0.07, lift: 0.95, lamp: [-3.2, 4.6, 4.6], shadow: 4.3, focus: 8, range: 2.3, swirl: 0.7 },
  { y: 1.25, pitch: -0.17, lift: 0.2, lamp: [-5.6, 4.2, 1], shadow: 6.6, focus: 8.2, range: 5.2, swirl: 0.35 },
  { y: 2.1, pitch: -0.24, lift: 1.15, lamp: [-3.4, 5.2, 2.6], shadow: 4.2, focus: 8.6, range: 2.4, swirl: -0.6 },
  { y: 0, pitch: 0, lift: 0.9, lamp: [-3.6, 4.6, 5.2], shadow: 4.9, focus: 9, range: 2.6, swirl: 0.55 },
  { y: 0, pitch: 0, lift: 0.9, lamp: [-3.6, 4.6, 5.2], shadow: 4.9, focus: 8.6, range: 3.2, swirl: 0.9 },
  { y: 0, pitch: 0, lift: 2.7, lamp: [-2.1, 2.3, 2.5], shadow: 2.8, focus: 5, range: 1.45, swirl: 0 },
];
const LAST = STAGE.end;

export interface Pointer {
  /** De -1 a 1, com y para cima. */
  x: number;
  y: number;
  seen: boolean;
  down: boolean;
  lastMove: number;
  /** Está sobre um link ou botão. */
  overLink: boolean;
}

export interface Moment {
  now: number;
  /** Segundos desde o último quadro, limitados para as molas não explodirem. */
  dt: number;
  /** Segundos de verdade, para a rolagem alcançar a página depois de uma pausa. */
  real: number;
  motion: boolean;
  /** 0 é o olho; cada seção seguinte soma 1 enquanto entra na tela. */
  stage: number;
  /** Quanto uma demonstração cobre a cena. */
  veil: number;
}

/** Decide câmera, luz, foco e pupila de cada quadro. */
export class Director {
  readonly look = { exposure: 0, veil: 0, grain: 0 };
  stage = 0;
  /** Qual troca de forma está em andamento. */
  transition = 0;

  private readonly gaze = { x: 0.2, y: 0.1 };
  private readonly glance = { x: 0, y: 0, next: 0 };
  private readonly tremor = { x: 0, y: 0, next: 0 };
  private readonly pupil = { value: PUPIL_OPEN, speed: 0 };
  private readonly last = { x: 0, y: 0 };
  /** Para onde o cursor aponta no plano da forma. */
  private readonly spot = new Vector3();
  private readonly lamp = new Vector3();
  private readonly rotation = new Matrix4();
  private readonly turn = new Matrix4();
  private readonly shadowCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 22);
  private readonly corner = new CornerDetector({ triggerSize: 170, dwellMs: 120, rearmDistance: 280, cooldownMs: 700 });
  private readonly overview = { openUntil: 0, nextShow: 0, side: 1 };
  private readonly dice: Dice;
  /** A vista atual, misturada entre a forma de onde sai e a de onde chega. */
  private view: View = { ...VIEWS[0]! };
  private opening = 0;
  private hold = 0;
  private torch = 0;
  private interest = 0;
  private focus = 5;
  private focusRange = 1.5;
  /** 1 em tela larga, 0 em tela de pé. */
  private wide = 1;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly uniforms: ThreadUniforms,
    private readonly cornea: Mesh,
    private readonly corneaUniforms: ReturnType<typeof createCorneaUniforms>,
    private readonly ripple: Ripple,
  ) {
    uniforms.uFar.value.set(0, 0, FAR);
    this.dice = new Dice(uniforms.uDiceTurn.value, uniforms.uDicePlace.value);
  }

  resize(pixelHeight: number): void {
    const { aspect } = this.camera;
    this.wide = clamp((aspect - 0.7) / 0.8);
    this.uniforms.uPixel.value = (2 * HALF_VIEW) / pixelHeight;
    this.uniforms.uWide.value = clamp((aspect - 0.9) / 0.6);
    this.uniforms.uFit.value = clamp((2 * HALF_VIEW * -FAR * aspect) / 8.6, 0.36, 1);
    this.corneaUniforms.uAspect.value = aspect;
    this.ripple.setAspect(aspect);
  }

  update(moment: Moment, pointer: Pointer): void {
    const { now, dt, real, motion } = moment;
    const { uniforms, look } = this;
    if (motion) uniforms.uTime.value += dt;

    // Sem movimento não há voo: a forma apaga e a próxima acende.
    const settled = Math.round(moment.stage);
    this.stage = motion ? follow(this.stage, moment.stage, 9, real) : settled;
    this.opening = motion ? Math.min(1, this.opening + dt / 2.8) : 1;
    look.veil = motion ? follow(look.veil, moment.veil, 10, real) : moment.veil;
    look.grain = motion ? (look.grain + 0.618) % 1 : 0;
    look.exposure = smooth(0, 0.55, this.opening) * (motion ? 1 : 1 - smooth(0.2, 0.48, Math.abs(moment.stage - settled)));
    uniforms.uGrow.value = 1 - (1 - this.opening) ** 3;
    uniforms.uVeil.value = look.veil;

    const { stage } = this;
    const index = Math.min(Math.floor(stage), LAST - 1);
    const local = stage - index;
    this.transition = index;
    uniforms.uMix.value = index === 0 ? smooth(0.46, 0.96, local) : smooth(0.1, 0.94, local);
    uniforms.uSwirl.value = VIEWS[index]!.swirl;

    this.moveCamera(index, local);
    const plane = stage > 0.62 ? FAR : 0;
    const facingEye = plane === 0 || stage > LAST - 0.6;
    const watching = pointer.seen && now - pointer.lastMove < 5000;
    this.lookAround(moment, pointer, watching);
    this.breathe(moment, pointer);
    this.aim(pointer, plane, watching);
    this.light(moment, pointer, plane, facingEye, watching);
    this.focusLens(moment, plane, facingEye);
    this.ripplePage(moment, pointer);
    this.answer(moment, pointer, watching);
  }

  /** De frente para o olho, por dentro da pupila e depois diante das formas. */
  private moveCamera(index: number, local: number): void {
    const from = VIEWS[index]!;
    const to = VIEWS[index + 1]!;
    const { wide, view } = this;
    const diving = index === 0;
    // No mergulho a câmera centraliza para caber na pupila e só depois procura a próxima vista.
    const leaving = 1 - (diving ? smooth(0, 0.42, local) : smooth(0, 1, local));
    const arriving = diving ? smooth(0.7, 1, local) : smooth(0, 1, local);
    const height = (v: View) => v.y - (1 - wide) * v.lift;
    for (const key of ['pitch', 'shadow', 'focus', 'range'] as const) view[key] = mix(from[key], to[key], arriving);
    view.y = height(from) * leaving + height(to) * arriving;
    view.lamp = [0, 1, 2].map((axis) => mix(from.lamp[axis]!, to.lamp[axis]!, arriving)) as View['lamp'];

    const back = index === LAST - 1 ? smooth(0.05, 1, local) : 0;
    const beyond = diving ? arriving : 1;
    this.camera.position.set(
      mix(0, -1.15, wide) * (diving ? leaving : 0) - back * mix(0, 1.35, wide) + this.gaze.x * 0.3 * beyond,
      view.y + this.gaze.y * 0.2 * beyond,
      (diving ? mix(mix(12.2, 5.7, wide), 0, smooth(0.02, 0.7, local)) : 0) + back * (FAR + mix(12.2, 6.4, wide)),
    );
    this.camera.rotation.set(view.pitch, 0, 0);
    this.camera.updateMatrixWorld();
  }

  private lookAround({ now, dt, motion }: Moment, pointer: Pointer, watching: boolean): void {
    if (motion && now > this.glance.next) {
      this.glance.x = (Math.random() - 0.5) * 0.9;
      this.glance.y = (Math.random() - 0.5) * 0.6;
      this.glance.next = now + 1400 + Math.random() * 2600;
    }
    // O olho nunca fica totalmente parado: pequenos saltos o tempo todo.
    if (motion && now > this.tremor.next) {
      this.tremor.x = (Math.random() - 0.5) * 0.035;
      this.tremor.y = (Math.random() - 0.5) * 0.03;
      this.tremor.next = now + 250 + Math.random() * 700;
    }
    const goal = !motion ? { x: 0.25, y: 0.2 } : watching ? pointer : this.glance;
    const rate = watching ? 8 : 13;
    this.gaze.x = follow(this.gaze.x, goal.x + this.tremor.x, rate, dt);
    this.gaze.y = follow(this.gaze.y, goal.y + this.tremor.y, rate, dt);

    const { stage, wide, gaze } = this;
    const final = smooth(LAST - 1.5, LAST - 0.8, stage);
    this.rotation.makeRotationFromEuler(new Euler(-gaze.y * 0.28 + final * 0.1, gaze.x * mix(0.38, 0.5, final) - final * 0.28 * wide, 0));
    this.uniforms.uGaze.value.setFromMatrix4(this.rotation);
    // As outras formas viram um pouco com o cursor. O monitor fica de lado, voltado para o texto, e a cesta gira devagar.
    const yaw = -0.3 * hump(stage, STAGE.monitor) * wide + (motion ? 0.2 * Math.sin(now * 0.00035) * hump(stage, STAGE.basket) : 0);
    this.turn.makeRotationFromEuler(new Euler(-gaze.y * 0.1, gaze.x * 0.16 + yaw, 0));
    this.uniforms.uTurn.value.setFromMatrix4(this.turn);
  }

  /** Mola da pupila: fecha rápido com luz, abre devagar com um pequeno balanço. */
  private breathe({ now, dt, motion }: Moment, pointer: Pointer): void {
    const { stage } = this;
    const lit = pointer.down && motion;
    this.hold = follow(this.hold, lit ? 1 : 0, lit ? 11 : 4, dt);
    // A pupila abre quando vê algo de que gosta.
    this.interest = follow(this.interest, pointer.overLink ? 1 : 0, 5, dt);
    const breath = 0.012 * Math.sin(now * 0.0011) + 0.006 * Math.sin(now * 0.0031);
    const rest = lit ? PUPIL_LIT : PUPIL_REST + (motion ? breath : 0) + 0.075 * this.interest;
    const goal = mix(this.opening < 0.32 ? PUPIL_OPEN : rest, PUPIL_OPEN, smooth(0.08, 0.5, stage) * (1 - smooth(LAST - 1, LAST - 0.4, stage)));
    if (motion) {
      this.pupil.speed += ((goal - this.pupil.value) * (lit ? 130 : 48) - this.pupil.speed * (lit ? 17 : 8.5)) * dt;
      this.pupil.value = clamp(this.pupil.value + this.pupil.speed * dt, 0.09, 0.8);
    } else {
      this.pupil.value = goal;
    }
    this.uniforms.uPupil.value = this.pupil.value;
    this.uniforms.uNerve.value = 0.1 + smooth(0.1, 0.4, stage) * (1 - smooth(0.8, 1, stage));
  }

  /** Leva o cursor da tela para o plano onde está a forma. */
  private aim(pointer: Pointer, plane: number, watching: boolean): void {
    const from = watching ? pointer : this.gaze;
    const { position } = this.camera;
    const distance = Math.max(position.z - plane, 0.2);
    this.spot.set(
      position.x + from.x * HALF_VIEW * distance * this.camera.aspect,
      position.y + (from.y * HALF_VIEW + Math.tan(this.view.pitch)) * distance,
      plane,
    );
  }

  private light({ dt, motion }: Moment, pointer: Pointer, plane: number, facingEye: boolean, watching: boolean): void {
    const { uniforms, stage, spot, lamp, shadowCamera, view } = this;
    const lampSide = facingEye ? VIEWS[0]!.lamp : view.lamp;
    const goal = new Vector3(lampSide[0] + spot.x * (facingEye ? 0.65 : 0.55), lampSide[1] + spot.y * (facingEye ? 0.55 : 0.4), plane + lampSide[2]);
    if (motion && lamp.lengthSq() > 0) lamp.lerp(goal, 1 - Math.exp(-6 * dt));
    else lamp.copy(goal);
    uniforms.uLamp.value.copy(lamp);
    uniforms.uKeyPower.value = (facingEye ? 0.92 : 1.55) * (1 + 0.4 * this.hold);

    const torch = uniforms.uTorch.value;
    const torchGoal = new Vector3(spot.x, spot.y, plane + 0.75);
    if (motion && torch.lengthSq() > 0) torch.lerp(torchGoal, 1 - Math.exp(-14 * dt));
    else torch.copy(torchGoal);
    this.torch = follow(this.torch, motion && watching ? 0.8 : 0.15, 4, dt);
    uniforms.uTorchPower.value = this.torch + 4.2 * this.hold;

    const size = plane === 0 ? VIEWS[0]!.shadow : view.shadow;
    const center = new Vector3(0, 0, plane);
    shadowCamera.left = shadowCamera.bottom = -size;
    shadowCamera.right = shadowCamera.top = size;
    shadowCamera.updateProjectionMatrix();
    shadowCamera.position.copy(lamp).sub(center).normalize().multiplyScalar(11).add(center);
    shadowCamera.lookAt(center);
    shadowCamera.updateMatrixWorld();
    uniforms.uShadowMatrix.value.multiplyMatrices(shadowCamera.projectionMatrix, shadowCamera.matrixWorldInverse);
    // O mapa troca de lugar no meio do mergulho; a sombra some antes para o salto não aparecer.
    uniforms.uShadow.value = stage < 1 ? Math.max(1 - smooth(0.4, 0.58, stage), smooth(0.7, 0.95, stage)) : 1;

    this.cornea.visible = stage < 0.4 || stage > LAST - 0.5;
    this.corneaUniforms.uAlpha.value = stage < 0.4 ? (1 - smooth(0.04, 0.32, stage)) * smooth(0.45, 0.9, this.opening) : smooth(LAST - 0.4, LAST, stage);
    this.corneaUniforms.uPageLight.value = 1 - 0.7 * this.hold;
    // No fim o olho está virado: menor, o reflexo continua dentro da pupila.
    this.corneaUniforms.uPageSize.value = facingEye && plane !== 0 ? 0.13 : 0.17;
    this.cornea.position.set(0, 0, -1.55).applyMatrix4(this.rotation).add(new Vector3(0, 0, plane));
    this.cornea.rotation.setFromRotationMatrix(this.rotation);
    this.corneaUniforms.uLampDir.value.set(-0.4 + this.gaze.x * 0.1, 0.58 + this.gaze.y * 0.08, 0.72).normalize();
    this.corneaUniforms.uCursor.value.set(pointer.seen ? pointer.x * 0.5 + 0.5 : -9, pointer.y * 0.5 + 0.5);
  }

  /** No olho, o foco segue o cursor pelo relevo da íris, como numa foto macro. */
  private focusLens({ dt, motion }: Moment, plane: number, facingEye: boolean): void {
    const { stage, camera, spot, view } = this;
    let distance = view.focus;
    let range = view.range;
    if (facingEye) {
      const out = Math.hypot(spot.x, spot.y);
      const u = clamp((out / RADIUS - this.pupil.value) / (1 - this.pupil.value));
      const relief = 0.42 * Math.exp(-(((u - 0.33) / 0.15) ** 2)) + 0.2 * Math.sin(u * Math.PI) - 0.85 * smooth(0.74, 1, u) ** 1.6 + 0.08;
      const turned = new Vector3(spot.x, spot.y, relief).applyMatrix4(this.rotation);
      // Com o cursor fora do olho, o foco descansa no anel em volta da pupila.
      distance = camera.position.z - (plane + mix(turned.z, 0.3, smooth(RADIUS * 0.8, RADIUS, out)));
      range = VIEWS[0]!.range;
    }
    const diving = smooth(0.2, 0.42, stage) * (1 - smooth(0.62, 0.9, stage));
    distance = mix(distance, 4.2, diving);
    range = mix(range, 4, diving);
    this.focus = motion ? follow(this.focus, distance, 6, dt) : distance;
    this.focusRange = motion ? follow(this.focusRange, range, 6, dt) : range;
    this.uniforms.uFocus.value = this.focus;
    this.uniforms.uFocusRange.value = this.focusRange;
  }

  /** O movimento do cursor empurra os fios como se a tela fosse água. */
  private ripplePage({ dt, motion, now }: Moment, pointer: Pointer): void {
    const moved = Math.hypot((pointer.x - this.last.x) * this.camera.aspect, pointer.y - this.last.y) / 2;
    this.last.x = pointer.x;
    this.last.y = pointer.y;
    if (!motion || !pointer.seen) return;
    const u = pointer.x * 0.5 + 0.5;
    const v = pointer.y * 0.5 + 0.5;
    if (now - pointer.lastMove < 120 && moved < 0.5) this.ripple.press(u, v, 0.075, Math.min(moved / Math.max(dt, 0.004), 2.4) * 72 * dt);
    if (pointer.down) this.ripple.press(u, v, 0.11, 26 * dt);
    this.ripple.step(dt);
  }

  /** Clique: uma gota cai na superfície e os dados, se estiverem na tela, rolam. */
  drop(pointer: Pointer, now: number): void {
    if (Math.abs(this.stage - STAGE.dice) < 0.35) this.dice.roll(now);
    this.ripple.press(pointer.x * 0.5 + 0.5, pointer.y * 0.5 + 0.5, 0.13, 7);
  }

  /** O que cada forma faz quando a pessoa mexe nela. */
  private answer(moment: Moment, pointer: Pointer, watching: boolean): void {
    const { now, dt, motion } = moment;
    const { uniforms, stage } = this;
    const at = (name: keyof typeof STAGE) => motion && watching && Math.abs(stage - STAGE[name]) < 0.35;

    // Cesta: o novelo debaixo do cursor infla.
    const onBasket = this.within(ASIDE.basket);
    const { uTouch, uSlice, uSlicePower } = uniforms;
    uTouch.value.set(onBasket.x, onBasket.y, follow(uTouch.value.z, at('basket') ? 1 : 0, 5, dt));

    if (motion) this.dice.update(now, Math.abs(stage - STAGE.dice) < 0.12);

    // Leque: um corte de luz no instante apontado.
    const slice = (this.within(ASIDE.fan).x + 3.7) / 7.6;
    uSlice.value = slice;
    uSlicePower.value = follow(uSlicePower.value, at('fan') && slice > 0 && slice < 1 ? 1 : 0, 7, dt);

    uniforms.uWave.value += dt;
    if (stage > STAGE.monitor - 0.4 && stage < STAGE.monitor + 0.7) this.playOverview(moment, pointer);
  }

  /** O cursor nas medidas de uma forma deslocada. */
  private within({ narrow, scale, x, y }: (typeof ASIDE)[keyof typeof ASIDE]): { x: number; y: number } {
    const wide = this.uniforms.uWide.value;
    const fit = this.uniforms.uFit.value;
    const size = mix(narrow, scale, wide);
    return { x: (this.spot.x / fit - x * wide) / size, y: (this.spot.y / fit - y * wide) / size };
  }

  /** O cursor num canto do monitor abre a visão geral. Sem ninguém mexendo, ela se mostra sozinha. */
  private playOverview({ now, dt, motion }: Moment, pointer: Pointer): void {
    const { uniforms, overview } = this;
    const unit = 1000 / (2 * SCREEN.y);
    const spot = this.within(ASIDE.monitor);
    const active = motion && pointer.seen && now - pointer.lastMove < 5000;
    const hit = active ? this.corner.update((spot.x + SCREEN.x) * unit, (SCREEN.y - spot.y) * unit, 2 * SCREEN.x * unit, 1000, now) : null;
    const show = (side: number) => {
      overview.side = side;
      overview.openUntil = now + 4400;
      overview.nextShow = now + 9000;
      uniforms.uWave.value = 0;
      uniforms.uWaveSide.value = side;
    };
    if (hit) show(hit === 'top-left' ? 1 : -1);
    else if (motion && this.stage > STAGE.monitor - 0.07 && now > overview.nextShow) show(-overview.side);
    uniforms.uOverview.value = follow(uniforms.uOverview.value, now < overview.openUntil || !motion ? 1 : 0, 3.2, dt);
  }
}

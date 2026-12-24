import { Euler, Matrix4, Quaternion, Vector3, type Matrix3 } from 'three';
import { clamp } from './math.ts';

const DURATION = 1150;
const UP = new Vector3(0, 1, 0);
/** Giro que põe cada número para cima, na ordem 1 a 6. */
const FACES = [
  new Euler(0, 0, 0),
  new Euler(-Math.PI / 2, 0, 0),
  new Euler(0, 0, Math.PI / 2),
  new Euler(0, 0, -Math.PI / 2),
  new Euler(Math.PI / 2, 0, 0),
  new Euler(Math.PI, 0, 0),
].map((euler) => new Quaternion().setFromEuler(euler));

interface Die {
  home: Vector3;
  /** Rumo em que o dado descansa, em radianos. */
  heading: number;
  from: Quaternion;
  to: Quaternion;
  axis: Vector3;
  turns: number;
  start: number;
}

/** Dois dados que sobem, giram, quicam e param num número sorteado. */
export class Dice {
  private readonly turns: Matrix3[];
  private readonly places: Vector3[];
  private readonly dice: [Die, Die];
  private nextRoll = Infinity;

  /** `turns` e `places` são os valores que a placa de vídeo lê; a classe só os atualiza. */
  constructor(turns: Matrix3[], places: Vector3[]) {
    this.turns = turns;
    this.places = places;
    const die = (home: Vector3, heading: number, face: number): Die => {
      const to = this.rest(face, heading);
      return { home, heading, from: to.clone(), to, axis: new Vector3(1, 0, 0), turns: 0, start: -Infinity };
    };
    this.dice = [die(new Vector3(-1.06, -0.13, 0.42), 0.52, 5), die(new Vector3(1.28, -0.13, -0.42), -0.38, 4)];
    this.place(0);
  }

  private rest(face: number, heading: number): Quaternion {
    return new Quaternion().setFromAxisAngle(UP, heading).multiply(FACES[face]!);
  }

  roll(now: number): void {
    this.dice.forEach((die, i) => {
      if (now - die.start < DURATION * 0.8) return;
      die.from.copy(die.to);
      die.to = this.rest(Math.floor(Math.random() * 6), die.heading + (Math.random() - 0.5) * 0.7);
      die.axis.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).normalize();
      die.turns = Math.random() < 0.5 ? 1 : 2;
      die.start = now + i * 90;
    });
    this.nextRoll = now + 7000;
  }

  /** Sem ninguém clicando, os dados rolam sozinhos de vez em quando. */
  update(now: number, playing: boolean): void {
    if (!playing) this.nextRoll = Infinity;
    else if (this.nextRoll === Infinity) this.nextRoll = now + 900;
    else if (now > this.nextRoll) this.roll(now);
    this.place(now);
  }

  private place(now: number): void {
    this.dice.forEach((die, i) => {
      const p = clamp((now - die.start) / DURATION);
      const settle = 1 - (1 - p) ** 3;
      const turn = new Quaternion()
        .setFromAxisAngle(die.axis, (1 - settle) * die.turns * Math.PI * 2 * (p > 0 ? 1 : 0))
        .multiply(new Quaternion().slerpQuaternions(die.from, die.to, settle));
      this.turns[i]!.setFromMatrix4(new Matrix4().makeRotationFromQuaternion(turn));
      this.places[i]!.copy(die.home).y += hop(p);
    });
  }
}

/** Altura do salto: um arco alto e dois quiques. */
function hop(p: number): number {
  const arc = (from: number, to: number, height: number) => {
    const t = (p - from) / (to - from);
    return t > 0 && t < 1 ? 4 * height * t * (1 - t) : 0;
  };
  return arc(0, 0.62, 1.15) + arc(0.62, 0.86, 0.2) + arc(0.86, 1, 0.04);
}

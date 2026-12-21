export type RigType = 'arm' | 'flywheel';

export interface Gains {
  p: number;
  i: number;
  d: number;
  f: number;
}

export interface SimulationOptions {
  rig: RigType;
  gains: Gains;
  target: number;
  gravity: boolean;
  friction: boolean;
  noise: boolean;
  extraLoad: boolean;
}

export interface Terms {
  p: number;
  i: number;
  d: number;
  f: number;
  output: number;
  error: number;
  integral: number;
  windup: number;
}

export interface SimulationSnapshot {
  position: number;
  velocity: number;
  target: number;
  terms: Terms;
  time: number;
}

export const DEFAULT_GAINS: Gains = { p: 4.2, i: 0.55, d: 0.72, f: 0.72 };

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export class PIDFSimulation {
  private state: SimulationSnapshot;
  private options: SimulationOptions;
  private phase = 0;
  private readonly dt = 1 / 120;

  constructor(options: SimulationOptions) {
    this.options = options;
    this.state = {
      position: options.rig === 'arm' ? 0.24 : 0,
      velocity: 0,
      target: options.target,
      terms: { p: 0, i: 0, d: 0, f: 0, output: 0, error: 0, integral: 0, windup: 0 },
      time: 0,
    };
  }

  setOptions(options: SimulationOptions) {
    this.options = options;
    this.state.target = options.target;
  }

  reset(position?: number) {
    this.state.position = position ?? (this.options.rig === 'arm' ? 0.24 : 0);
    this.state.velocity = 0;
    this.state.terms.integral = 0;
    this.state.terms.error = 0;
    this.state.terms.windup = 0;
    this.state.time = 0;
  }

  setPosition(position: number) {
    this.state.position = clamp(position, 0, 1);
    this.state.velocity = 0;
  }

  nudge(strength = 0.18) {
    if (this.options.rig === 'arm') {
      this.state.velocity += strength * (Math.random() > 0.5 ? 1 : -1);
    } else {
      this.state.velocity += strength * 12;
    }
  }

  impulse(strength = 0.22) {
    if (this.options.rig === 'arm') {
      this.state.velocity += strength * (Math.random() > 0.5 ? 1 : -1);
    } else {
      this.state.velocity += strength * 14;
    }
  }

  step(): SimulationSnapshot {
    const { gains, rig, target, gravity, friction, noise, extraLoad } = this.options;
    const targetClamped = clamp(target, 0, 1);
    const sensorNoise = noise ? Math.sin(this.phase * 1.7) * 0.008 : 0;
    this.phase += 1;
    const measured = clamp(this.state.position + sensorNoise, 0, 1);
    const error = targetClamped - measured;
    const previousError = this.state.terms.error;
    const derivative = (error - previousError) / this.dt;

    let integral = this.state.terms.integral + error * this.dt;
    const rawOutput =
      gains.p * error + gains.i * integral + gains.d * derivative + gains.f * targetClamped;
    const outputLimit = rig === 'arm' ? 2.4 : 5;
    const output = clamp(rawOutput, -outputLimit, outputLimit);
    const windup = rawOutput !== output ? Math.abs(rawOutput - output) / outputLimit : 0;
    if (windup > 0) {
      integral -= (rawOutput - output) * this.dt * 0.45;
      integral = clamp(integral, -1.8, 1.8);
    }

    const p = gains.p * error;
    const i = gains.i * integral;
    const d = gains.d * derivative;
    const f = gains.f * targetClamped;
    const applied = clamp(p + i + d + f, -outputLimit, outputLimit);

    if (rig === 'arm') {
      const gravityForce = gravity ? 0.62 + (extraLoad ? 0.2 : 0) : 0;
      const drag = friction ? 0.15 : 0;
      const acceleration = (applied - gravityForce - drag * this.state.velocity) / 0.55;
      this.state.velocity += acceleration * this.dt;
      this.state.position += this.state.velocity * this.dt;
      this.state.position = clamp(this.state.position, 0, 1);
      if (this.state.position === 0 || this.state.position === 1) {
        this.state.velocity *= -0.12;
      }
    } else {
      const targetRpm = targetClamped * 120;
      const actualRpm = this.state.position * 120;
      const rpmError = targetRpm - actualRpm;
      const drag = friction ? 0.085 : 0.015;
      const load = extraLoad ? 0.35 : 0;
      const acceleration = (applied - drag * this.state.velocity - load) / 0.8;
      this.state.velocity += acceleration * this.dt;
      this.state.position += this.state.velocity * this.dt;
      this.state.position = clamp(this.state.position, 0, 1);
      if (Math.abs(rpmError) < 0.5 && Math.abs(this.state.velocity) < 0.02) {
        this.state.velocity *= 0.96;
      }
    }

    this.state.target = targetClamped;
    this.state.terms = {
      p,
      i,
      d,
      f,
      output: applied,
      error,
      integral,
      windup,
    };
    this.state.time += this.dt;
    return { ...this.state, terms: { ...this.state.terms } };
  }

  snapshot(): SimulationSnapshot {
    return { ...this.state, terms: { ...this.state.terms } };
  }
}

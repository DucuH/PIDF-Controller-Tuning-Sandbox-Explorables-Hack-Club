import type { CSSProperties } from 'react';
import type { Gains, RigType } from '../simulation/pidf';

export interface Preset {
  name: string;
  description: string;
  gains: Gains;
  target: number;
  gravity: boolean;
  friction: boolean;
  noise: boolean;
  extraLoad: boolean;
}

interface ControlPanelProps {
  gains: Gains;
  onGainChange: (key: keyof Gains, value: number) => void;
  rig: RigType;
  onRigChange: (rig: RigType) => void;
  gravity: boolean;
  friction: boolean;
  noise: boolean;
  extraLoad: boolean;
  onToggle: (key: 'gravity' | 'friction' | 'noise' | 'extraLoad') => void;
  onNudge: () => void;
  onReset: () => void;
  presets: Preset[];
  onPreset: (preset: Preset) => void;
  activeTerm: keyof Gains | null;
  onActiveTerm: (term: keyof Gains | null) => void;
}

const controls: Array<{ key: keyof Gains; label: string; feel: string; color: string; max: number; step: number }> = [
  { key: 'p', label: 'kP', feel: 'stiffness', color: '#2563EB', max: 10, step: 0.1 },
  { key: 'i', label: 'kI', feel: 'stubbornness', color: '#F59E0B', max: 5, step: 0.05 },
  { key: 'd', label: 'kD', feel: 'damping', color: '#EF4444', max: 3, step: 0.05 },
  { key: 'f', label: 'kF', feel: 'gravity lift', color: '#10B981', max: 1.5, step: 0.02 },
];

export function ControlPanel(props: ControlPanelProps) {
  return (
    <div className="control-deck">
      <div className="deck-header">
        <div><span className="eyebrow">Control desk</span><h3>Four knobs. One robot.</h3></div>
        <button type="button" onClick={props.onReset} className="text-link">Reset</button>
      </div>

      <div className="rig-toggle" aria-label="Choose physical rig">
        {(['arm', 'flywheel'] as RigType[]).map((rig) => (
          <button type="button" key={rig} onClick={() => props.onRigChange(rig)} className={props.rig === rig ? 'selected' : ''}>
            {rig === 'arm' ? 'Gravity arm' : 'Flywheel'}
          </button>
        ))}
      </div>

      <div className="precision-controls">
        {controls.map((control) => (
          <div
            key={control.key}
            className="precision-control"
            onMouseEnter={() => props.onActiveTerm(control.key)}
            onMouseLeave={() => props.onActiveTerm(null)}
            style={{ '--term-color': control.color } as CSSProperties}
          >
            <div className="control-label">
              <span><b>{control.label}</b> — {control.feel}</span>
              <input
                aria-label={`${control.label} numeric value`}
                type="number"
                min="0"
                max={control.max}
                step={control.step}
                value={props.gains[control.key]}
                onChange={(event) => props.onGainChange(control.key, Math.max(0, Math.min(control.max, Number(event.target.value))))}
              />
            </div>
            <input
              aria-label={`${control.label} gain`}
              type="range"
              min="0"
              max={control.max}
              step={control.step}
              value={props.gains[control.key]}
              onChange={(event) => props.onGainChange(control.key, Number(event.target.value))}
              onPointerDown={() => props.onActiveTerm(control.key)}
              onPointerUp={() => props.onActiveTerm(null)}
              className="precision-range"
              style={{ '--term-color': control.color, '--range-fill': `${(props.gains[control.key] / control.max) * 100}%` } as CSSProperties}
            />
            <div className="tick-row"><span>0</span><span>{control.max / 2}</span><span>{control.max}</span></div>
          </div>
        ))}
      </div>

      <div className="toggle-row">
        {([
          ['gravity', 'Gravity', props.gravity],
          ['friction', 'Friction', props.friction],
          ['noise', 'Sensor noise', props.noise],
          ['extraLoad', 'Extra load', props.extraLoad],
        ] as const).map(([key, label, active]) => (
          <button type="button" key={key} onClick={() => props.onToggle(key)} className={active ? 'on' : ''}>
            <i /> {label}
          </button>
        ))}
      </div>

      <button type="button" onClick={props.onNudge} className="poke-button">Poke mechanism <span>→</span></button>

      <div className="preset-list">
        <span className="eyebrow">Try a behavior</span>
        {props.presets.map((preset) => (
          <button type="button" key={preset.name} onClick={() => props.onPreset(preset)}>
            <span><b>{preset.name}</b><small>{preset.description}</small></span><span>↗</span>
          </button>
        ))}
      </div>
    </div>
  );
}

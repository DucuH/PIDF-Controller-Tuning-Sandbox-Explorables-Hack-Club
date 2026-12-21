import type { Gains } from '../simulation/pidf';
import type { CSSProperties } from 'react';

interface StageModuleProps {
  number: number;
  term: string;
  title: string;
  description: string;
  challenge: string;
  gainKey: keyof Gains;
  gain: number;
  max: number;
  color: string;
  onChange: (value: number) => void;
  active: boolean;
  locked: boolean;
  onActivate: () => void;
}

export function StageModule(props: StageModuleProps) {
  return (
    <article className={`stage-card ${props.active ? 'stage-card-active' : ''}`}>
      <div className="flex items-start gap-4">
        <span className="stage-number">{props.number}</span>
        <div className="flex-1">
          <p className="eyebrow" style={{ color: props.color }}>{props.term}</p>
          <h3 className="mt-1 text-2xl font-bold">{props.title}</h3>
          <p className="mt-3 max-w-xl text-sm leading-6 text-ink/65">{props.description}</p>
          <div className="mt-5 rounded-2xl bg-paper px-4 py-3 text-sm">
            <span className="mr-2 font-bold">Micro-challenge</span>
            {props.challenge}
          </div>
          <label className={`mt-5 block ${props.locked ? 'opacity-45' : ''}`}>
            <span className="mb-2 flex justify-between text-xs font-bold uppercase tracking-[0.12em]">
              <span>{props.term} gain</span>
              <span className="font-mono" style={{ color: props.color }}>{props.gain.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min="0"
              max={props.max}
              step="0.02"
              value={props.gain}
              disabled={props.locked}
              onChange={(event) => props.onChange(Number(event.target.value))}
              className="range-slider w-full"
              style={{ '--range-color': props.color } as CSSProperties}
            />
          </label>
          {props.locked && (
            <button
              type="button"
              onClick={props.onActivate}
              className="mt-4 rounded-full border border-ink/15 px-4 py-2 text-xs font-bold transition hover:border-ink hover:bg-ink hover:text-white"
            >
              Unlock {props.term}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

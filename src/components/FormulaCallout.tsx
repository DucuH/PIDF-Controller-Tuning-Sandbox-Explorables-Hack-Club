import type { Gains } from '../simulation/pidf';

interface FormulaCalloutProps {
  gains: Gains;
  error: number;
  integral: number;
  derivative: number;
  target: number;
  activeTerm: 'p' | 'i' | 'd' | 'f' | null;
}

export function FormulaCallout({ gains, error, integral, derivative, target, activeTerm }: FormulaCalloutProps) {
  const terms = [
    { label: 'P', key: 'p', value: gains.p * error, color: '#2563EB' },
    { label: 'I', key: 'i', value: gains.i * integral, color: '#F59E0B' },
    { label: 'D', key: 'd', value: gains.d * derivative, color: '#EF4444' },
    { label: 'F', key: 'f', value: gains.f * target, color: '#10B981' },
  ];
  return (
    <section className="formula-callout">
      <p className="eyebrow">Live formula</p>
      <div className="mt-4 overflow-x-auto whitespace-nowrap font-mono text-base md:text-xl">
        <span className="text-ink/45">u(t) = </span>
        {terms.map((term, index) => (
          <span key={term.label} className={activeTerm && activeTerm !== term.key ? 'dimmed' : ''}>
            {index > 0 && <span className="text-ink/35"> + </span>}
            <span style={{ color: term.color }}>{term.label}</span>
            <span className="text-ink/55">({term.value.toFixed(2)})</span>
          </span>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {terms.map((term) => (
          <div key={term.label} className="rounded-xl border border-ink/10 px-3 py-2">
            <span className="text-xs font-bold" style={{ color: term.color }}>{term.label} contribution</span>
            <span className="mt-1 block font-mono text-lg">{term.value.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

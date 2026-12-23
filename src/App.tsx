import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlPanel, type Preset } from './components/ControlPanel';
import { FormulaCallout } from './components/FormulaCallout';
import { RigCanvas } from './components/RigCanvas';
import { TelemetryPlot, type TelemetryPoint } from './components/TelemetryPlot';
import { DEFAULT_GAINS, PIDFSimulation, type Gains, type RigType, type SimulationSnapshot } from './simulation/pidf';

const PRESETS: Preset[] = [
  { name: 'Crisp & tuned', description: 'Fast rise, almost no overshoot', gains: { p: 4.2, i: 0.55, d: 0.72, f: 0.72 }, target: 0.72, gravity: true, friction: true, noise: false, extraLoad: false },
  { name: 'P-only ringing', description: 'Classic undamped oscillation', gains: { p: 6.8, i: 0, d: 0, f: 0 }, target: 0.72, gravity: true, friction: false, noise: false, extraLoad: false },
  { name: 'Gravity sag', description: 'A known force, ignored', gains: { p: 3.2, i: 0, d: 0.35, f: 0 }, target: 0.72, gravity: true, friction: true, noise: false, extraLoad: false },
  { name: 'Integral windup', description: 'The memory gets too loud', gains: { p: 2.6, i: 4.8, d: 0.18, f: 0.25 }, target: 0.72, gravity: true, friction: true, noise: false, extraLoad: true },
  { name: 'Overdamped sloth', description: 'Too much brake', gains: { p: 2.2, i: 0.15, d: 2.6, f: 0.5 }, target: 0.72, gravity: true, friction: true, noise: false, extraLoad: false },
];

const initialSnapshot: SimulationSnapshot = {
  position: 0.24, velocity: 0, target: 0.72,
  terms: { p: 0, i: 0, d: 0, f: 0, output: 0, error: 0, integral: 0, windup: 0 },
  time: 0,
};

type ViewMode = 'learn' | 'dashboard';
type LessonKey = keyof Gains;

const PERFECT_TUNES = {
  arm: {
    gains: { p: 2.5, i: 0.3, d: 1.5, f: 0.86 },
    target: 0.72,
    gravity: true,
    friction: true,
    noise: false,
    extraLoad: false,
  },
  flywheel: {
    gains: { p: 9, i: 0.5, d: 2.5, f: 0.3 },
    target: 0.72,
    gravity: false,
    friction: true,
    noise: false,
    extraLoad: false,
  },
  precision: {
    gains: { p: 3.9, i: 1.4, d: 0.95, f: 0.15 },
    target: 0.72,
    gravity: true,
    friction: false,
    noise: false,
    extraLoad: false,
  },
  gravity: {
    gains: { p: 4, i: 0.4, d: 1.5, f: 1.2 },
    target: 0.72,
    gravity: true,
    friction: true,
    noise: false,
    extraLoad: true,
  },
  chaos: {
    gains: { p: 4, i: 0.4, d: 1.5, f: 1.2 },
    target: 0.72,
    gravity: true,
    friction: true,
    noise: false,
    extraLoad: true,
  },
} as const;

const CHALLENGE_PERFECT_KEYS: Array<'precision' | 'gravity' | 'chaos'> =
  ['precision', 'gravity', 'chaos'];

const CHALLENGES = [
  {
    title: 'Hold the line',
    short: 'Precision',
    objective: 'Hold within ±1% for 1.5 seconds.',
    hint: 'Tune P and D. Too much P rings; too much D gets sleepy.',
    gains: { p: 6.8, i: 0, d: 0, f: 0 },
    target: 0.72,
    gravity: true,
    friction: false,
    noise: false,
    extraLoad: false,
  },
  {
    title: 'Defeat gravity',
    short: 'Feedforward',
    objective: 'Hold the target with almost no sag.',
    hint: 'Gravity is pulling down. Add kF before relying on integral.',
    gains: { p: 3.2, i: 0, d: 0.35, f: 0 },
    target: 0.72,
    gravity: true,
    friction: true,
    noise: false,
    extraLoad: true,
  },
  {
    title: 'Calm the chaos',
    short: 'Windup',
    objective: 'Reduce windup and settle cleanly.',
    hint: 'The integral has stored too much. Lower kI and add damping.',
    gains: { p: 2.6, i: 4.8, d: 0.18, f: 0.25 },
    target: 0.72,
    gravity: true,
    friction: true,
    noise: false,
    extraLoad: true,
  },
] as const;

const LESSONS: Array<{
  key: LessonKey;
  letter: string;
  title: string;
  short: string;
  action: string;
  description: string;
  notice: string;
  analogy: string;
  when: string;
  steps: string[];
  demo: number;
}> = [
  {
    key: 'p',
    letter: 'P',
    title: 'The spring',
    short: 'Push toward the target',
    action: 'Stiffness',
    description: 'P looks at the current error. Big error creates a big push, which makes the robot move quickly toward the target.',
    notice: 'Turn P up and watch the robot approach faster. Too much stiffness makes it overshoot and ring.',
    analogy: 'Think of P as a spring tied between the robot and the target. The farther the robot is from home, the harder the spring pulls.',
    when: 'Use P first to create motion. It is the fastest way to see feedback respond to an error.',
    steps: ['Read the current error.', 'Multiply it by kP.', 'Push harder when the error grows.'],
    demo: 7.2,
  },
  {
    key: 'i',
    letter: 'I',
    title: 'The memory',
    short: 'Remember what is left',
    action: 'Stubbornness',
    description: 'I accumulates error over time. It keeps pushing after the robot has stopped moving, which can remove steady sag.',
    notice: 'Add a load and watch I erase the leftover error. Too much memory creates windup chaos.',
    analogy: 'I is a stubborn helper that keeps a running tally. If the robot is still slightly low, it keeps adding a little more effort.',
    when: 'Use I when the robot reaches the target but refuses to sit exactly on it.',
    steps: ['Add the latest error to a running sum.', 'Multiply that sum by kI.', 'Use a clamp to stop it from growing forever.'],
    demo: 1.2,
  },
  {
    key: 'd',
    letter: 'D',
    title: 'The brake',
    short: 'Fight the motion',
    action: 'Damping',
    description: 'D watches how quickly the error changes. It pushes against motion, helping the robot slow down before it overshoots.',
    notice: 'Add D after P. Enough damping kills ringing; too much makes the robot feel slow and heavy.',
    analogy: 'D is the brake pedal. It does not care where the robot is now; it cares how fast it is moving toward the target.',
    when: 'Use D when P gets the robot there quickly but it swings past the line.',
    steps: ['Measure how fast error changes.', 'Multiply that speed by kD.', 'Push against motion to soften the stop.'],
    demo: 1.2,
  },
  {
    key: 'f',
    letter: 'F',
    title: 'The smart guess',
    short: 'Know the load',
    action: 'Gravity lift',
    description: 'F predicts known forces before error appears. On this arm it supplies the effort needed to hold against gravity.',
    notice: 'Dial in F while I stays low. The arm should hold at the target without waiting for a mistake.',
    analogy: 'F is a smart guess before the robot asks for help. It already knows gravity is pulling down, so it lifts before the arm sags.',
    when: 'Use F for known loads like gravity, friction, or a desired velocity.',
    steps: ['Know the expected load.', 'Multiply it by kF.', 'Add that guess to the feedback terms.'],
    demo: 0.72,
  },
];

export default function App() {
  const [rig, setRig] = useState<RigType>('arm');
  const [gains, setGains] = useState<Gains>({ p: 4.2, i: 0, d: 0, f: 0 });
  const [target, setTarget] = useState(0.72);
  const [gravity, setGravity] = useState(true);
  const [friction, setFriction] = useState(true);
  const [noise, setNoise] = useState(false);
  const [extraLoad, setExtraLoad] = useState(false);
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [telemetry, setTelemetry] = useState<TelemetryPoint[]>([]);
  const [activeTerm, setActiveTerm] = useState<keyof Gains | null>(null);
  const [muted, setMuted] = useState(false);
  const [overshoot, setOvershoot] = useState(0);
  const [settleTime, setSettleTime] = useState(0);
  const [settled, setSettled] = useState(false);
  const [activeView, setActiveView] = useState<ViewMode>('dashboard');
  const [selectedLesson, setSelectedLesson] = useState<LessonKey>('p');
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [challengeActive, setChallengeActive] = useState(false);
  const [challengeWon, setChallengeWon] = useState(false);
  const [challengeFailed, setChallengeFailed] = useState(false);
  const [challengeProgress, setChallengeProgress] = useState(0);
  const [challengeTime, setChallengeTime] = useState(0);
  const [showPerfect, setShowPerfect] = useState(false);
  const settledSince = useRef(0);
  const simulationRef = useRef<PIDFSimulation>();
  const latestRef = useRef({ rig, gains, target, gravity, friction, noise, extraLoad });
  const peakRef = useRef(0);
  const startedRef = useRef(performance.now());
  const challengeActiveRef = useRef(false);
  const challengeStartedRef = useRef(0);
  const challengeHoldRef = useRef(0);

  useEffect(() => {
    latestRef.current = { rig, gains, target, gravity, friction, noise, extraLoad };
  }, [rig, gains, target, gravity, friction, noise, extraLoad]);

  useEffect(() => {
    challengeActiveRef.current = challengeActive;
  }, [challengeActive]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select')) return;
      if (event.key.toLowerCase() === 'l') setActiveView('learn');
      if (event.key.toLowerCase() === 'd') setActiveView('dashboard');
      if (event.key.toLowerCase() === 'r') {
        setGains(DEFAULT_GAINS);
        setTarget(0.72);
        setGravity(true);
        setFriction(true);
        setNoise(false);
        setExtraLoad(false);
        setTelemetry([]);
        simulationRef.current?.reset();
      }
      if (event.code === 'Space') {
        event.preventDefault();
        simulationRef.current?.nudge();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let frame = 0;
    const syncScrollEffects = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? window.scrollY / scrollable : 0;
      document.documentElement.style.setProperty('--scroll-progress', `${Math.min(1, progress) * 100}%`);
      document.documentElement.style.setProperty('--parallax-y', `${window.scrollY * -0.035}px`);
      document.documentElement.style.setProperty('--parallax-y-soft', `${window.scrollY * -0.012}px`);
      frame = 0;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(syncScrollEffects);
    };
    syncScrollEffects();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [activeView]);

  useEffect(() => {
    simulationRef.current = new PIDFSimulation(latestRef.current);
    let frame = 0;
    let last = performance.now();
    let accumulator = 0;
    let sampleClock = 0;
    const loop = (now: number) => {
      const elapsed = Math.min(0.05, (now - last) / 1000);
      last = now;
      accumulator += elapsed;
      const simulation = simulationRef.current;
      if (simulation) {
        while (accumulator >= 1 / 120) {
          simulation.setOptions(latestRef.current);
          simulation.step();
          accumulator -= 1 / 120;
        }
        const next = simulation.snapshot();
        setSnapshot(next);
        const error = Math.abs(next.terms.error);
        if (challengeActiveRef.current) {
          const elapsed = (now - challengeStartedRef.current) / 1000;
          setChallengeTime(elapsed);
          if (error <= .01) {
            if (!challengeHoldRef.current) challengeHoldRef.current = now;
            const progress = Math.min(100, ((now - challengeHoldRef.current) / 1500) * 100);
            setChallengeProgress(progress);
            if (progress >= 100) {
              challengeActiveRef.current = false;
              setChallengeActive(false);
              setChallengeWon(true);
              setChallengeProgress(100);
            }
          } else {
            challengeHoldRef.current = 0;
            setChallengeProgress(0);
          }
          if (elapsed >= 15 && challengeActiveRef.current) {
            challengeActiveRef.current = false;
            setChallengeActive(false);
            setChallengeFailed(true);
          }
        }
        peakRef.current = Math.max(peakRef.current, Math.max(0, next.position - next.target));
        setOvershoot(peakRef.current * 100);
        setSettleTime(error <= .01 ? (now - startedRef.current) / 1000 : 0);
        if (Math.abs(next.terms.error) <= 0.01) {
          if (!settledSince.current) settledSince.current = now;
          if (now - settledSince.current > 400) setSettled(true);
        } else {
          settledSince.current = 0;
          setSettled(false);
        }
        sampleClock += elapsed;
        if (sampleClock >= 1 / 30) {
          sampleClock = 0;
          setTelemetry((points) => [...points.slice(-179), {
            position: next.position, target: next.target, p: next.terms.p,
            i: next.terms.i, d: next.terms.d, f: next.terms.f,
          }]);
        }
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    simulationRef.current?.reset(rig === 'arm' ? 0.24 : 0);
  }, [rig]);

  const nudge = useCallback(() => simulationRef.current?.nudge(), []);
  const impulse = useCallback((strength: number) => simulationRef.current?.impulse(strength), []);
  const changeGain = (key: keyof Gains, value: number) => setGains((current) => ({ ...current, [key]: value }));
  const toggle = (key: 'gravity' | 'friction' | 'noise' | 'extraLoad') => {
    const setters = { gravity: setGravity, friction: setFriction, noise: setNoise, extraLoad: setExtraLoad };
    setters[key]((current) => !current);
  };
  const applyPreset = (preset: Preset) => {
    setGains(preset.gains); setTarget(preset.target); setGravity(preset.gravity);
    setFriction(preset.friction); setNoise(preset.noise); setExtraLoad(preset.extraLoad);
    simulationRef.current?.reset();
    peakRef.current = 0;
    startedRef.current = performance.now();
    if (!muted) playClick();
  };
  const causeChaos = () => {
    setGains({ p: 7.2, i: 4.8, d: 0.12, f: 0 });
    setExtraLoad(true);
    setNoise(true);
    simulationRef.current?.reset();
  };
  const startChallenge = (index = challengeIndex) => {
    const mission = CHALLENGES[index];
    setChallengeIndex(index);
    setChallengeActive(true);
    challengeActiveRef.current = true;
    challengeStartedRef.current = performance.now();
    challengeHoldRef.current = 0;
    setChallengeWon(false);
    setChallengeFailed(false);
    setChallengeProgress(0);
    setChallengeTime(0);
    setGains(mission.gains);
    setTarget(mission.target);
    setGravity(mission.gravity);
    setFriction(mission.friction);
    setNoise(mission.noise);
    setExtraLoad(mission.extraLoad);
    simulationRef.current?.reset();
    peakRef.current = 0;
    startedRef.current = performance.now();
  };
  const makeSloth = () => {
    setGains({ p: 2.2, i: 0.1, d: 2.8, f: 0.35 });
    setExtraLoad(false);
    simulationRef.current?.reset();
  };
  const reset = () => {
    setGains(DEFAULT_GAINS); setTarget(0.72); setGravity(true); setFriction(true);
    setNoise(false); setExtraLoad(false); setTelemetry([]); simulationRef.current?.reset();
  };
  const applyPerfectTune = () => {
    const tuneKey = challengeActive ? CHALLENGE_PERFECT_KEYS[challengeIndex] : rig;
    const tune = PERFECT_TUNES[tuneKey];
    setGains(tune.gains);
    setTarget(tune.target);
    setGravity(tune.gravity);
    setFriction(tune.friction);
    setNoise(tune.noise);
    setExtraLoad(tune.extraLoad);
    simulationRef.current?.reset();
    settledSince.current = 0;
    setSettled(false);
    peakRef.current = 0;
    startedRef.current = performance.now();
  };
  const playClick = () => {
    try {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audio = new AudioContextClass();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.setValueAtTime(190, audio.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(80, audio.currentTime + .045);
      gain.gain.setValueAtTime(.08, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .055);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(); oscillator.stop(audio.currentTime + .06);
    } catch { /* Audio is optional. */ }
  };
  const tryTerm = (key: keyof Gains, value: number) => {
    setActiveTerm(key);
    changeGain(key, value);
    setActiveView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => setActiveTerm(null), 800);
  };
  const switchView = (view: ViewMode) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const derivative = snapshot.terms.d / Math.max(0.01, gains.d);
  const lesson = LESSONS.find((item) => item.key === selectedLesson) ?? LESSONS[0];
  const challenge = CHALLENGES[challengeIndex];
  const perfectTuneKey = challengeActive ? CHALLENGE_PERFECT_KEYS[challengeIndex] : rig;
  const perfectTune = PERFECT_TUNES[perfectTuneKey];
  const perfectSituation = challengeActive
    ? CHALLENGES[challengeIndex].title
    : rig === 'arm' ? 'Gravity arm' : 'Velocity flywheel';
  const isCentered = settled && Math.abs(snapshot.terms.error) <= 0.01 && Math.abs(snapshot.velocity) <= 0.02;
  const controlHealth = isCentered ? 100 : Math.max(0, Math.min(100,
    100 - Math.abs(snapshot.terms.error) * 72 - snapshot.terms.windup * 34
  ));
  const healthLabel = controlHealth > 82 ? 'LOCKED IN' : controlHealth > 58 ? 'STABLE' : controlHealth > 34 ? 'HUNTING' : 'CHAOTIC';
  const termMix = [
    { key: 'p' as const, label: 'P', value: snapshot.terms.p, color: '#2563eb' },
    { key: 'i' as const, label: 'I', value: snapshot.terms.i, color: '#f59e0b' },
    { key: 'd' as const, label: 'D', value: snapshot.terms.d, color: '#ef4444' },
    { key: 'f' as const, label: 'F', value: snapshot.terms.f, color: '#10b981' },
  ];
  const mixTotal = termMix.reduce((sum, term) => sum + Math.abs(term.value), 0);
  const dominantTerm = termMix.reduce((best, term) =>
    Math.abs(term.value) > Math.abs(best.value) ? term : best
  );

  return (
    <main className="app-shell">
      <div className="ambient-layer" aria-hidden="true">
        <span className="ambient-orb ambient-orb-blue" />
        <span className="ambient-orb ambient-orb-amber" />
        <span className="ambient-orb ambient-orb-green" />
        <span className="ambient-grain" />
      </div>
      <nav className="mode-tabs" aria-label="Application view">
        <div>
          <span className="mode-logo">PIDF</span>
          <span className="mode-subtitle">Interactive control lab</span>
        </div>
        <div className="mode-switcher">
          <button type="button" className={activeView === 'dashboard' ? 'active' : ''} onClick={() => switchView('dashboard')}>
            Live Dashboard
          </button>
          <button type="button" className={activeView === 'learn' ? 'active' : ''} onClick={() => switchView('learn')}>
            Learn PIDF
          </button>
        </div>
      </nav>

      {activeView === 'dashboard' ? (
      <div className="view-enter" key="dashboard">
      <section id="top" className="hero">
        <div className="hero-copy">
          <h1>How robots hit their target.</h1>
          <p className="lede">Drag the target. Grab the mass. Feel four numbers pull, remember, brake, and predict.</p>
        </div>
        <div className="hero-lab">
          <div className="hero-rig-column">
            <div className="hero-canvas">
              <RigCanvas
                rig={rig} snapshot={snapshot} activeTerm={activeTerm}
                onTargetChange={setTarget}
                onPositionChange={(position) => simulationRef.current?.setPosition(position)}
                onImpulse={impulse}
              />
            </div>
            <div className="challenge-pills">
              <button type="button" onClick={causeChaos}>💥 Cause Chaos</button>
              <button type="button" onClick={makeSloth}>🐌 Make Sloth</button>
            </div>
            <div className="perfect-dock">
              <div className="dock-actions">
                <div className="control-health">
                  <div className="control-health-head">
                    <span>CONTROL HEALTH</span>
                    <b>{healthLabel}</b>
                  </div>
                  <div
                    className="control-health-track"
                    role="progressbar"
                    aria-label="Control health"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(controlHealth)}
                  >
                    <i
                      style={{
                        width: '100%',
                        transform: `scaleX(${controlHealth / 100})`,
                      }}
                    />
                  </div>
                  <div className="control-health-readout">
                    <span>{controlHealth.toFixed(0)}%</span>
                    <small>Live stability signal</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="perfect-button"
                  aria-expanded={showPerfect}
                  onClick={() => setShowPerfect((open) => !open)}
                >
                  <span>{showPerfect ? 'Hide perfect tune' : 'Show perfect PIDF values'}</span>
                  <b>{showPerfect ? '−' : '+'}</b>
                </button>
              </div>
              <div className="keyboard-hints" aria-label="Keyboard shortcuts">
                <span><kbd>L</kbd> Learn</span>
                <span><kbd>D</kbd> Dashboard</span>
                <span><kbd>R</kbd> Reset</span>
                <span><kbd>Space</kbd> Disturb</span>
              </div>
              {showPerfect && (
                <div className="perfect-panel">
                  <div className="perfect-panel-head">
                    <div>
                      <span>Balanced starting tune</span>
                      <b>{perfectSituation}</b>
                    </div>
                    <button type="button" onClick={applyPerfectTune}>Apply values →</button>
                  </div>
                  <div className="perfect-values">
                    {([
                      ['P', perfectTune.gains.p, 'Spring', 'Pulls the robot toward error quickly.'],
                      ['I', perfectTune.gains.i, 'Memory', 'Removes the small leftover error without becoming wild.'],
                      ['D', perfectTune.gains.d, 'Brake', 'Softens the stop and prevents ringing.'],
                      ['F', perfectTune.gains.f, 'Smart guess', perfectTuneKey === 'flywheel'
                        ? 'Predicts the required velocity effort before error appears.'
                        : perfectTuneKey === 'precision'
                          ? 'Keeps a small open-loop offset while feedback does the precision work.'
                          : 'Carries the known gravity load before error appears.'],
                    ] as const).map(([letter, value, name, reason]) => (
                      <div key={letter} className={`perfect-value perfect-${letter.toLowerCase()}`}>
                        <span>{letter}</span>
                        <b>{value.toFixed(2)}</b>
                        <i>{name}</i>
                        <p>{reason}</p>
                      </div>
                    ))}
                  </div>
                  <p className="perfect-note">
                    These values are tuned for the current situation—not universal constants. The challenge tunes account for friction, load, and the required settling behavior.
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="dashboard-status" aria-label="Live simulation status">
            <span className="dashboard-error mono">ERROR {Math.abs(snapshot.terms.error * 100).toFixed(1)}%</span>
            <button type="button" className="mute-button" onClick={() => setMuted((value) => !value)}>
              {muted ? 'SOUND OFF' : 'SOUND ON'}
            </button>
          </div>
          <ControlPanel
            gains={gains} onGainChange={changeGain} rig={rig} onRigChange={setRig}
            gravity={gravity} friction={friction} noise={noise} extraLoad={extraLoad}
            onToggle={toggle} onNudge={nudge} onReset={reset} presets={PRESETS}
            onPreset={applyPreset} activeTerm={activeTerm} onActiveTerm={setActiveTerm}
          />
          <div className="control-mix" aria-label="Live PIDF control mix">
            <div className="control-mix-head">
              <span>LIVE FORCE MIX</span>
              <b>{dominantTerm.label} DRIVING</b>
            </div>
            <div className="control-mix-list">
              {termMix.map((term) => {
                const strength = mixTotal > 0 ? Math.abs(term.value) / mixTotal * 100 : 0;
                return (
                  <button
                    type="button"
                    key={term.key}
                    className={activeTerm === term.key ? 'active' : ''}
                    onMouseEnter={() => setActiveTerm(term.key)}
                    onMouseLeave={() => setActiveTerm(null)}
                    onFocus={() => setActiveTerm(term.key)}
                    onBlur={() => setActiveTerm(null)}
                    onClick={() => {
                      setActiveTerm(term.key);
                      window.setTimeout(() => setActiveTerm(null), 650);
                    }}
                    aria-label={`Highlight ${term.label} contribution`}
                  >
                    <span className="mix-letter" style={{ color: term.color }}>{term.label}</span>
                    <i><b style={{ width: `${Math.max(4, strength)}%`, background: term.color }} /></i>
                    <span className="mix-value">{term.value.toFixed(2)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="challenge-board" data-reveal>
        <div className="challenge-copy">
          <p className="eyebrow">Challenge mode</p>
          <h2>{challenge.title}</h2>
          <p>{challenge.objective}</p>
          <small>{challenge.hint}</small>
        </div>
        <div className="challenge-missions">
          {CHALLENGES.map((mission, index) => (
            <button
              type="button"
              key={mission.title}
              className={challengeIndex === index ? 'active' : ''}
              onClick={() => {
                setChallengeIndex(index);
                setChallengeWon(false);
                setChallengeFailed(false);
                setChallengeProgress(0);
              }}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <b>{mission.short}</b>
            </button>
          ))}
        </div>
        <div className="challenge-run">
          <div className="challenge-status">
            <span>{challengeActive ? `RUNNING · ${challengeTime.toFixed(1)}S` : challengeWon ? 'MISSION COMPLETE' : challengeFailed ? 'TIME UP · TRY AGAIN' : 'READY'}</span>
            <b>{challengeProgress.toFixed(0)}%</b>
          </div>
          <div className="challenge-progress"><i style={{ width: `${challengeProgress}%` }} /></div>
          <button type="button" onClick={() => startChallenge()}>{challengeActive ? 'Restart mission' : challengeWon ? 'Play again' : 'Start mission'} <span>→</span></button>
        </div>
      </section>

      <section id="playground" className="lab-section" data-reveal>
        <header className="lab-header">
          <div><span className="eyebrow">The full instrument</span><h2>Open the control desk.</h2></div>
          <p>Hover a knob to isolate its force. Drag the target or mass on the canvas.</p>
        </header>
        <div className="score-strip">
          <div><span>OVERSHOOT</span><b>{overshoot.toFixed(1)}%</b></div>
          <div><span>SETTLE TIME</span><b>{settleTime.toFixed(2)}s</b></div>
          <div><span>LIVE STATUS</span><b>{Math.abs(snapshot.terms.i) > 2 ? 'WINDUP CHAOS!' : Math.abs(snapshot.terms.d) > 2 ? 'OVERDAMPED SLOTH' : settled ? 'VIBING ✓' : Math.abs(snapshot.terms.error) > .2 ? 'HUNTING...' : 'GRAVITY WINS'}</b></div>
        </div>
        <TelemetryPlot data={telemetry} snapshot={snapshot} activeTerm={activeTerm} />
        <FormulaCallout gains={gains} error={snapshot.terms.error} integral={snapshot.terms.integral} derivative={derivative} target={snapshot.target} activeTerm={activeTerm} />
      </section>
      </div>
      ) : (
      <section className="learn-section view-enter" key="learn">
        <header className="learn-hero">
          <p className="eyebrow">Guided learning / 4 short lessons</p>
          <h1>Meet the four forces<br />inside a controller.</h1>
          <p>Choose a term. Understand its instinct. Then send it to the live dashboard and watch it move.</p>
        </header>

        <div className="lesson-layout" data-reveal>
          <div className="lesson-picker">
            {LESSONS.map((item, index) => (
              <button
                type="button"
                key={item.key}
                className={`lesson-choice lesson-${item.key} ${selectedLesson === item.key ? 'selected' : ''}`}
                onClick={() => setSelectedLesson(item.key)}
              >
                <span>{String(index + 1).padStart(2, '0')}</span>
                <b>{item.letter}</b>
                <i>{item.short}</i>
              </button>
            ))}
          </div>

          <article key={lesson.key} className={`lesson-detail lesson-detail-${lesson.key}`}>
            <div className="lesson-detail-top">
              <span>{lesson.letter}</span>
              <p>k{lesson.letter} / {lesson.action}</p>
            </div>
            <h2>{lesson.title}</h2>
            <p className="lesson-description">{lesson.description}</p>
            <div className="lesson-notice">
              <b>What to notice</b>
              <p>{lesson.notice}</p>
            </div>
            <div className="lesson-explain">
              <div>
                <b>Picture it</b>
                <p>{lesson.analogy}</p>
              </div>
              <div>
                <b>When to use it</b>
                <p>{lesson.when}</p>
              </div>
            </div>
            <ol className="lesson-steps">
              {lesson.steps.map((step, index) => (
                <li key={step}><span>{index + 1}</span>{step}</li>
              ))}
            </ol>
            <button type="button" className="lesson-demo" onClick={() => tryTerm(lesson.key, lesson.demo)}>
              Try this in the dashboard <span>→</span>
            </button>
          </article>
        </div>

        <div className="learning-formula" data-reveal>
          <span>u(t)</span>
          <b>=</b>
          <span className="formula-p">kP · e</span>
          <b>+</b>
          <span className="formula-i">kI · ∫e</span>
          <b>+</b>
          <span className="formula-d">kD · de/dt</span>
          <b>+</b>
          <span className="formula-f">kF · target</span>
        </div>
      </section>
      )}

      <footer>
        <p>Fixed-timestep integration · 120 Hz · anti-windup clamping</p>
        <a href="https://github.com/hackclub/explorables" target="_blank" rel="noreferrer">Source ↗</a>
      </footer>
    </main>
  );
}

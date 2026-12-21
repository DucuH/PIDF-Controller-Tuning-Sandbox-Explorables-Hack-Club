import { useEffect, useRef } from 'react';
import type { RigType, SimulationSnapshot } from '../simulation/pidf';

interface RigCanvasProps {
  rig: RigType;
  snapshot: SimulationSnapshot;
  onTargetChange: (target: number) => void;
  onPositionChange: (position: number) => void;
  onImpulse: (strength: number) => void;
  activeTerm: 'p' | 'i' | 'd' | 'f' | null;
}

type DragMode = 'target' | 'body' | null;

export function RigCanvas({ rig, snapshot, onTargetChange, onPositionChange, onImpulse, activeTerm }: RigCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragMode = useRef<DragMode>(null);
  const history = useRef<Array<{ position: number; time: number }>>([]);
  const lastSnapshot = useRef(snapshot);
  const pointerStart = useRef({ x: 0, y: 0, time: 0 });
  const particles = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number }>>([]);
  const shake = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const now = performance.now();
    if (Math.abs(snapshot.position - lastSnapshot.current.position) > 0.002) {
      history.current.push({ position: snapshot.position, time: now });
    }
    lastSnapshot.current = snapshot;
    history.current = history.current.filter((item) => now - item.time < 650).slice(-16);

    context.clearRect(0, 0, width, height);
    const shakeAmount = shake.current;
    if (shakeAmount > 0.1) {
      context.translate((Math.random() - .5) * shakeAmount, (Math.random() - .5) * shakeAmount);
      shake.current *= .84;
    }
    context.fillStyle = '#FAF9F6';
    context.fillRect(0, 0, width, height);
    drawGrid(context, width, height);
    if (rig === 'arm') drawArm(context, width, height, snapshot, history.current, activeTerm);
    else drawFlywheel(context, width, height, snapshot, history.current, activeTerm);
    drawParticles(context, particles.current);
    if (Math.abs(snapshot.terms.i) > 2.2) shake.current = 4;
  }, [rig, snapshot, activeTerm]);

  const pointerValue = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  };

  const setFromPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointerValue(event);
    if (rig === 'flywheel') {
      const cx = point.width * 0.48;
      const cy = point.height * 0.49;
      let angle = Math.atan2(point.y - cy, point.x - cx) / (Math.PI * 2);
      if (angle < 0) angle += 1;
      const value = Math.max(0.05, Math.min(0.95, angle));
      if (dragMode.current === 'target') onTargetChange(value);
      else if (dragMode.current === 'body') onPositionChange(value);
    } else if (dragMode.current === 'target') {
      onTargetChange(Math.max(0.05, Math.min(0.95, 1 - point.y / point.height)));
    } else if (dragMode.current === 'body') {
      onPositionChange(Math.max(0.05, Math.min(0.95, 1 - point.y / point.height)));
    }
  };

  const burst = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointerValue(event);
    for (let i = 0; i < 14; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 4;
      particles.current.push({ x: point.x, y: point.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1 });
    }
    if (Math.abs(snapshot.terms.i) > 1.4 || Math.abs(snapshot.terms.d) > 1.6) shake.current = 5;
  };

  return (
    <div className="rig-frame">
      <canvas
        ref={canvasRef}
        className="rig-canvas"
        aria-label={`Interactive ${rig === 'arm' ? 'gravity arm' : 'velocity flywheel'} simulation`}
        onPointerDown={(event) => {
          const point = pointerValue(event);
          if (rig === 'flywheel') {
            const cx = point.width * 0.48;
            const cy = point.height * 0.49;
            let pointerAngle = Math.atan2(point.y - cy, point.x - cx) / (Math.PI * 2);
            if (pointerAngle < 0) pointerAngle += 1;
            const targetDistance = Math.abs(pointerAngle - snapshot.target);
            const bodyDistance = Math.abs(pointerAngle - snapshot.position);
            dragMode.current = targetDistance < 0.11 ? 'target' : bodyDistance < 0.15 ? 'body' : null;
          } else {
            const targetY = point.height * (1 - snapshot.target);
            const bodyY = point.height * (1 - snapshot.position);
            dragMode.current = Math.abs(point.y - targetY) < 26 ? 'target' : Math.abs(point.y - bodyY) < 38 ? 'body' : null;
          }
          if (dragMode.current) {
            event.currentTarget.setPointerCapture(event.pointerId);
            setFromPointer(event);
            pointerStart.current = { x: event.clientX, y: event.clientY, time: performance.now() };
          }
        }}
        onPointerMove={(event) => {
          if (dragMode.current) setFromPointer(event);
        }}
        onPointerUp={(event) => {
          if (dragMode.current === 'body') {
            const elapsed = Math.max(16, performance.now() - pointerStart.current.time);
            const velocity = Math.hypot(event.clientX - pointerStart.current.x, event.clientY - pointerStart.current.y) / elapsed;
            if (velocity > .25) onImpulse(Math.min(.45, velocity * .28));
          }
          burst(event);
          dragMode.current = null;
        }}
        onPointerCancel={() => { dragMode.current = null; }}
      />
      <div className="rig-hint">DRAG TARGET · GRAB MASS</div>
    </div>
  );
}

function drawGrid(context: CanvasRenderingContext2D, width: number, height: number) {
  context.strokeStyle = '#E5E3DC';
  context.lineWidth = 1;
  for (let x = 0; x < width; x += 32) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke();
  }

  for (let y = 0; y < height; y += 32) {
    context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
  }
  context.strokeStyle = '#D4D1C8';
  for (let x = 0; x < width; x += 128) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke();
  }
  for (let y = 0; y < height; y += 128) {
    context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
  }
}

function drawParticles(context: CanvasRenderingContext2D, particles: Array<{ x: number; y: number; vx: number; vy: number; life: number }>) {
  particles.forEach((particle) => {
    context.globalAlpha = particle.life;
    context.fillStyle = '#EF4444';
    context.fillRect(particle.x, particle.y, 3, 3);
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.vx *= .94;
    particle.vy = particle.vy * .94 + .12;
    particle.life -= .045;
  });
  context.globalAlpha = 1;
  for (let i = particles.length - 1; i >= 0; i -= 1) if (particles[i].life <= 0) particles.splice(i, 1);
}

function arrow(context: CanvasRenderingContext2D, x: number, y: number, length: number, color: string, label: string, dimmed: boolean) {
  context.save();
  context.globalAlpha = dimmed ? 0.18 : 1;
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(x, y);
  context.lineTo(x + length, y);
  context.stroke();
  context.beginPath();
  context.moveTo(x + length, y);
  context.lineTo(x + length - 8, y - 5);
  context.lineTo(x + length - 8, y + 5);
  context.fill();
  context.font = '700 10px JetBrains Mono, monospace';
  context.fillText(label, x + length + 10, y + 4);
  context.restore();
}

function drawArm(context: CanvasRenderingContext2D, width: number, height: number, snapshot: SimulationSnapshot, history: Array<{ position: number }>, activeTerm: 'p' | 'i' | 'd' | 'f' | null) {
  const railX = width * 0.24;
  const top = 62;
  const bottom = height - 64;
  const targetY = bottom - snapshot.target * (bottom - top);
  const actualY = bottom - snapshot.position * (bottom - top);
  context.strokeStyle = '#A7A39A';
  context.lineWidth = 2;
  context.beginPath(); context.moveTo(railX, top); context.lineTo(railX, bottom); context.stroke();
  context.setLineDash([6, 7]);
  context.strokeStyle = '#1A1A1A';
  context.beginPath(); context.moveTo(railX - 26, targetY); context.lineTo(width - 42, targetY); context.stroke();
  context.setLineDash([]);
  context.fillStyle = 'rgba(16,185,129,.13)';
  context.fillRect(railX - 92, targetY - 12, width - railX + 55, 24);
  context.strokeStyle = '#10B981';
  context.lineWidth = 1;
  context.strokeRect(railX - 92, targetY - 12, width - railX + 55, 24);

  history.forEach((item, index) => {
    const y = bottom - item.position * (bottom - top);
    context.globalAlpha = (index / history.length) * 0.12;
    context.fillStyle = '#1A1A1A';
    context.fillRect(railX - 22, y - 16, 44, 32);
  });
  context.globalAlpha = 1;

  context.fillStyle = '#1A1A1A';
  context.fillRect(railX - 32, actualY - 24, 64, 48);
  context.fillStyle = '#2563EB';
  context.beginPath(); context.arc(railX - 21, actualY - 13, 4, 0, Math.PI * 2); context.fill();
  context.beginPath(); context.arc(railX + 21, actualY + 13, 4, 0, Math.PI * 2); context.fill();
  context.fillStyle = '#FAF9F6';
  context.font = '700 12px JetBrains Mono, monospace';
  context.textAlign = 'center';
  context.fillText('M', railX, actualY + 4);
  context.textAlign = 'left';

  const forceX = railX + 54;
  const forceY = actualY;
  const terms = [
    ['p', snapshot.terms.p, '#2563EB'],
    ['i', snapshot.terms.i, '#F59E0B'],
    ['d', snapshot.terms.d, '#EF4444'],
    ['f', snapshot.terms.f, '#10B981'],
  ] as const;
  terms.forEach(([key, value, color], index) => {
    arrow(context, forceX, forceY - 38 + index * 19, Math.max(10, Math.min(160, Math.abs(value) * 38)) * (value < 0 ? -1 : 1), color, key.toUpperCase(), activeTerm !== null && activeTerm !== key);
  });
  const springStrength = Math.min(1, Math.abs(snapshot.terms.p) / 4);
  context.strokeStyle = '#2563EB';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(railX - 32, actualY);
  for (let i = 0; i < 8; i += 1) {
    const x = railX - 32 - i * (10 + springStrength * 5);
    const y = actualY + (i % 2 ? 8 : -8);
    context.lineTo(x, y);
  }
  context.stroke();
  if (Math.abs(snapshot.terms.d) > 1.2) {
    context.fillStyle = '#EF4444';
    for (let i = 0; i < 5; i += 1) {
      context.beginPath();
      context.arc(railX + 38 + i * 8, actualY + (i % 2 ? 18 : -18), 2 + i % 2, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.fillStyle = '#1A1A1A';
  context.font = '700 11px JetBrains Mono, monospace';
  context.fillText(`TARGET ${(snapshot.target * 100).toFixed(0)}%`, railX + 18, targetY - 12);
  context.fillText(`ACTUAL ${(snapshot.position * 100).toFixed(0)}%`, railX + 18, actualY + 42);
}

function drawFlywheel(context: CanvasRenderingContext2D, width: number, height: number, snapshot: SimulationSnapshot, history: Array<{ position: number }>, activeTerm: 'p' | 'i' | 'd' | 'f' | null) {
  const cx = width * 0.48;
  const cy = height * 0.49;
  const radius = Math.min(width, height) * 0.28;
  context.strokeStyle = '#A7A39A';
  context.lineWidth = 2;
  context.beginPath(); context.arc(cx, cy, radius, 0, Math.PI * 2); context.stroke();
  history.forEach((item, index) => {
    const angle = item.position * Math.PI * 2;
    context.globalAlpha = (index / history.length) * 0.14;
    context.strokeStyle = '#1A1A1A';
    context.beginPath(); context.moveTo(cx, cy); context.lineTo(cx + Math.cos(angle) * radius * .78, cy + Math.sin(angle) * radius * .78); context.stroke();
  });
  context.globalAlpha = 1;
  context.strokeStyle = '#1A1A1A';
  context.lineWidth = 8;
  const angle = snapshot.position * Math.PI * 2;
  context.beginPath(); context.moveTo(cx, cy); context.lineTo(cx + Math.cos(angle) * radius * .78, cy + Math.sin(angle) * radius * .78); context.stroke();
  context.fillStyle = '#1A1A1A';
  context.beginPath(); context.arc(cx, cy, 12, 0, Math.PI * 2); context.fill();
  context.setLineDash([5, 6]);
  context.strokeStyle = '#1A1A1A';
  context.beginPath();
  context.moveTo(cx, cy);
  context.lineTo(cx + Math.cos(snapshot.target * Math.PI * 2) * radius, cy + Math.sin(snapshot.target * Math.PI * 2) * radius);
  context.stroke();
  context.setLineDash([]);
  const terms = [
    ['p', snapshot.terms.p, '#2563EB'], ['i', snapshot.terms.i, '#F59E0B'],
    ['d', snapshot.terms.d, '#EF4444'], ['f', snapshot.terms.f, '#10B981'],
  ] as const;
  terms.forEach(([key, value, color], index) => {
    arrow(context, cx + radius + 26, cy - 52 + index * 22, Math.max(10, Math.min(120, Math.abs(value) * 26)) * (value < 0 ? -1 : 1), color, key.toUpperCase(), activeTerm !== null && activeTerm !== key);
  });
  context.fillStyle = '#1A1A1A';
  context.font = '700 11px JetBrains Mono, monospace';
  context.textAlign = 'center';
  context.fillText(`${(snapshot.position * 120).toFixed(0)} RPM`, cx, cy + radius + 40);
  context.textAlign = 'left';
}

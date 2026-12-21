import { useEffect, useRef } from 'react';
import type { SimulationSnapshot } from '../simulation/pidf';

export interface TelemetryPoint {
  position: number;
  target: number;
  p: number;
  i: number;
  d: number;
  f: number;
}

interface TelemetryPlotProps {
  data: TelemetryPoint[];
  snapshot: SimulationSnapshot;
  activeTerm: 'p' | 'i' | 'd' | 'f' | null;
}

export function TelemetryPlot({ data, snapshot, activeTerm }: TelemetryPlotProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const width = rect.width;
    const height = rect.height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#111315';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#37413f';
    context.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const y = (height / 4) * i;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    const drawLine = (getter: (point: TelemetryPoint) => number, color: string, scale = 1, dashed = false) => {
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.setLineDash(dashed ? [7, 7] : []);
      context.beginPath();
      data.forEach((point, index) => {
        const x = (index / Math.max(1, data.length - 1)) * width;
        const y = height - Math.max(0.04, Math.min(0.96, getter(point) * scale)) * height;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    };
    drawLine((point) => point.target, '#E6E8EB', 1, true);
    drawLine((point) => point.position, '#f5f1e8');

    const barWidth = Math.max(6, width / 80);
    const barY = height - 8;
    const colors = ['#2563EB', '#F59E0B', '#EF4444', '#10B981'];
    const terms = [snapshot.terms.p, snapshot.terms.i, snapshot.terms.d, snapshot.terms.f];
    terms.forEach((term, index) => {
      const normalized = Math.min(1, Math.abs(term) / 2.4);
      const barHeight = normalized * (height * 0.26);
      context.fillStyle = colors[index];
      context.globalAlpha = activeTerm && activeTerm !== ['p', 'i', 'd', 'f'][index] ? 0.18 : 1;
      context.fillRect(width - 28 - index * (barWidth + 4), barY - barHeight, barWidth, barHeight);
    });
    context.globalAlpha = 1;
  }, [data, snapshot, activeTerm]);

  return (
    <div className="scope">
      <canvas ref={canvasRef} className="h-full w-full" aria-label="Live PIDF telemetry plot" />
      <div className="scope-legend">
        <span><i />Setpoint</span><span><i />Actual</span><span>P I D F</span>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

export type CostPoint = { id: string; date: string; cost: number; label: string; detail: string };

const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 64 };

function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) return [min];
  const step0 = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

/**
 * Costo real por lote a lo largo del tiempo (una serie). Línea de 2 px,
 * marcadores de 8 px, cuadrícula discreta, regla + tooltip al pasar el cursor o
 * tocar. La tabla de lotes debajo es la vista accesible de los mismos datos.
 */
export function CostChart({ points, format }: { points: CostPoint[]; format: (n: number) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (points.length === 0) return null;
  const costs = points.map((p) => p.cost);
  const lo = Math.min(...costs);
  const hi = Math.max(...costs);
  const span = hi - lo || hi * 0.1 || 1;
  const ticks = niceTicks(Math.max(0, lo - span * 0.2), hi + span * 0.2);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1] === yMin ? yMin + 1 : ticks[ticks.length - 1];
  const innerW = width - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.cost).toFixed(1)}`).join(" ");
  const active = hover == null ? null : points[hover];

  function pick(clientX: number) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const px = clientX - rect.left;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    setHover(best);
  }

  return (
    <div ref={ref} className="relative w-full select-none">
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`Costo real por compra: de ${format(points[0].cost)} a ${format(points[points.length - 1].cost)}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        className="touch-pan-y"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px]">
              {format(t)}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i === 0 || i === points.length - 1 || points.length <= 6 ? (
            <text
              key={p.id}
              x={x(i)}
              y={H - 8}
              textAnchor={
                points.length === 1 ? "middle" : i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"
              }
              className="fill-muted-foreground text-[11px]"
            >
              {p.label}
            </text>
          ) : null,
        )}
        {active && hover != null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={PAD.top}
            y2={PAD.top + innerH}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 3"
            strokeWidth={1}
          />
        )}
        <path d={path} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.cost)}
            r={hover === i ? 5.5 : 4}
            fill="var(--primary)"
            stroke="var(--card)"
            strokeWidth={2}
          />
        ))}
        {/* Etiqueta directa solo en el último punto. */}
        <text
          x={x(points.length - 1)}
          y={y(points[points.length - 1].cost) - 12}
          textAnchor={points.length === 1 ? "middle" : "end"}
          className="fill-foreground text-[12px] font-medium"
        >
          {format(points[points.length - 1].cost)}
        </text>
      </svg>
      {active && hover != null && (
        <div
          role="status"
          className="pointer-events-none absolute top-1 z-10 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
          style={{
            left: Math.min(Math.max(x(hover) - 90, 0), width - 180),
            width: 180,
          }}
        >
          <p className="font-medium text-foreground">{format(active.cost)}</p>
          <p className="text-muted-foreground">{active.label}</p>
          <p className="text-muted-foreground">{active.detail}</p>
        </div>
      )}
    </div>
  );
}

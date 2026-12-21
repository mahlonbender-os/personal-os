'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { addCalendarMonths, easternToday, formatEasternMonthDay } from '@/lib/dates';

export type ChartPoint = { date: string; value: number };

const SLICE_COLORS = [
  'var(--amber)',
  'var(--green)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--transfer)',
];

function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function layout(
  points: ChartPoint[],
  width: number,
  height: number,
  padX: number,
  padY: number,
  scale?: { minV: number; maxV: number },
  extraValues: number[] = [],
) {
  const values = points.map((p) => p.value).concat(extraValues.filter((value) => Number.isFinite(value)));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padRatio = extraValues.length ? 0.18 : 0.12;
  const pad = (max - min) * padRatio || Math.abs(max) * 0.08 || 1;
  const minV = scale?.minV ?? min - pad;
  const maxV = scale?.maxV ?? max + pad;
  const span = maxV - minV || 1;
  const coords = points.map((point, index) => {
    const x = points.length === 1
      ? width / 2
      : padX + (index / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((point.value - minV) / span) * (height - padY * 2);
    return { x, y };
  });
  return { coords, min, max, minV, maxV };
}

function valueY(value: number, height: number, padY: number, minV: number, maxV: number): number {
  const span = maxV - minV || 1;
  return height - padY - ((value - minV) / span) * (height - padY * 2);
}

function filterRange(points: ChartPoint[], months: number | null): ChartPoint[] {
  const sorted = [...points]
    .filter((p) => p && /^\d{4}-\d{2}-\d{2}/.test(p.date) && Number.isFinite(p.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (months == null) return sorted;
  const cutoff = addCalendarMonths(easternToday(), -months);
  const filtered = sorted.filter((p) => p.date.slice(0, 10) >= cutoff);
  return filtered.length ? filtered : sorted.slice(-1);
}

export function Chart({
  points,
  color = 'var(--amber)',
  formatValue,
  ranges,
  range,
  onRange,
  overlay,
  overlaySolid = false,
  referenceLine,
  height = 148,
  ariaLabel = 'Chart',
}: {
  points: ChartPoint[];
  color?: string;
  formatValue: (value: number) => string;
  ranges?: { id: string; label: string; months: number | null }[];
  range?: string;
  onRange?: (id: string) => void;
  overlay?: { points: ChartPoint[]; color: string };
  overlaySolid?: boolean;
  referenceLine?: { value: number; label?: string; color?: string };
  height?: number;
  ariaLabel?: string;
}) {
  const gradientId = `fill-${useId().replace(/:/g, '')}`;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const width = 360;
  const padX = 8;
  const padY = referenceLine ? 18 : 16;
  const shown = useMemo(() => {
    const months = ranges?.find((item) => item.id === range)?.months ?? null;
    return filterRange(points, ranges ? months : null);
  }, [points, ranges, range]);

  if (shown.length === 0) {
    return <p className="t-micro py-6 text-center text-muted">Not enough history to chart</p>;
  }

  const extraValues: number[] = [];
  if (referenceLine && Number.isFinite(referenceLine.value)) {
    extraValues.push(referenceLine.value);
    if (overlay) {
      for (const point of overlay.points) {
        if (Number.isFinite(point.value)) extraValues.push(point.value);
      }
    }
  }

  const placed = layout(shown, width, height, padX, padY, undefined, extraValues);
  const coords = placed.coords;
  const line = smoothPath(coords);
  const area = `${line} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
  const overlayCoords = overlay
    ? layout(
      shown.map((point) => {
        const hit = overlay.points.find((item) => item.date.slice(0, 10) === point.date.slice(0, 10));
        return { date: point.date, value: hit && Number.isFinite(hit.value) ? hit.value : point.value };
      }),
      width,
      height,
      padX,
      padY,
      { minV: placed.minV, maxV: placed.maxV },
    ).coords
    : [];
  const showDots = shown.length <= 2 || Boolean(referenceLine);
  const referenceY = referenceLine && Number.isFinite(referenceLine.value)
    ? valueY(referenceLine.value, height, padY, placed.minV, placed.maxV)
    : null;
  const referenceColor = referenceLine?.color || 'var(--text-muted)';
  const referenceLabel = referenceLine?.label;
  const labelAbove = referenceY != null && referenceY > 28;

  function pick(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    let bestDist = Infinity;
    coords.forEach((point, index) => {
      const dist = Math.abs(point.x - x);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    });
    setActive(best);
  }

  const held = active != null ? shown[active] : null;

  return (
    <div>
      {ranges && onRange ? (
        <div className="mb-3 flex gap-1">
          {ranges.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onRange(item.id)}
              className={`press rounded-full border px-2.5 py-1 t-micro font-semibold ${
                range === item.id
                  ? 'border-amber/40 bg-amber/15 text-amber'
                  : 'border-hairline text-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="relative">
        {held ? (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-hairline bg-surface-3 px-2 py-1"
            style={{ left: `${(coords[active!].x / width) * 100}%` }}
          >
            <p className="font-mono text-[13px] text-white">{formatValue(held.value)}</p>
            <p className="t-micro text-muted">{formatEasternMonthDay(held.date)}</p>
          </div>
        ) : null}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          style={{ height, touchAction: 'none' }}
          role="img"
          aria-label={ariaLabel}
          onPointerDown={(event) => pick(event.clientX)}
          onPointerMove={(event) => {
            if (event.buttons > 0) pick(event.clientX);
          }}
          onPointerUp={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {referenceY != null ? (
            <>
              <line
                x1={padX}
                y1={referenceY}
                x2={width - padX}
                y2={referenceY}
                stroke={referenceColor}
                strokeWidth="1.25"
                strokeDasharray="5 4"
              />
              {referenceLabel ? (
                <text
                  x={width - padX}
                  y={labelAbove ? referenceY - 6 : referenceY + 14}
                  textAnchor="end"
                  fill={referenceColor}
                  fontSize="11"
                  fontFamily="var(--font-plex), monospace"
                >
                  {referenceLabel}
                </text>
              ) : null}
            </>
          ) : null}
          {shown.length > 1 ? <path d={area} fill={`url(#${gradientId})`} /> : null}
          {shown.length > 1 ? (
            <path d={line} fill="none" stroke={color} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
          ) : null}
          {overlayCoords.length > 1 ? (
            <path
              d={smoothPath(overlayCoords)}
              fill="none"
              stroke={overlay?.color}
              strokeWidth="1.5"
              strokeDasharray={overlaySolid ? undefined : '4 3'}
            />
          ) : null}
          {showDots ? coords.map((point, index) => (
            <circle
              key={`${shown[index].date}-${index}`}
              cx={point.x}
              cy={point.y}
              r={shown.length === 1 ? 5 : 3.25}
              fill={color}
            />
          )) : null}
          {active != null ? (
            <circle cx={coords[active].x} cy={coords[active].y} r="4" fill="var(--surface-2)" stroke={color} strokeWidth="2" />
          ) : null}
        </svg>
      </div>
    </div>
  );
}

export function Sparkline({
  points,
  color = 'var(--amber)',
  className = '',
}: {
  points: ChartPoint[];
  color?: string;
  className?: string;
}) {
  const gradientId = `spark-${useId().replace(/:/g, '')}`;
  const shown = filterRange(points, null);
  if (shown.length < 2) return <div className={`h-9 ${className}`} />;
  const width = 140;
  const height = 36;
  const { coords } = layout(shown, width, height, 2, 4);
  const line = smoothPath(coords);
  const area = `${line} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={`h-9 w-full ${className}`} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function Bars({
  groups,
  formatValue,
}: {
  groups: { label: string; bars: { value: number; color: string }[] }[];
  formatValue?: (value: number) => string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...groups.flatMap((group) => group.bars.map((bar) => Math.abs(bar.value))));
  if (groups.length === 0) return <p className="t-micro py-6 text-center text-muted">Nothing to chart yet</p>;
  return (
    <div>
      <div className="flex h-28 items-end gap-2">
        {groups.map((group, index) => (
          <button
            key={group.label}
            type="button"
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            onPointerDown={() => setActive(index)}
            onPointerUp={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
          >
            <div className="flex w-full flex-1 items-end justify-center gap-1">
              {group.bars.map((bar, barIndex) => (
                <div
                  key={barIndex}
                  className="w-2 rounded-t-sm"
                  style={{
                    height: `${Math.max((Math.abs(bar.value) / max) * 100, bar.value ? 4 : 0)}%`,
                    background: bar.color,
                  }}
                />
              ))}
            </div>
            <span className="t-micro mt-1 text-muted">{group.label}</span>
          </button>
        ))}
      </div>
      {active != null && formatValue ? (
        <p className="t-micro mt-2 text-center font-mono text-secondary">
          {groups[active].label}{' '}
          {groups[active].bars.map((bar) => formatValue(bar.value)).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

export function Ring({
  value,
  max = 100,
  label,
  caption,
  color = 'var(--amber)',
}: {
  value: number | null;
  max?: number;
  label: string;
  caption?: string;
  color?: string;
}) {
  const r = 36;
  const circ = 2 * Math.PI * r;
  const pct = value == null || !Number.isFinite(value) || max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <div className="flex items-center gap-3">
      <svg width="88" height="88" viewBox="0 0 88 88" aria-label={label}>
        <circle cx="44" cy="44" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${circ * pct} ${circ}`}
          transform="rotate(-90 44 44)"
        />
        <text x="44" y="48" textAnchor="middle" fill="white" fontSize="13" fontFamily="var(--font-plex), monospace">
          {value == null ? '—' : `${Math.round(value)}`}
        </text>
      </svg>
      <div className="min-w-0">
        <p className="t-label text-muted">{label}</p>
        {caption ? <p className="t-caption mt-1 text-secondary">{caption}</p> : null}
      </div>
    </div>
  );
}

export function Gauge({
  value,
  max = 100,
  label,
  caption,
  color = 'var(--amber)',
}: {
  value: number | null;
  max?: number;
  label: string;
  caption?: string;
  color?: string;
}) {
  const r = 42;
  const arc = Math.PI * r * 1.5;
  const pct = value == null || !Number.isFinite(value) || max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <div className="flex flex-col items-center">
      <svg width="140" height="100" viewBox="0 0 140 100" aria-label={label}>
        <path
          d="M22 78 A48 48 0 1 1 118 78"
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d="M22 78 A48 48 0 1 1 118 78"
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${arc * pct} ${arc}`}
        />
        <text x="70" y="72" textAnchor="middle" fill="white" fontSize="18" fontFamily="var(--font-plex), monospace">
          {value == null ? '—' : `${Math.round(value)}%`}
        </text>
      </svg>
      <p className="t-label text-muted">{label}</p>
      {caption ? <p className="t-micro mt-1 text-center text-secondary">{caption}</p> : null}
    </div>
  );
}

export function Donut({
  slices,
  formatValue,
}: {
  slices: { label: string; value: number; color?: string }[];
  formatValue: (value: number) => string;
}) {
  const total = slices.reduce((sum, slice) => sum + Math.max(slice.value, 0), 0);
  const [active, setActive] = useState<number | null>(null);
  if (total <= 0) return <p className="t-micro py-6 text-center text-muted">No spending to chart</p>;
  const r = 42;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg width="120" height="120" viewBox="0 0 120 120" className="shrink-0">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="14" />
        {slices.map((slice, index) => {
          const portion = Math.max(slice.value, 0) / total;
          const dash = circ * portion;
          const node = (
            <circle
              key={slice.label}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke={slice.color || SLICE_COLORS[index % SLICE_COLORS.length]}
              strokeWidth={active === index ? 16 : 14}
              strokeDasharray={`${dash} ${circ - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 60 60)"
              onPointerDown={() => setActive(index)}
              onPointerUp={() => setActive(null)}
            />
          );
          offset += dash;
          return node;
        })}
        <text x="60" y="64" textAnchor="middle" fill="white" fontSize="11" fontFamily="var(--font-plex), monospace">
          {formatValue(active == null ? total : slices[active].value)}
        </text>
      </svg>
      <div className="min-w-0 flex-1 space-y-1.5">
        {slices.slice(0, 6).map((slice, index) => (
          <div key={slice.label} className="flex items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: slice.color || SLICE_COLORS[index % SLICE_COLORS.length] }}
            />
            <span className="t-micro min-w-0 flex-1 truncate text-secondary">{slice.label}</span>
            <span className="t-micro shrink-0 font-mono text-white">{formatValue(slice.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const CHART_RANGES = [
  { id: '1M', label: '1M', months: 1 },
  { id: '3M', label: '3M', months: 3 },
  { id: '1Y', label: '1Y', months: 12 },
  { id: 'All', label: 'All', months: null },
] as const;

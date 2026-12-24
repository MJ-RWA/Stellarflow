import { useId } from 'react';
import type { PricePoint } from '../lib/prices';

interface PriceChartProps {
  points: PricePoint[];
  isPositive: boolean;
}

function formatUsdLabel(price: number): string {
  return price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(4)}`;
}

export default function PriceChart({ points, isPositive }: PriceChartProps) {
  const gradientId = useId();
  const width = 360;
  const height = 160;
  const padX = 10;
  const padY = 20;

  if (points.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-stellar-700 text-sm font-body">
        No price data available
      </div>
    );
  }

  let minPrice = points[0].price;
  let maxPrice = points[0].price;
  for (const pt of points) {
    if (pt.price < minPrice) minPrice = pt.price;
    if (pt.price > maxPrice) maxPrice = pt.price;
  }
  const span = maxPrice - minPrice;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((pt, index) => {
    const x = points.length === 1 ? width / 2 : padX + (index / (points.length - 1)) * innerW;
    const normalizedY = span === 0 ? 0.5 : (pt.price - minPrice) / span;
    const y = padY + innerH - normalizedY * innerH;
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  });

  const polylinePoints = coords.map(c => `${c.x},${c.y}`).join(' ');
  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaPoints = `${first.x},${height - padY} ${polylinePoints} ${last.x},${height - padY}`;
  const strokeColor = isPositive ? '#34d399' : '#f87171';

  return (
    <div className="w-full">
      <div className="flex justify-between text-[11px] font-mono text-stellar-600 mb-1 px-1">
        <span>High {formatUsdLabel(maxPrice)}</span>
        <span>Low {formatUsdLabel(minPrice)}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40 overflow-visible" role="img" aria-label="Asset price chart">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill={`url(#${gradientId})`} />
        <polyline fill="none" stroke={strokeColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={polylinePoints} />
        <circle cx={last.x} cy={last.y} r="4" fill={strokeColor} />
      </svg>
    </div>
  );
}

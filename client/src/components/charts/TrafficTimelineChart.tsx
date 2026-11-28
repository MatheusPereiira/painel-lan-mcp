import React from 'react';
import { TrafficBucket } from '../../types/models';

interface Props {
  traffic: TrafficBucket[];
}

export const TrafficTimelineChart: React.FC<Props> = ({ traffic }) => {
  const points = React.useMemo(() => {
    const buckets = new Map<number, { count: number; bytes: number }>();
    for (const group of traffic ?? []) {
      const time = Number(group.key?.time_bucket_start);
      const count = Number(group.count);
      const bytes = Number(group.bytes ?? 0);
      if (Number.isFinite(time) && Number.isFinite(count)) {
        const prev = buckets.get(time) ?? { count: 0, bytes: 0 };
        buckets.set(time, { count: prev.count + count, bytes: prev.bytes + bytes });
      }
    }
    return [...buckets.entries()]
      .map(([time, val]) => ({ time, count: val.count, bytes: val.bytes }))
      .sort((a, b) => a.time - b.time);
  }, [traffic]);

  const maxCount = points.length ? Math.max(...points.map((p) => p.count), 1) : 800;
  const maxTime = points.length ? Math.max(...points.map((p) => p.time), 1) : 1;

  const linePath = React.useMemo(() => {
    if (!points.length) return 'M0 240 L760 240';
    if (points.length === 1) {
      const y = (240 - (points[0].count / maxCount) * 205).toFixed(1);
      return `M0 ${y} L760 ${y}`;
    }
    return points
      .map((point, index) => {
        const x = ((point.time / maxTime) * 760).toFixed(1);
        const y = (240 - (point.count / maxCount) * 205).toFixed(1);
        return `${index ? 'L' : 'M'}${x} ${y}`;
      })
      .join(' ');
  }, [points, maxCount, maxTime]);

  const areaPath = points.length ? `${linePath} L760 240 L0 240Z` : 'M0 240 L760 240 L760 240 L0 240Z';
  const yTicks = [maxCount, maxCount * 0.75, maxCount * 0.5, maxCount * 0.25, 0].map((v) =>
    Math.round(v).toLocaleString('pt-BR')
  );
  const quarter = maxTime / 4;
  const xLabels = points.length
    ? [0, quarter, quarter * 2, quarter * 3, maxTime].map((value) => `T+${Math.round(value)}s`)
    : ['0s', '—', '—', '—', '—'];

  return (
    <div className="relative h-[265px] ml-12 mr-4 mb-2">
      <div className="absolute right-[calc(100%+12px)] top-1 bottom-9 flex flex-col justify-between text-[#536b83] text-[11px] font-mono">
        {yTicks.map((label, idx) => (
          <span key={idx}>{label}</span>
        ))}
      </div>

      <svg
        className="w-full h-[225px] overflow-visible"
        viewBox="0 0 760 260"
        preserveAspectRatio="none"
        role="img"
        aria-label="Pacotes por segundo da captura real"
      >
        <defs>
          <linearGradient id="area-blue" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2e8cff" stopOpacity=".36" />
            <stop offset="1" stopColor="#2e8cff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g stroke="rgba(130,160,190,0.09)" strokeWidth="1" strokeDasharray="3 5">
          <line x1="0" y1="20" x2="760" y2="20" />
          <line x1="0" y1="75" x2="760" y2="75" />
          <line x1="0" y1="130" x2="760" y2="130" />
          <line x1="0" y1="185" x2="760" y2="185" />
          <line x1="0" y1="240" x2="760" y2="240" />
        </g>
        <path fill="url(#area-blue)" d={areaPath} />
        <path
          fill="none"
          stroke="#2e8cff"
          strokeWidth="2.2"
          vectorEffect="non-scaling-stroke"
          d={linePath}
        />
      </svg>

      {!points.length && (
        <div className="absolute inset-x-5 top-16 flex flex-col items-center text-center pointer-events-none">
          <strong className="text-xs text-[#a8bdd0]">Sem tráfego analisado</strong>
          <span className="mt-1 text-xs text-[#8ba1ba]">
            Inicie uma captura real ou o Radar da Rede Local para preencher esta linha do tempo.
          </span>
        </div>
      )}

      <div className="flex justify-between text-[#536b83] text-[11px] font-mono pt-1">
        {xLabels.map((lbl, idx) => (
          <span key={idx}>{lbl}</span>
        ))}
      </div>
    </div>
  );
};

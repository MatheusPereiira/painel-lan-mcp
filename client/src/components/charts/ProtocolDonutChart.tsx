import React from 'react';
import { ProtocolMetric } from '../../types/models';

interface Props {
  protocols: ProtocolMetric[];
  onSelectProtocolFilter?: (proto: string) => void;
}

const COLORS = ['#2e8cff', '#28d7d7', '#8a6cff', '#ffb54a', '#ff5f6d', '#4bd49b'];

export const ProtocolDonutChart: React.FC<Props> = ({ protocols, onSelectProtocolFilter }) => {
  const totalFrames = protocols.reduce((acc, p) => acc + p.frames, 0);

  // Build dynamic conic-gradient from real protocol percentages
  const gradientStyle = React.useMemo(() => {
    if (!protocols.length || totalFrames === 0) {
      return { background: 'conic-gradient(#23384d 0 100%)' };
    }
    let cursor = 0;
    const stops: string[] = [];
    protocols.slice(0, 6).forEach((p, idx) => {
      const share = (p.frames / totalFrames) * 100;
      const start = cursor.toFixed(1);
      cursor = Math.min(100, cursor + share);
      const end = cursor.toFixed(1);
      stops.push(`${COLORS[idx % COLORS.length]} ${start}% ${end}%`);
    });
    if (cursor < 100) {
      stops.push(`#33485d ${cursor.toFixed(1)}% 100%`);
    }
    return { background: `conic-gradient(${stops.join(', ')})` };
  }, [protocols, totalFrames]);

  return (
    <div className="flex flex-col">
      <div className="grid place-items-center py-3">
        <div
          className="relative w-36 h-36 rounded-full shadow-[0_0_25px_rgba(46,140,255,0.1)]"
          style={gradientStyle}
          role="img"
          aria-label={`${protocols.length} protocolos observados`}
        >
          <div className="absolute inset-4 rounded-full bg-[#0c1b2c] shadow-inner grid place-content-center text-center">
            <strong className="text-2xl font-bold text-[#eef6ff]">{protocols.length}</strong>
            <span className="text-xs text-[#8ba1ba]">protocolos</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 border-t border-[var(--line)] px-4 py-3 text-xs">
        {protocols.length ? (
          protocols.slice(0, 6).map((row, index) => (
            <button
              key={row.name}
              type="button"
              onClick={() => onSelectProtocolFilter?.(row.name.toLowerCase())}
              className="flex items-center justify-between p-1.5 rounded hover:bg-white/5 transition text-left cursor-pointer"
              title={`Filtrar pacotes ${row.name} no Inspetor`}
            >
              <span className="flex items-center gap-1.5 text-[#8ba1ba]">
                <i
                  className="w-2 h-2 rounded-full inline-block"
                  style={{ background: COLORS[index % COLORS.length] }}
                />
                {row.name}
              </span>
              <strong className="font-mono text-[#eef6ff]">{row.frames.toLocaleString('pt-BR')} f</strong>
            </button>
          ))
        ) : (
          <div className="col-span-2 text-center py-4 text-[#8ba1ba]">Aguardando captura</div>
        )}
      </div>
    </div>
  );
};

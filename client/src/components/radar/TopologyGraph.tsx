import React from 'react';
import { RadarHost } from '../../types/models';

interface ConversationRow {
  key?: Record<string, string>;
  count?: number;
  bytes?: number;
}

interface Props {
  hosts: RadarHost[];
  conversations: ConversationRow[];
  selectedHost: RadarHost | null;
  onSelectHost: (host: RadarHost) => void;
}

export const TopologyGraph: React.FC<Props> = ({
  hosts,
  conversations,
  selectedHost,
  onSelectHost
}) => {
  if (!hosts.length) {
    return (
      <div className="min-h-[300px] flex flex-col items-center justify-center text-center p-6 rounded-xl border border-[var(--line)] bg-[#050b14]/60">
        <div className="w-11 h-11 rounded-full border border-[#2e8cff]/35 bg-[#10233a] text-[#2e8cff] flex items-center justify-center mb-2.5 text-lg">
          ⌘
        </div>
        <strong className="text-sm text-[#eef6ff]">Nenhum host observado</strong>
        <small className="text-xs text-[#8ba1ba] max-w-xs mt-1">
          A topologia será formada somente com IPs e conversações reais vistas na captura.
        </small>
      </div>
    );
  }

  const centerHost = hosts.find((h) => h.isLocalHost) || hosts[0];
  const peripheralHosts = hosts.filter((h) => h.ip !== centerHost.ip);

  const cx = 360;
  const cy = 185;
  const rx = 265;
  const ry = 135;

  const nodeCoords = new Map<string, { x: number; y: number; host: RadarHost }>();
  nodeCoords.set(centerHost.ip, { x: cx, y: cy, host: centerHost });

  peripheralHosts.forEach((h, i) => {
    const angle = (i / Math.max(1, peripheralHosts.length)) * Math.PI * 2 - Math.PI / 2;
    const ringFactor = h.category === 'router' ? 0.58 : h.category === 'mobile' ? 0.96 : 0.82;
    nodeCoords.set(h.ip, {
      x: cx + Math.cos(angle) * rx * ringFactor,
      y: cy + Math.sin(angle) * ry * ringFactor,
      host: h
    });
  });

  // Extract edges from conversations or connect from centerHost
  const edges: Array<{ src: string; dst: string; packets: number; danger: boolean }> = [];
  const seenPairs = new Set<string>();

  for (const conv of conversations) {
    const src = conv.key?.['ip.src'] || '';
    const dst = conv.key?.['ip.dst'] || '';
    if (!src || !dst || !nodeCoords.has(src) || !nodeCoords.has(dst)) continue;
    const pairKey = [src, dst].sort().join('<->');
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    const dstHost = nodeCoords.get(dst)?.host;
    const srcHost = nodeCoords.get(src)?.host;
    const danger =
      dstHost?.risk === 'critical' ||
      srcHost?.risk === 'critical' ||
      dstHost?.risk === 'high' ||
      srcHost?.risk === 'high';
    edges.push({ src, dst, packets: Number(conv.count) || 1, danger });
  }

  if (edges.length === 0) {
    peripheralHosts.forEach((h) => {
      edges.push({
        src: centerHost.ip,
        dst: h.ip,
        packets: h.packets || Math.max(2, h.openPorts.length * 5),
        danger: h.risk === 'critical' || h.risk === 'high'
      });
    });
  }

  return (
    <div className="relative w-full rounded-xl border border-[var(--line)] bg-[#050b14]/80 overflow-hidden">
      <svg viewBox="0 0 720 370" className="w-full h-[350px]">
        <defs>
          <radialGradient id="topoGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2e8cff" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#050b14" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="720" height="370" fill="url(#topoGlow)" />

        {/* Conversation Edges */}
        {edges.map((edge, idx) => {
          const a = nodeCoords.get(edge.src);
          const b = nodeCoords.get(edge.dst);
          if (!a || !b) return null;
          const isSelectedEdge =
            selectedHost && (selectedHost.ip === edge.src || selectedHost.ip === edge.dst);
          return (
            <g key={idx}>
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={
                  edge.danger
                    ? 'rgba(255, 95, 109, 0.55)'
                    : isSelectedEdge
                    ? 'rgba(40, 215, 215, 0.75)'
                    : 'rgba(46, 140, 255, 0.28)'
                }
                strokeWidth={isSelectedEdge ? 2.2 : Math.min(2.5, 1 + Math.log10(edge.packets + 1))}
                strokeDasharray={edge.danger ? '4 4' : undefined}
              />
            </g>
          );
        })}

        {/* Host Nodes */}
        {[...nodeCoords.values()].map(({ x, y, host }) => {
          const isSel = selectedHost?.ip === host.ip;
          const strokeColor = host.isLocalHost
            ? '#28d7d7'
            : host.risk === 'critical' || host.risk === 'high'
            ? '#ff5f6d'
            : host.risk === 'medium'
            ? '#ffb54a'
            : '#4bd49b';

          return (
            <g
              key={host.ip}
              transform={`translate(${x}, ${y})`}
              onClick={() => onSelectHost(host)}
              className="cursor-pointer"
            >
              <circle
                r={host.isLocalHost ? 20 : 15}
                fill="#0b1727"
                stroke={strokeColor}
                strokeWidth={isSel ? 2.8 : 1.6}
              />
              <text
                textAnchor="middle"
                dy="4"
                fill={strokeColor}
                fontSize={host.isLocalHost ? '11' : '9'}
                fontFamily="monospace"
                fontWeight="bold"
              >
                {host.category === 'router' ? 'RTR' : host.category === 'mobile' ? 'MOB' : 'PC'}
              </text>
              <text
                textAnchor="middle"
                dy={host.isLocalHost ? 33 : 27}
                fill={isSel ? '#ffffff' : '#cfe2f3'}
                fontSize="10"
                fontFamily="monospace"
                fontWeight={isSel ? 'bold' : 'normal'}
              >
                {host.ip}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

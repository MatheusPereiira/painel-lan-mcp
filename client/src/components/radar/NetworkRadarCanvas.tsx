import React, { useEffect, useRef, useState } from 'react';
import { RadarHost } from '../../types/models';

interface Props {
  hosts: RadarHost[];
  selectedHost: RadarHost | null;
  onSelectHost: (host: RadarHost) => void;
  onTriggerRadarScan: () => void;
  isScanning?: boolean;
}

interface PulseRing {
  r: number;
  alpha: number;
}

interface PacketParticle {
  targetIdx: number;
  t: number;
  outbound: boolean;
  color: string;
}

const RISK_COLORS: Record<string, string> = {
  critical: '#ff5f6d',
  high: '#ff7b54',
  medium: '#ffb54a',
  low: '#4bd49b'
};

export const NetworkRadarCanvas: React.FC<Props> = ({
  hosts,
  selectedHost,
  onSelectHost,
  onTriggerRadarScan,
  isScanning = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'pc' | 'router' | 'mobile' | 'risk'>('all');
  const [hoveredHost, setHoveredHost] = useState<RadarHost | null>(null);
  const [paused, setPaused] = useState(false);

  const sweepAngleRef = useRef(0);
  const pulsesRef = useRef<PulseRing[]>([{ r: 10, alpha: 0.9 }]);
  const particlesRef = useRef<PacketParticle[]>([]);

  const filteredHosts = hosts.filter((h) => {
    if (h.isLocalHost) return true;
    if (categoryFilter === 'all') return true;
    if (categoryFilter === 'pc') return h.category === 'pc';
    if (categoryFilter === 'router') return h.category === 'router';
    if (categoryFilter === 'mobile') return h.category === 'mobile';
    if (categoryFilter === 'risk') return h.risk === 'critical' || h.risk === 'high';
    return true;
  });

  // Deterministic polar coordinates for each host based on category ring and index
  const positionedHosts = React.useMemo(() => {
    const others = filteredHosts.filter((h) => !h.isLocalHost);
    return filteredHosts.map((h) => {
      if (h.isLocalHost) {
        return { host: h, rRatio: 0, angle: 0 };
      }
      const idx = others.findIndex((o) => o.ip === h.ip);
      const count = Math.max(1, others.length);
      const angle = (idx / count) * Math.PI * 2 + 0.35;
      let rRatio = 0.62;
      if (h.category === 'router' || h.isGateway) rRatio = 0.33;
      else if (h.category === 'mobile') rRatio = 0.88;
      else rRatio = 0.54 + ((idx % 3) * 0.1);
      return { host: h, rRatio, angle };
    });
  }, [filteredHosts]);

  const emitSonarWave = () => {
    pulsesRef.current.push({ r: 6, alpha: 1.0 });
    positionedHosts.forEach((p, idx) => {
      if (p.rRatio > 0) {
        setTimeout(() => {
          particlesRef.current.push({
            targetIdx: idx,
            t: 0,
            outbound: true,
            color: RISK_COLORS[p.host.risk] || '#28d7d7'
          });
        }, idx * 40);
      }
    });
  };

  useEffect(() => {
    if (hosts.length > 0) {
      emitSonarWave();
    }
  }, [hosts.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const maxR = Math.min(cx, cy) - 28;

      ctx.clearRect(0, 0, w, h);

      // Background radial glow
      const bgGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, maxR + 18);
      bgGrad.addColorStop(0, 'rgba(40, 215, 215, 0.09)');
      bgGrad.addColorStop(0.6, 'rgba(46, 140, 255, 0.04)');
      bgGrad.addColorStop(1, 'rgba(5, 11, 20, 0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Concentric zone rings (Gateways / Servers & PCs / Wi-Fi Mobile)
      const rings = [
        { r: 0.33, label: 'GATEWAYS / CPE' },
        { r: 0.64, label: 'MÁQUINAS / SERVIDORES' },
        { r: 0.90, label: 'WI-FI / MOBILE L2' }
      ];
      ctx.lineWidth = 1;
      rings.forEach((ring) => {
        ctx.strokeStyle = 'rgba(146, 175, 211, 0.16)';
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * ring.r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(139, 161, 186, 0.42)';
        ctx.font = '600 9px Inter, sans-serif';
        ctx.fillText(ring.label, cx + 6, cy - maxR * ring.r + 11);
      });

      // Crosshairs
      ctx.strokeStyle = 'rgba(146, 175, 211, 0.11)';
      ctx.beginPath();
      ctx.moveTo(cx - maxR, cy);
      ctx.lineTo(cx + maxR, cy);
      ctx.moveTo(cx, cy - maxR);
      ctx.lineTo(cx, cy + maxR);
      ctx.stroke();

      // Rotating radar sweep beam
      if (!paused) {
        sweepAngleRef.current = (sweepAngleRef.current + (isScanning ? 0.045 : 0.02)) % (Math.PI * 2);
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sweepAngleRef.current);

      // Sweep sector fill
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, -0.42, 0);
      ctx.closePath();
      const sectorGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, maxR);
      sectorGrad.addColorStop(0, 'rgba(40, 215, 215, 0.24)');
      sectorGrad.addColorStop(1, 'rgba(40, 215, 215, 0.02)');
      ctx.fillStyle = sectorGrad;
      ctx.fill();

      // Leading edge laser line
      ctx.strokeStyle = '#28d7d7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(maxR, 0);
      ctx.stroke();
      ctx.restore();

      // Expanding sonar rings
      for (let i = pulsesRef.current.length - 1; i >= 0; i -= 1) {
        const pulse = pulsesRef.current[i];
        pulse.r += 3.2;
        pulse.alpha -= 0.015;
        if (pulse.alpha <= 0 || pulse.r > maxR * 1.05) {
          pulsesRef.current.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(40, 215, 215, ${pulse.alpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, pulse.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw topology links from local station to each host
      positionedHosts.forEach(({ host, rRatio, angle }) => {
        if (rRatio === 0) return;
        const nx = cx + Math.cos(angle) * (rRatio * maxR);
        const ny = cy + Math.sin(angle) * (rRatio * maxR);
        const isSel = selectedHost?.ip === host.ip;
        ctx.strokeStyle = isSel ? 'rgba(40, 215, 215, 0.65)' : 'rgba(46, 140, 255, 0.18)';
        ctx.lineWidth = isSel ? 1.6 : 0.9;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.stroke();
      });

      // Spawn random packet particles along links
      if (!paused && positionedHosts.length > 1 && Math.random() < 0.12) {
        const idx = Math.floor(Math.random() * positionedHosts.length);
        const target = positionedHosts[idx];
        if (target && target.rRatio > 0) {
          particlesRef.current.push({
            targetIdx: idx,
            t: 0,
            outbound: Math.random() > 0.45,
            color: RISK_COLORS[target.host.risk] || '#2e8cff'
          });
        }
      }

      for (let i = particlesRef.current.length - 1; i >= 0; i -= 1) {
        const pt = particlesRef.current[i];
        const target = positionedHosts[pt.targetIdx];
        if (!target) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        pt.t += 0.035;
        if (pt.t >= 1) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        const prog = pt.outbound ? pt.t : 1 - pt.t;
        const px = cx + Math.cos(target.angle) * (target.rRatio * maxR) * prog;
        const py = cy + Math.sin(target.angle) * (target.rRatio * maxR) * prog;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(px, py, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw host nodes
      positionedHosts.forEach(({ host, rRatio, angle }) => {
        const nx = cx + Math.cos(angle) * (rRatio * maxR);
        const ny = cy + Math.sin(angle) * (rRatio * maxR);
        const isSel = selectedHost?.ip === host.ip;
        const isHov = hoveredHost?.ip === host.ip;
        const nodeColor = host.isLocalHost ? '#28d7d7' : RISK_COLORS[host.risk] || '#4bd49b';

        // Check if sweep beam is passing over this node
        const normAngle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const diff = Math.abs(sweepAngleRef.current - normAngle);
        if (rRatio > 0 && diff < 0.22) {
          ctx.strokeStyle = nodeColor;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(nx, ny, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        if (isSel || isHov) {
          ctx.strokeStyle = '#eef6ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(nx, ny, 11, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = nodeColor;
        ctx.beginPath();
        ctx.arc(nx, ny, host.isLocalHost ? 7.5 : 5.8, 0, Math.PI * 2);
        ctx.fill();

        const shortOctet = '.' + host.ip.split('.')[3];
        ctx.fillStyle = isSel ? '#ffffff' : '#cfe2f3';
        ctx.font = isSel ? 'bold 11px "Cascadia Code", Consolas, monospace' : '10px "Cascadia Code", Consolas, monospace';
        ctx.fillText(shortOctet, nx + 8, ny + 3.5);
      });

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [positionedHosts, selectedHost, hoveredHost, paused, isScanning]);

  const handleCanvasPointer = (e: React.MouseEvent<HTMLCanvasElement>, isClick: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const maxR = Math.min(cx, cy) - 28;

    let hit: RadarHost | null = null;
    for (const p of positionedHosts) {
      const nx = cx + Math.cos(p.angle) * (p.rRatio * maxR);
      const ny = cy + Math.sin(p.angle) * (p.rRatio * maxR);
      if (Math.hypot(mx - nx, my - ny) <= 14) {
        hit = p.host;
        break;
      }
    }

    if (isClick && hit) {
      onSelectHost(hit);
      emitSonarWave();
    } else if (!isClick) {
      setHoveredHost(hit);
    }
  };

  const countByCat = {
    all: hosts.length,
    pc: hosts.filter((h) => h.category === 'pc').length,
    router: hosts.filter((h) => h.category === 'router').length,
    mobile: hosts.filter((h) => h.category === 'mobile').length,
    risk: hosts.filter((h) => h.risk === 'critical' || h.risk === 'high').length
  };

  return (
    <div className="flex flex-col items-center">
      {/* Filter Pills + Controls */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-3 mb-2 border-b border-[var(--line)] text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `Todos (${countByCat.all})` },
            { id: 'pc', label: `Máquinas (${countByCat.pc})` },
            { id: 'router', label: `Roteadores (${countByCat.router})` },
            { id: 'mobile', label: `Mobile (${countByCat.mobile})` },
            { id: 'risk', label: `Críticos/Altos (${countByCat.risk})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id as any)}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                categoryFilter === tab.id
                  ? 'bg-[#17304c] text-[#28d7d7] border border-[#28d7d7]/40'
                  : 'bg-[#081523] text-[#8ba1ba] border border-[var(--line)] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={emitSonarWave}
            className="px-2.5 py-1 rounded-md bg-[#10233a] hover:bg-[#17304c] text-[#28d7d7] border border-[#28d7d7]/30 text-xs font-medium cursor-pointer"
          >
            Pulso Sonar
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="px-2.5 py-1 rounded-md bg-[#081523] hover:bg-[#10233a] text-[#8ba1ba] border border-[var(--line)] text-xs cursor-pointer"
          >
            {paused ? '▶ Girar' : '⏸ Pausar'}
          </button>
        </div>
      </div>

      {/* Radar Canvas Container */}
      <div className="relative w-full flex items-center justify-center bg-[#050b14]/80 rounded-xl border border-[var(--line)] p-2 overflow-hidden">
        <canvas
          ref={canvasRef}
          width={390}
          height={390}
          onClick={(e) => handleCanvasPointer(e, true)}
          onMouseMove={(e) => handleCanvasPointer(e, false)}
          onMouseLeave={() => setHoveredHost(null)}
          className="max-w-full cursor-pointer"
        />

        {/* Hover HUD Tooltip */}
        {hoveredHost && (
          <div className="absolute top-3 right-3 bg-[#091625]/95 border border-[#28d7d7]/40 rounded-lg px-3 py-2 text-xs font-mono shadow-xl pointer-events-none max-w-[230px]">
            <div className="font-bold text-[#28d7d7]">{hoveredHost.ip}</div>
            <div className="text-[11px] text-[#eef6ff] truncate font-sans">{hoveredHost.role}</div>
            <div className="text-[10px] text-[#8ba1ba] mt-0.5">MAC: {hoveredHost.mac}</div>
            <div className="text-[10px] text-[#ffb54a] mt-0.5">
              Portas: {hoveredHost.openPorts.length ? hoveredHost.openPorts.map((p) => p.port).join(', ') : 'Filtradas (ARP L2)'}
            </div>
          </div>
        )}

        {hosts.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#07111f]/80 backdrop-blur-[2px] text-center p-6">
            <p className="text-sm font-semibold text-[#eef6ff]">Radar pronto para varredura da sub-rede local</p>
            <p className="text-xs text-[#8ba1ba] max-w-xs mt-1 mb-3">
              Dispare o Radar Ativo L2/L3/L4 ou analise uma captura PCAP para mapear todos os hosts, portas e conversações em tempo real.
            </p>
            <button
              type="button"
              onClick={onTriggerRadarScan}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#247cf5] to-[#28d7d7] text-[#050b14] font-bold text-xs shadow-lg cursor-pointer hover:brightness-110 transition"
            >
              ⚡ Executar Radar da Rede Local Agora
            </button>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="w-full flex flex-wrap items-center justify-between gap-2 mt-2.5 text-[11px] text-[#8ba1ba]">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-full bg-[#28d7d7] inline-block" /> Sua Estação
          </span>
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-full bg-[#ff5f6d] inline-block" /> Crítico/Alto (Telnet/FTP/HTTP)
          </span>
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-full bg-[#ffb54a] inline-block" /> Médio (SMB/RDP)
          </span>
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-full bg-[#4bd49b] inline-block" /> Normal / Filtrado
          </span>
        </div>
        <span className="font-mono text-[10px]">Clique em um nó para inspecionar</span>
      </div>
    </div>
  );
};

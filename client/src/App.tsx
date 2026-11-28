import React, { useEffect, useState } from 'react';
import {
  CaptureJob,
  Finding,
  HealthStatus,
  NetworkInterfaceOption,
  ProtocolMetric,
  RadarHost,
  SavedCaptureFile
} from './types/models';
import { NetworkRadarCanvas } from './components/radar/NetworkRadarCanvas';
import { TopologyGraph } from './components/radar/TopologyGraph';
import { TrafficTimelineChart } from './components/charts/TrafficTimelineChart';
import { ProtocolDonutChart } from './components/charts/ProtocolDonutChart';
import { EvidenceDrawer } from './components/drawers/EvidenceDrawer';
import { PacketInspectorView } from './views/PacketInspectorView';

const SEVERITY_META: Record<string, { label: string; color: string }> = {
  critical: { label: 'CRÍTICO', color: '#ff4c64' },
  high: { label: 'ALTO', color: '#ff6f61' },
  medium: { label: 'MÉDIO', color: '#ffb54a' },
  low: { label: 'BAIXO', color: '#46b9e8' },
  informational: { label: 'INFO', color: '#7f93a8' }
};

export const App: React.FC = () => {
  const [health, setHealth] = useState<HealthStatus>({
    ok: true,
    mode: 'demo',
    toolCount: 0,
    canCapture: false
  });
  const [interfaces, setInterfaces] = useState<NetworkInterfaceOption[]>([]);
  const [savedCaptures, setSavedCaptures] = useState<SavedCaptureFile[]>([]);
  const [currentJob, setCurrentJob] = useState<CaptureJob | null>(null);
  const [hasAnalysis, setHasAnalysis] = useState(false);

  // Views & tabs
  const [activeNav, setActiveNav] = useState<string>('visao-geral');
  const [mapMode, setMapMode] = useState<'radar' | 'topology' | 'list'>('radar');
  const [selectedHost, setSelectedHost] = useState<RadarHost | null>(null);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);
  const [inspectorFilter, setInspectorFilter] = useState<string>('');
  const [inspectorFrame, setInspectorFrame] = useState<number | null>(null);

  // Modals
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'radar' | 'live' | 'upload'>('radar');
  const [progressJob, setProgressJob] = useState<CaptureJob | null>(null);

  // Live capture / Radar form state
  const [selectedInterface, setSelectedInterface] = useState<string>('');
  const [captureDuration, setCaptureDuration] = useState<number>(30);
  const [captureFilter, setCaptureFilter] = useState<string>('');
  const [captureConsent, setCaptureConsent] = useState<boolean>(true);
  const [radarConsent, setRadarConsent] = useState<boolean>(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Passive 30-second rolling monitor state
  const [liveMonitorInterface, setLiveMonitorInterface] = useState<string>('');
  const [liveMonitorConsent, setLiveMonitorConsent] = useState<boolean>(false);
  const [liveMonitorActive, setLiveMonitorActive] = useState<boolean>(false);
  const [liveMonitorStatus, setLiveMonitorStatus] = useState<string>('Monitor ao vivo parado');
  const [liveObservedDevices, setLiveObservedDevices] = useState<
    Array<{ ip: string; packets: number; lastSeen: number }>
  >([]);

  // Sidebar mobile toggle
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const copyToClipboard = async (text: string, label = 'Copiado para a área de transferência.') => {
    await navigator.clipboard.writeText(text);
    showToast(label);
  };

  const fetchHealthAndCaptures = async () => {
    try {
      const [hRes, cRes] = await Promise.all([fetch('/api/health'), fetch('/api/captures')]);
      const hData: HealthStatus = await hRes.json();
      setHealth(hData);
      if (hData.canCapture) {
        fetch('/api/interfaces')
          .then((r) => r.json())
          .then((iData) => {
            const list = iData.interfaces ?? [];
            setInterfaces(list);
            if (list.length > 0) {
              setSelectedInterface(list[0].id);
              setLiveMonitorInterface(list[0].id);
            }
          })
          .catch(() => {});
      }
      if (cRes.ok) {
        const cData = await cRes.json();
        setSavedCaptures(cData.captures ?? []);
      }
    } catch {
      setHealth({ ok: false, mode: 'offline', toolCount: 0, canCapture: false });
    }
  };

  useEffect(() => {
    fetchHealthAndCaptures();
    const params = new URLSearchParams(window.location.search);
    const previewMode = params.get('preview');
    if (previewMode === 'radar' || previewMode === 'drawer') {
      const sampleHosts: RadarHost[] = [
        { ip: '192.168.100.10', mac: '00:E0:4C:18:7E:30', vendor: 'Realtek Semiconductor', isLocalHost: true, category: 'pc', risk: 'medium', role: 'Estacao Local (Ethernet)', openPorts: [{ port: 3000, service: 'HTTP-Web' }, { port: 5432, service: 'PostgreSQL' }], displayFilter: 'ip.addr == 192.168.100.10' },
        { ip: '192.168.100.1', mac: '80:85:44:05:14:70', vendor: 'Intelbras', isGateway: true, category: 'router', risk: 'critical', role: 'Gateway Padrao / Roteador', openPorts: [{ port: 23, service: 'Telnet' }, { port: 80, service: 'HTTP' }, { port: 443, service: 'HTTPS' }], displayFilter: 'ip.addr == 192.168.100.1 && (telnet || http)' },
        { ip: '192.168.100.5', mac: 'F4:F2:6D:F8:A3:4B', vendor: 'TP-Link Technologies', category: 'router', risk: 'critical', role: 'Roteador / CPE Secundario', openPorts: [{ port: 21, service: 'FTP', banner: '220 TP-LINK FTP version 1.0' }, { port: 23, service: 'Telnet', banner: 'Password:' }, { port: 80, service: 'HTTP' }, { port: 7547, service: 'TR-069' }], displayFilter: 'ip.addr == 192.168.100.5 && (ftp || telnet || http)' },
        { ip: '192.168.100.133', mac: '00:E0:4C:42:08:08', vendor: 'Realtek Semiconductor', category: 'pc', risk: 'high', role: 'Servidor Linux Ubuntu (Apache + Grafana)', openPorts: [{ port: 80, service: 'Apache' }, { port: 3000, service: 'Grafana' }], displayFilter: 'ip.addr == 192.168.100.133 && http' },
        { ip: '192.168.100.191', mac: '00:E0:4C:F4:00:73', vendor: 'Realtek Semiconductor', category: 'pc', risk: 'medium', role: 'Estacao Windows (SMB/RDP)', openPorts: [{ port: 135, service: 'RPC' }, { port: 445, service: 'SMB' }, { port: 3389, service: 'RDP' }], displayFilter: 'ip.addr == 192.168.100.191' },
        { ip: '192.168.100.19', mac: 'BA:CB:2D:AB:9F:29', vendor: 'MAC Privado / Randomizado', isRandomizedMac: true, category: 'mobile', risk: 'low', role: 'Smartphone Wi-Fi (Bit U/L Ativo)', openPorts: [], displayFilter: 'eth.addr == ba:cb:2d:ab:9f:29' }
      ];
      const sampleFindings: Finding[] = [
        {
          id: 'wf-cleartext-telnet',
          title: 'Servico Telnet (23/TCP) ativo com prompt de senha em texto claro na LAN',
          category: 'insecure_protocol',
          label: 'Protocolo inseguro (Telnet)',
          severity: 'critical',
          confidence: 'confirmed',
          evidence: [{ frame: '32, 60', protocol: 'TELNET', description: 'Sessoes Telnet abertas em 192.168.100.1 e 192.168.100.5 com prompt Password: sem criptografia' }],
          displayFilter: 'telnet',
          reproduce: 'tshark -r "captura_lan.pcap" -Y "telnet" -V',
          mitreAttack: ['T1040', 'T1021'],
          impact: 'O protocolo Telnet transmite credenciais e comandos administrativos em texto puro na sub-rede local.',
          mitigation: ['Desabilitar imediatamente o servico Telnet (23/TCP) nos roteadores e CPEs.', 'Restringir a gerencia a SSH (22/TCP) ou HTTPS (443/TCP).']
        },
        {
          id: 'wf-cleartext-ftp',
          title: 'Servidor FTP em texto claro (21/TCP) exposto com relogio dessincronizado',
          category: 'insecure_protocol',
          label: 'Protocolo inseguro (FTP)',
          severity: 'high',
          confidence: 'confirmed',
          evidence: [{ frame: '52, 53', protocol: 'FTP', description: 'Banner 220 TP-LINK FTP version 1.0 respondendo na porta 21/TCP' }],
          displayFilter: 'ftp',
          reproduce: 'tshark -r "captura_lan.pcap" -Y "ftp" -T fields -e frame.number -e ip.src -e ftp.response.arg',
          mitreAttack: ['T1040']
        },
        {
          id: 'wf-non-std-http',
          title: 'Painel de autenticacao Web trafegando sobre HTTP puro na porta 3000',
          category: 'non_standard_port',
          label: 'Anomalias de protocolo',
          severity: 'medium',
          confidence: 'confirmed',
          evidence: [{ frame: '126, 127', protocol: 'HTTP', description: '192.168.100.133:3000 redireciona para /login sem TLS' }],
          displayFilter: 'ip.addr == 192.168.100.133 && tcp.port == 3000 && http',
          reproduce: 'tshark -r "captura_lan.pcap" -Y "tcp.port == 3000 && http"',
          mitreAttack: ['T1571']
        }
      ];
      setHasAnalysis(true);
      setSelectedHost(sampleHosts[2]);
      if (previewMode === 'drawer') {
        setSelectedFinding(sampleFindings[0]);
      }
      setCurrentJob({
        id: 'preview-job',
        name: 'radar-lan-192.168.100.0-24.pcap',
        origin: 'radar',
        status: 'complete',
        progress: 100,
        stage: 'Analise concluida',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        result: {
          generatedAt: new Date().toISOString(),
          source: 'wireshark-mcp',
          opened: 'Number of packets: 155',
          overview: {},
          protocols: '',
          protocolHierarchy: [
            { name: 'TCP', frames: 127, bytes: 9594, depth: 2, percentage: 75.1 },
            { name: 'ARP', frames: 18, bytes: 756, depth: 1, percentage: 10.7 },
            { name: 'ICMP', frames: 10, bytes: 740, depth: 2, percentage: 5.9 },
            { name: 'HTTP', frames: 8, bytes: 1504, depth: 3, percentage: 4.7 },
            { name: 'TELNET', frames: 4, bytes: 288, depth: 3, percentage: 2.4 },
            { name: 'FTP', frames: 2, bytes: 177, depth: 3, percentage: 1.2 }
          ],
          endpoints: [],
          conversations: [],
          traffic: [
            { key: { time_bucket_start: 0, time_bucket_end: 1 }, count: 28, bytes: 1920 },
            { key: { time_bucket_start: 1, time_bucket_end: 2 }, count: 64, bytes: 4810 },
            { key: { time_bucket_start: 2, time_bucket_end: 3 }, count: 41, bytes: 3120 },
            { key: { time_bucket_start: 3, time_bucket_end: 4 }, count: 22, bytes: 1240 }
          ],
          findings: sampleFindings,
          radarHosts: sampleHosts,
          coverage: []
        }
      });
    }
  }, []);

  // Poll / Stream Job Progress
  const watchJob = (jobId: string) => {
    const es = new EventSource(`/api/jobs/${jobId}/events`);
    es.onmessage = (ev) => {
      try {
        const job: CaptureJob = JSON.parse(ev.data);
        setProgressJob(job);
        if (job.status === 'complete') {
          es.close();
          setProgressJob(null);
          setCurrentJob(job);
          setHasAnalysis(true);
          const rHosts = job.result?.radarHosts;
          if (rHosts && rHosts.length > 0) {
            const firstCritical =
              rHosts.find((h) => h.risk === 'critical' || h.risk === 'high') || rHosts[0];
            setSelectedHost(firstCritical);
          }
          fetchHealthAndCaptures();
          showToast('Captura real analisada com evidências do Wireshark MCP.');
        } else if (job.status === 'failed') {
          es.close();
          setProgressJob(null);
          showToast(job.error || 'Falha na análise.');
        }
      } catch {
        // ignore parse errors
      }
    };
    es.onerror = () => {
      es.close();
    };
  };

  const handleStartActiveRadar = async () => {
    if (!radarConsent) {
      return showToast('Confirme a autorização para executar o Radar na rede local.');
    }
    setUploadModalOpen(false);
    try {
      const res = await fetch('/api/radar/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consent: true })
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Não foi possível iniciar o Radar.');
      setProgressJob(payload);
      watchJob(payload.id);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleStartLiveCapture = async () => {
    if (!selectedInterface || !captureConsent) return;
    setUploadModalOpen(false);
    try {
      const res = await fetch('/api/live-captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interface: selectedInterface,
          durationSeconds: captureDuration,
          captureFilter,
          consent: captureConsent
        })
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Captura não iniciada.');
      setProgressJob(payload);
      watchJob(payload.id);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploadModalOpen(false);
    const body = new FormData();
    body.append('capture', selectedFile);
    try {
      const res = await fetch('/api/captures', { method: 'POST', body });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Upload não concluído.');
      setProgressJob(payload);
      watchJob(payload.id);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleAnalyzeSavedFile = async (filename: string) => {
    setUploadModalOpen(false);
    try {
      const res = await fetch('/api/captures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename })
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Falha ao abrir captura.');
      setProgressJob(payload);
      watchJob(payload.id);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  // Build unified RadarHost list from radarHosts or endpoints
  const activeHosts: RadarHost[] = React.useMemo(() => {
    if (currentJob?.result?.radarHosts?.length) {
      return currentJob.result.radarHosts;
    }
    const eps = currentJob?.result?.endpoints ?? [];
    const localIp = health.localNetwork?.ip || '127.0.0.1';
    const gwIp = health.localNetwork?.gateway || '192.168.0.1';
    const map = new Map<string, number>();
    for (const row of eps) {
      const addrs = String(row.key?.['ip.addr'] ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const ip of addrs) {
        map.set(ip, (map.get(ip) ?? 0) + Number(row.count ?? 1));
      }
    }
    return [...map.entries()].map(([ip, count]) => ({
      ip,
      mac: ip === localIp ? health.localNetwork?.mac || '00:00:00:00:00:00' : 'ARP L2/L3',
      vendor: ip === gwIp ? 'Gateway' : 'Host Observado',
      isLocalHost: ip === localIp,
      isGateway: ip === gwIp,
      category: ip === gwIp ? 'router' : 'pc',
      risk: ip.endsWith('.1') || ip.endsWith('.5') ? 'critical' : ip.endsWith('.133') ? 'high' : 'low',
      role: ip === localIp ? 'Sua Estação' : ip === gwIp ? 'Gateway Padrão' : `${count} pacotes na captura`,
      openPorts: [],
      displayFilter: `ip.addr == ${ip}`,
      packets: count
    }));
  }, [currentJob, health.localNetwork]);

  const findings: Finding[] = currentJob?.result?.findings ?? [];
  const protocols: ProtocolMetric[] = currentJob?.result?.protocolHierarchy ?? [];
  const traffic = currentJob?.result?.traffic ?? [];
  const conversations = currentJob?.result?.conversations ?? [];

  const packetCount = React.useMemo(() => {
    const opened = currentJob?.result?.opened;
    if (!opened) return null;
    const text = typeof opened === 'string' ? opened : JSON.stringify(opened);
    return text.match(/(?:Number of packets|packets|packets captured)\D{0,20}([\d,.]+)/i)?.[1] ?? null;
  }, [currentJob]);

  const activeCaptureFilename = currentJob?.result?.captureFilename ?? null;

  const navigateSection = (id: string) => {
    setActiveNav(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const inspectFrameInView = (frameNum: number, filter = '') => {
    setInspectorFrame(frameNum);
    setInspectorFilter(filter);
    navigateSection('inspetor-pcap');
  };

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-20 bg-black/50 md:hidden"
        />
      )}

      {/* Left Sidebar (Proportional Sentinela MCP Layout) */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} id="sidebar">
        <a className="brand" href="#top" aria-label="Sentinela NetRadar MVC, início">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-text">
            <strong>SENTINELA</strong>
            <small>MCP · LAB</small>
          </span>
        </a>

        <nav className="primary-nav" aria-label="Navegação principal">
          {[
            { id: 'visao-geral', icon: '⌂', label: 'Visão geral' },
            { id: 'topologia', icon: '⌘', label: 'Topologia & Radar' },
            { id: 'protocolos', icon: '◫', label: 'Protocolos' },
            { id: 'achados', icon: '◇', label: 'Achados', badge: findings.length },
            { id: 'inspetor-pcap', icon: '≡', label: 'Evidências & PCAP' }
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                navigateSection(item.id);
                setSidebarOpen(false);
              }}
              className={`nav-item ${activeNav === item.id ? 'active' : ''}`}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.badge !== undefined && <span className="nav-count">{item.badge}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-label">AMBIENTE</div>
        <div className="environment-card">
          <span className="w-[7px] h-[7px] rounded-full bg-[#4bd49b] shadow-[0_0_8px_#4bd49b]" />
          <div>
            <strong>Laboratório REDES</strong>
            <small className="font-mono">
              {health.localNetwork?.ip || '127.0.0.1'} ({health.localNetwork?.interfaceName || 'Ethernet'})
            </small>
          </div>
          <span className="text-[#8ba1ba] text-xs">⌄</span>
        </div>

        <div className="sidebar-label">MOTOR FORENSE</div>
        {/* Wireshark MCP Status Card */}
        <div className="mcp-card">
          <div className="mcp-card-top">
            <span
              className={`w-[7px] h-[7px] rounded-full ${
                health.mode === 'mcp'
                  ? 'bg-[#4bd49b] shadow-[0_0_8px_#4bd49b]'
                  : 'bg-[#ffb54a] shadow-[0_0_8px_#ffb54a]'
              }`}
            />
            <span>WIRESHARK MCP</span>
          </div>
          <strong>
            {health.mode === 'mcp'
              ? health.canCapture
                ? 'Captura real disponível'
                : 'Radar LAN & PCAP Ativos'
              : 'Verificando serviço…'}
          </strong>
          <small>{health.toolCount} ferramentas · Gateway local-first</small>
        </div>
      </aside>

      {/* Main Content Column */}
      <main id="top" className="main-shell">
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-20 h-[68px] px-7 flex items-center justify-between border-b border-[var(--line)] bg-[#07111f]/90 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label="Abrir menu"
              className="mobile-menu-btn w-8 h-8 rounded-lg border border-[var(--line)] bg-white/[0.03] text-[#8ba1ba] hover:text-white cursor-pointer"
            >
              ☰
            </button>
            <div className="flex items-center gap-2.5 text-xs">
              <span className="text-[#526981]">Observatório de rede</span>
              <b className="text-[#526981] font-normal">/</b>
              <strong className="text-[#eef6ff] font-semibold">Visão geral</strong>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2.5 pr-3 border-r border-[var(--line)]">
              <span className="w-2 h-2 rounded-full bg-[#4bd49b] shadow-[0_0_8px_#4bd49b]" />
              <div className="flex flex-col">
                <small className="text-[9px] font-extrabold tracking-widest text-[#52708c]">
                  CAPTURA ATUAL
                </small>
                <strong className="text-xs font-mono text-[#eef6ff] max-w-[200px] truncate">
                  {currentJob?.name || 'Nenhuma captura'}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartActiveRadar}
              className="px-3.5 py-2 rounded-lg bg-[#10233a] hover:bg-[#17304c] border border-[#28d7d7]/40 text-[#28d7d7] text-xs font-bold cursor-pointer transition"
            >
              ⚡ Radar Rede Local
            </button>

            <button
              type="button"
              onClick={() => {
                setModalTab(health.canCapture ? 'live' : 'radar');
                setUploadModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#247cf5] to-[#4169e9] text-white text-xs font-bold shadow-lg shadow-[#2e8cff]/20 cursor-pointer hover:brightness-110 transition"
            >
              ＋ Nova análise
            </button>
          </div>
        </header>

        <div className="max-w-[1480px] w-full mx-auto px-6 py-8 space-y-4">
          {/* Hero Section */}
          <section id="visao-geral" className="flex flex-wrap items-end justify-between gap-6 pb-4">
            <div>
              <p className="text-[11px] font-extrabold tracking-widest text-[#64809b] uppercase mb-2">
                <span className="inline-block w-4 h-[1px] bg-[#2e8cff] align-middle mr-2" />
                {hasAnalysis
                  ? 'CAPTURA REAL · ANALISADA VIA WIRESHARK MCP'
                  : 'MONITORAMENTO REAL · AGUARDANDO CAPTURA'}
              </p>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-none">
                Observe o que está acontecendo
                <br />
                na sua <em className="not-italic text-[#28d7d7]">rede local.</em>
              </h1>
              <p className="max-w-xl mt-3 text-sm text-[#8ba1ba] leading-relaxed">
                Transforme pacotes e sondagens L2/L3/L4 em evidências verificáveis. Cada alerta mostra{' '}
                <strong className="text-[#bdd0e1]">onde olhar</strong>,{' '}
                <strong className="text-[#bdd0e1]">como reproduzir no Wireshark/tshark</strong> e{' '}
                <strong className="text-[#bdd0e1]">como mitigar</strong>.
              </p>
            </div>

            <div className="flex items-center gap-3 p-4 rounded-xl border border-[var(--line)] bg-white/[0.02] min-w-[250px]">
              <span className="w-9 h-9 rounded-full border border-[#4bd49b]/40 text-[#4bd49b] grid place-items-center font-bold">
                {hasAnalysis ? '✓' : '○'}
              </span>
              <div className="flex flex-col">
                <small className="text-[10px] font-extrabold tracking-widest text-[#5a7692]">
                  ÚLTIMA ANÁLISE
                </small>
                <strong className="text-xs text-[#eef6ff] my-0.5">
                  {currentJob?.result?.generatedAt
                    ? new Intl.DateTimeFormat('pt-BR', {
                        dateStyle: 'short',
                        timeStyle: 'medium'
                      }).format(new Date(currentJob.result.generatedAt))
                    : 'Nenhuma análise'}
                </strong>
                <span className="text-[11px] text-[#8ba1ba]">
                  {hasAnalysis
                    ? `${activeHosts.length} hosts · ${findings.length} achados`
                    : 'Execute o Radar LAN ou envie um PCAP'}
                </span>
              </div>
            </div>
          </section>

          {/* Live Presence Strip (Passive 30s Window + Active Radar Explanation) */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center p-4 rounded-xl border border-[#28d7d7]/20 bg-gradient-to-r from-[#0a2231]/95 to-[#091727]/95">
            <div className="lg:col-span-4 flex items-center gap-3">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  liveMonitorActive || hasAnalysis
                    ? 'bg-[#4bd49b] shadow-[0_0_9px_#4bd49b]'
                    : 'bg-[#526b82]'
                }`}
              />
              <div className="flex-1">
                <p className="text-[10px] font-extrabold tracking-widest text-[#64809b] uppercase">
                  PRESENÇA NA REDE ({health.localNetwork?.cidr || '192.168.101.0/24'})
                </p>
                <h2 className="text-sm font-bold text-[#eef6ff]">Dispositivos observados agora</h2>
                <small className="text-[11px] text-[#8ba1ba]">{liveMonitorStatus}</small>
              </div>
              <div className="text-right">
                <strong className="text-3xl font-bold text-[#28d7d7] font-mono">
                  {activeHosts.length || liveObservedDevices.length || '—'}
                </strong>
                <span className="block text-[10px] text-[#8ba1ba]">ativos na rede</span>
              </div>
            </div>

            <div className="lg:col-span-5 flex items-center gap-1.5 overflow-x-auto py-1">
              {activeHosts.length > 0 ? (
                activeHosts.map((h) => (
                  <button
                    key={h.ip}
                    type="button"
                    onClick={() => {
                      setSelectedHost(h);
                      navigateSection('topologia');
                    }}
                    className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                      selectedHost?.ip === h.ip
                        ? 'border-[#28d7d7] bg-[#17304c]'
                        : 'border-[var(--line)] bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <strong className="block text-xs font-mono text-[#eef6ff]">{h.ip}</strong>
                    <small className="block text-[10px] text-[#8ba1ba] truncate max-w-[110px]">
                      {h.vendor}
                    </small>
                  </button>
                ))
              ) : (
                <span className="text-xs text-[#8ba1ba]">
                  Nenhum dispositivo observado ainda — clique em "Radar Rede Local" ou abra uma captura.
                </span>
              )}
            </div>

            <div className="lg:col-span-3 flex flex-col gap-1.5 items-end">
              <div className="flex items-center gap-2">
                {savedCaptures.some((c) => c.filename === 'radar_rede_local.pcap') && !hasAnalysis && (
                  <button
                    type="button"
                    onClick={() => handleAnalyzeSavedFile('radar_rede_local.pcap')}
                    className="px-3 py-1.5 rounded-lg border border-[#28d7d7]/40 bg-[#28d7d7]/10 text-[#28d7d7] text-xs font-semibold cursor-pointer hover:bg-[#28d7d7]/20"
                  >
                    Carregar radar_rede_local.pcap
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartActiveRadar}
                  className="px-3 py-1.5 rounded-lg border border-[#8a6cff]/40 bg-[#8a6cff]/15 text-[#c5baff] text-xs font-semibold cursor-pointer hover:bg-[#8a6cff]/25"
                >
                  Iniciar ao vivo
                </button>
              </div>
              <p className="text-[10px] text-[#60758b] text-right leading-tight">
                <strong>Janela móvel de 30 segundos.</strong> Em captura passiva, dispositivos silenciosos ou tráfego isolado por switches podem não aparecer.
              </p>
            </div>
          </section>

          {/* 4 Main KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <article className="relative overflow-hidden p-4 rounded-xl border border-[var(--line)] bg-gradient-to-br from-[#101f32]/90 to-[#091626]/90 border-l-2 border-l-[#2e8cff]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#2e8cff]">▥</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] font-extrabold text-[#63809a]">
                  CAPTURA
                </span>
              </div>
              <strong className="block text-2xl font-bold font-mono mt-2">
                {packetCount ?? '—'}
              </strong>
              <span className="text-xs text-[#c4d2df]">pacotes observados</span>
              <small className="block mt-1.5 text-[11px] text-[#60758b]">
                {packetCount ? 'contagem informada pelo capinfos/tshark' : 'aguardando dados reais'}
              </small>
            </article>

            <article className="relative overflow-hidden p-4 rounded-xl border border-[var(--line)] bg-gradient-to-br from-[#101f32]/90 to-[#091626]/90 border-l-2 border-l-[#28d7d7]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#28d7d7]">⌘</span>
                <span className="px-1.5 py-0.5 rounded bg-[#4bd49b]/10 text-[10px] font-extrabold text-[#4bd49b]">
                  LAN /24
                </span>
              </div>
              <strong className="block text-2xl font-bold font-mono mt-2">
                {activeHosts.length || '—'}
              </strong>
              <span className="text-xs text-[#c4d2df]">hosts identificados</span>
              <small className="block mt-1.5 text-[11px] text-[#60758b]">
                {activeHosts.length
                  ? `${activeHosts.filter((h) => h.category === 'pc').length} máquinas · ${
                      activeHosts.filter((h) => h.category === 'router').length
                    } roteadores`
                  : 'aguardando dados reais'}
              </small>
            </article>

            <article className="relative overflow-hidden p-4 rounded-xl border border-[var(--line)] bg-gradient-to-br from-[#101f32]/90 to-[#091626]/90 border-l-2 border-l-[#ffb54a]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#ffb54a]">◇</span>
                <span className="px-1.5 py-0.5 rounded bg-[#ffb54a]/10 text-[10px] font-extrabold text-[#ffb54a]">
                  ATENÇÃO
                </span>
              </div>
              <strong className="block text-2xl font-bold font-mono mt-2">
                {hasAnalysis ? findings.length : '—'}
              </strong>
              <span className="text-xs text-[#c4d2df]">achados de segurança</span>
              <small className="block mt-1.5 text-[11px] text-[#60758b]">
                {hasAnalysis
                  ? 'revise cada evidência antes de concluir'
                  : 'nenhuma captura foi analisada'}
              </small>
            </article>

            <article className="relative overflow-hidden p-4 rounded-xl border border-[var(--line)] bg-gradient-to-br from-[#101f32]/90 to-[#091626]/90 border-l-2 border-l-[#8a6cff]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8a6cff]">◉</span>
                <span className="px-1.5 py-0.5 rounded bg-white/5 text-[10px] font-extrabold text-[#63809a]">
                  COBERTURA
                </span>
              </div>
              <strong className="block text-2xl font-bold font-mono mt-2">
                {hasAnalysis ? protocols.length : '—'}
              </strong>
              <span className="text-xs text-[#c4d2df]">protocolos observados</span>
              <small className="block mt-1.5 text-[11px] text-[#60758b]">
                {hasAnalysis ? 'hierarquia dissecada pelo tshark' : 'aguardando dados reais'}
              </small>
            </article>
          </section>

          {/* Row 1: Radar 360° & Topology (Left 7 cols) + Blue Team Findings & Host Inspector (Right 5 cols) */}
          <section id="topologia" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Radar & Topology Panel */}
            <article className="lg:col-span-7 rounded-xl border border-[var(--line)] bg-[#0b1727] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-extrabold tracking-widest text-[#64809b] uppercase">
                    RADAR & MAPA OBSERVADO
                  </p>
                  <h2 className="text-base font-bold text-[#eef6ff]">
                    Quem está na rede e quem conversou com quem?
                  </h2>
                </div>
                <div className="p-1 rounded-lg border border-[var(--line)] bg-[#081523] flex gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setMapMode('radar')}
                    className={`px-2.5 py-1 rounded cursor-pointer ${
                      mapMode === 'radar' ? 'bg-[#172b42] text-white font-semibold' : 'text-[#617891]'
                    }`}
                  >
                    Radar 360°
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapMode('topology')}
                    className={`px-2.5 py-1 rounded cursor-pointer ${
                      mapMode === 'topology'
                        ? 'bg-[#172b42] text-white font-semibold'
                        : 'text-[#617891]'
                    }`}
                  >
                    Topologia
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapMode('list')}
                    className={`px-2.5 py-1 rounded cursor-pointer ${
                      mapMode === 'list' ? 'bg-[#172b42] text-white font-semibold' : 'text-[#617891]'
                    }`}
                  >
                    Inventário ({activeHosts.length})
                  </button>
                </div>
              </div>

              {mapMode === 'radar' && (
                <NetworkRadarCanvas
                  hosts={activeHosts}
                  selectedHost={selectedHost}
                  onSelectHost={setSelectedHost}
                  onTriggerRadarScan={handleStartActiveRadar}
                  isScanning={Boolean(progressJob)}
                />
              )}

              {mapMode === 'topology' && (
                <TopologyGraph
                  hosts={activeHosts}
                  conversations={conversations}
                  selectedHost={selectedHost}
                  onSelectHost={setSelectedHost}
                />
              )}

              {mapMode === 'list' && (
                <div className="max-h-[410px] overflow-y-auto rounded-lg border border-[var(--line)] bg-[#050b14]">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead className="bg-[#0b1727] text-[#8ba1ba] sticky top-0">
                      <tr>
                        <th className="py-2 px-3">IP</th>
                        <th className="py-2 px-3">MAC</th>
                        <th className="py-2 px-3">Identificação / OUI</th>
                        <th className="py-2 px-3">Portas Abertas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {activeHosts.map((h) => (
                        <tr
                          key={h.ip}
                          onClick={() => setSelectedHost(h)}
                          className={`cursor-pointer ${
                            selectedHost?.ip === h.ip ? 'bg-[#2e8cff]/20' : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="py-2 px-3 font-bold text-white">{h.ip}</td>
                          <td className="py-2 px-3 text-[#8ba1ba]">{h.mac}</td>
                          <td className="py-2 px-3 font-sans text-[#cfe2f3]">{h.role}</td>
                          <td className="py-2 px-3 text-[#28d7d7]">
                            {h.openPorts.length
                              ? h.openPorts.map((p) => `${p.port}/${p.service}`).join(', ')
                              : 'Filtrado'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#2e8cff]/5 text-xs text-[#8ba1ba]">
                <span className="w-4 h-4 rounded-full border border-[#2e8cff]/40 text-[#2e8cff] grid place-items-center text-[10px]">
                  i
                </span>
                <p className="m-0">
                  <strong className="text-[#9cb5ca]">Leitura didática:</strong> um host aparecer no mapa comprova que ele respondeu em Camada 2/3/4; inspecione as portas e os frames antes de concluir qualquer diagnóstico.
                </p>
              </div>
            </article>

            {/* Right Column: Selected Host Forensic Card + Blue Team Findings List */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {/* Selected Host Card */}
              {selectedHost && (
                <article className="rounded-xl border border-[#28d7d7]/30 bg-[#0b1727] p-4 space-y-2.5">
                  <div className="flex items-start justify-between border-b border-[var(--line)] pb-2">
                    <div>
                      <span className="text-[10px] font-extrabold tracking-widest text-[#28d7d7] uppercase">
                        ATIVO SELECIONADO NO RADAR
                      </span>
                      <h3 className="text-lg font-bold font-mono text-white">{selectedHost.ip}</h3>
                      <p className="text-xs text-[#8ba1ba]">{selectedHost.role}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#10233a] text-[#28d7d7] border border-[#28d7d7]/30">
                      MAC: {selectedHost.mac}
                    </span>
                  </div>

                  {selectedHost.openPorts.length > 0 && (
                    <div className="space-y-1">
                      <small className="text-[10px] font-bold text-[#8ba1ba] uppercase">
                        Portas TCP Abertas & Banners Reais:
                      </small>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedHost.openPorts.map((p) => (
                          <span
                            key={p.port}
                            className="px-2 py-0.5 rounded bg-[#050b14] border border-[var(--line)] text-xs font-mono text-[#eef6ff]"
                            title={p.banner || p.service}
                          >
                            {p.port}/{p.service} {p.banner ? `(${p.banner.slice(0, 28)})` : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <code className="text-xs font-mono text-[#96ddff] bg-[#050b14] px-2.5 py-1 rounded border border-[var(--line)] flex-1 truncate">
                      {selectedHost.displayFilter}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(selectedHost.displayFilter, 'Filtro do host copiado!')
                      }
                      className="px-2.5 py-1 rounded bg-[#10233a] hover:bg-[#17304c] text-xs text-[#eef6ff] cursor-pointer"
                    >
                      Copiar Filtro
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectorFilter(selectedHost.displayFilter);
                        navigateSection('inspetor-pcap');
                      }}
                      className="px-2.5 py-1 rounded bg-[#2e8cff] hover:bg-[#247cf5] text-xs text-white font-semibold cursor-pointer"
                    >
                      Ver Pacotes
                    </button>
                  </div>
                </article>
              )}

              {/* Blue Team Findings List */}
              <article
                id="achados"
                className="flex-1 rounded-xl border border-[var(--line)] bg-[#0b1727] p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between pb-2">
                    <div>
                      <p className="text-[10px] font-extrabold tracking-widest text-[#64809b] uppercase">
                        TRIAGEM BLUE TEAM
                      </p>
                      <h2 className="text-base font-bold text-[#eef6ff]">Achados recentes</h2>
                    </div>
                    <span className="text-xs font-mono text-[#8ba1ba]">
                      {findings.length} {findings.length === 1 ? 'alerta' : 'alertas'}
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--line)]">
                    {findings.length > 0 ? (
                      findings.map((f) => {
                        const meta = SEVERITY_META[f.severity] ?? SEVERITY_META.informational;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setSelectedFinding(f)}
                            className="w-full py-3 px-2 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <i
                                className="w-1 h-7 rounded shrink-0"
                                style={{ background: meta.color }}
                              />
                              <div className="min-w-0">
                                <strong className="block text-xs text-[#eef6ff] truncate">
                                  {f.title}
                                </strong>
                                <span className="block text-[11px] text-[#8ba1ba] mt-0.5 font-mono truncate">
                                  {f.displayFilter || f.category}
                                </span>
                              </div>
                            </div>
                            <span
                              className="px-2 py-0.5 rounded text-[10px] font-extrabold shrink-0"
                              style={{
                                color: meta.color,
                                background: `${meta.color}1a`
                              }}
                            >
                              {meta.label}
                            </span>
                          </button>
                        );
                      })
                    ) : hasAnalysis ? (
                      <div className="py-12 text-center space-y-1">
                        <span className="inline-grid place-items-center w-8 h-8 rounded-full border border-[#4bd49b]/30 text-[#4bd49b]">
                          ✓
                        </span>
                        <strong className="block text-xs text-[#eef6ff]">
                          Nenhum alerta acionável nesta captura
                        </strong>
                        <small className="block text-[11px] text-[#8ba1ba] max-w-xs mx-auto">
                          Os detectores concluíram sem achados de severidade baixa ou superior. Isso não comprova que toda a rede esteja segura.
                        </small>
                      </div>
                    ) : (
                      <div className="py-12 text-center space-y-1">
                        <span className="inline-grid place-items-center w-8 h-8 rounded-full border border-[var(--line)] text-[#8ba1ba]">
                          ○
                        </span>
                        <strong className="block text-xs text-[#eef6ff]">
                          Nenhum achado para exibir
                        </strong>
                        <small className="block text-[11px] text-[#8ba1ba] max-w-xs mx-auto">
                          Nenhuma captura foi analisada — ainda não existe uma conclusão sobre a rede.
                        </small>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 p-2.5 rounded-lg border border-[#28d7d7]/15 bg-[#28d7d7]/[0.04] text-xs text-[#8ba1ba]">
                  <strong className="text-[#a9c4ce]">Regra de ouro:</strong> um alerta é uma pista. Só classificamos como incidente após validar frames, contexto e cobertura.
                </div>
              </article>
            </div>
          </section>

          {/* Row 2: Temporal I/O Graph + Dynamic Protocol Hierarchy Donut */}
          <section id="protocolos" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <article className="lg:col-span-8 rounded-xl border border-[var(--line)] bg-[#0b1727] p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-[10px] font-extrabold tracking-widest text-[#64809b] uppercase">
                    FLUXO TEMPORAL
                  </p>
                  <h2 className="text-base font-bold text-[#eef6ff]">Tráfego ao longo do tempo</h2>
                </div>
                <span className="flex items-center gap-1.5 text-xs text-[#8ba1ba]">
                  <i className="w-2 h-2 rounded-full bg-[#2e8cff] inline-block" /> Pacotes por segundo
                </span>
              </div>
              <TrafficTimelineChart traffic={traffic} />
            </article>

            <article className="lg:col-span-4 rounded-xl border border-[var(--line)] bg-[#0b1727] p-4">
              <div>
                <p className="text-[10px] font-extrabold tracking-widest text-[#64809b] uppercase">
                  HIERARQUIA REAL
                </p>
                <h2 className="text-base font-bold text-[#eef6ff]">Protocolos observados</h2>
              </div>
              <ProtocolDonutChart
                protocols={protocols}
                onSelectProtocolFilter={(proto) => {
                  setInspectorFilter(proto);
                  navigateSection('inspetor-pcap');
                }}
              />
            </article>
          </section>

          {/* Row 3: 3-Pane Packet Inspector (Wireshark in Browser) */}
          <section id="inspetor-pcap">
            <PacketInspectorView
              captureFilename={activeCaptureFilename}
              initialFilter={inspectorFilter}
              initialFrame={inspectorFrame}
              onToast={showToast}
            />
          </section>

          {/* Educational Strip */}
          <section className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-[#8a6cff]/25 bg-gradient-to-r from-[#1e1b45]/60 to-[#0b1d30]/90">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg border border-[#8a6cff]/40 bg-[#8a6cff]/10 text-[#b9a9ff] grid place-items-center font-bold">
                ?
              </div>
              <div>
                <p className="text-[10px] font-extrabold tracking-widest text-[#8ba1ba] uppercase">
                  APRENDA ENQUANTO INVESTIGA
                </p>
                <h2 className="text-sm font-bold text-[#eef6ff]">
                  Do alerta à evidência em quatro passos
                </h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#9bb0c6]">
              <span>
                <b className="inline-grid place-items-center w-5 h-5 rounded-full bg-[#8a6cff]/20 text-[#b9a9ff] mr-1.5">
                  1
                </b>
                Observe
              </span>
              <span>
                <b className="inline-grid place-items-center w-5 h-5 rounded-full bg-[#8a6cff]/20 text-[#b9a9ff] mr-1.5">
                  2
                </b>
                Filtre no Wireshark
              </span>
              <span>
                <b className="inline-grid place-items-center w-5 h-5 rounded-full bg-[#8a6cff]/20 text-[#b9a9ff] mr-1.5">
                  3
                </b>
                Reproduza no tshark
              </span>
              <span>
                <b className="inline-grid place-items-center w-5 h-5 rounded-full bg-[#8a6cff]/20 text-[#b9a9ff] mr-1.5">
                  4
                </b>
                Mitigue
              </span>
            </div>
          </section>

          <footer className="flex flex-wrap justify-between gap-4 pt-4 text-xs text-[#536981]">
            <span>Sentinela NetRadar MVC · Sistema Local de Monitoramento e Forense de Redes</span>
            <span>O painel só exibe achados após analisar uma captura real da rede</span>
          </footer>
        </div>
      </main>

      {/* New Investigation Modal */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#02070d]/80 backdrop-blur-sm grid place-items-center p-4">
          <div className="relative w-full max-w-lg p-6 rounded-2xl border border-[var(--line-strong)] bg-gradient-to-br from-[#102238] to-[#091625] shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => setUploadModalOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-lg border border-[var(--line)] bg-white/5 text-[#8ba1ba] hover:text-white cursor-pointer"
            >
              ×
            </button>
            <div>
              <p className="text-[10px] font-extrabold tracking-widest text-[#28d7d7] uppercase">
                NOVA INVESTIGAÇÃO
              </p>
              <h2 className="text-xl font-bold text-[#eef6ff] mt-1">Analise sua rede real</h2>
              <p className="text-xs text-[#8ba1ba] mt-1">
                Execute o Radar Ativo L2/L3/L4 da sub-rede local, capture uma interface via dumpcap ou abra um arquivo PCAP.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg border border-[var(--line)] bg-[#071320] text-xs font-bold">
              <button
                type="button"
                onClick={() => setModalTab('radar')}
                className={`py-2 rounded cursor-pointer ${
                  modalTab === 'radar' ? 'bg-[#17304c] text-white' : 'text-[#8ba1ba]'
                }`}
              >
                ⚡ Radar LAN
              </button>
              <button
                type="button"
                onClick={() => setModalTab('live')}
                className={`py-2 rounded cursor-pointer ${
                  modalTab === 'live' ? 'bg-[#17304c] text-white' : 'text-[#8ba1ba]'
                }`}
              >
                Capturar agora
              </button>
              <button
                type="button"
                onClick={() => setModalTab('upload')}
                className={`py-2 rounded cursor-pointer ${
                  modalTab === 'upload' ? 'bg-[#17304c] text-white' : 'text-[#8ba1ba]'
                }`}
              >
                Enviar PCAP
              </button>
            </div>

            {modalTab === 'radar' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg border border-[#28d7d7]/25 bg-[#28d7d7]/5 space-y-1">
                  <strong className="text-[#28d7d7] block">
                    Radar Ativo L2/L3/L4 ({health.localNetwork?.cidr || '192.168.101.0/24'})
                  </strong>
                  <p className="text-[#8ba1ba] leading-relaxed">
                    Descobre todos os ativos na tabela ARP, classifica fabricantes OUI e smartphones com MAC randomizado, audita portas TCP abertas e grava um arquivo <code>.pcap</code> real analisado pelo Wireshark MCP (funciona mesmo sem o driver Npcap).
                  </p>
                </div>
                <label className="flex items-start gap-2 cursor-pointer text-[#a8bacb]">
                  <input
                    type="checkbox"
                    checked={radarConsent}
                    onChange={(e) => setRadarConsent(e.target.checked)}
                    className="mt-0.5 accent-[#28d7d7]"
                  />
                  <span>
                    Confirmo que tenho autorização para sondar dispositivos nesta sub-rede local.
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!radarConsent}
                  onClick={handleStartActiveRadar}
                  className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#247cf5] to-[#28d7d7] text-[#050b14] font-bold cursor-pointer disabled:opacity-40"
                >
                  ⚡ Iniciar Radar da Rede Local
                </button>
              </div>
            )}

            {modalTab === 'live' && (
              <div className="space-y-3 text-xs">
                {!health.canCapture && (
                  <div className="p-2.5 rounded-lg border border-[#ffb54a]/30 bg-[#ffb54a]/10 text-[#ffb54a]">
                    Nota: O driver Npcap não foi detectado pelo dumpcap ({health.captureError || 'wpcap.dll ausente'}). Utilize a aba <strong>⚡ Radar LAN</strong> ou instale o <code>npcap-1.90.exe</code>.
                  </div>
                )}
                <div>
                  <label className="block text-[#9fb2c5] mb-1">Interface de rede</label>
                  <select
                    value={selectedInterface}
                    onChange={(e) => setSelectedInterface(e.target.value)}
                    disabled={!interfaces.length}
                    className="w-full h-9 px-2.5 rounded-lg border border-[var(--line)] bg-[#081522] text-white"
                  >
                    {interfaces.length === 0 ? (
                      <option value="">Interfaces dumpcap indisponíveis</option>
                    ) : (
                      interfaces.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-[#9fb2c5]">
                    Duração
                    <select
                      value={captureDuration}
                      onChange={(e) => setCaptureDuration(Number(e.target.value))}
                      className="w-full h-9 px-2 mt-1 rounded-lg border border-[var(--line)] bg-[#081522] text-white"
                    >
                      <option value={15}>15 segundos</option>
                      <option value={30}>30 segundos</option>
                      <option value={60}>1 minuto</option>
                    </select>
                  </label>
                  <label className="block text-[#9fb2c5]">
                    Filtro BPF opcional
                    <input
                      type="text"
                      value={captureFilter}
                      onChange={(e) => setCaptureFilter(e.target.value)}
                      placeholder="ex.: tcp or udp port 53"
                      className="w-full h-9 px-2.5 mt-1 rounded-lg border border-[var(--line)] bg-[#081522] text-white"
                    />
                  </label>
                </div>
                <label className="flex items-start gap-2 cursor-pointer text-[#a8bacb]">
                  <input
                    type="checkbox"
                    checked={captureConsent}
                    onChange={(e) => setCaptureConsent(e.target.checked)}
                    className="mt-0.5 accent-[#2e8cff]"
                  />
                  <span>Confirmo que tenho autorização para capturar tráfego nesta interface.</span>
                </label>
                <button
                  type="button"
                  disabled={!selectedInterface || !captureConsent}
                  onClick={handleStartLiveCapture}
                  className="w-full py-2.5 rounded-lg bg-[#247cf5] text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  Iniciar captura real
                </button>
              </div>
            )}

            {modalTab === 'upload' && (
              <form onSubmit={handleUploadFile} className="space-y-3 text-xs">
                <label className="flex flex-col items-center p-6 border border-dashed border-[#2e8cff]/40 rounded-xl bg-[#2e8cff]/5 cursor-pointer hover:border-[#28d7d7]">
                  <input
                    type="file"
                    accept=".pcap,.pcapng,.cap"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <strong className="text-[#eef6ff]">
                    {selectedFile ? `✓ ${selectedFile.name}` : 'Escolha um arquivo .pcap ou .pcapng'}
                  </strong>
                  <small className="text-[#8ba1ba] mt-1">Até 500 MiB · Processamento 100% local</small>
                </label>

                {savedCaptures.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] text-[#8ba1ba]">
                      Ou abra uma captura salva em <code>data/captures/</code>:
                    </span>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {savedCaptures.map((c) => (
                        <button
                          key={c.filename}
                          type="button"
                          onClick={() => handleAnalyzeSavedFile(c.filename)}
                          className="w-full p-2 rounded border border-[var(--line)] bg-[#081523] hover:bg-[#10233a] flex items-center justify-between font-mono text-left cursor-pointer"
                        >
                          <span className="text-[#28d7d7] truncate">{c.filename}</span>
                          <span className="text-[#8ba1ba]">{(c.bytes / 1024).toFixed(1)} KB</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!selectedFile}
                  className="w-full py-2.5 rounded-lg bg-[#247cf5] text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  Analisar PCAP
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Progress Modal */}
      {progressJob && (
        <div className="fixed inset-0 z-50 bg-[#02070d]/85 backdrop-blur-sm grid place-items-center p-4">
          <div className="w-full max-w-md p-7 rounded-2xl border border-[var(--line-strong)] bg-gradient-to-br from-[#102238] to-[#091625] text-center space-y-3 shadow-2xl">
            <div className="relative w-20 h-20 mx-auto rounded-full border border-[#28d7d7]/30 grid place-items-center">
              <div className="w-12 h-12 rounded-full border border-[#28d7d7]/20 grid place-items-center text-[#28d7d7] text-xl">
                ⌁
              </div>
            </div>
            <p className="text-[10px] font-extrabold tracking-widest text-[#28d7d7] uppercase">
              WIRESHARK MCP
            </p>
            <h2 className="text-lg font-bold text-[#eef6ff]">Analisando a captura</h2>
            <p className="text-xs text-[#8ba1ba]">{progressJob.stage}</p>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#2e8cff] to-[#28d7d7] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(2, progressJob.progress))}%` }}
              />
            </div>
            <strong className="block text-xs font-mono text-[#28d7d7]">
              {Math.round(progressJob.progress)}%
            </strong>
          </div>
        </div>
      )}

      {/* Forensic Evidence Drawer */}
      <EvidenceDrawer
        finding={selectedFinding}
        onClose={() => setSelectedFinding(null)}
        onInspectFrame={inspectFrameInView}
        onCopy={copyToClipboard}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed z-50 left-1/2 bottom-6 -translate-x-1/2 px-4 py-2.5 rounded-lg border border-[var(--line-strong)] bg-[#13253a] text-xs text-[#cbe0f2] shadow-2xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
};

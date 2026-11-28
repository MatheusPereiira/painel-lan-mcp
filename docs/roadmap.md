# Roadmap de Implementação — Sentinela NetRadar (Node.js + React + Wireshark MCP)

Este documento descreve a sequência lógica de implementação do sistema após a aprovação das especificações em `docs/`.

---

## Fase 1 — Camada Model (`server/models/`) e Services (`server/services/`)
1. Configurar `package.json` raiz com dependências do backend (`express`, `multer`, `@modelcontextprotocol/client`) e da View React (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`).
2. Implementar os **Models (`server/models/`)**:
   - `InterfaceModel.js` (normalização de interfaces `dumpcap` e interfaces do SO);
   - `DeviceModel.js` (validação `isPrivateAddress`, agregação `extractObservedDevices`, resolução de fabricantes OUI e detecção do bit IEEE 802.3 *U/L* para MACs randomizados);
   - `CaptureJobModel.js` (gerenciamento de jobs em memória/disco e cálculo monotônico `captureProgress` / `mapAnalysisProgress`);
   - `TrafficMetricModel.js` (parsers `parseIoGraph` e `parseProtocolHierarchy`);
   - `FindingModel.js` (normalização `collectFindings` com evidências, veredito, filtro Wireshark, comando `tshark`, impacto e mitigação).
3. Implementar os **Services (`server/services/`)**:
   - `WiresharkMcpService.js` (conexão stdio com `wireshark-mcp`, auto-detecção de `C:\Program Files\Wireshark` no Windows e `WIRESHARK_MCP_ALLOWED_DIRS`);
   - `AnalysisService.js` (orquestração do panorama + 7 detectores de segurança);
   - `RadarLanService.js` (descoberta ativa L2/L3/L4 da sub-rede local + serializador de `.pcap` real).

## Fase 2 — Camada Controller & Routes (`server/controllers/` e `server/routes/`)
1. Implementar os **Controllers (`server/controllers/`)**:
   - `HealthController.js` (`GET /api/health`, `GET /api/interfaces`);
   - `CaptureController.js` (`GET /api/captures`, `POST /api/captures`, `POST /api/live-captures`);
   - `RadarController.js` (`POST /api/live-monitor/snapshots`, `POST /api/radar/scan`);
   - `JobController.js` (`GET /api/jobs/:id`, `GET /api/jobs/:id/events` via SSE);
   - `PacketController.js` (`GET /api/captures/:filename/packets`, `/packets/:frameNumber`, `/streams/:protocol/:streamIndex`).
2. Implementar `server/routes/apiRoutes.js`, `server/app.js` e `server/index.js`.

## Fase 3 — Camada View em React (`client/src/views/` e `client/src/components/`)
1. Estruturar o App Shell e as **Views React (`client/src/views/`)**:
   - `OverviewView.tsx` (Hero, Barra de Presença ao Vivo em janela de 30s, 4 KPI Cards, Fluxo Temporal I/O e Donut Dinâmico de Protocolos);
   - `RadarTopologyView.tsx` (`<NetworkRadarCanvas />` animado 360° a 60 FPS, `<TopologyGraph />` com arestas `ip.src <-> ip.dst` e Tabela de Inventário L2/L3/L4);
   - `FindingsView.tsx` (Lista de Triagem Blue Team + `<EvidenceDrawer />` com veredito, filtro Wireshark e comando `tshark`);
   - `PacketInspectorView.tsx` (Inspetor de 3 painéis estilo Wireshark com barra de Display Filter, lista de pacotes, árvore de camadas e modal Follow Stream).

## Fase 4 — Execução Completa do Harness de Testes e Validação Live
1. Executar e validar todos os testes em `test/` (`interfaces`, `devices`, `progress`, `analysis`, `radar-lan`, `invariants`, `api.integration`).
2. Fazer o build de produção do React e iniciar o servidor local em `http://127.0.0.1:4173`.
3. Validar na prática com a captura real da rede local (`192.168.101.0/24`).

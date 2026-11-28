# Arquitetura do Sistema — Sentinela NetRadar (Node.js + React + Wireshark MCP)

## 1. Visão Arquitetural de Alto Nível (Padrão MVC + Service Layer)

O sistema adota o padrão arquitetural **MVC (Model-View-Controller)** adaptado para uma aplicação moderna **Local-First Fullstack (Node.js + React + Wireshark MCP)** rodando em `localhost` (`127.0.0.1`):

- **M — Model (`server/models/`):** Encapsula as regras de domínio, estruturas de dados, validações e normalizações forenses (`CaptureJobModel`, `DeviceModel`, `FindingModel`, `InterfaceModel`, `TrafficMetricModel`).
- **V — View (`client/` — React SPA):** Camada de apresentação visual reativa (React 19 + Vite + TypeScript + Tailwind CSS) dividida em Views e Componentes (`OverviewView`, `RadarTopologyView`, `ProtocolsView`, `FindingsView`, `PacketInspectorView` e `EvidenceDrawer`).
- **C — Controller (`server/controllers/` + `server/routes/`):** Recebe as requisições HTTP/REST e conexões SSE da View (React), valida entradas/consentimento (`consent: true`), aciona os Models e Services (`WiresharkMcpService`, `AnalysisService`, `RadarLanService`) e retorna as respostas JSON padronizadas.

```mermaid
flowchart LR
    subgraph View["VIEW — Frontend React SPA (client/)"]
        V_Views["Views: Overview | Radar 360° | Topologia | Inspetor 3-Pane"]
        V_Drawer["EvidenceDrawer & Modais (Nova Análise / Método)"]
    end

    subgraph Controller["CONTROLLER — Node.js / Express 5 (server/controllers & routes)"]
        C_Routes["Router (/api/*)"]
        C_Health["HealthController & InterfaceController"]
        C_Capture["CaptureController & JobController (REST + SSE)"]
        C_Radar["RadarController (Passivo & Ativo LAN)"]
        C_Packet["PacketController (Packets / Frame / Stream)"]
    end

    subgraph Model["MODEL & SERVICES — Domínio Forense (server/models & services)"]
        M_Models["Models: CaptureJob | Device | Finding | Interface | Traffic"]
        S_Analysis["AnalysisService & RadarLanService"]
        S_MCP["WiresharkMcpService (StdioClientTransport)"]
        Storage[("data/captures/*.pcapng")]
    end

    subgraph WiresharkSuite["Wireshark MCP 4.0 + Wireshark CLI"]
        MCP["wireshark-mcp serve --profile full"]
        CLI["tshark / dumpcap / capinfos / text2pcap"]
    end

    V_Views <-->|"JSON REST + SSE"| C_Routes
    V_Drawer <-->|"JSON REST"| C_Routes
    C_Routes --> C_Health & C_Capture & C_Radar & C_Packet
    C_Health & C_Capture & C_Radar & C_Packet --> M_Models
    C_Health & C_Capture & C_Radar & C_Packet --> S_Analysis
    S_Analysis --> M_Models
    S_Analysis --> S_MCP
    S_Analysis -->|"Grava/Lê PCAP"| Storage
    S_MCP <-->|"JSON-RPC stdio"| MCP
    MCP --> CLI
    CLI --> Storage
```

---

## 2. Estrutura de Diretórios do Projeto (Padrão MVC)

A organização separa explicitamente **Models**, **Views (React)**, **Controllers**, **Routes** e **Services**:

```text
redes/
├── docs/                              # Especificações completas de engenharia (pré-código)
│   ├── requirements.md                # Levantamento de requisitos funcionais, não-funcionais e regras
│   ├── arquiteture.md                 # Arquitetura MVC (Node.js + React + Wireshark MCP)
│   ├── ui-ux.md                       # Design System, animações Canvas e componentes da View React
│   ├── harness.md                     # Harness de testes unitários, invariantes e integração MVC
│   └── roadmap.md                     # Plano de implementação em fases
├── server/                            # BACKEND NODE.JS (Camadas Model, Controller, Routes e Services)
│   ├── index.js                       # Entrypoint HTTP (127.0.0.1:4173) e shutdown gracioso
│   ├── app.js                         # Fábrica Express (`createApp`) montando middlewares e rotas MVC
│   ├── models/                        # [M] MODELS — Domínio, Entidades, Parsers e Regras de Negócio
│   │   ├── CaptureJobModel.js         # Estado e ciclo de vida dos jobs + cálculo de progresso
│   │   ├── DeviceModel.js             # Entidade de Ativo LAN, filtro RFC1918, OUI e MAC Randomizado (bit U/L)
│   │   ├── FindingModel.js            # Entidade de Achado Blue Team (evidência, veredito, filtro, tshark)
│   │   ├── InterfaceModel.js          # Normalização de interfaces dumpcap + interfaces do SO
│   │   └── TrafficMetricModel.js      # Parsers de I/O Graph temporal e Hierarquia de Protocolos
│   ├── controllers/                   # [C] CONTROLLERS — Orquestração HTTP/SSE e Validação de Request
│   │   ├── HealthController.js        # GET /api/health e GET /api/interfaces
│   │   ├── CaptureController.js       # POST /api/captures, POST /api/live-captures, GET /api/captures
│   │   ├── RadarController.js         # POST /api/live-monitor/snapshots e POST /api/radar/scan
│   │   ├── JobController.js           # GET /api/jobs/:id e GET /api/jobs/:id/events (SSE)
│   │   └── PacketController.js        # GET /api/captures/:file/packets, /packets/:frame, /streams/:proto/:id
│   ├── routes/                        # [C] ROUTES — Definição declarativa de endpoints Express
│   │   └── apiRoutes.js               # Mapeamento de rotas para os Controllers + middleware Multer
│   └── services/                      # SERVICES — Integração Externa (Wireshark MCP, Radar Socket/ARP)
│       ├── WiresharkMcpService.js     # Cliente `@modelcontextprotocol/client` via stdio + auto-detecção Windows
│       ├── AnalysisService.js         # Pipeline de análise panorâmica + 7 detectores de segurança
│       └── RadarLanService.js         # Sondagem ativa L2/L3/L4 (ARP, ICMP, TCP Banners) e gerador PCAP
├── client/                            # [V] VIEW — Frontend React SPA (Vite + React + TypeScript + Tailwind)
│   ├── index.html
│   ├── vite.config.ts                 # Proxy `/api` -> `http://127.0.0.1:4173` e build para `dist/`
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── types/                     # Tipagem TypeScript espelhando os Models do backend
│       │   └── models.ts
│       ├── services/                  # Cliente HTTP/SSE da View para consumir os Controllers
│       │   └── apiClient.ts
│       ├── views/                     # Views principais da aplicação (Páginas/Seções do Dashboard)
│       │   ├── OverviewView.tsx       # Hero, Barra de Presença ao Vivo, KPIs e Gráficos I/O + Protocolos
│       │   ├── RadarTopologyView.tsx  # Radar 360° Animado (Canvas), Grafo de Conversações e Inventário
│       │   ├── FindingsView.tsx       # Triagem Blue Team, Lista de Achados e Regras de Evidência
│       │   └── PacketInspectorView.tsx# Inspetor de Pacotes em 3 Painéis (Filter, Packet List, Tree/Stream)
│       └── components/                # Componentes visuais reutilizáveis da View
│           ├── layout/                # Sidebar, Topbar, LearningStrip, Footer
│           ├── radar/                 # NetworkRadarCanvas, TopologyGraph
│           ├── charts/                # TrafficTimelineChart, ProtocolDonutChart
│           ├── drawers/               # EvidenceDrawer
│           └── modals/                # NewInvestigationModal, StreamViewerModal, MethodModal
├── data/
│   └── captures/                      # Diretório confinado (`WIRESHARK_MCP_ALLOWED_DIRS`)
├── test/                              # Suíte de testes automatizados (`node:test`) por camada MVC
│   ├── models/                        # Testes unitários dos Models (Device, Finding, Interface, Traffic, Job)
│   ├── controllers/                   # Testes de integração dos Controllers e rotas REST/SSE
│   └── invariants/                    # Testes de invariantes pedagógicos na View (`static.test.js`)
├── .env.example
└── package.json
```

---

## 3. Detalhamento dos Módulos do Backend (Node.js)

### 3.1. `server/mcp-client.js` — Cliente MCP Resiliente & Auto-Descoberta Windows
- Mantém uma única sessão `Client` conectada ao processo `wireshark-mcp serve --profile full` via `StdioClientTransport`.
- **Auto-Descoberta Windows (`win32`):**
  - Verifica automaticamente `C:\Program Files\Wireshark` e injeta no ambiente do processo filho as variáveis:
    - `WIRESHARK_MCP_TSHARK_PATH`
    - `WIRESHARK_MCP_DUMPCAP_PATH`
    - `WIRESHARK_MCP_CAPINFOS_PATH`
    - `WIRESHARK_MCP_MERGECAP_PATH`
    - `WIRESHARK_MCP_EDITCAP_PATH`
    - `WIRESHARK_MCP_TEXT2PCAP_PATH`
  - Define `WIRESHARK_MCP_ALLOWED_DIRS` apontando para o caminho absoluto de `data/captures`.
- **Controle de Timeout e Reconexão:**
  - Toda chamada `mcp.call(toolName, args, timeoutMs)` utiliza `AbortController` para evitar travamentos e faz parse seguro tanto de `structuredContent` quanto de blocos `text` JSON do protocolo MCP.

### 3.2. `server/radar-lan.js` — Motor Híbrido de Radar da Rede Local
Para garantir que o sistema funcione em qualquer cenário de laboratório (com ou sem driver Npcap instalado, e em redes com switches que isolam tráfego unicast), o módulo oferece dois modos complementares:

1. **Modo Passivo (`POST /api/live-monitor/snapshots`):**
   - Usa `wireshark_capture` por `5s` + `wireshark_aggregate(group_by="ip.addr")` para listar dispositivos que transmitiram pacotes visíveis na placa de rede nos últimos 30 segundos.
2. **Modo Radar Ativo LAN (`POST /api/radar/scan`):**
   - Identifica a sub-rede IPv4 local ativa (ex.: `192.168.101.0/24`, IP local `192.168.101.129`, gateway `192.168.101.1`).
   - Executa varredura paralela leve (UDP/ICMP) para popular a tabela ARP do sistema operacional e lê os vizinhos L2 (`arp -a` / `Get-NetNeighbor`).
   - Classifica cada MAC Address:
     - Resolução de fabricante OUI (Intelbras, TP-Link, Realtek, Digibras/Positivo, Samsung, AzureWave, etc.);
     - Detecção do bit **U/L (*Locally Administered*, `firstByte & 0x02`)** para identificar smartphones com MAC privado/randomizado.
   - Testa portas TCP de serviços críticos de infraestrutura (`21, 22, 23, 53, 80, 135, 139, 443, 445, 3000, 3389, 5432, 7547, 7680, 8000, 8080, 8443`) com coleta *read-only* de banners públicos (FTP, Telnet, cabeçalhos HTTP `Server`/`Location`/`Date`, TR-069).
   - Audita portas locais em escuta (`Get-NetTCPConnection -State Listen` / `netstat -ano`) na máquina anfitriã.
   - **Serializador PCAP Real:** Grava todos os quadros Ethernet/ARP/ICMP/TCP e payloads reais recebidos durante o radar em `data/captures/radar-<timestamp>.pcap` e dispara automaticamente `analyzeCapture(mcp, pcapPath)` para que todos os dados do radar fiquem 100% inspecionáveis via `tshark` / `wireshark-mcp`!

### 3.3. `server/analysis.js` — Pipeline de Análise e Triagem Blue Team
Executa o fluxo padronizado da skill `engenheiro-redes-seguranca`:

```mermaid
sequenceDiagram
    participant Job as JobRunner (Node.js)
    participant MCP as WiresharkMcpClient
    participant TShark as tshark / capinfos

    Job->>MCP: 1. wireshark_open_file(pcap_file)
    MCP->>TShark: Metadados, hashes SHA256 e lista de protocolos
    TShark-->>Job: File Info & Protocol List (5%)

    par Panorama & Estatísticas (15% -> 40%)
        Job->>MCP: wireshark_quick_analysis
        Job->>MCP: wireshark_stats_protocol_hierarchy
        Job->>MCP: wireshark_aggregate(group_by="ip.addr")
        Job->>MCP: wireshark_aggregate(group_by="ip.src,ip.dst")
        Job->>MCP: wireshark_stats_io_graph(interval=1)
        Job->>MCP: wireshark_analyze_tcp_health
    end

    loop 7 Detectores de Segurança (40% -> 90%)
        Job->>MCP: wireshark_extract_credentials
        Job->>MCP: wireshark_detect_port_scan
        Job->>MCP: wireshark_detect_dns_tunnel
        Job->>MCP: wireshark_detect_arp_spoofing
        Job->>MCP: wireshark_detect_protocol_anomalies
        Job->>MCP: wireshark_detect_beaconing
        Job->>MCP: wireshark_detect_exfiltration
    end

    Job->>Job: Normaliza findings, evidências, filtros Wireshark e comandos tshark (100%)
```

---

## 4. Contratos da API REST e Server-Sent Events (SSE)

### 4.1. `GET /api/health`
Retorna o estado operacional do gateway, do servidor `wireshark-mcp`, das ferramentas CLI (`tshark`, `dumpcap`) e a interface de rede local ativa.

```json
{
  "ok": true,
  "mode": "mcp",
  "toolCount": 54,
  "canCapture": false,
  "captureAdvertised": true,
  "captureError": "dumpcap: Unable to load Npcap (wpcap.dll)",
  "activeRadarAvailable": true,
  "localNetwork": {
    "interfaceName": "Ethernet 3",
    "ip": "192.168.101.129",
    "netmask": "255.255.255.0",
    "cidr": "192.168.101.0/24",
    "mac": "00:E0:4C:18:7E:30",
    "gateway": "192.168.101.1"
  }
}
```

### 4.2. `GET /api/interfaces`
Lista interfaces para captura passiva (`dumpcap`) e interfaces do sistema operacional para o Radar Ativo.

### 4.3. `GET /api/captures` & `POST /api/captures`
- `GET /api/captures`: Lista arquivos `.pcap` / `.pcapng` disponíveis em `data/captures/` (incluindo capturas salvas anteriormente) para reanálise com 1 clique.
- `POST /api/captures`: Recebe upload `multipart/form-data` (campo `capture`) ou `{ "filename": "radar_rede_local.pcap" }` e inicia um Job de análise (`HTTP 202 Accepted`).

### 4.4. `POST /api/live-captures`
Inicia captura passiva via `wireshark_capture` + análise completa (`HTTP 202 Accepted`).
- **Payload:** `{ "interface": "1", "durationSeconds": 30, "captureFilter": "tcp or udp", "consent": true }`

### 4.5. `POST /api/radar/scan`
Dispara o **Radar Ativo da Sub-rede Local (L2/L3/L4)**, gera o arquivo `.pcap` com os pacotes e banners reais respondidos pelos ativos da LAN e executa a análise completa do `wireshark-mcp` (`HTTP 202 Accepted`).
- **Payload:** `{ "subnet": "192.168.101.0/24", "consent": true }`

### 4.6. `GET /api/jobs/:id` & `GET /api/jobs/:id/events` (SSE)
- Retorna o estado atual do Job (`queued`, `running`, `complete`, `failed`), porcentagem (`0..100`), estágio textual (`stage`) e o objeto `result` completo quando finalizado.
- O endpoint `/api/jobs/:id/events` transmite atualizações via **Server-Sent Events (`text/event-stream`)** em tempo real.

### 4.7. Endpoints de Inspeção Profunda de Pacotes (Wireshark 3-Pane View)
- `GET /api/captures/:filename/packets?filter=<display_filter>&limit=100&offset=0`
  - Invoca `wireshark_get_packet_list` para alimentar a tabela interativa de pacotes.
- `GET /api/captures/:filename/packets/:frameNumber`
  - Invoca `wireshark_get_packet_details` e `wireshark_get_packet_bytes` para exibir a árvore de camadas e o dump Hex/ASCII do frame.
- `GET /api/captures/:filename/streams/:protocol/:streamIndex`
  - Invoca `wireshark_follow_stream` (`protocol`: `tcp` | `udp` | `http` | `tls`) para reconstruir o diálogo completo da sessão.

---

## 5. Modelo de Segurança e Privacidade

1. **Isolamento de Rede (`127.0.0.1`):** O servidor Express escuta exclusivamente na interface de loopback local (`app.listen(port, '127.0.0.1')`).
2. **Path Guard (`WIRESHARK_MCP_ALLOWED_DIRS`):** Toda operação de leitura ou escrita de arquivo `.pcap` valida que `path.resolve(targetPath)` começa estritamente com `path.resolve(captureDir)`, bloqueando qualquer tentativa de *Path Traversal* (`../`).
3. **Sondagem Ativa Segura (*Read-Only Discovery*):** O motor de Radar Ativo LAN nunca envia payloads destrutivos, nunca testa credenciais e nunca executa força bruta; ele realiza apenas *ARP resolution*, *ICMP Echo*, *TCP Connect (`SYN`)* e leitura de cabeçalhos públicos (`HTTP HEAD/GET /`, banner inicial `220` FTP / negociação inicial Telnet).
